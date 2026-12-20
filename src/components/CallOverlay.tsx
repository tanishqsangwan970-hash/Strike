import { useCallback, useEffect, useRef, useState } from 'react';
import {
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import { strikeSocket } from '../lib/ws';
import {
  formatCallDuration,
  getCameraStream,
  getMicStream,
  getScreenShareStream,
  playCallTone,
  RTC_CONFIG,
  stopStreamTracks,
  StreamMeta,
  WebRtcSignalPayload,
} from '../lib/webrtc';
import { DmCallInfo, PublicUser } from '../types';
import { Avatar } from './Avatar';
import { VideoTile } from './VideoTile';

interface CallOverlayProps {
  call: DmCallInfo;
  myUser: PublicUser;
  peerUser: PublicUser;
  minimized: boolean;
  onToggleMinimize: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  callSoundsEnabled?: boolean;
}

export function CallOverlay({
  call,
  myUser,
  peerUser,
  minimized,
  onToggleMinimize,
  onAccept,
  onDecline,
  onEnd,
  callSoundsEnabled = true,
}: CallOverlayProps) {
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [peerMedia, setPeerMedia] = useState({
    muted: false,
    deafened: false,
    cameraOn: false,
    screenSharing: false,
  });
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteCameraStream, setRemoteCameraStream] = useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState('');
  const [elapsed, setElapsed] = useState('00:00');
  const [connState, setConnState] = useState<string>('connecting');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camSendersRef = useRef<RTCRtpSender[]>([]);
  const screenSendersRef = useRef<RTCRtpSender[]>([]);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteStreamKindsRef = useRef<Map<string, 'camera' | 'screen'>>(new Map());
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const isPolite = myUser.id < peerUser.id;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;

  const sendMediaState = useCallback(
    (next: { muted: boolean; deafened: boolean; cameraOn: boolean; screenSharing: boolean }) => {
      strikeSocket.send({
        type: 'call:media-state',
        callId: call.callId,
        ...next,
      });
    },
    [call.callId],
  );

  // Ringing / dial tone loop while ringing
  useEffect(() => {
    if (call.status !== 'ringing' || !callSoundsEnabled) return;
    playCallTone(call.direction === 'incoming' ? 'ring' : 'dial');
    const timer = window.setInterval(() => {
      playCallTone(call.direction === 'incoming' ? 'ring' : 'dial');
    }, call.direction === 'incoming' ? 2400 : 3200);
    return () => window.clearInterval(timer);
  }, [call.status, call.direction, callSoundsEnabled]);

  // Call duration timer
  useEffect(() => {
    if (call.status !== 'active' || !call.startedAt) return;
    if (callSoundsEnabled) playCallTone('connect');
    const started = call.startedAt;
    setElapsed(formatCallDuration(started));
    const timer = window.setInterval(() => {
      setElapsed(formatCallDuration(started));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [call.status, call.startedAt, callSoundsEnabled]);

  // Helper to send SDP offer cleanly
  const negotiate = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc) return;
    try {
      makingOfferRef.current = true;
      await pc.setLocalDescription();
      const directory: StreamMeta[] = [];
      if (camStreamRef.current) {
        directory.push({ streamId: camStreamRef.current.id, kind: 'camera' });
      }
      if (screenStreamRef.current) {
        directory.push({ streamId: screenStreamRef.current.id, kind: 'screen' });
      }
      if (pc.localDescription) {
        strikeSocket.send({
          type: 'call:signal',
          callId: call.callId,
          signal: {
            sdp: pc.localDescription,
            streamDirectory: directory,
          } satisfies WebRtcSignalPayload,
        });
      }
    } catch {
      // ignore transient negotiation errors
    } finally {
      makingOfferRef.current = false;
    }
  }, [call.callId]);

  // Active WebRTC session lifecycle
  useEffect(() => {
    if (call.status !== 'active') return;
    let cancelled = false;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    const audioEl = new Audio();
    audioEl.autoplay = true;
    remoteAudioRef.current = audioEl;

    pc.onconnectionstatechange = () => {
      if (!cancelled) setConnState(pc.connectionState);
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        strikeSocket.send({
          type: 'call:signal',
          callId: call.callId,
          signal: { candidate: ev.candidate } satisfies WebRtcSignalPayload,
        });
      }
    };

    pc.onnegotiationneeded = () => {
      void negotiate();
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0];
      if (!stream) return;
      const trackKind = ev.track.kind;
      const streamKind = remoteStreamKindsRef.current.get(stream.id);

      if (trackKind === 'audio' && streamKind !== 'screen') {
        audioEl.srcObject = stream;
        audioEl.muted = deafenedRef.current;
        void audioEl.play().catch(() => {});
        return;
      }

      if (streamKind === 'screen') {
        setRemoteScreenStream(stream);
      } else if (streamKind === 'camera') {
        setRemoteCameraStream(stream);
      } else if (trackKind === 'video') {
        // Fallback if track arrives slightly before directory metadata
        setRemoteCameraStream((prev) => prev || stream);
      }

      ev.track.onended = () => {
        const k = remoteStreamKindsRef.current.get(stream.id);
        if (k === 'screen') {
          setRemoteScreenStream((cur) => (cur?.id === stream.id ? null : cur));
        } else if (k === 'camera') {
          setRemoteCameraStream((cur) => (cur?.id === stream.id ? null : cur));
        }
      };
    };

    const unsubscribe = strikeSocket.subscribe(async (event) => {
      if (event.callId !== call.callId) return;

      if (event.type === 'call:peer-media' && event.userId === peerUser.id) {
        setPeerMedia({
          muted: Boolean(event.muted),
          deafened: Boolean(event.deafened),
          cameraOn: Boolean(event.cameraOn),
          screenSharing: Boolean(event.screenSharing),
        });
        if (!event.cameraOn) setRemoteCameraStream(null);
        if (!event.screenSharing) setRemoteScreenStream(null);
        return;
      }

      if (event.type === 'call:signal' && event.fromUserId === peerUser.id) {
        const signal = (event.signal || {}) as WebRtcSignalPayload;

        if (signal.streamMeta) {
          remoteStreamKindsRef.current.set(signal.streamMeta.streamId, signal.streamMeta.kind);
        }
        if (signal.streamDirectory) {
          for (const meta of signal.streamDirectory) {
            remoteStreamKindsRef.current.set(meta.streamId, meta.kind);
          }
        }
        if (signal.removeStream) {
          const { streamId, kind } = signal.removeStream;
          remoteStreamKindsRef.current.delete(streamId);
          if (kind === 'screen') {
            setRemoteScreenStream((cur) => (cur?.id === streamId ? null : cur));
          } else {
            setRemoteCameraStream((cur) => (cur?.id === streamId ? null : cur));
          }
          return;
        }

        try {
          if (signal.sdp) {
            const desc = signal.sdp;
            const offerCollision =
              desc.type === 'offer' && (makingOfferRef.current || pc.signalingState !== 'stable');
            ignoreOfferRef.current = !isPolite && offerCollision;
            if (ignoreOfferRef.current) return;

            await pc.setRemoteDescription(new RTCSessionDescription(desc));
            if (desc.type === 'offer') {
              await pc.setLocalDescription();
              const directory: StreamMeta[] = [];
              if (camStreamRef.current) {
                directory.push({ streamId: camStreamRef.current.id, kind: 'camera' });
              }
              if (screenStreamRef.current) {
                directory.push({ streamId: screenStreamRef.current.id, kind: 'screen' });
              }
              if (pc.localDescription) {
                strikeSocket.send({
                  type: 'call:signal',
                  callId: call.callId,
                  signal: {
                    sdp: pc.localDescription,
                    streamDirectory: directory,
                  } satisfies WebRtcSignalPayload,
                });
              }
            }
          } else if (signal.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch((err) => {
              if (!ignoreOfferRef.current) {
                console.warn('ICE add error:', err);
              }
            });
          }
        } catch {
          // ignore race conditions during teardown
        }
      }
    });

    async function bootstrapMedia() {
      try {
        const mic = await getMicStream();
        if (cancelled) {
          stopStreamTracks(mic);
          return;
        }
        micStreamRef.current = mic;
        for (const track of mic.getAudioTracks()) {
          pc.addTrack(track, mic);
        }
      } catch {
        if (!cancelled) {
          setMediaError('Microphone unavailable — you can still listen and watch streams.');
        }
      }

      if (call.video && !cancelled) {
        try {
          const cam = await getCameraStream();
          if (cancelled) {
            stopStreamTracks(cam);
            return;
          }
          camStreamRef.current = cam;
          setLocalCameraStream(cam);
          setCameraOn(true);
          strikeSocket.send({
            type: 'call:signal',
            callId: call.callId,
            signal: { streamMeta: { streamId: cam.id, kind: 'camera' } } satisfies WebRtcSignalPayload,
          });
          const senders = cam.getTracks().map((t) => pc.addTrack(t, cam));
          camSendersRef.current = senders;
          sendMediaState({ muted: false, deafened: false, cameraOn: true, screenSharing: false });
        } catch {
          if (!cancelled) {
            setMediaError('Camera permission denied — continuing as voice call.');
          }
        }
      }

      // Caller kicks off the initial offer even if mic failed (so listen/screen-share still works)
      if (!cancelled && call.direction === 'outgoing') {
        void negotiate();
      }
    }

    void bootstrapMedia();

    return () => {
      cancelled = true;
      unsubscribe();
      pc.close();
      pcRef.current = null;
      stopStreamTracks(micStreamRef.current);
      stopStreamTracks(camStreamRef.current);
      stopStreamTracks(screenStreamRef.current);
      micStreamRef.current = null;
      camStreamRef.current = null;
      screenStreamRef.current = null;
      camSendersRef.current = [];
      screenSendersRef.current = [];
      remoteStreamKindsRef.current.clear();
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = null;
        remoteAudioRef.current = null;
      }
    };
  }, [call.status, call.callId, call.video, call.direction, peerUser.id, isPolite, negotiate, sendMediaState]);

  // Sync mute/deafen audio tracks
  useEffect(() => {
    if (micStreamRef.current) {
      for (const t of micStreamRef.current.getAudioTracks()) {
        t.enabled = !muted && !deafened;
      }
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = deafened;
    }
  }, [muted, deafened]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    sendMediaState({ muted: next, deafened, cameraOn, screenSharing });
  }

  function toggleDeafen() {
    const next = !deafened;
    setDeafened(next);
    sendMediaState({ muted: next ? true : muted, deafened: next, cameraOn, screenSharing });
  }

  async function toggleCamera() {
    setMediaError('');
    const pc = pcRef.current;
    if (!pc) return;
    if (cameraOn && camStreamRef.current) {
      const streamId = camStreamRef.current.id;
      for (const sender of camSendersRef.current) {
        try {
          pc.removeTrack(sender);
        } catch {
          // ignore
        }
      }
      camSendersRef.current = [];
      stopStreamTracks(camStreamRef.current);
      camStreamRef.current = null;
      setLocalCameraStream(null);
      setCameraOn(false);
      strikeSocket.send({
        type: 'call:signal',
        callId: call.callId,
        signal: { removeStream: { streamId, kind: 'camera' } } satisfies WebRtcSignalPayload,
      });
      sendMediaState({ muted, deafened, cameraOn: false, screenSharing });
      void negotiate();
      return;
    }
    try {
      const cam = await getCameraStream();
      camStreamRef.current = cam;
      setLocalCameraStream(cam);
      setCameraOn(true);
      strikeSocket.send({
        type: 'call:signal',
        callId: call.callId,
        signal: { streamMeta: { streamId: cam.id, kind: 'camera' } } satisfies WebRtcSignalPayload,
      });
      camSendersRef.current = cam.getTracks().map((t) => pc.addTrack(t, cam));
      sendMediaState({ muted, deafened, cameraOn: true, screenSharing });
      void negotiate();
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Could not start camera.');
    }
  }

  const stopScreenShare = useCallback(() => {
    const pc = pcRef.current;
    const stream = screenStreamRef.current;
    if (!stream) return;
    const streamId = stream.id;
    if (pc) {
      for (const sender of screenSendersRef.current) {
        try {
          pc.removeTrack(sender);
        } catch {
          // ignore
        }
      }
    }
    screenSendersRef.current = [];
    stopStreamTracks(stream);
    screenStreamRef.current = null;
    setLocalScreenStream(null);
    setScreenSharing(false);
    strikeSocket.send({
      type: 'call:signal',
      callId: call.callId,
      signal: { removeStream: { streamId, kind: 'screen' } } satisfies WebRtcSignalPayload,
    });
    sendMediaState({ muted, deafened, cameraOn, screenSharing: false });
    void negotiate();
  }, [call.callId, muted, deafened, cameraOn, sendMediaState, negotiate]);

  async function toggleScreenShare() {
    setMediaError('');
    const pc = pcRef.current;
    if (!pc) return;
    if (screenSharing && screenStreamRef.current) {
      stopScreenShare();
      return;
    }
    try {
      const stream = await getScreenShareStream();
      screenStreamRef.current = stream;
      setLocalScreenStream(stream);
      setScreenSharing(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenShare();
        };
      }

      strikeSocket.send({
        type: 'call:signal',
        callId: call.callId,
        signal: { streamMeta: { streamId: stream.id, kind: 'screen' } } satisfies WebRtcSignalPayload,
      });
      screenSendersRef.current = stream.getTracks().map((t) => pc.addTrack(t, stream));
      sendMediaState({ muted, deafened, cameraOn, screenSharing: true });
      void negotiate();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return; // user cancelled picker
      }
      setMediaError(err instanceof Error ? err.message : 'Could not share screen.');
    }
  }

  // Incoming call ringing card
  if (call.status === 'ringing' && call.direction === 'incoming') {
    return (
      <div
        role="dialog"
        aria-label={`Incoming call from ${peerUser.displayName}`}
        className="fixed top-5 right-5 z-[60] w-[320px] rounded-2xl bg-[#14171E] border border-[#16A34A]/45 shadow-2xl p-5 flex flex-col items-center text-center gap-4"
      >
        <div className="relative">
          <div className="absolute -inset-2 rounded-full bg-[#16A34A]/20 animate-ping" />
          <Avatar
            src={peerUser.avatarUrl}
            name={peerUser.displayName}
            size="xl"
            frame={peerUser.avatarFrame}
            ringColor="border-[#14171E]"
          />
        </div>
        <div className="space-y-0.5 min-w-0 max-w-full">
          <div className="text-base font-bold text-white truncate">{peerUser.displayName}</div>
          <div className="text-xs text-[#8B93A7]">
            Incoming {call.video ? 'video' : 'voice'} call…
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 w-full">
          <button
            type="button"
            onClick={onDecline}
            className="h-11 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="h-11 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Phone className="w-4 h-4" />
            <span>Accept</span>
          </button>
        </div>
      </div>
    );
  }

  // Minimized floating pill (lets users keep chatting in DMs while on a call!)
  if (minimized) {
    return (
      <div className="fixed bottom-4 right-4 z-[60] rounded-2xl bg-[#14171E] border border-white/[0.12] shadow-2xl p-2.5 flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleMinimize}
          className="flex items-center gap-2.5 text-left min-w-0 pr-1"
        >
          <Avatar src={peerUser.avatarUrl} name={peerUser.displayName} size="sm" ringColor="border-[#14171E]" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate max-w-[140px]">
              {peerUser.displayName}
            </div>
            <div className="text-[11px] font-mono text-[#4ADE80] tabular-nums">
              {call.status === 'ringing' ? 'Calling…' : elapsed}
              {(remoteScreenStream || screenSharing) && (
                <span className="ml-1.5 text-[#EF5338]">LIVE</span>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className={`w-8 h-8 rounded-full flex items-center justify-center ${
              muted ? 'bg-[#DC2626] text-white' : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
            }`}
          >
            {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          {call.status === 'active' && (
            <button
              type="button"
              onClick={() => void toggleScreenShare()}
              aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
              className={`w-8 h-8 rounded-full flex items-center justify-center ${
                screenSharing
                  ? 'bg-[#EF5338] text-white'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              }`}
            >
              {screenSharing ? (
                <MonitorOff className="w-3.5 h-3.5" />
              ) : (
                <Monitor className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label="Expand call"
            className="w-8 h-8 rounded-full bg-white/[0.08] text-white hover:bg-white/[0.15] flex items-center justify-center"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onEnd}
            aria-label="End call"
            className="w-8 h-8 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white flex items-center justify-center"
          >
            <PhoneOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // Expanded call / screen-share theater overlay
  const mainScreen = remoteScreenStream
    ? { user: peerUser, stream: remoteScreenStream, isLocal: false, kind: 'screen' as const }
    : localScreenStream && screenSharing
      ? { user: myUser, stream: localScreenStream, isLocal: true, kind: 'screen' as const }
      : null;

  return (
    <div
      role="dialog"
      aria-label={`Call with ${peerUser.displayName}`}
      className="fixed inset-0 z-[60] bg-[#0B0D12]/95 backdrop-blur-sm flex flex-col"
    >
      {/* Top Bar */}
      <div className="h-14 px-5 border-b border-white/[0.06] bg-[#14171E] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={peerUser.avatarUrl} name={peerUser.displayName} size="sm" ringColor="border-[#14171E]" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">{peerUser.displayName}</div>
            <div className="text-[11px] font-mono text-[#8B93A7] tabular-nums">
              {call.status === 'ringing'
                ? 'Ringing…'
                : `${elapsed} · ${connState === 'connected' ? 'Connected' : 'Connecting…'}`}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMinimize}
          className="h-8 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white inline-flex items-center gap-1.5"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>Minimize to chat</span>
        </button>
      </div>

      {mediaError && (
        <div className="mx-5 mt-3 px-3.5 py-2 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5]">
          {mediaError}
        </div>
      )}

      {/* Stage Body */}
      <div className="flex-1 overflow-y-auto strike-scroll p-5 flex flex-col gap-4 items-center justify-center min-h-0">
        {call.status === 'ringing' ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="relative">
              <div className="absolute -inset-3 rounded-full bg-[#EF5338]/20 animate-ping" />
              <Avatar
                src={peerUser.avatarUrl}
                name={peerUser.displayName}
                size="xl"
                frame={peerUser.avatarFrame}
                ringColor="border-[#0B0D12]"
              />
            </div>
            <div>
              <div className="text-xl font-bold text-white">{peerUser.displayName}</div>
              <div className="text-sm text-[#8B93A7] mt-0.5">
                Calling ({call.video ? 'video' : 'voice'})…
              </div>
            </div>
          </div>
        ) : mainScreen ? (
          <div className="w-full h-full max-w-6xl flex flex-col gap-3 min-h-0">
            <div className="flex-1 min-h-[300px]">
              <VideoTile
                user={mainScreen.user}
                stream={mainScreen.stream}
                kind="screen"
                isLocal={mainScreen.isLocal}
                audioMuted={mainScreen.isLocal}
                deafened={deafened}
                focused
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-2xl mx-auto w-full shrink-0">
              <VideoTile
                user={peerUser}
                stream={remoteCameraStream}
                kind={remoteCameraStream ? 'camera' : 'avatar'}
                muted={peerMedia.muted}
                deafened={peerMedia.deafened}
                compact
              />
              <VideoTile
                user={myUser}
                stream={cameraOn ? localCameraStream : null}
                kind={cameraOn && localCameraStream ? 'camera' : 'avatar'}
                isLocal
                muted={muted || deafened}
                deafened={deafened}
                compact
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-4xl">
            <VideoTile
              user={peerUser}
              stream={remoteCameraStream}
              kind={remoteCameraStream ? 'camera' : 'avatar'}
              muted={peerMedia.muted}
              deafened={peerMedia.deafened}
            />
            <VideoTile
              user={myUser}
              stream={cameraOn ? localCameraStream : null}
              kind={cameraOn && localCameraStream ? 'camera' : 'avatar'}
              isLocal
              muted={muted || deafened}
              deafened={deafened}
            />
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="px-4 py-4 border-t border-white/[0.06] bg-[#14171E] flex flex-wrap items-center justify-center gap-2.5 shrink-0">
        {call.status === 'active' && (
          <>
            <button
              type="button"
              onClick={toggleMute}
              className={`h-12 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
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
              onClick={toggleDeafen}
              className={`h-12 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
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
              onClick={() => void toggleCamera()}
              className={`h-12 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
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
              onClick={() => void toggleScreenShare()}
              className={`h-12 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                screenSharing
                  ? 'bg-[#EF5338] text-white hover:bg-[#DC482E]'
                  : 'bg-white/[0.09] text-white hover:bg-white/[0.15]'
              }`}
            >
              {screenSharing ? (
                <MonitorOff className="w-4 h-4" />
              ) : (
                <Monitor className="w-4 h-4" />
              )}
              <span>{screenSharing ? 'Stop sharing' : 'Share screen'}</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onEnd}
          className="h-12 px-6 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <PhoneOff className="w-4 h-4" />
          <span>{call.status === 'ringing' ? 'Cancel' : 'End call'}</span>
        </button>
      </div>
    </div>
  );
}
