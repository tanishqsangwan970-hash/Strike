import { useEffect, useRef, useState } from 'react';
import { HeadphoneOff, Headphones, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { strikeSocket } from '../lib/ws';
import { Channel, PublicUser, VoiceParticipant } from '../types';

interface VoicePanelProps {
  channel: Channel;
  serverName: string;
  myUserId: string;
  participants: VoiceParticipant[];
  users: Record<string, PublicUser>;
  muted: boolean;
  deafened: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onLeave: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function VoicePanel({
  channel,
  serverName,
  muted,
  deafened,
  onToggleMute,
  onToggleDeafen,
  onLeave,
}: VoicePanelProps) {
  const [micNote, setMicNote] = useState('');
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  useEffect(() => {
    let active = true;

    async function setupMic() {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = stream;
          stream.getAudioTracks().forEach((t) => {
            t.enabled = !muted;
          });
        }
      } catch {
        if (active) {
          setMicNote('Microphone unavailable (listen-only)');
        }
      }
    }

    void setupMic();

    function createPeer(remoteUserId: string): RTCPeerConnection {
      const existing = peersRef.current.get(remoteUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(remoteUserId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          strikeSocket.send({
            type: 'voice:signal',
            toUserId: remoteUserId,
            signal: { candidate: ev.candidate },
          });
        }
      };

      pc.ontrack = (ev) => {
        let el = audioElsRef.current.get(remoteUserId);
        if (!el) {
          el = new Audio();
          el.autoplay = true;
          audioElsRef.current.set(remoteUserId, el);
        }
        el.srcObject = ev.streams[0];
        el.muted = deafened;
        void el.play().catch(() => {});
      };

      return pc;
    }

    const unsubscribe = strikeSocket.subscribe(async (event) => {
      if (event.channelId !== channel.id) return;

      if (event.type === 'voice:peer-joined' && typeof event.userId === 'string') {
        const pc = createPeer(event.userId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        strikeSocket.send({
          type: 'voice:signal',
          toUserId: event.userId,
          signal: { sdp: offer },
        });
      }

      if (event.type === 'voice:peer-left' && typeof event.userId === 'string') {
        const pc = peersRef.current.get(event.userId);
        if (pc) {
          pc.close();
          peersRef.current.delete(event.userId);
        }
        const el = audioElsRef.current.get(event.userId);
        if (el) {
          el.srcObject = null;
          audioElsRef.current.delete(event.userId);
        }
      }

      if (event.type === 'voice:signal' && typeof event.fromUserId === 'string') {
        const signal = event.signal as {
          sdp?: RTCSessionDescriptionInit;
          candidate?: RTCIceCandidateInit;
        };
        const pc = createPeer(event.fromUserId);
        if (signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          if (signal.sdp.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            strikeSocket.send({
              type: 'voice:signal',
              toUserId: event.fromUserId,
              signal: { sdp: answer },
            });
          }
        } else if (signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
      for (const pc of peersRef.current.values()) {
        pc.close();
      }
      peersRef.current.clear();
      for (const el of audioElsRef.current.values()) {
        el.srcObject = null;
      }
      audioElsRef.current.clear();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
  }, [channel.id]);

  useEffect(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !muted && !deafened;
      });
    }
  }, [muted, deafened]);

  useEffect(() => {
    for (const el of audioElsRef.current.values()) {
      el.muted = deafened;
    }
  }, [deafened]);

  return (
    <div className="px-3 py-2.5 border-t border-white/[0.06] bg-[#14171E]">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#16A34A]">
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Voice connected</span>
          </div>
          <div className="text-[11px] text-[#8B93A7] truncate">
            {channel.name} · {serverName}
          </div>
          {micNote && <div className="text-[10px] text-[#D97706] truncate">{micNote}</div>}
        </div>
        <button
          type="button"
          onClick={onLeave}
          title="Disconnect from voice"
          aria-label="Disconnect from voice"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#F87171] hover:bg-[#DC2626]/20 transition-colors shrink-0"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5 mt-2">
        <button
          type="button"
          onClick={onToggleMute}
          className={`h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            muted ? 'bg-[#DC2626]/20 text-[#FCA5A5]' : 'bg-white/[0.06] text-[#CBD2DF] hover:bg-white/[0.1]'
          }`}
        >
          {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          <span>{muted ? 'Unmute' : 'Mute'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleDeafen}
          className={`h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            deafened ? 'bg-[#DC2626]/20 text-[#FCA5A5]' : 'bg-white/[0.06] text-[#CBD2DF] hover:bg-white/[0.1]'
          }`}
        >
          {deafened ? <HeadphoneOff className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
          <span>{deafened ? 'Undeafen' : 'Deafen'}</span>
        </button>
      </div>
    </div>
  );
}
