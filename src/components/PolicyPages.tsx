import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  FileText,
  IndianRupee,
  Mail,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { FLARE_PLAN_TIERS, PolicyPageId, SUPPORT_EMAIL } from '../types';
import { FlareBadge, StrikeMark } from './Avatar';

interface PolicyPagesProps {
  activePage: PolicyPageId;
  isSignedIn: boolean;
  onSelectPage: (page: PolicyPageId) => void;
  onBack: () => void;
}

export const POLICY_TABS: Array<{ id: PolicyPageId; label: string }> = [
  { id: 'pricing', label: 'Pricing' },
  { id: 'contact', label: 'Contact Us' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'terms', label: 'Terms & Conditions' },
];

export function PolicyPages({ activePage, isSignedIn, onSelectPage, onBack }: PolicyPagesProps) {
  return (
    <div className="h-screen w-full overflow-y-auto strike-scroll bg-[#111318] text-[#E8ECF2] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 shrink-0 bg-[#111318]/95 backdrop-blur border-b border-white/[0.06]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm text-[#9AA3B5] hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isSignedIn ? 'Back to Strike' : 'Back to Sign in'}</span>
            </button>
            <span className="h-4 w-px bg-white/[0.1] hidden sm:block" />
            <div className="hidden sm:flex items-center gap-2">
              <StrikeMark className="w-6 h-6" />
              <span className="font-[var(--font-display)] text-base font-bold text-white">
                Strike
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto strike-scroll" aria-label="Policies">
            {POLICY_TABS.map((tab) => {
              const active = activePage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectPage(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#EF5338]/15 text-white border border-[#EF5338]/40'
                      : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-10 sm:py-14">
        {activePage === 'contact' && <ContactSection />}
        {activePage === 'pricing' && (
          <PricingSection
            ctaLabel={isSignedIn ? 'Open in Strike' : 'Sign in to get started'}
            onCtaClick={onBack}
          />
        )}
        {activePage === 'privacy' && <PrivacySection />}
        {activePage === 'terms' && (
          <TermsSection onOpenPricing={() => onSelectPage('pricing')} />
        )}
      </main>

      {/* Footer */}
      <footer className="shrink-0 border-t border-white/[0.06] bg-[#111318]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B7488]">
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
                onClick={() => onSelectPage(tab.id)}
                className={`transition-colors whitespace-nowrap ${
                  activePage === tab.id ? 'text-white font-medium' : 'hover:text-[#E8ECF2]'
                }`}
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

export function ContactSection() {
  const [copiedEmail, setCopiedEmail] = useState(false);

  async function copyEmail() {
    await navigator.clipboard.writeText(SUPPORT_EMAIL).catch(() => {});
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1800);
  }

  return (
    <div className="space-y-7 max-w-3xl">
      <div className="space-y-2">
        <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-white">
          Contact Us
        </h2>
        <p className="text-sm sm:text-base text-[#9AA3B5] leading-relaxed">
          Have a question about your Strike account, Flare membership, billing, or a server? Reach
          out directly by email and we will get back to you.
        </p>
      </div>

      <div className="rounded-2xl bg-[#161920] border border-white/[0.08] p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#EF5338]/15 border border-[#EF5338]/30 flex items-center justify-center text-[#EF5338] shrink-0">
            <Mail className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#8B93A7]">
              Official support email
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="block font-mono text-base sm:text-lg font-semibold text-white hover:text-[#EF5338] transition-colors break-all"
            >
              {SUPPORT_EMAIL}
            </a>
            <p className="text-xs text-[#8B93A7]">
              For account help, Flare pricing/refund queries, abuse reports, and privacy requests.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-white/[0.06]">
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Strike Support Request')}`}
            className="h-10 px-5 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-sm font-semibold text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Mail className="w-4 h-4" />
            <span>Send email</span>
          </a>
          <button
            type="button"
            onClick={() => void copyEmail()}
            className="h-10 px-4 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-sm font-medium text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {copiedEmail ? <Check className="w-4 h-4 text-[#4ADE80]" /> : <Copy className="w-4 h-4" />}
            <span>{copiedEmail ? 'Email copied' : 'Copy email'}</span>
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#161920] border border-white/[0.07] p-5 space-y-2">
          <div className="flex items-center gap-2 text-white font-semibold text-sm">
            <Clock className="w-4 h-4 text-[#EF5338]" />
            <span>Response time</span>
          </div>
          <p className="text-xs text-[#9AA3B5] leading-relaxed">
            Messages sent to <span className="text-[#E8ECF2] font-mono">{SUPPORT_EMAIL}</span> are
            typically answered within 24–48 hours.
          </p>
        </div>

        <div className="rounded-xl bg-[#161920] border border-white/[0.07] p-5 space-y-2">
          <div className="flex items-center gap-2 text-white font-semibold text-sm">
            <MessageSquare className="w-4 h-4 text-[#EF5338]" />
            <span>Official community</span>
          </div>
          <p className="text-xs text-[#9AA3B5] leading-relaxed">
            Join <span className="text-white font-medium">Strike official</span> inside the app
            using invite code <span className="font-mono text-[#E8ECF2]">62JA5T</span> for live
            announcements and community help.
          </p>
        </div>
      </div>

      <div className="rounded-xl bg-[#161920] border border-white/[0.07] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">What to include in your email</h3>
        <ul className="space-y-2 text-xs text-[#9AA3B5] list-disc list-inside leading-relaxed">
          <li>
            Your Strike username (e.g. <span className="font-mono text-[#CBD2DF]">@name#1234</span>)
            or sign-in email.
          </li>
          <li>A short summary of the issue, billing question, or report.</li>
          <li>Any relevant server name or screenshot so we can help faster.</li>
        </ul>
      </div>
    </div>
  );
}

export function PricingSection({
  ctaLabel = 'Sign in to get started',
  onCtaClick,
}: {
  ctaLabel?: string;
  onCtaClick: () => void;
}) {
  return (
    <div className="space-y-8">
      <div className="space-y-2 max-w-2xl">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EF5338]">
          <IndianRupee className="w-3.5 h-3.5" />
          <span>Prices in Indian Rupees (INR)</span>
        </div>
        <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-white">
          Strike Flare Pricing
        </h2>
        <p className="text-sm sm:text-base text-[#9AA3B5] leading-relaxed">
          Core messaging, servers, voice rooms, and friend invites on Strike are free forever.
          Optional <span className="text-white font-medium">Strike Flare</span> plans unlock profile
          styles, larger uploads, and Server Boosts.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        {FLARE_PLAN_TIERS.map((tier) => {
          const isFlagship = tier.id === 'flare';
          return (
            <div
              key={tier.id}
              className={`rounded-2xl p-6 flex flex-col justify-between gap-6 border ${
                isFlagship
                  ? 'bg-[#1A1617] border-[#EF5338]/45'
                  : 'bg-[#161920] border-white/[0.08]'
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-[var(--font-display)] text-lg font-bold text-white">
                      {tier.name}
                    </h3>
                    {tier.id !== 'free' && <FlareBadge plan={tier.id} />}
                  </div>
                  <p className="text-xs text-[#8B93A7]">{tier.tagline}</p>
                </div>

                <div>
                  <div className="font-[var(--font-display)] text-3xl font-bold text-white tabular-nums">
                    {tier.priceInr}
                  </div>
                  <div className="text-xs text-[#8B93A7] mt-0.5">{tier.billingNote}</div>
                </div>

                <ul className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2 text-xs text-[#CBD2DF]">
                      <Check className="w-3.5 h-3.5 text-[#EF5338] shrink-0 mt-0.5" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {tier.id === 'free' ? (
                <button
                  type="button"
                  onClick={onCtaClick}
                  className="w-full h-10 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap bg-white/[0.08] hover:bg-white/[0.14] text-white"
                >
                  {ctaLabel}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className={`w-full h-10 rounded-lg text-sm font-semibold whitespace-nowrap cursor-not-allowed ${
                    isFlagship
                      ? 'bg-[#EF5338]/25 text-[#F4B4A9] border border-[#EF5338]/35'
                      : 'bg-white/[0.06] text-[#9AA3B5] border border-white/[0.08]'
                  }`}
                >
                  Coming soon
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl bg-[#161920] border border-white/[0.08] p-6 space-y-4">
        <h3 className="font-[var(--font-display)] text-lg font-bold text-white">
          Billing, cancellation &amp; refund info
        </h3>
        <div className="grid sm:grid-cols-2 gap-5 text-xs text-[#9AA3B5] leading-relaxed">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">Currency &amp; transparency</div>
            <p>
              All paid plan prices are listed in Indian Rupees (INR / ₹). Paid plans are currently
              available in preview mode with no live charge while payment processing is being
              connected.
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">Instant activation</div>
            <p>
              Once enabled, Flare perks (badges, avatar rings, gradient banners, upload limits, and
              Server Boosts) unlock immediately on your account after confirmation.
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">Cancellations</div>
            <p>
              You can downgrade back to Free at any time. No long-term lock-in contracts apply to
              monthly Flare plans.
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">Billing support &amp; refunds</div>
            <p>
              For any billing question or refund request once live payments open, email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-white underline hover:text-[#EF5338]"
              >
                {SUPPORT_EMAIL}
              </a>{' '}
              within 7 days of charge.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PrivacySection() {
  return (
    <article className="max-w-3xl space-y-6">
      <div className="space-y-2 border-b border-white/[0.08] pb-5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EF5338]">
          <Shield className="w-3.5 h-3.5" />
          <span>Last updated: December 20, 2026</span>
        </div>
        <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-white">
          Privacy Policy
        </h2>
        <p className="text-sm text-[#9AA3B5] leading-relaxed">
          This Privacy Policy explains what information Strike collects when you use the app, how we
          use it, and how you can control or delete your data.
        </p>
      </div>

      <PolicyItem title="1. Information we collect">
        <p>When you sign in and use Strike, we collect only the data needed to run the app:</p>
        <ul className="list-disc list-inside space-y-1.5 mt-2">
          <li>
            <strong className="text-white">Account details:</strong> your email address used for
            one-time verification code (OTP) sign-in.
          </li>
          <li>
            <strong className="text-white">Profile information:</strong> display name, username,
            tag, avatar image, profile banner, bio, pronouns, and custom status.
          </li>
          <li>
            <strong className="text-white">Community content:</strong> servers you create or join,
            channels, messages, reactions, pinned items, friend requests, direct messages, and
            images you choose to upload.
          </li>
        </ul>
      </PolicyItem>

      <PolicyItem title="2. How we use your information">
        <ul className="list-disc list-inside space-y-1.5">
          <li>Verify your identity with 6-digit email OTP codes and maintain your session.</li>
          <li>Deliver real-time server chat, direct messages, presence status, and invites.</li>
          <li>Support server moderation features such as roles, kicks, bans, and audit logs.</li>
          <li>Respond to support emails, abuse reports, and deletion requests.</li>
        </ul>
      </PolicyItem>

      <PolicyItem title="3. Voice chat & media uploads">
        <p>
          Voice channels use peer-to-peer WebRTC connections signaled through Strike. Live voice
          audio is not recorded or stored by Strike. Profile icons, server icons, custom emojis, and
          message image attachments you upload are stored so they can be shown to you and other
          members who have access to that server or conversation.
        </p>
      </PolicyItem>

      <PolicyItem title="4. Data sharing & advertising">
        <p>
          We do not sell your personal information and we do not run third-party advertising
          trackers. Your public profile details (display name, avatar, username, status, and Flare
          badge) are visible to members who share a server or direct message with you. Your email
          address is kept private and is not shown to other members.
        </p>
      </PolicyItem>

      <PolicyItem title="5. Security & sessions">
        <p>
          One-time verification codes are hashed and expire after 5 minutes. Active login tokens are
          kept in memory during your session. While no online service can guarantee absolute
          security, we restrict uploads to validated image formats and enforce server-side access
          checks for channels, direct messages, and admin actions.
        </p>
      </PolicyItem>

      <PolicyItem title="6. Your rights & data deletion">
        <p>
          You can edit your profile details directly inside Strike at any time. To request a copy or
          full deletion of your account and associated data, contact us at{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-white underline hover:text-[#EF5338]"
          >
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </PolicyItem>

      <PolicyItem title="7. Updates to this policy">
        <p>
          We may update this Privacy Policy as Strike grows or when live payment processing is
          added. Any updates will be reflected on this page with a revised date at the top.
        </p>
      </PolicyItem>
    </article>
  );
}

export function TermsSection({ onOpenPricing }: { onOpenPricing?: () => void }) {
  return (
    <article className="max-w-3xl space-y-6">
      <div className="space-y-2 border-b border-white/[0.08] pb-5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EF5338]">
          <FileText className="w-3.5 h-3.5" />
          <span>Last updated: December 20, 2026</span>
        </div>
        <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-white">
          Terms &amp; Conditions
        </h2>
        <p className="text-sm text-[#9AA3B5] leading-relaxed">
          By accessing or using Strike, you agree to follow these Terms &amp; Conditions. If you do
          not agree, please do not use the service.
        </p>
      </div>

      <PolicyItem title="1. Accounts & email verification">
        <p>
          To use Strike you must sign in with a valid email address you control and complete one-time
          code verification. You are responsible for keeping your email account secure and for
          activity performed while signed in to your Strike profile.
        </p>
      </PolicyItem>

      <PolicyItem title="2. Community rules & acceptable use">
        <p>When using Strike servers, direct messages, and voice rooms, you agree not to:</p>
        <ul className="list-disc list-inside space-y-1.5 mt-2">
          <li>Post illegal content, malware, scams, phishing links, or spam.</li>
          <li>Harass, threaten, impersonate, or dox other users.</li>
          <li>Attempt to bypass server permissions, bans, rate limits, or security checks.</li>
          <li>Upload content that infringes someone else&apos;s copyright or privacy rights.</li>
        </ul>
      </PolicyItem>

      <PolicyItem title="3. Servers & moderation">
        <p>
          Server owners and administrators manage roles, channels, invites, kicks, and bans within
          their own communities. Strike may also remove content or suspend accounts that violate
          these Terms or pose a safety risk to the platform.
        </p>
      </PolicyItem>

      <PolicyItem title="4. User content">
        <p>
          You retain ownership of the text messages and images you upload to Strike. By posting
          them, you grant Strike a limited license to store, transmit, and display that content to
          the recipients and servers you share it with so the app can function.
        </p>
      </PolicyItem>

      <PolicyItem title="5. Strike Flare memberships & pricing">
        <p>
          Strike Flare optional membership plans are priced in Indian Rupees (INR / ₹) on our{' '}
          {onOpenPricing ? (
            <button
              type="button"
              onClick={onOpenPricing}
              className="text-white underline hover:text-[#EF5338]"
            >
              Pricing page
            </button>
          ) : (
            <span className="text-white font-medium">Pricing section</span>
          )}{' '}
          (Free: ₹0/month, Flare Basic: ₹199/month, Flare: ₹499/month). Paid plans are currently
          provided in preview mode with no real money charged. When live payment processing is
          enabled, billing terms, renewals, and cancellations will be clearly shown before checkout.
        </p>
      </PolicyItem>

      <PolicyItem title="6. Service availability">
        <p>
          Strike is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
          Features, storage limits, and server settings may be updated, suspended, or discontinued
          to keep the platform reliable and safe.
        </p>
      </PolicyItem>

      <PolicyItem title="7. Contact">
        <p>
          Questions about these Terms &amp; Conditions or abuse reports can be sent to{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-white underline hover:text-[#EF5338]"
          >
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </PolicyItem>
    </article>
  );
}

function PolicyItem({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-[var(--font-display)] text-lg font-bold text-white">{title}</h3>
      <div className="text-sm leading-relaxed text-[#B4BCCB]">{children}</div>
    </section>
  );
}
