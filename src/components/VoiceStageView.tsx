import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  HeadphoneOff,
  Headphones,
  Menu,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Users,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { Channel, PublicUser, VoiceParticipant } from '../types';
import { VideoTile } from './VideoTile';

export interface RemoteStreamEntry {
  streamId: string;
  userId: string;
  kind: 'camera' | 'screen';
  stream: MediaStream;
}

interface VoiceStageViewProps {
  channel: Channel;
  serverName: string;
  myUser: PublicUser;
  participants: VoiceParticipant[];
  users: Record<string, PublicUser>;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteStreams: RemoteStreamEntry[];
  mediaError: string;
  onClearMediaError: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onLeave: () => void;
  onBackToChat: () => void;
  onToggleMobileNav: () => void;
}

interface StageTile {
  key: string;
  user: PublicUser;
  kind: 'avatar' | 'camera' | 'screen';
  stream: MediaStream | null;
  isLocal: boolean;
  muted: boolean;
  deafened: boolean;
}

export function VoiceStageView({
  channel,
  serverName,
  myUser,
  participants,
  users,
  muted,
  deafened,
  cameraOn,
  screenSharing,
  localCameraStream,
  localScreenStream,
  remoteStreams,
  mediaError,
  onClearMediaError,
  onToggleMute,
  onToggleDeafen,
  onToggleCamera,
  onToggleScreenShare,
  onLeave,
  onBackToChat,
  onToggleMobileNav,
}: VoiceStageViewProps) {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const tiles = useMemo<StageTile[]>(() => {
    const list: StageTile[] = [];

    // Screen share tiles first so they naturally draw attention
    if (localScreenStream && screenSharing) {
      list.push({
        key: `local-screen`,
        user: myUser,
        kind: 'screen',
        stream: localScreenStream,
        isLocal: true,
        muted: false,
        deafened: false,
      });
    }
    for (const entry of remoteStreams) {
      if (entry.kind !== 'screen') continue;
      const u = users[entry.userId];
      if (!u) continue;
      list.push({
        key: `screen:${entry.userId}:${entry.streamId}`,
        user: u,
        kind: 'screen',
        stream: entry.stream,
        isLocal: false,
        muted: false,
        deafened,
      });
    }

    // Build participant tiles (self + remote members)
    const seen = new Set<string>();
    const participantMap = new Map(participants.map((p) => [p.userId, p]));

    // Local self tile
    seen.add(myUser.id);
    list.push({
      key: `user:${myUser.id}`,
      user: myUser,
      kind: cameraOn && localCameraStream ? 'camera' : 'avatar',
      stream: cameraOn ? localCameraStream : null,
      isLocal: true,
      muted: muted || deafened,
      deafened,
    });

    for (const p of participants) {
      if (seen.has(p.userId)) continue;
      seen.add(p.userId);
      const u = users[p.userId];
      if (!u) continue;
      const remoteCam = remoteStreams.find((s) => s.userId === p.userId && s.kind === 'camera');
      const state = participantMap.get(p.userId);
      list.push({
        key: `user:${p.userId}`,
        user: u,
        kind: remoteCam ? 'camera' : 'avatar',
        stream: remoteCam?.stream || null,
        isLocal: false,
        muted: Boolean(state?.muted),
        deafened: Boolean(state?.deafened),
      });
    }

    return list;
  }, [
    myUser,
    participants,
    users,
    muted,
    deafened,
    cameraOn,
    screenSharing,
    localCameraStream,
    localScreenStream,
    remoteStreams,
  ]);

  // Auto-spotlight the first screen share if none is manually focused
  useEffect(() => {
    const firstScreen = tiles.find((t) => t.kind === 'screen');
    if (focusedKey && !tiles.some((t) => t.key === focusedKey)) {
      setFocusedKey(firstScreen?.key || null);
    } else if (!focusedKey && firstScreen) {
      setFocusedKey(firstScreen.key);
    }
  }, [tiles, focusedKey]);

  const focusedTile = focusedKey ? tiles.find((t) => t.key === focusedKey) : null;
  const sideTiles = focusedTile ? tiles.filter((t) => t.key !== focusedTile.key) : tiles;

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#0D0F14]">
      {/* Header */}
      <header className="h-12 px-4 border-b border-white/[0.06] bg-[#161920] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label="Open navigation"
            className="md:hidden w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06] shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Volume2 className="w-4 h-4 text-[#16A34A] shrink-0" />
          <h2 className="text-sm font-semibold text-white truncate">{channel.name}</h2>
          <span className="hidden sm:inline text-white/20">·</span>
          <span className="hidden sm:inline text-xs text-[#8B93A7] truncate">{serverName}</span>
          {tiles.some((t) => t.kind === 'screen') && (
            <span className="px-1.5 py-0.5 rounded bg-[#DC2626] text-[10px] font-bold tracking-wide text-white shrink-0">
              LIVE
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:inline-flex items-center gap-1 text-xs text-[#8B93A7] tabular-nums mr-1">
            <Users className="w-3.5 h-3.5" />
            <span>{Math.max(1, participants.length)}</span>
          </div>
          <button
            type="button"
            onClick={onBackToChat}
            className="h-8 px-3 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#E8ECF2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Chat</span>
          </button>
        </div>
      </header>

      {/* Media error notice */}
      {mediaError && (
        <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5] flex items-center justify-between gap-3">
          <span>{mediaError}</span>
          <button
            type="button"
            onClick={onClearMediaError}
            className="text-[11px] font-semibold text-white hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Stage Area */}
      <div className="flex-1 overflow-y-auto strike-scroll p-4 flex flex-col gap-3 min-h-0">
        {focusedTile ? (
          <>
            <div className="flex-1 min-h-[300px] max-h-[68vh] w-full">
              <VideoTile
                user={focusedTile.user}
                stream={focusedTile.stream}
                kind={focusedTile.kind}
                isLocal={focusedTile.isLocal}
                muted={focusedTile.muted}
                deafened={focusedTile.deafened}
                audioMuted={focusedTile.isLocal}
                focused
                onToggleFocus={() => setFocusedKey(null)}
              />
            </div>
            {sideTiles.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 shrink-0">
                {sideTiles.map((tile) => (
                  <button
                    key={tile.key}
                    type="button"
                    onClick={() =>
                      tile.kind !== 'avatar' ? setFocusedKey(tile.key) : undefined
                    }
                    className={`text-left rounded-xl focus:outline-none ${
                      tile.kind !== 'avatar' ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <VideoTile
                      user={tile.user}
                      stream={tile.stream}
                      kind={tile.kind}
                      isLocal={tile.isLocal}
                      muted={tile.muted}
                      deafened={tile.deafened}
                      audioMuted={tile.isLocal}
                      compact
                    />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div
            className={`grid gap-3 my-auto w-full max-w-5xl mx-auto ${
              tiles.length <= 1
                ? 'grid-cols-1 max-w-lg'
                : tiles.length === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {tiles.map((tile) => (
              <VideoTile
                key={tile.key}
                user={tile.user}
                stream={tile.stream}
                kind={tile.kind}
                isLocal={tile.isLocal}
                muted={tile.muted}
                deafened={tile.deafened}
                audioMuted={tile.isLocal}
                onToggleFocus={
                  tile.kind !== 'avatar' ? () => setFocusedKey(tile.key) : undefined
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* Bottom Controls Dock */}
      <div className="px-4 py-3.5 border-t border-white/[0.06] bg-[#14171E] flex flex-wrap items-center justify-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Unmute microphone' : 'Mute microphone'}
          className={`h-11 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            muted
              ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
              : 'bg-white/[0.09] text-white hover:bg-white/[0.15]'
          }`}
        >
          {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          <span className="hidden sm:inline">{muted ? 'Unmute' : 'Mute'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleDeafen}
          title={deafened ? 'Undeafen audio' : 'Deafen audio'}
          className={`h-11 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            deafened
              ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
              : 'bg-white/[0.09] text-white hover:bg-white/[0.15]'
          }`}
        >
          {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
          <span className="hidden sm:inline">{deafened ? 'Undeafen' : 'Deafen'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraOn ? 'Turn off camera' : 'Turn on camera'}
          className={`h-11 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            cameraOn
              ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
              : 'bg-white/[0.09] text-white hover:bg-white/[0.15]'
          }`}
        >
          {cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          <span className="hidden sm:inline">{cameraOn ? 'Camera on' : 'Camera'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleScreenShare}
          title={screenSharing ? 'Stop sharing screen' : 'Share your screen'}
          className={`h-11 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            screenSharing
              ? 'bg-[#EF5338] text-white hover:bg-[#DC482E]'
              : 'bg-white/[0.09] text-white hover:bg-white/[0.15]'
          }`}
        >
          {screenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
          <span>{screenSharing ? 'Stop sharing' : 'Share screen'}</span>
        </button>

        <button
          type="button"
          onClick={onLeave}
          title="Leave voice channel"
          className="h-11 px-5 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Leave</span>
        </button>
      </div>
    </div>
  );
}
