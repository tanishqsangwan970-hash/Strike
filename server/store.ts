import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type UserStatus = 'online' | 'idle' | 'dnd' | 'invisible';
export type FlarePlan = 'free' | 'flare_basic' | 'flare';

export interface UserRecord {
  id: string;
  email: string;
  username: string;
  tag: string; // 4-digit discriminator e.g. "4821"
  displayName: string;
  avatarUrl: string;
  avatarFrame: string;
  nameColor: string;
  bannerColor: string;
  bannerGradient: string;
  bio: string;
  pronouns: string;
  customStatus: string;
  status: UserStatus;
  plan: FlarePlan;
  availableBoosts: number;
  boostedServerIds: string[];
  profileCompleted: boolean;
  createdAt: string;
}

export interface ServerRolePermissions {
  administrator: boolean;
  manageChannels: boolean;
  manageMessages: boolean;
  manageInvites: boolean;
  kickMembers: boolean;
  banMembers: boolean;
}

export interface ServerRole {
  id: string;
  name: string;
  color: string;
  hoist: boolean;
  permissions: ServerRolePermissions;
  createdAt: string;
}

export interface ServerBan {
  userId: string;
  reason: string;
  bannedBy: string;
  createdAt: string;
}

export interface ServerEmoji {
  id: string;
  name: string;
  url: string;
  uploadedBy: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface ServerMember {
  userId: string;
  role: 'owner' | 'admin' | 'member';
  roleIds?: string[];
  joinedAt: string;
  nickname?: string;
}

export interface ChannelRecord {
  id: string;
  serverId: string;
  name: string;
  type: 'text' | 'voice';
  category: string;
  topic: string;
  slowmodeSec?: number;
  createdAt: string;
}

export interface ServerRecord {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  accentColor: string;
  bannerColor?: string;
  verificationLevel?: 'none' | 'low' | 'medium' | 'high';
  explicitFilter?: 'disabled' | 'members_without_roles' | 'all_members';
  defaultNotifications?: 'all' | 'mentions';
  systemChannelId?: string;
  defaultSlowmodeSec?: number;
  ownerId: string;
  inviteCode: string;
  boosts: number;
  boostedBy: string[];
  roles?: ServerRole[];
  bans?: ServerBan[];
  customEmojis?: ServerEmoji[];
  auditLog?: AuditLogEntry[];
  members: ServerMember[];
  channels: ChannelRecord[];
  createdAt: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface MessageAttachment {
  url: string;
  name: string;
  type: string;
}

export interface MessageRecord {
  id: string;
  scopeType: 'channel' | 'dm';
  targetId: string; // channelId or dmThreadId
  authorId: string;
  content: string;
  replyToId?: string;
  attachment?: MessageAttachment;
  reactions: MessageReaction[];
  pinned?: boolean;
  editedAt?: string;
  createdAt: string;
}

export interface FriendshipRecord {
  id: string;
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'blocked';
  createdAt: string;
  updatedAt: string;
}

export interface DMThreadRecord {
  id: string;
  participantIds: [string, string];
  createdAt: string;
  lastMessageAt: string;
}

export interface InviteRecord {
  code: string;
  serverId: string;
  createdBy: string;
  uses: number;
  createdAt: string;
}

export interface PersistedSessionRecord {
  tokenHash: string;
  userId: string;
  email: string;
  createdAt: number;
  expiresAt: number;
}

export interface StrikeDatabase {
  users: Record<string, UserRecord>;
  servers: Record<string, ServerRecord>;
  messages: Record<string, MessageRecord[]>; // keyed by `${scopeType}:${targetId}`
  friendships: Record<string, FriendshipRecord>;
  dmThreads: Record<string, DMThreadRecord>;
  invites: Record<string, InviteRecord>;
  sessions?: Record<string, PersistedSessionRecord>;
  sessionSecret?: string;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'strike-store.json');

export const OFFICIAL_SERVER_ID = 'd6d49e48-63da-4038-b9b3-085c981b33ce';
export const OFFICIAL_INVITE_CODE = '62JA5T';
export const OFFICIAL_OWNER_EMAIL = 'tanishqsangwan970@gmail.com';
const LEGACY_STRIKE_HUB_ID = 'strike-hub';
export const PRESET_AVATARS = [
  '/src/assets/images/avatar_preset_fox_1797762121016.jpg',
  '/src/assets/images/avatar_preset_astronaut_1797762123929.jpg',
  '/src/assets/images/avatar_preset_wave_1797762124595.jpg',
  '/src/assets/images/avatar_preset_mic_1797762124999.jpg',
];
export const STRIKE_OFFICIAL_ICON = '/assets/strike-official-icon.png';

export const ALLOWED_FRAMES = ['none', 'ember', 'solar', 'crimson', 'mint', 'obsidian'] as const;
export const ALLOWED_NAME_COLORS = ['default', 'ember', 'gold', 'sunset', 'mint', 'ice'] as const;
export const ALLOWED_GRADIENTS = [
  'none',
  'linear-gradient(135deg, #FF512F 0%, #F09819 100%)',
  'linear-gradient(135deg, #1E293B 0%, #EF5338 100%)',
  'linear-gradient(135deg, #0F2027 0%, #2C5364 100%)',
  'linear-gradient(135deg, #42275A 0%, #734B6D 100%)',
  'linear-gradient(135deg, #134E5E 0%, #71B280 100%)',
] as const;

export const BANNER_COLORS = [
  '#232732',
  '#EF5338',
  '#B8432E',
  '#2E4057',
  '#264653',
  '#3A3347',
  '#4A3B32',
  '#1F3A33',
];

function ensureOfficialServer(db: StrikeDatabase): boolean {
  let changed = false;
  let official = findOfficialServer(db);
  const now = new Date().toISOString();

  if (!official) {
    const ownerUser = Object.values(db.users).find(
      (u) => u.email.toLowerCase() === OFFICIAL_OWNER_EMAIL.toLowerCase(),
    );
    const announcementsId = '5b22662e-0351-43c2-a96e-b2eea984e0c8';
    const generalId = 'ea1f4490-7c20-4fb4-9a65-ca19671b509a';
    const voiceId = '50a801b2-3982-4d8a-afc1-23be591df2a0';
    const ownerRoleId = '8d95f904-6513-4617-8ccd-05e150413ac7';

    official = {
      id: OFFICIAL_SERVER_ID,
      name: 'Strike official',
      description: 'Its an official server for this app.',
      iconUrl: STRIKE_OFFICIAL_ICON,
      accentColor: '#EF5338',
      bannerColor: '#1E222B',
      verificationLevel: 'low',
      explicitFilter: 'members_without_roles',
      defaultNotifications: 'mentions',
      systemChannelId: generalId,
      defaultSlowmodeSec: 0,
      ownerId: ownerUser ? ownerUser.id : 'system',
      inviteCode: OFFICIAL_INVITE_CODE,
      boosts: 0,
      boostedBy: [],
      roles: [
        {
          id: ownerRoleId,
          name: 'Owner',
          color: '#EF5338',
          hoist: true,
          permissions: {
            administrator: true,
            manageChannels: true,
            manageMessages: true,
            manageInvites: true,
            kickMembers: true,
            banMembers: true,
          },
          createdAt: now,
        },
      ],
      bans: [],
      customEmojis: [],
      auditLog: [],
      members: ownerUser
        ? [{ userId: ownerUser.id, role: 'owner', roleIds: [ownerRoleId], joinedAt: now }]
        : [],
      channels: [
        {
          id: announcementsId,
          serverId: OFFICIAL_SERVER_ID,
          name: 'announcements',
          type: 'text',
          category: 'Information',
          topic: 'Updates and important notes for members.',
          createdAt: now,
        },
        {
          id: generalId,
          serverId: OFFICIAL_SERVER_ID,
          name: 'general',
          type: 'text',
          category: 'Text Channels',
          topic: 'Welcome to Strike official.',
          createdAt: now,
        },
        {
          id: voiceId,
          serverId: OFFICIAL_SERVER_ID,
          name: 'General Voice',
          type: 'voice',
          category: 'Voice Channels',
          topic: 'Voice hangout room.',
          createdAt: now,
        },
      ],
      createdAt: now,
    };

    db.servers[OFFICIAL_SERVER_ID] = official;
    db.messages[messageBucketKey('channel', announcementsId)] = [];
    db.messages[messageBucketKey('channel', generalId)] = [];
    changed = true;
  }

  // Always ensure the official server's invite code resolves cleanly
  if (!db.invites[official.inviteCode]) {
    db.invites[official.inviteCode] = {
      code: official.inviteCode,
      serverId: official.id,
      createdBy: official.ownerId,
      uses: 0,
      createdAt: now,
    };
    changed = true;
  }

  // On fresh deploys (e.g. Render) where /data/uploads doesn't contain the uploaded icon,
  // fall back to the bundled public asset so the official server icon always loads.
  if (official.iconUrl?.startsWith('/api/uploads/')) {
    const filename = official.iconUrl.replace('/api/uploads/', '');
    const filePath = path.resolve(UPLOADS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      official.iconUrl = STRIKE_OFFICIAL_ICON;
      changed = true;
    }
  } else if (!official.iconUrl) {
    official.iconUrl = STRIKE_OFFICIAL_ICON;
    changed = true;
  }

  return changed;
}

function createSeedDb(): StrikeDatabase {
  const db: StrikeDatabase = {
    users: {},
    servers: {},
    messages: {},
    friendships: {},
    dmThreads: {},
    invites: {},
    sessions: {},
    sessionSecret: crypto.randomBytes(32).toString('hex'),
  };
  ensureOfficialServer(db);
  return db;
}

export function ensureStorageDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function loadDatabase(): StrikeDatabase {
  ensureStorageDirs();
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StrikeDatabase;
      parsed.users = parsed.users || {};
      parsed.servers = parsed.servers || {};
      parsed.messages = parsed.messages || {};
      parsed.friendships = parsed.friendships || {};
      parsed.dmThreads = parsed.dmThreads || {};
      parsed.invites = parsed.invites || {};
      parsed.sessions = parsed.sessions || {};

      let cleaned = false;
      if (!parsed.sessionSecret || typeof parsed.sessionSecret !== 'string') {
        parsed.sessionSecret = crypto.randomBytes(32).toString('hex');
        cleaned = true;
      }
      const nowMs = Date.now();
      for (const [key, sess] of Object.entries(parsed.sessions)) {
        if (!sess || sess.expiresAt < nowMs || !parsed.users[sess.userId]) {
          delete parsed.sessions[key];
          cleaned = true;
        }
      }
      // Remove legacy Strike Hub server, its channels' messages, and invites
      if (parsed.servers[LEGACY_STRIKE_HUB_ID]) {
        delete parsed.servers[LEGACY_STRIKE_HUB_ID];
        cleaned = true;
      }
      for (const [code, inv] of Object.entries(parsed.invites)) {
        if (code === 'STRIKE' || inv.serverId === LEGACY_STRIKE_HUB_ID) {
          delete parsed.invites[code];
          cleaned = true;
        }
      }
      for (const key of Object.keys(parsed.messages)) {
        if (key.startsWith('channel:hub-')) {
          delete parsed.messages[key];
          cleaned = true;
        }
      }

      // Backfill new Flare fields & clean any removed server boosts
      for (const u of Object.values(parsed.users)) {
        u.plan = u.plan || 'free';
        u.avatarFrame = u.avatarFrame || 'none';
        u.nameColor = u.nameColor || 'default';
        u.bannerGradient = u.bannerGradient || 'none';
        u.boostedServerIds = Array.isArray(u.boostedServerIds) ? u.boostedServerIds : [];
        if (u.boostedServerIds.includes(LEGACY_STRIKE_HUB_ID)) {
          u.boostedServerIds = u.boostedServerIds.filter((id) => id !== LEGACY_STRIKE_HUB_ID);
          cleaned = true;
        }
        u.availableBoosts =
          u.plan === 'flare'
            ? Math.max(0, 2 - u.boostedServerIds.length)
            : typeof u.availableBoosts === 'number'
              ? u.availableBoosts
              : 0;
      }
      for (const s of Object.values(parsed.servers)) {
        s.boosts = typeof s.boosts === 'number' ? s.boosts : 0;
        s.boostedBy = Array.isArray(s.boostedBy) ? s.boostedBy : [];
        s.bannerColor = s.bannerColor || '#1E222B';
        s.verificationLevel = s.verificationLevel || 'low';
        s.explicitFilter = s.explicitFilter || 'members_without_roles';
        s.defaultNotifications = s.defaultNotifications || 'mentions';
        s.defaultSlowmodeSec = typeof s.defaultSlowmodeSec === 'number' ? s.defaultSlowmodeSec : 0;
        s.roles = Array.isArray(s.roles) ? s.roles : [];
        s.bans = Array.isArray(s.bans) ? s.bans : [];
        s.customEmojis = Array.isArray(s.customEmojis) ? s.customEmojis : [];
        s.auditLog = Array.isArray(s.auditLog) ? s.auditLog : [];
      }
      if (ensureOfficialServer(parsed)) {
        cleaned = true;
      }
      if (cleaned) {
        saveDatabase(parsed);
      }
      return parsed;
    }
  } catch (err) {
    console.error('Failed to load strike-store.json, initializing fresh store:', err);
  }
  const seed = createSeedDb();
  saveDatabase(seed);
  return seed;
}

export function saveDatabase(db: StrikeDatabase): void {
  ensureStorageDirs();
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

export function generateTag(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function sanitizePublicUser(user: UserRecord) {
  return {
    id: user.id,
    username: user.username,
    tag: user.tag,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    avatarFrame: user.avatarFrame || 'none',
    nameColor: user.nameColor || 'default',
    bannerColor: user.bannerColor,
    bannerGradient: user.bannerGradient || 'none',
    bio: user.bio,
    pronouns: user.pronouns,
    customStatus: user.customStatus,
    status: user.status,
    plan: user.plan || 'free',
    availableBoosts: user.availableBoosts || 0,
    boostedServerIds: user.boostedServerIds || [],
    profileCompleted: user.profileCompleted,
    createdAt: user.createdAt,
  };
}

export function messageBucketKey(scopeType: 'channel' | 'dm', targetId: string): string {
  return `${scopeType}:${targetId}`;
}

export function getDmThreadId(userA: string, userB: string): string {
  return [userA, userB].sort().join('__');
}

export interface OfficialServerSummary {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  accentColor: string;
  inviteCode: string;
  memberCount: number;
}

export function findOfficialServer(db: StrikeDatabase): ServerRecord | null {
  if (db.servers[OFFICIAL_SERVER_ID]) {
    return db.servers[OFFICIAL_SERVER_ID];
  }
  return (
    Object.values(db.servers).find((s) => s.name.trim().toLowerCase() === 'strike official') || null
  );
}

export function buildOfficialServerSummary(db: StrikeDatabase): OfficialServerSummary | null {
  const srv = findOfficialServer(db);
  if (!srv) return null;
  let iconUrl = srv.iconUrl || STRIKE_OFFICIAL_ICON;
  if (iconUrl.startsWith('/api/uploads/')) {
    const filename = iconUrl.replace('/api/uploads/', '');
    if (!fs.existsSync(path.resolve(UPLOADS_DIR, filename))) {
      iconUrl = STRIKE_OFFICIAL_ICON;
    }
  }
  return {
    id: srv.id,
    name: srv.name,
    description: srv.description,
    iconUrl,
    accentColor: srv.accentColor,
    inviteCode: srv.inviteCode,
    memberCount: srv.members.length,
  };
}
