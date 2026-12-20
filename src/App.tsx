import { useCallback, useEffect, useState } from 'react';
import { AuthView } from './components/AuthView';
import { StrikeMark } from './components/Avatar';
import { PolicyPages } from './components/PolicyPages';
import { StrikeApp } from './components/StrikeApp';
import { api, ApiError, getAuthToken, setAuthToken } from './lib/api';
import { strikeSocket } from './lib/ws';
import { BootstrapPayload, PolicyPageId } from './types';

function readPolicyPageFromLocation(): PolicyPageId | null {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/contact' || path === '/contact-us') return 'contact';
  if (path === '/pricing') return 'pricing';
  if (path === '/privacy' || path === '/privacy-policy') return 'privacy';
  if (path === '/terms' || path === '/terms-and-conditions') return 'terms';

  const params = new URLSearchParams(window.location.search);
  const q = params.get('page')?.toLowerCase();
  if (q === 'contact' || q === 'pricing' || q === 'privacy' || q === 'terms') {
    return q;
  }
  return null;
}

export default function App() {
  const [sessionData, setSessionData] = useState<BootstrapPayload | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [activePolicy, setActivePolicy] = useState<PolicyPageId | null>(() =>
    readPolicyPageFromLocation(),
  );
  const [pendingInvite, setPendingInvite] = useState<string | undefined>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('invite');
    return code ? code.trim().toUpperCase() : undefined;
  });

  const [connectionError, setConnectionError] = useState(false);

  // Automatically restore signed-in session from HttpOnly cookie or saved Bearer token
  const restoreSession = useCallback(async (isCancelled?: () => boolean) => {
    setCheckingSession(true);
    setConnectionError(false);
    const maxAttempts = 3;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const payload = await api.bootstrap();
        if (isCancelled?.()) return;
        strikeSocket.connect(getAuthToken());
        setSessionData(payload);
        setCheckingSession(false);
        return;
      } catch (err) {
        if (isCancelled?.()) return;
        if (err instanceof ApiError && err.status === 401) {
          // Server explicitly confirmed the session is missing/expired/signed out
          setAuthToken(null);
          setSessionData(null);
          setCheckingSession(false);
          return;
        }
        // Temporary network/5xx (e.g. Render waking up from sleep) — retry gently
        if (attempt < maxAttempts - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 1200 * (attempt + 1)));
        }
      }
    }
    if (!isCancelled?.()) {
      setConnectionError(true);
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void restoreSession(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [restoreSession]);

  useEffect(() => {
    const handlePop = () => setActivePolicy(readPolicyPageFromLocation());
    window.addEventListener('popstate', handlePop);
    return () => {
      window.removeEventListener('popstate', handlePop);
      strikeSocket.disconnect();
    };
  }, []);

  const openPolicy = useCallback((page: PolicyPageId) => {
    setActivePolicy(page);
    window.history.pushState({}, '', `/${page}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closePolicy = useCallback(() => {
    setActivePolicy(null);
    const target = pendingInvite ? `/?invite=${encodeURIComponent(pendingInvite)}` : '/';
    window.history.pushState({}, '', target);
  }, [pendingInvite]);

  const handleAuthenticated = useCallback((payload: BootstrapPayload & { token: string }) => {
    setAuthToken(payload.token);
    strikeSocket.connect(payload.token);
    setSessionData(payload);
    setActivePolicy(null);
  }, []);

  const handleConsumeInvite = useCallback(() => {
    setPendingInvite(undefined);
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleLogout = useCallback(() => {
    void api.logout().catch(() => {});
    strikeSocket.disconnect();
    setAuthToken(null);
    setSessionData(null);
  }, []);

  if (activePolicy) {
    return (
      <PolicyPages
        activePage={activePolicy}
        isSignedIn={Boolean(sessionData)}
        onSelectPage={openPolicy}
        onBack={closePolicy}
      />
    );
  }

  if (checkingSession) {
    return (
      <div className="h-screen w-screen bg-[#111318] flex flex-col items-center justify-center gap-3 text-[#8B93A7]">
        <StrikeMark className="w-10 h-10" />
        <span className="text-xs font-medium tracking-wide">Opening Strike…</span>
      </div>
    );
  }

  if (connectionError && !sessionData) {
    return (
      <div className="h-screen w-screen bg-[#111318] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <StrikeMark className="w-10 h-10" />
        <div className="space-y-1 max-w-sm">
          <h1 className="font-[var(--font-display)] text-lg font-bold text-white">
            Still connecting to Strike
          </h1>
          <p className="text-xs text-[#8B93A7]">
            The server is taking a moment to wake up. Your saved account was not signed out.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void restoreSession()}
          className="px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-sm font-semibold text-white transition-colors"
        >
          Retry connection
        </button>
      </div>
    );
  }

  if (!sessionData) {
    return (
      <AuthView
        onAuthenticated={handleAuthenticated}
        inviteHint={pendingInvite}
        onOpenPolicy={openPolicy}
      />
    );
  }

  return (
    <StrikeApp
      initialData={sessionData}
      pendingInviteCode={pendingInvite}
      onConsumeInvite={handleConsumeInvite}
      onLogout={handleLogout}
      onOpenPolicy={openPolicy}
    />
  );
}
