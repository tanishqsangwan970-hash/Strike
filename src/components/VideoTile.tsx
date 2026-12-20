import { useEffect, useRef } from 'react';
import { HeadphoneOff, Maximize2, MicOff, Minimize2, Monitor, Video } from 'lucide-react';
import { attachStreamToVideo } from '../lib/webrtc';
import { PublicUser } from '../types';
import { Avatar } from './Avatar';

interface VideoTileProps {
  user: PublicUser;
  stream?: MediaStream | null;
  kind: 'avatar' | 'camera' | 'screen';
  isLocal?: boolean;
  muted?: boolean;
  deafened?: boolean;
  audioMuted?: boolean;
  compact?: boolean;
  focused?: boolean;
  onToggleFocus?: () => void;
}

export function VideoTile({
  user,
  stream,
  kind,
  isLocal = false,
  muted = false,
  deafened = false,
  audioMuted = false,
  compact = false,
  focused = false,
  onToggleFocus,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideo = Boolean(stream && kind !== 'avatar' && stream.getVideoTracks().length > 0);

  useEffect(() => {
    if (hasVideo && stream) {
      attachStreamToVideo(videoRef.current, stream);
    } else if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [hasVideo, stream]);

  return (
    <div
      className={`group relative rounded-xl overflow-hidden bg-[#14171E] border transition-colors flex items-center justify-center ${
        kind === 'screen'
          ? 'border-[#EF5338]/50'
          : 'border-white/[0.07] hover:border-white/[0.18]'
      } ${compact ? 'aspect-video min-h-[112px]' : focused ? 'w-full h-full min-h-[260px]' : 'aspect-video min-h-[180px]'}`}
    >
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal || audioMuted || deafened}
          className={`w-full h-full ${kind === 'screen' ? 'object-contain bg-black' : 'object-cover'} ${
            isLocal && kind === 'camera' ? '-scale-x-100' : ''
          }`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2.5 p-4 text-center">
          <div className="relative">
            <Avatar
              src={user.avatarUrl}
              name={user.displayName}
              size={compact ? 'md' : 'xl'}
              frame={user.avatarFrame}
              ringColor="border-[#14171E]"
            />
          </div>
          <div className="min-w-0 max-w-full">
            <div className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-white truncate`}>
              {user.displayName}
              {isLocal && <span className="ml-1 text-[11px] font-normal text-[#8B93A7]">(You)</span>}
            </div>
            {!compact && (
              <div className="text-[11px] font-mono text-[#6B7488] truncate">
                @{user.username}#{user.tag}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top-left LIVE badge for screen shares */}
      {kind === 'screen' && (
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#DC2626] text-[10px] font-bold tracking-wide text-white shadow">
          <Monitor className="w-3 h-3" />
          <span>LIVE</span>
        </div>
      )}

      {/* Focus / Maximize toggle */}
      {onToggleFocus && hasVideo && (
        <button
          type="button"
          onClick={onToggleFocus}
          title={focused ? 'Exit spotlight' : 'Spotlight stream'}
          aria-label={focused ? 'Exit spotlight' : 'Spotlight stream'}
          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg bg-black/60 hover:bg-black/85 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
        >
          {focused ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      )}

      {/* Bottom nameplate overlay */}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/65 backdrop-blur-sm text-[11px] font-medium text-white max-w-[80%] min-w-0">
          {kind === 'screen' ? (
            <Monitor className="w-3 h-3 text-[#EF5338] shrink-0" />
          ) : kind === 'camera' ? (
            <Video className="w-3 h-3 text-[#4ADE80] shrink-0" />
          ) : null}
          <span className="truncate">
            {kind === 'screen'
              ? `${user.displayName}'s screen`
              : `${user.displayName}${isLocal ? ' (You)' : ''}`}
          </span>
        </div>

        {(muted || deafened) && kind !== 'screen' && (
          <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-black/65 backdrop-blur-sm text-[#FCA5A5] shrink-0">
            {muted && <MicOff className="w-3 h-3" />}
            {deafened && <HeadphoneOff className="w-3 h-3" />}
          </div>
        )}
      </div>
    </div>
  );
}
