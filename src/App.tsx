import { useCallback, useEffect, useState } from 'react';
import { AuthView } from './components/AuthView';
import { PolicyPages } from './components/PolicyPages';
import { StrikeApp } from './components/StrikeApp';
import { api, setAuthToken } from './lib/api';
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
  const [activePolicy, setActivePolicy] = useState<PolicyPageId | null>(() =>
    readPolicyPageFromLocation(),
  );
  const [pendingInvite, setPendingInvite] = useState<string | undefined>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('invite');
    return code ? code.trim().toUpperCase() : undefined;
  });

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
