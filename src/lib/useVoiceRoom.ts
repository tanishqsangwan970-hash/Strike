import { useCallback, useEffect, useRef, useState } from 'react';
import { RemoteStreamEntry } from '../components/VoiceStageView';
import {
  getCameraStream,
  getMicStream,
  getScreenShareStream,
  RTC_CONFIG,
  stopStreamTracks,
  StreamMeta,
  WebRtcSignalPayload,
} from './webrtc';
import { strikeSocket } from './ws';

interface UseVoiceRoomOptions {
  channelId: string | null;
  myUserId: string;
  muted: boolean;
  deafened: boolean;
  onSyncServerState: (patch: {
    muted?: boolean;
    deafened?: boolean;
    cameraOn?: boolean;
    screenSharing?: boolean;
  }) => void;
}

export function useVoiceRoom({
  channelId,
  myUserId,
  muted,
  deafened,
  onSyncServerState,
}: UseVoiceRoomOptions) {
  const [cameraOn, setCameraOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [mediaError, setMediaError] = useState('');

  const micStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const camSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const screenSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const remoteStreamMetaRef = useRef<Map<string, 'camera' | 'screen'>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const mutedRef = useRef(muted);
  const deafenedRef = useRef(deafened);
  mutedRef.current = muted;
  deafenedRef.current = deafened;

  const getStreamDirectory = useCallback((): StreamMeta[] => {
    const dir: StreamMeta[] = [];
    if (camStreamRef.current) {
      dir.push({ streamId: camStreamRef.current.id, kind: 'camera' });
    }
    if (screenStreamRef.current) {
      dir.push({ streamId: screenStreamRef.current.id, kind: 'screen' });
    }
    return dir;
  }, []);

  const sendOfferToPeer = useCallback(
    async (remoteUserId: string, pc: RTCPeerConnection) => {
      if (!channelId) return;
      try {
        makingOfferRef.current.set(remoteUserId, true);
        await pc.setLocalDescription();
        if (pc.localDescription) {
          strikeSocket.send({
            type: 'voice:signal',
            toUserId: remoteUserId,
            signal: {
              sdp: pc.localDescription,
              streamDirectory: getStreamDirectory(),
            } satisfies WebRtcSignalPayload,
          });
        }
      } catch {
        // ignore transient negotiation errors
      } finally {
        makingOfferRef.current.set(remoteUserId, false);
      }
    },
    [channelId, getStreamDirectory],
  );

  // Main peer connection lifecycle tied strictly to joinedVoiceChannelId
  useEffect(() => {
    if (!channelId) {
      setCameraOn(false);
      setScreenSharing(false);
      setLocalCameraStream(null);
      setLocalScreenStream(null);
      setRemoteStreams([]);
      setMediaError('');
      return;
    }

    let active = true;

    async function setupMic() {
      try {
        const stream = await getMicStream();
        if (!active) {
          stopStreamTracks(stream);
          return;
        }
        micStreamRef.current = stream;
        for (const t of stream.getAudioTracks()) {
          t.enabled = !mutedRef.current && !deafenedRef.current;
        }
        // Attach mic track to any peers already created while awaiting permission
        for (const [remoteUserId, pc] of peersRef.current.entries()) {
          for (const track of stream.getAudioTracks()) {
            pc.addTrack(track, stream);
          }
          void sendOfferToPeer(remoteUserId, pc);
        }
      } catch {
        if (active) {
          setMediaError('Microphone unavailable — connected in listen-only mode.');
        }
      }
    }

    void setupMic();

    function createPeer(remoteUserId: string): RTCPeerConnection {
      const existing = peersRef.current.get(remoteUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(remoteUserId, pc);

      if (micStreamRef.current) {
        for (const track of micStreamRef.current.getAudioTracks()) {
          pc.addTrack(track, micStreamRef.current);
        }
      }
      if (camStreamRef.current) {
        const senders = camStreamRef.current.getTracks().map((t) => pc.addTrack(t, camStreamRef.current!));
        camSendersRef.current.set(remoteUserId, senders);
      }
      if (screenStreamRef.current) {
        const senders = screenStreamRef.current
          .getTracks()
          .map((t) => pc.addTrack(t, screenStreamRef.current!));
        screenSendersRef.current.set(remoteUserId, senders);
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          strikeSocket.send({
            type: 'voice:signal',
            toUserId: remoteUserId,
            signal: { candidate: ev.candidate } satisfies WebRtcSignalPayload,
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0];
        if (!stream) return;
        const metaKey = `${remoteUserId}:${stream.id}`;
        const streamKind = remoteStreamMetaRef.current.get(metaKey);

        if (ev.track.kind === 'audio' && streamKind !== 'screen') {
          let el = audioElsRef.current.get(remoteUserId);
          if (!el) {
            el = new Audio();
            el.autoplay = true;
            audioElsRef.current.set(remoteUserId, el);
          }
          el.srcObject = stream;
          el.muted = deafenedRef.current;
          void el.play().catch(() => {});
          return;
        }

        if (ev.track.kind === 'video') {
          const resolvedKind: 'camera' | 'screen' = streamKind || 'camera';
          setRemoteStreams((prev) => {
            const exists = prev.find((s) => s.userId === remoteUserId && s.streamId === stream.id);
            if (exists) {
              return prev.map((s) =>
                s.userId === remoteUserId && s.streamId === stream.id
                  ? { ...s, kind: resolvedKind, stream }
                  : s,
              );
            }
            return [...prev, { streamId: stream.id, userId: remoteUserId, kind: resolvedKind, stream }];
          });

          ev.track.onended = () => {
            setRemoteStreams((prev) =>
              prev.filter((s) => !(s.userId === remoteUserId && s.streamId === stream.id)),
            );
          };
        }
      };

      return pc;
    }

    function removePeer(remoteUserId: string) {
      const pc = peersRef.current.get(remoteUserId);
      if (pc) {
        pc.close();
        peersRef.current.delete(remoteUserId);
      }
      camSendersRef.current.delete(remoteUserId);
      screenSendersRef.current.delete(remoteUserId);
      const el = audioElsRef.current.get(remoteUserId);
      if (el) {
        el.srcObject = null;
        audioElsRef.current.delete(remoteUserId);
      }
      setRemoteStreams((prev) => prev.filter((s) => s.userId !== remoteUserId));
    }

    const unsubscribe = strikeSocket.subscribe(async (event) => {
      if (event.channelId !== channelId) return;

      if (event.type === 'voice:peer-joined' && typeof event.userId === 'string') {
        const remoteUserId = event.userId;
        const pc = createPeer(remoteUserId);
        // Send our current stream directory first so late joiners classify camera vs screen immediately
        const dir = getStreamDirectory();
        if (dir.length > 0) {
          strikeSocket.send({
            type: 'voice:signal',
            toUserId: remoteUserId,
            signal: { streamDirectory: dir } satisfies WebRtcSignalPayload,
          });
        }
        await sendOfferToPeer(remoteUserId, pc);
        return;
      }

      if (event.type === 'voice:peer-left' && typeof event.userId === 'string') {
        removePeer(event.userId);
        return;
      }

      if (event.type === 'voice:signal' && typeof event.fromUserId === 'string') {
        const remoteUserId = event.fromUserId;
        const signal = (event.signal || {}) as WebRtcSignalPayload;

        if (signal.streamMeta) {
          const { streamId, kind } = signal.streamMeta;
          remoteStreamMetaRef.current.set(`${remoteUserId}:${streamId}`, kind);
          // Also relabel if stream already arrived just before metadata
          setRemoteStreams((prev) =>
            prev.map((s) =>
              s.userId === remoteUserId && s.streamId === streamId ? { ...s, kind } : s,
            ),
          );
        }
        if (signal.streamDirectory) {
          for (const meta of signal.streamDirectory) {
            remoteStreamMetaRef.current.set(`${remoteUserId}:${meta.streamId}`, meta.kind);
          }
          setRemoteStreams((prev) =>
            prev.map((s) => {
              if (s.userId !== remoteUserId) return s;
              const match = signal.streamDirectory?.find((m) => m.streamId === s.streamId);
              return match ? { ...s, kind: match.kind } : s;
            }),
          );
        }
        if (signal.removeStream) {
          const { streamId } = signal.removeStream;
          remoteStreamMetaRef.current.delete(`${remoteUserId}:${streamId}`);
          setRemoteStreams((prev) =>
            prev.filter((s) => !(s.userId === remoteUserId && s.streamId === streamId)),
          );
          return;
        }

        const pc = createPeer(remoteUserId);
        const isPolite = myUserId < remoteUserId;

        try {
          if (signal.sdp) {
            const desc = signal.sdp;
            const makingOffer = Boolean(makingOfferRef.current.get(remoteUserId));
            const offerCollision =
              desc.type === 'offer' && (makingOffer || pc.signalingState !== 'stable');
            const ignore = !isPolite && offerCollision;
            ignoreOfferRef.current.set(remoteUserId, ignore);
            if (ignore) return;

            await pc.setRemoteDescription(new RTCSessionDescription(desc));
            if (desc.type === 'offer') {
              await pc.setLocalDescription();
              if (pc.localDescription) {
                strikeSocket.send({
                  type: 'voice:signal',
                  toUserId: remoteUserId,
                  signal: {
                    sdp: pc.localDescription,
                    streamDirectory: getStreamDirectory(),
                  } satisfies WebRtcSignalPayload,
                });
              }
            }
          } else if (signal.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
          }
        } catch {
          // ignore transient signaling races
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
      camSendersRef.current.clear();
      screenSendersRef.current.clear();
      for (const el of audioElsRef.current.values()) {
        el.srcObject = null;
      }
      audioElsRef.current.clear();
      remoteStreamMetaRef.current.clear();
      stopStreamTracks(micStreamRef.current);
      stopStreamTracks(camStreamRef.current);
      stopStreamTracks(screenStreamRef.current);
      micStreamRef.current = null;
      camStreamRef.current = null;
      screenStreamRef.current = null;
      setLocalCameraStream(null);
      setLocalScreenStream(null);
      setRemoteStreams([]);
      setCameraOn(false);
      setScreenSharing(false);
    };
  }, [channelId, myUserId, getStreamDirectory, sendOfferToPeer]);

  // Sync local mic mute & remote audio deafen
  useEffect(() => {
    if (micStreamRef.current) {
      for (const t of micStreamRef.current.getAudioTracks()) {
        t.enabled = !muted && !deafened;
      }
    }
    for (const el of audioElsRef.current.values()) {
      el.muted = deafened;
    }
  }, [muted, deafened]);

  const stopCamera = useCallback(() => {
    const stream = camStreamRef.current;
    if (!stream) return;
    const streamId = stream.id;
    for (const [remoteUserId, pc] of peersRef.current.entries()) {
      const senders = camSendersRef.current.get(remoteUserId) || [];
      for (const s of senders) {
        try {
          pc.removeTrack(s);
        } catch {
          // ignore
        }
      }
      camSendersRef.current.delete(remoteUserId);
      strikeSocket.send({
        type: 'voice:signal',
        toUserId: remoteUserId,
        signal: { removeStream: { streamId, kind: 'camera' } } satisfies WebRtcSignalPayload,
      });
      void sendOfferToPeer(remoteUserId, pc);
    }
    stopStreamTracks(stream);
    camStreamRef.current = null;
    setLocalCameraStream(null);
    setCameraOn(false);
    onSyncServerState({ cameraOn: false });
  }, [onSyncServerState, sendOfferToPeer]);

  const toggleCamera = useCallback(async () => {
    if (!channelId) return;
    setMediaError('');
    if (cameraOn && camStreamRef.current) {
      stopCamera();
      return;
    }
    try {
      const stream = await getCameraStream();
      camStreamRef.current = stream;
      setLocalCameraStream(stream);
      setCameraOn(true);
      onSyncServerState({ cameraOn: true });
      for (const [remoteUserId, pc] of peersRef.current.entries()) {
        strikeSocket.send({
          type: 'voice:signal',
          toUserId: remoteUserId,
          signal: { streamMeta: { streamId: stream.id, kind: 'camera' } } satisfies WebRtcSignalPayload,
        });
        const senders = stream.getTracks().map((t) => pc.addTrack(t, stream));
        camSendersRef.current.set(remoteUserId, senders);
        void sendOfferToPeer(remoteUserId, pc);
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Could not enable camera.');
    }
  }, [channelId, cameraOn, stopCamera, onSyncServerState, sendOfferToPeer]);

  const stopScreenShare = useCallback(() => {
    const stream = screenStreamRef.current;
    if (!stream) return;
    const streamId = stream.id;
    for (const [remoteUserId, pc] of peersRef.current.entries()) {
      const senders = screenSendersRef.current.get(remoteUserId) || [];
      for (const s of senders) {
        try {
          pc.removeTrack(s);
        } catch {
          // ignore
        }
      }
      screenSendersRef.current.delete(remoteUserId);
      strikeSocket.send({
        type: 'voice:signal',
        toUserId: remoteUserId,
        signal: { removeStream: { streamId, kind: 'screen' } } satisfies WebRtcSignalPayload,
      });
      void sendOfferToPeer(remoteUserId, pc);
    }
    stopStreamTracks(stream);
    screenStreamRef.current = null;
    setLocalScreenStream(null);
    setScreenSharing(false);
    onSyncServerState({ screenSharing: false });
  }, [onSyncServerState, sendOfferToPeer]);

  const toggleScreenShare = useCallback(async () => {
    if (!channelId) return;
    setMediaError('');
    if (screenSharing && screenStreamRef.current) {
      stopScreenShare();
      return;
    }
    try {
      const stream = await getScreenShareStream();
      screenStreamRef.current = stream;
      setLocalScreenStream(stream);
      setScreenSharing(true);
      onSyncServerState({ screenSharing: true });

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenShare();
        };
      }

      for (const [remoteUserId, pc] of peersRef.current.entries()) {
        strikeSocket.send({
          type: 'voice:signal',
          toUserId: remoteUserId,
          signal: { streamMeta: { streamId: stream.id, kind: 'screen' } } satisfies WebRtcSignalPayload,
        });
        const senders = stream.getTracks().map((t) => pc.addTrack(t, stream));
        screenSendersRef.current.set(remoteUserId, senders);
        void sendOfferToPeer(remoteUserId, pc);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return;
      }
      setMediaError(err instanceof Error ? err.message : 'Could not share your screen.');
    }
  }, [channelId, screenSharing, stopScreenShare, onSyncServerState, sendOfferToPeer]);

  return {
    cameraOn,
    screenSharing,
    localCameraStream,
    localScreenStream,
    remoteStreams,
    mediaError,
    clearMediaError: () => setMediaError(''),
    toggleCamera,
    toggleScreenShare,
  };
}
