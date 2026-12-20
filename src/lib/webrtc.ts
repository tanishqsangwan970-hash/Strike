export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export interface StreamMeta {
  streamId: string;
  kind: 'camera' | 'screen';
}

export interface WebRtcSignalPayload {
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  streamMeta?: StreamMeta;
  removeStream?: StreamMeta;
  /** Let late-joining peers know the current local stream metadata map. */
  streamDirectory?: StreamMeta[];
}

export async function getMicStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access is not supported in this browser.');
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
}

export async function getCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera access is not supported in this browser.');
  }
  return navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: 'user',
    },
    audio: false,
  });
}

export async function getScreenShareStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error(
      'Screen sharing is not supported in this browser. Try Chrome, Edge, or desktop Firefox.',
    );
  }
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 30, max: 60 },
      },
      audio: true,
    });
  } catch (err) {
    // If user denied permission or cancelled picker, propagate directly
    if (
      err instanceof DOMException &&
      (err.name === 'NotAllowedError' || err.name === 'AbortError')
    ) {
      throw err;
    }
    // Fallback without system audio (some browsers/platforms reject audio: true)
    return navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
  }
}

export function formatCallDuration(startedAt: number): string {
  const totalSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

let sharedAudioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playCallTone(kind: 'ring' | 'dial' | 'connect' | 'end'): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const beep = (freq: number, start: number, dur: number, vol = 0.08, type: OscillatorType = 'sine') => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  };

  try {
    if (kind === 'ring') {
      beep(523.25, 0, 0.22, 0.08);
      beep(659.25, 0.14, 0.24, 0.08);
      beep(783.99, 0.28, 0.34, 0.07);
    } else if (kind === 'dial') {
      beep(440, 0, 0.25, 0.045);
      beep(480, 0, 0.25, 0.045);
    } else if (kind === 'connect') {
      beep(523.25, 0, 0.12, 0.06);
      beep(783.99, 0.1, 0.18, 0.06);
    } else if (kind === 'end') {
      beep(440, 0, 0.12, 0.055);
      beep(311.13, 0.11, 0.2, 0.055);
    }
  } catch {
    // Ignore autoplay errors
  }
}

export function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function attachStreamToVideo(el: HTMLVideoElement | null, stream: MediaStream | null): void {
  if (!el) return;
  if (el.srcObject !== stream) {
    el.srcObject = stream;
    if (stream) {
      void el.play().catch(() => {});
    }
  }
}
