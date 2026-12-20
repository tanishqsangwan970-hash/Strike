import { useEffect, useState } from 'react';
import { Award, Crown, Gamepad2, X } from 'lucide-react';
import {
  BANNER_GRADIENTS,
  formatActivityLabel,
  getGameBadgeMeta,
  getNameColorClass,
  PresenceStatus,
  PublicUser,
  Server,
  STATUS_LABELS,
} from '../types';
import { Avatar, FlareBadge } from './Avatar';
import { ProfileEffectOverlay } from './ProfileEffectOverlay';

interface DmProfilePanelProps {
  peer: PublicUser;
  presence: PresenceStatus;
  mutualServers: Server[];
  onViewFullProfile: () => void;
  onCloseMobile?: () => void;
}

function formatElapsed(startedAt: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function DmProfilePanel({
  peer,
  presence,
  mutualServers,
  onViewFullProfile,
  onCloseMobile,
}: DmProfilePanelProps) {
  const [elapsed, setElapsed] = useState(() =>
    peer.activity?.startedAt ? formatElapsed(peer.activity.startedAt) : '',
  );

  useEffect(() => {
    if (!peer.activity?.startedAt) {
      setElapsed('');
      return;
    }
    const update = () => setElapsed(formatElapsed(peer.activity!.startedAt));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [peer.activity?.startedAt]);

  const grad =
    BANNER_GRADIENTS.find((g) => g.id === peer.bannerGradient && g.value !== 'none')?.value || null;
  const memberSince = new Date(peer.createdAt).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const gameCollection = Array.isArray(peer.gameCollection) ? peer.gameCollection : [];

  return (
    <aside className="fixed xl:static inset-y-0 right-0 z-40 w-[min(320px,88vw)] xl:w-[300px] bg-[#161920] border-l border-white/[0.06] flex flex-col overflow-y-auto strike-scroll shrink-0 shadow-2xl xl:shadow-none">
      {/* Banner */}
      <div
        className="h-24 w-full shrink-0 relative overflow-hidden"
        style={
          grad ? { backgroundImage: grad } : { backgroundColor: peer.bannerColor || '#1E222B' }
        }
      >
        <ProfileEffectOverlay effect={peer.profileEffect} />
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close profile panel"
            className="xl:hidden absolute top-2.5 right-2.5 z-10 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="px-4 pb-5 flex flex-col flex-1">
        {/* Avatar */}
        <div className="-mt-10 mb-3 flex items-end justify-between relative z-[2]">
          <Avatar
            src={peer.avatarUrl}
            name={peer.displayName}
            size="xl"
            frame={peer.avatarFrame}
            decoration={peer.avatarDecoration}
            status={presence}
            showStatus
            ringColor="border-[#161920]"
          />
          {peer.activity?.name && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#16A34A]/20 border border-[#16A34A]/40 text-[10px] font-semibold text-[#86EFAC]">
              <Gamepad2 className="w-3 h-3" />
              <span>Playing</span>
            </span>
          )}
        </div>

        {/* Identity */}
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className={`text-lg font-bold leading-tight ${getNameColorClass(peer.nameColor)}`}>
              {peer.displayName}
            </h3>
            <FlareBadge plan={peer.plan} size="xs" />
            {peer.isOwner && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F59E0B]/20 text-[10px] font-semibold text-[#FDE68A]">
                <Crown className="w-3 h-3" />
                Owner
              </span>
            )}
          </div>
          <div className="text-xs text-[#8B93A7] font-mono">
            @{peer.username}#{peer.tag}
            {peer.pronouns && <span className="font-sans text-[#CBD2DF]"> · {peer.pronouns}</span>}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {peer.profileBadge && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-medium text-[#E8ECF2]">
                <Award className="w-3 h-3 text-[#F59E0B]" />
                {peer.profileBadge}
              </span>
            )}
            <span className="text-[11px] text-[#6B7488]">
              {mutualServers.length} Mutual {mutualServers.length === 1 ? 'Server' : 'Servers'}
            </span>
          </div>
        </div>

        {/* Info Card */}
        <div className="mt-4 rounded-xl bg-[#111318] border border-white/[0.06] p-3.5 space-y-3.5">
          {peer.customStatus && (
            <div className="text-xs text-[#CBD2DF] pb-2.5 border-b border-white/[0.06]">
              {peer.customStatus}
            </div>
          )}

          {/* Bio */}
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#8B93A7]">
              About Me
            </div>
            <p
              className={`text-xs leading-relaxed whitespace-pre-wrap ${
                peer.bio ? 'text-[#D8DEE9]' : 'text-[#6B7488] italic'
              }`}
            >
              {peer.bio || 'No bio added yet.'}
            </p>
          </div>

          {/* Member Since */}
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#8B93A7]">
              Member Since
            </div>
            <div className="text-xs text-[#D8DEE9]">{memberSince}</div>
          </div>

          {/* Live Game Activity */}
          {peer.activity?.name && (
            <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#4ADE80]">
                {peer.activity.kind === 'streaming'
                  ? 'Streaming Now'
                  : peer.activity.kind === 'listening'
                    ? 'Listening To'
                    : peer.activity.kind === 'watching'
                      ? 'Watching'
                      : 'Playing a Game'}
              </div>
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#181B23] border border-[#16A34A]/30">
                <div
                  className="w-11 h-11 rounded-lg flex items-center justify-center text-xs font-extrabold text-white shrink-0 shadow"
                  style={{ backgroundColor: getGameBadgeMeta(peer.activity.name).color }}
                >
                  {getGameBadgeMeta(peer.activity.name).short}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{peer.activity.name}</div>
                  {peer.activity.details && (
                    <div className="text-[11px] text-[#CBD2DF] truncate">{peer.activity.details}</div>
                  )}
                  <div className="text-[10px] font-mono text-[#4ADE80] tabular-nums mt-0.5">
                    {elapsed ? `${elapsed} elapsed` : formatActivityLabel(peer.activity)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Status fallback if offline */}
          {!peer.activity?.name && (
            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#6B7488]">
              <span>Status</span>
              <span className="text-[#CBD2DF] font-medium">{STATUS_LABELS[presence]}</span>
            </div>
          )}
        </div>

        {/* Game Collection (matching Discord DM sidebar) */}
        {gameCollection.length > 0 && (
          <div className="mt-3 rounded-xl bg-[#111318] border border-white/[0.06] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#8B93A7]">
                Game Collection
              </span>
              <span className="text-[10px] font-mono text-[#6B7488]">{gameCollection.length}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {gameCollection.map((game) => {
                const meta = getGameBadgeMeta(game);
                return (
                  <div
                    key={game}
                    title={game}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#181B23] border border-white/[0.08]"
                  >
                    <span
                      className="w-5 h-5 rounded text-[9px] font-extrabold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: meta.color }}
                    >
                      {meta.short}
                    </span>
                    <span className="text-[11px] font-medium text-[#E8ECF2] max-w-[96px] truncate">
                      {game}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onViewFullProfile}
          className="mt-4 w-full h-9 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors"
        >
          View Full Profile
        </button>
      </div>
    </aside>
  );
}
