import { Message, PresenceStatus, PublicUser } from '../types';

export interface MentionToken {
  type: 'text' | 'mention';
  value: string;
  mentionKind?: 'user' | 'everyone' | 'here';
  user?: PublicUser;
}

const MENTION_REGEX = /(@(?:everyone|here|[a-z0-9_.]{2,24}))/gi;

export function findActiveMentionQuery(
  text: string,
  cursorPos: number,
): { start: number; end: number; query: string } | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);
  // Match '@' at start of input or preceded by whitespace, followed by valid username chars
  const match = before.match(/(?:^|\s)@([a-z0-9_.]*)$/i);
  if (!match) return null;
  const query = match[1] || '';
  const start = safeCursor - query.length - 1;
  return { start, end: safeCursor, query };
}

export function buildUsernameMap(users: Record<string, PublicUser>, myUser?: PublicUser): Map<string, PublicUser> {
  const map = new Map<string, PublicUser>();
  for (const u of Object.values(users)) {
    if (u.username) map.set(u.username.toLowerCase(), u);
  }
  if (myUser?.username) {
    map.set(myUser.username.toLowerCase(), myUser);
  }
  return map;
}

export function parseMessageMentions(
  content: string,
  usernameMap: Map<string, PublicUser>,
  allowGlobalPings: boolean,
): MentionToken[] {
  const tokens: MentionToken[] = [];
  let lastIndex = 0;

  MENTION_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MENTION_REGEX.exec(content)) !== null) {
    const start = match.index;
    const raw = match[1];
    // Ensure '@' is at start of text or preceded by non-alphanumeric (avoid emails like foo@bar)
    if (start > 0 && /[a-z0-9_.-]/i.test(content[start - 1])) {
      continue;
    }

    const handle = raw.slice(1).toLowerCase();
    let mentionKind: MentionToken['mentionKind'];
    let matchedUser: PublicUser | undefined;

    if (allowGlobalPings && handle === 'everyone') {
      mentionKind = 'everyone';
    } else if (allowGlobalPings && handle === 'here') {
      mentionKind = 'here';
    } else {
      matchedUser = usernameMap.get(handle);
      if (matchedUser) {
        mentionKind = 'user';
      }
    }

    if (!mentionKind) continue;

    if (start > lastIndex) {
      tokens.push({ type: 'text', value: content.slice(lastIndex, start) });
    }
    tokens.push({
      type: 'mention',
      value: matchedUser ? `@${matchedUser.displayName}` : `@${handle}`,
      mentionKind,
      user: matchedUser,
    });
    lastIndex = start + raw.length;
  }

  if (lastIndex < content.length) {
    tokens.push({ type: 'text', value: content.slice(lastIndex) });
  }
  return tokens;
}

export function isMessageMentioningMe(
  msg: Message,
  myUser: PublicUser,
  myPresence: PresenceStatus,
): boolean {
  if (!msg.content || msg.authorId === myUser.id) return false;
  const allowGlobal = msg.scopeType === 'channel';
  const map = new Map<string, PublicUser>();
  if (myUser.username) map.set(myUser.username.toLowerCase(), myUser);
  const tokens = parseMessageMentions(msg.content, map, allowGlobal);
  return tokens.some((t) => {
    if (t.type !== 'mention') return false;
    if (t.mentionKind === 'user' && t.user?.id === myUser.id) return true;
    if (t.mentionKind === 'everyone') return true;
    if (t.mentionKind === 'here' && myPresence !== 'offline' && myPresence !== 'invisible') return true;
    return false;
  });
}

let sharedAudioCtx: AudioContext | null = null;

export function playPingSound(): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const now = sharedAudioCtx.currentTime;
    const osc1 = sharedAudioCtx.createOscillator();
    const osc2 = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    osc2.frequency.setValueAtTime(990, now + 0.05);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    osc1.start(now);
    osc2.start(now + 0.05);
    osc1.stop(now + 0.26);
    osc2.stop(now + 0.26);
  } catch {
    // Ignore audio errors when autoplay is blocked
  }
}
