import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { AUTH_HERO_IMAGE, BootstrapPayload, PolicyPageId, SUPPORT_EMAIL } from '../types';
import { StrikeMark } from './Avatar';
import {
  ContactSection,
  POLICY_TABS,
  PricingSection,
  PrivacySection,
  TermsSection,
} from './PolicyPages';

interface AuthViewProps {
  onAuthenticated: (payload: BootstrapPayload & { token: string }) => void;
  inviteHint?: string;
  onOpenPolicy: (page: PolicyPageId) => void;
}

export function AuthView({ onAuthenticated, inviteHint, onOpenPolicy }: AuthViewProps) {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'smtp' | 'preview'>('preview');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroFailed, setHeroFailed] = useState(false);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const signInRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'otp') {
      window.setTimeout(() => inputRefs.current[0]?.focus(), 50);
    }
  }, [step]);

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function scrollToSignIn() {
    signInRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      document.getElementById('strike-email')?.focus();
    }, 350);
  }

  async function handleRequestOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError('');
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Enter your email address to receive a verification code.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.requestOtp(trimmed);
      setEmail(res.email);
      setDeliveryMode(res.deliveryMode);
      setPreviewCode(res.previewCode || null);
      setCooldown(25);
      setDigits(['', '', '', '', '', '']);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send code.');
    } finally {
      setLoading(false);
    }
  }

  async function submitCode(rawCode: string) {
    setError('');
    if (rawCode.length !== 6) {
      setError('Enter all 6 digits of your verification code.');
      return;
    }
    setLoading(true);
    try {
      const payload = await api.verifyOtp(email, rawCode);
      setAuthToken(payload.token);
      onAuthenticated(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  }

  function handleDigitChange(index: number, value: string) {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      chars.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(chars.length, 5);
      inputRefs.current[focusIdx]?.focus();
      if (chars.length === 6) {
        void submitCode(next.join(''));
      }
      return;
    }
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
    const joined = next.join('');
    if (joined.length === 6) {
      void submitCode(joined);
    }
  }

  function handleDigitKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function fillPreviewCode() {
    if (!previewCode) return;
    setDigits(previewCode.split(''));
    void submitCode(previewCode);
  }

  return (
    <div className="h-screen w-full overflow-y-auto strike-scroll bg-[#111318] text-[#E8ECF2] flex flex-col">
      {/* Sticky Public Header */}
      <header className="sticky top-0 z-30 shrink-0 bg-[#111318]/92 backdrop-blur border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <StrikeMark className="w-7 h-7" />
            <span className="font-[var(--font-display)] text-xl font-bold tracking-tight text-white">
              Strike
            </span>
          </div>

          <nav
            className="hidden md:flex items-center gap-1"
            aria-label="Site navigation"
          >
            {POLICY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => scrollToSection(`section-${tab.id}`)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#9AA3B5] hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={scrollToSignIn}
            className="h-9 px-4 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white whitespace-nowrap transition-colors shrink-0"
          >
            Sign in
          </button>
        </div>
        {/* Mobile section jump bar */}
        <div className="md:hidden border-t border-white/[0.05] px-4 py-2 flex items-center gap-1.5 overflow-x-auto strike-scroll">
          {POLICY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => scrollToSection(`section-${tab.id}`)}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium text-[#9AA3B5] hover:text-white bg-white/[0.04] whitespace-nowrap shrink-0"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Split Hero + Sign-In Panel */}
      <section className="w-full shrink-0 grid lg:grid-cols-[1.08fr_1fr] min-h-[calc(100vh-4rem)] border-b border-white/[0.06]">
        {/* Editorial studio hero column */}
        <div className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden bg-[#161920] border-r border-white/[0.06]">
          {!heroFailed ? (
            <img
              src={AUTH_HERO_IMAGE}
              alt="Strike creator studio lounge"
              referrerPolicy="no-referrer"
              onError={() => setHeroFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#1C2029] via-[#151821] to-[#111318]" />
          )}
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#111318]/92 via-[#111318]/38 to-[#111318]/55"
            aria-hidden="true"
          />

          <div className="relative z-10 text-xs font-medium text-[#CBD2DF]">
            Official server open to everyone · Invite code{' '}
            <span className="font-mono text-white font-semibold">62JA5T</span>
          </div>

          <div className="relative z-10 max-w-md space-y-4">
            <h1 className="font-[var(--font-display)] text-[clamp(2.25rem,3.4vw,3.15rem)] leading-[1.06] font-bold tracking-tight text-white [text-wrap:balance]">
              Hang out, talk live, build your server.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#CBD2DF]">
              Sign in with your email and a one-time verification code. Customize your avatar, spin
              up text and voice rooms, and invite your friends straight in.
            </p>
          </div>
        </div>

        {/* Authentication panel */}
        <div
          ref={signInRef}
          className="flex flex-col items-center justify-center p-8 sm:p-12 bg-[#111318]"
        >
          <div className="w-full max-w-[400px] space-y-8">
            {inviteHint && (
              <div className="rounded-lg border border-[#EF5338]/30 bg-[#EF5338]/10 px-4 py-3 text-sm text-[#F4C4BC]">
                Sign in to accept your server invite code{' '}
                <span className="font-mono font-semibold text-white">{inviteHint}</span>.
              </div>
            )}

            {step === 'email' ? (
              <form onSubmit={handleRequestOtp} className="space-y-6">
                <div className="space-y-2">
                  <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-white">
                    Sign in to Strike
                  </h2>
                  <p className="text-sm text-[#8B93A7]">
                    We will send a 6-digit verification code to your email address.
                  </p>
                </div>

                <div className="space-y-2">
                  <label htmlFor="strike-email" className="block text-sm font-medium text-[#CBD2DF]">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6B7488] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="strike-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 pl-10 pr-4 rounded-lg bg-[#181B23] border border-white/[0.1] text-[#E8ECF2] placeholder:text-[#5B6478] text-sm focus:border-[#EF5338] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                {error && (
                  <p role="alert" className="text-sm text-[#F87171]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  {loading ? (
                    'Sending code…'
                  ) : (
                    <>
                      <span>Send verification code</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-xs text-[#6B7488] leading-relaxed">
                  New to Strike? You will pick your username, avatar, and profile right after
                  verifying your email. Scroll below to view Pricing (INR ₹), Contact Us, Privacy
                  Policy, and Terms &amp; Conditions.
                </p>
              </form>
            ) : (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-sm text-[#8B93A7] hover:text-white transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Change email</span>
                </button>

                <div className="space-y-2">
                  <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-white">
                    Check your code
                  </h2>
                  <p className="text-sm text-[#8B93A7]">
                    {deliveryMode === 'smtp'
                      ? 'Enter the 6-digit verification code sent to '
                      : 'Enter the 6-digit verification code generated for '}
                    <span className="text-[#E8ECF2] font-medium">{email}</span>.
                  </p>
                </div>

                {previewCode && (
                  <div className="rounded-lg border border-white/[0.1] bg-[#181B23] p-4 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs text-[#8B93A7]">Preview verification code</div>
                      <div className="font-mono text-xl font-semibold tracking-[0.22em] text-white tabular-nums">
                        {previewCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={fillPreviewCode}
                      className="px-3 py-2 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
                    >
                      Use code
                    </button>
                  </div>
                )}

                <div
                  className="grid grid-cols-6 gap-2.5"
                  role="group"
                  aria-label="6-digit verification code"
                >
                  {digits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        inputRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={digit}
                      aria-label={`Digit ${index + 1}`}
                      onChange={(e) => handleDigitChange(index, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(index, e)}
                      className="h-14 w-full text-center rounded-lg bg-[#181B23] border border-white/[0.12] text-xl font-mono font-semibold text-white tabular-nums focus:border-[#EF5338] focus:outline-none transition-colors"
                    />
                  ))}
                </div>

                {error && (
                  <p role="alert" className="text-sm text-[#F87171]">
                    {error}
                  </p>
                )}

                <button
                  type="button"
                  disabled={loading || digits.join('').length !== 6}
                  onClick={() => void submitCode(digits.join(''))}
                  className="w-full h-11 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{loading ? 'Verifying…' : 'Verify and continue'}</span>
                </button>

                <div className="flex items-center justify-between text-xs text-[#8B93A7]">
                  <span>Code expires in 5 minutes</span>
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading}
                    onClick={() => void handleRequestOtp()}
                    className="inline-flex items-center gap-1 text-[#E8ECF2] hover:text-[#EF5338] disabled:text-[#5B6478] transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span className="tabular-nums">
                      {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Public Pricing, Contact Us, Privacy Policy & Terms & Conditions — shown before login */}
      <div className="w-full shrink-0 max-w-5xl mx-auto px-5 sm:px-8 divide-y divide-white/[0.07]">
        <section id="section-pricing" className="py-16 scroll-mt-20">
          <PricingSection ctaLabel="Sign in to get started" onCtaClick={scrollToSignIn} />
        </section>

        <section id="section-contact" className="py-16 scroll-mt-20">
          <ContactSection />
        </section>

        <section id="section-privacy" className="py-16 scroll-mt-20">
          <PrivacySection />
        </section>

        <section id="section-terms" className="py-16 scroll-mt-20">
          <TermsSection onOpenPricing={() => scrollToSection('section-pricing')} />
        </section>
      </div>

      {/* Footer */}
      <footer className="shrink-0 border-t border-white/[0.06] bg-[#0D0F14]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B7488]">
          <div className="flex items-center gap-2">
            <StrikeMark className="w-4 h-4" />
            <span>© {new Date().getFullYear()} Strike</span>
            <span className="text-white/15">·</span>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="hover:text-[#E8ECF2] transition-colors font-mono"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5">
            {POLICY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onOpenPolicy(tab.id)}
                className="hover:text-[#E8ECF2] transition-colors whitespace-nowrap"
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
