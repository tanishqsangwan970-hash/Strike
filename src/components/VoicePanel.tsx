import {
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { Channel } from '../types';

interface VoicePanelProps {
  channel: Channel;
  serverName: string;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  mediaError: string;
  viewingStage: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onOpenStage: () => void;
  onLeave: () => void;
}

export function VoicePanel({
  channel,
  serverName,
  muted,
  deafened,
  cameraOn,
  screenSharing,
  mediaError,
  viewingStage,
  onToggleMute,
  onToggleDeafen,
  onToggleCamera,
  onToggleScreenShare,
  onOpenStage,
  onLeave,
}: VoicePanelProps) {
  return (
    <div className="px-3 py-2.5 border-t border-white/[0.06] bg-[#14171E]">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenStage}
          className="min-w-0 text-left flex-1 group"
          title="Open voice & screen share stage"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#16A34A]">
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Voice connected</span>
            {screenSharing && (
              <span className="px-1 py-px rounded bg-[#DC2626] text-[9px] font-bold text-white shrink-0">
                LIVE
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#8B93A7] group-hover:text-white truncate transition-colors">
            {channel.name} · {serverName}
          </div>
          {mediaError && <div className="text-[10px] text-[#D97706] truncate">{mediaError}</div>}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {!viewingStage && (
            <button
              type="button"
              onClick={onOpenStage}
              title="Open stage"
              aria-label="Open voice stage"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onLeave}
            title="Disconnect from voice"
            aria-label="Disconnect from voice"
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#F87171] hover:bg-[#DC2626]/20 transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1 mt-2">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Unmute' : 'Mute'}
          aria-label={muted ? 'Unmute' : 'Mute'}
          className={`h-8 rounded-md flex items-center justify-center transition-colors ${
            muted
              ? 'bg-[#DC2626]/25 text-[#FCA5A5]'
              : 'bg-white/[0.06] text-[#CBD2DF] hover:bg-white/[0.12]'
          }`}
        >
          {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onToggleDeafen}
          title={deafened ? 'Undeafen' : 'Deafen'}
          aria-label={deafened ? 'Undeafen' : 'Deafen'}
          className={`h-8 rounded-md flex items-center justify-center transition-colors ${
            deafened
              ? 'bg-[#DC2626]/25 text-[#FCA5A5]'
              : 'bg-white/[0.06] text-[#CBD2DF] hover:bg-white/[0.12]'
          }`}
        >
          {deafened ? <HeadphoneOff className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraOn ? 'Turn off camera' : 'Turn on camera'}
          aria-label={cameraOn ? 'Turn off camera' : 'Turn on camera'}
          className={`h-8 rounded-md flex items-center justify-center transition-colors ${
            cameraOn
              ? 'bg-[#16A34A]/25 text-[#4ADE80]'
              : 'bg-white/[0.06] text-[#CBD2DF] hover:bg-white/[0.12]'
          }`}
        >
          {cameraOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onToggleScreenShare}
          title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
          aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
          className={`h-8 rounded-md flex items-center justify-center transition-colors ${
            screenSharing
              ? 'bg-[#EF5338]/30 text-[#FCA5A5]'
              : 'bg-white/[0.06] text-[#CBD2DF] hover:bg-white/[0.12]'
          }`}
        >
          {screenSharing ? <MonitorOff className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
