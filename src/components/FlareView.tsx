import { useState } from 'react';
import { Check, Flame, Lock, Rocket, Upload, UserCheck } from 'lucide-react';
import { api } from '../lib/api';
import {
  AuthUser,
  AVATAR_FRAMES,
  BANNER_GRADIENTS,
  FLARE_PLAN_TIERS,
  FlarePlan,
  getNameColorClass,
  getServerBoostLevel,
  hasPlanAccess,
  NAME_COLORS,
  PLAN_LABELS,
  PolicyPageId,
  PublicUser,
  Server,
} from '../types';
import { Avatar, FlareBadge, StrikeMark } from './Avatar';

interface FlareViewProps {
  me: AuthUser;
  servers: Server[];
  onUserUpdated: (me: AuthUser, user: PublicUser) => void;
  onServerUpdated: (server: Server) => void;
  onOpenPolicy?: (page: PolicyPageId) => void;
}

export function FlareView({ me, servers, onUserUpdated, onServerUpdated, onOpenPolicy }: FlareViewProps) {
  const [busyPlan, setBusyPlan] = useState<FlarePlan | null>(null);
  const [busyBoostId, setBusyBoostId] = useState<string | null>(null);
  const [savingStyle, setSavingStyle] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  async function selectPlan(plan: FlarePlan) {
    setError('');
    setFeedback('');
    setBusyPlan(plan);
    try {
      const res = await api.setFlarePlan(plan);
      onUserUpdated(res.me, res.user);
      setFeedback(`Switched to ${PLAN_LABELS[plan]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update plan.');
    } finally {
      setBusyPlan(null);
    }
  }

  async function applyStyle(patch: {
    avatarFrame?: string;
    nameColor?: string;
    bannerGradient?: string;
  }) {
    setError('');
    setFeedback('');
    setSavingStyle(true);
    try {
      const res = await api.updateProfile(patch);
      onUserUpdated(res.me, res.user);
      setFeedback('Profile style saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save style.');
    } finally {
      setSavingStyle(false);
    }
  }

  async function toggleBoost(serverId: string) {
    setError('');
    setFeedback('');
    setBusyBoostId(serverId);
    try {
      const res = await api.toggleServerBoost(serverId);
      onServerUpdated(res.server);
      onUserUpdated(res.me, res.user);
      const isNowBoosted = res.server.boostedBy.includes(me.id);
      setFeedback(
        isNowBoosted
          ? `Boosted ${res.server.name}.`
          : `Removed boost from ${res.server.name}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update boost.');
    } finally {
      setBusyBoostId(null);
    }
  }

  const bannerStyle =
    me.bannerGradient && me.bannerGradient !== 'none'
      ? { backgroundImage: me.bannerGradient }
      : { backgroundColor: me.bannerColor };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#1C2029]">
      {/* Header */}
      <header className="h-12 px-5 border-b border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 text-white font-semibold text-sm">
          <Flame className="w-4 h-4 text-[#FF7A2F]" fill="currentColor" />
          <span>Flare</span>
        </div>
        <div className="text-xs text-[#8B93A7] whitespace-nowrap">
          Current plan: <span className="text-white font-semibold">{PLAN_LABELS[me.plan]}</span>
          {me.plan === 'flare' && (
            <>
              <span className="mx-2 text-white/20">·</span>
              <span className="tabular-nums text-[#FF9B5C]">
                {me.availableBoosts} boost{me.availableBoosts === 1 ? '' : 's'} left
              </span>
            </>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto strike-scroll p-6 lg:p-8">
        <div className="max-w-5xl mx-auto space-y-10">
          {/* Hero */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#161920] p-6 lg:p-8 grid lg:grid-cols-[1.3fr_0.9fr] gap-8 items-center">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <StrikeMark className="w-10 h-10" />
                <span className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-white">
                  Strike Flare
                </span>
              </div>
              <h1 className="font-[var(--font-display)] text-[clamp(1.9rem,3vw,2.6rem)] leading-[1.08] font-bold tracking-tight text-white [text-wrap:balance]">
                Stand out in every server and voice room.
              </h1>
              <p className="text-sm leading-relaxed text-[#9AA3B5] max-w-lg">
                Unlock avatar rings, gradient profile banners, custom display name colors, bigger
                uploads, extended chat reactions, and Server Boosts. Switch plans anytime below to
                preview every perk instantly on your account.
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-[#CBD2DF]">
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#FF7A2F]" />
                  <span>Custom profile styles</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#FF7A2F]" />
                  <span>Up to 10 MB uploads</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Rocket className="w-3.5 h-3.5 text-[#FF7A2F]" />
                  <span>2 Server Boosts</span>
                </span>
              </div>
            </div>

            {/* Live profile preview */}
            <div className="rounded-xl overflow-hidden bg-[#1C2029] border border-white/[0.08]">
              <div className="h-20 w-full" style={bannerStyle} />
              <div className="px-5 pb-5">
                <div className="-mt-9 mb-3 inline-block rounded-full p-1 bg-[#1C2029]">
                  <Avatar
                    src={me.avatarUrl}
                    name={me.displayName}
                    size="lg"
                    frame={me.avatarFrame}
                    status={me.status}
                    showStatus
                    ringColor="border-[#1C2029]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`font-[var(--font-display)] text-lg font-bold truncate ${getNameColorClass(me.nameColor)}`}>
                    {me.displayName}
                  </span>
                  <FlareBadge plan={me.plan} />
                </div>
                <div className="text-xs font-mono text-[#8B93A7]">
                  @{me.username}#{me.tag}
                  {me.pronouns ? ` · ${me.pronouns}` : ''}
                </div>
                <div className="mt-3 pt-3 border-t border-white/[0.06] text-xs text-[#CBD2DF]">
                  {me.bio || 'Preview how your Flare profile looks to friends across Strike.'}
                </div>
              </div>
            </div>
          </div>

          {(feedback || error) && (
            <div
              role={error ? 'alert' : 'status'}
              className={`rounded-lg px-4 py-2.5 text-sm border ${
                error
                  ? 'bg-[#DC2626]/10 border-[#DC2626]/30 text-[#FCA5A5]'
                  : 'bg-[#16A34A]/10 border-[#16A34A]/30 text-[#86EFAC]'
              }`}
            >
              {error || feedback}
            </div>
          )}

          {/* Plan comparison */}
          <section className="space-y-4">
            <div>
              <h2 className="font-[var(--font-display)] text-xl font-bold text-white">Choose a plan</h2>
              <p className="text-xs text-[#8B93A7] mt-0.5">
                Instant preview activation — no payment required in this workspace.
              </p>
            </div>
            <div className="grid md:grid-cols-3 gap-4">
              {FLARE_PLAN_TIERS.map((tier) => {
                const isCurrent = me.plan === tier.id;
                const isFlagship = tier.id === 'flare';
                return (
                  <div
                    key={tier.id}
                    className={`rounded-2xl p-6 flex flex-col justify-between gap-6 border ${
                      isFlagship
                        ? 'bg-[#1A1617] border-[#EF5338]/45'
                        : 'bg-[#161920] border-white/[0.07]'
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
                        <div className="font-[var(--font-display)] text-2xl font-bold text-white tabular-nums">
                          {tier.priceInr} <span className="text-sm font-medium text-[#8B93A7]">/ mo</span>
                        </div>
                        <div className="text-[11px] text-[#6B7488] mt-0.5">{tier.billingNote}</div>
                      </div>

                      <ul className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                        {tier.perks.map((perk) => (
                          <li key={perk} className="flex items-start gap-2 text-xs text-[#CBD2DF]">
                            <Check className="w-3.5 h-3.5 text-[#EF5338] shrink-0 mt-0.5" />
                            <span>{perk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled={isCurrent || busyPlan !== null}
                      onClick={() => void selectPlan(tier.id)}
                      className={`w-full h-10 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                        isCurrent
                          ? 'bg-white/[0.08] text-[#8B93A7] cursor-default'
                          : isFlagship
                            ? 'bg-[#EF5338] hover:bg-[#DC482E] text-white'
                            : 'bg-white/[0.09] hover:bg-white/[0.15] text-white'
                      }`}
                    >
                      {isCurrent
                        ? 'Current plan'
                        : busyPlan === tier.id
                          ? 'Updating…'
                          : `Activate ${tier.name}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quick Style Customizer */}
          <section className="space-y-5 pt-2 border-t border-white/[0.06]">
            <h2 className="font-[var(--font-display)] text-xl font-bold text-white">
              Customize your Flare look
            </h2>

            <div className="grid lg:grid-cols-3 gap-6">
              {/* Avatar rings */}
              <div className="space-y-2.5">
                <div className="text-sm font-medium text-[#CBD2DF]">Avatar ring</div>
                <div className="grid grid-cols-2 gap-2">
                  {AVATAR_FRAMES.map((frame) => {
                    const unlocked = hasPlanAccess(me.plan, frame.minPlan);
                    const selected = me.avatarFrame === frame.id;
                    return (
                      <button
                        key={frame.id}
                        type="button"
                        disabled={!unlocked || savingStyle}
                        onClick={() => void applyStyle({ avatarFrame: frame.id })}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                          selected
                            ? 'border-[#EF5338] bg-[#EF5338]/10 text-white'
                            : unlocked
                              ? 'border-white/[0.08] bg-[#161920] text-[#CBD2DF] hover:border-white/20'
                              : 'border-white/[0.05] bg-[#14171D] text-[#5B6478] cursor-not-allowed'
                        }`}
                      >
                        <span className="truncate">{frame.label}</span>
                        {!unlocked && <Lock className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Display name colors */}
              <div className="space-y-2.5">
                <div className="text-sm font-medium text-[#CBD2DF]">Display name color</div>
                <div className="grid grid-cols-2 gap-2">
                  {NAME_COLORS.map((color) => {
                    const unlocked = hasPlanAccess(me.plan, color.minPlan);
                    const selected = me.nameColor === color.id;
                    return (
                      <button
                        key={color.id}
                        type="button"
                        disabled={!unlocked || savingStyle}
                        onClick={() => void applyStyle({ nameColor: color.id })}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                          selected
                            ? 'border-[#EF5338] bg-[#EF5338]/10 text-white'
                            : unlocked
                              ? 'border-white/[0.08] bg-[#161920] text-[#CBD2DF] hover:border-white/20'
                              : 'border-white/[0.05] bg-[#14171D] text-[#5B6478] cursor-not-allowed'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: color.swatch }}
                          />
                          <span className="truncate">{color.label}</span>
                        </span>
                        {!unlocked && <Lock className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gradient banners */}
              <div className="space-y-2.5">
                <div className="text-sm font-medium text-[#CBD2DF]">Profile banner</div>
                <div className="grid grid-cols-2 gap-2">
                  {BANNER_GRADIENTS.map((grad) => {
                    const unlocked = hasPlanAccess(me.plan, grad.minPlan);
                    const selected = me.bannerGradient === grad.value;
                    return (
                      <button
                        key={grad.id}
                        type="button"
                        disabled={!unlocked || savingStyle}
                        onClick={() => void applyStyle({ bannerGradient: grad.value })}
                        className={`h-9 px-2.5 rounded-lg border text-[11px] font-medium flex items-center justify-between gap-1.5 transition-colors ${
                          selected
                            ? 'border-[#EF5338] ring-1 ring-[#EF5338] text-white'
                            : unlocked
                              ? 'border-white/[0.08] text-white hover:border-white/25'
                              : 'border-white/[0.05] text-[#6B7488] opacity-60 cursor-not-allowed'
                        }`}
                        style={
                          grad.value === 'none'
                            ? { backgroundColor: me.bannerColor }
                            : { backgroundImage: grad.value }
                        }
                      >
                        <span className="truncate drop-shadow-sm">{grad.label}</span>
                        {!unlocked && <Lock className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Server Boost Manager */}
          <section className="space-y-4 pt-2 border-t border-white/[0.06]">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="font-[var(--font-display)] text-xl font-bold text-white">
                  Server Boosts
                </h2>
                <p className="text-xs text-[#8B93A7] mt-0.5">
                  {me.plan === 'flare'
                    ? `You have ${me.availableBoosts} of 2 Flare Boosts available to assign.`
                    : 'Activate Flare to receive 2 Server Boosts for your communities.'}
                </p>
              </div>
            </div>

            <div className="divide-y divide-white/[0.06] rounded-xl bg-[#161920] border border-white/[0.07]">
              {servers.map((srv) => {
                const boostedByMe = (srv.boostedBy || []).includes(me.id);
                const level = getServerBoostLevel(srv.boosts || 0);
                return (
                  <div key={srv.id} className="px-4 py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center text-xs font-bold text-white shrink-0"
                        style={srv.iconUrl ? undefined : { backgroundColor: srv.accentColor }}
                      >
                        {srv.iconUrl ? (
                          <img
                            src={srv.iconUrl}
                            alt={srv.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          srv.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{srv.name}</div>
                        <div className="text-xs text-[#8B93A7] tabular-nums">
                          {srv.boosts || 0} boost{(srv.boosts || 0) === 1 ? '' : 's'}
                          {level.level > 0 ? ` · ${level.label}` : ''}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={
                        busyBoostId === srv.id ||
                        (!boostedByMe && (me.plan !== 'flare' || me.availableBoosts <= 0))
                      }
                      onClick={() => void toggleBoost(srv.id)}
                      className={`h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        boostedByMe
                          ? 'bg-white/[0.08] hover:bg-[#DC2626]/20 text-[#FCA5A5]'
                          : me.plan === 'flare' && me.availableBoosts > 0
                            ? 'bg-[#EF5338] hover:bg-[#DC482E] text-white'
                            : 'bg-white/[0.05] text-[#6B7488] cursor-not-allowed'
                      }`}
                    >
                      <Rocket className="w-3.5 h-3.5" />
                      <span>
                        {busyBoostId === srv.id
                          ? 'Saving…'
                          : boostedByMe
                            ? 'Remove boost'
                            : 'Boost server'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {onOpenPolicy && (
            <footer className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B7488]">
              <span>All Flare plan prices are shown in Indian Rupees (INR ₹).</span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <button
                  type="button"
                  onClick={() => onOpenPolicy('pricing')}
                  className="hover:text-white transition-colors"
                >
                  Pricing
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('contact')}
                  className="hover:text-white transition-colors"
                >
                  Contact Us
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('privacy')}
                  className="hover:text-white transition-colors"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('terms')}
                  className="hover:text-white transition-colors"
                >
                  Terms &amp; Conditions
                </button>
              </div>
            </footer>
          )}
        </div>
      </div>
    </div>
  );
}
