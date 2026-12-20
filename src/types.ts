export type UserStatus = 'online' | 'idle' | 'dnd' | 'invisible';
export type PresenceStatus = UserStatus | 'offline';
export type FlarePlan = 'free' | 'flare_basic' | 'flare';

export interface PublicUser {
  id: string;
  username: string;
  tag: string;
  displayName: string;
  avatarUrl: string;
  avatarFrame: string;
  avatarDecoration?: string;
  profileEffect?: string;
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
  ownedItemIds?: string[];
  profileBadge?: string;
  activity?: UserActivity | null;
  gameCollection?: string[];
  isOwner?: boolean;
  profileCompleted: boolean;
  createdAt: string;
}

export type ActivityKind = 'playing' | 'streaming' | 'listening' | 'watching';

export interface UserActivity {
  name: string;
  kind: ActivityKind;
  details?: string;
  state?: string;
  startedAt: string;
}

export interface AuthUser extends PublicUser {
  email: string;
  sparks?: number;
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

export interface ServerInvite {
  code: string;
  serverId: string;
  createdBy: string;
  uses: number;
  createdAt: string;
}

export interface ServerMember {
  userId: string;
  role: 'owner' | 'admin' | 'member';
  roleIds?: string[];
  joinedAt: string;
  nickname?: string;
}

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: 'text' | 'voice';
  category: string;
  topic: string;
  slowmodeSec?: number;
  createdAt: string;
}

export interface Server {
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
  channels: Channel[];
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

export interface Message {
  id: string;
  scopeType: 'channel' | 'dm';
  targetId: string;
  authorId: string;
  content: string;
  replyToId?: string;
  attachment?: MessageAttachment;
  reactions: MessageReaction[];
  pinned?: boolean;
  editedAt?: string;
  isBot?: boolean;
  botName?: string;
  botAvatar?: string;
  botColor?: string;
  webhookId?: string;
  createdAt: string;
}

export interface Friendship {
  id: string;
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'blocked';
  createdAt: string;
  updatedAt: string;
}

export interface DMThread {
  id: string;
  participantIds: [string, string];
  createdAt: string;
  lastMessageAt: string;
}

export interface VoiceParticipant {
  userId: string;
  muted: boolean;
  deafened: boolean;
  screenSharing?: boolean;
  cameraOn?: boolean;
}

export interface DmCallInfo {
  callId: string;
  peerUserId: string;
  video: boolean;
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'active';
  startedAt?: number;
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

export type ShopItemCategory = 'frame' | 'name_color' | 'banner' | 'badge';

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  category: ShopItemCategory;
  rewardValue: string;
  cost: number;
  createdBy: string;
  createdAt: string;
}

export interface Quest {
  id: string;
  title: string;
  gameName: string;
  description: string;
  durationMinutes: number;
  rewardSparks: number;
  actionUrl?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface QuestProgress {
  questId: string;
  userId: string;
  startedAt: string;
  claimedAt?: string;
}

export interface Giveaway {
  id: string;
  title: string;
  description: string;
  serverId?: string;
  channelId?: string;
  rewardSparks: number;
  winnerCount: number;
  endsAt: string;
  status: 'active' | 'ended';
  entrantIds: string[];
  winnerIds: string[];
  createdBy: string;
  createdAt: string;
}

export interface ServerWebhook {
  id: string;
  serverId: string;
  channelId: string;
  name: string;
  avatarUrl?: string;
  token?: string;
  url?: string;
  createdBy: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface ServerBot {
  id: string;
  serverId: string;
  directoryBotId?: string;
  name: string;
  description: string;
  prefix: string;
  avatarColor: string;
  avatarUrl?: string;
  isBuiltIn: boolean;
  enabled: boolean;
  createdBy: string;
  createdAt: string;
}

export interface BuiltInBotDef {
  id: string;
  name: string;
  description: string;
  category: string;
  prefix: string;
  avatarColor: string;
  commands: Array<{ cmd: string; desc: string }>;
}

export type EventLocationType = 'voice' | 'text' | 'external';

export interface ServerEvent {
  id: string;
  serverId: string;
  title: string;
  description: string;
  locationType: EventLocationType;
  channelId?: string;
  externalLocation?: string;
  startsAt: string;
  endsAt?: string;
  coverColor: string;
  interestedUserIds: string[];
  createdBy: string;
  createdAt: string;
}

export const POPULAR_GAMES: Array<{ name: string; color: string; short: string }> = [
  { name: 'Roblox', color: '#E11D48', short: 'RB' },
  { name: 'Minecraft', color: '#16A34A', short: 'MC' },
  { name: 'Valorant', color: '#EF4444', short: 'VL' },
  { name: 'GTA V', color: '#22C55E', short: 'V' },
  { name: 'Fortnite', color: '#3B82F6', short: 'FN' },
  { name: 'CS2', color: '#F59E0B', short: 'CS' },
  { name: 'League of Legends', color: '#0EA5E9', short: 'LoL' },
  { name: 'Apex Legends', color: '#DC2626', short: 'AX' },
  { name: 'Rocket League', color: '#2563EB', short: 'RL' },
  { name: 'Among Us', color: '#EF5338', short: 'AU' },
  { name: 'Call of Duty', color: '#64748B', short: 'CoD' },
  { name: 'Genshin Impact', color: '#8B5CF6', short: 'GI' },
];

export function formatActivityLabel(activity?: UserActivity | null): string {
  if (!activity?.name) return '';
  if (activity.kind === 'streaming') return `Streaming ${activity.name}`;
  if (activity.kind === 'listening') return `Listening to ${activity.name}`;
  if (activity.kind === 'watching') return `Watching ${activity.name}`;
  return `Playing ${activity.name}`;
}

export function getGameBadgeMeta(name: string): { color: string; short: string } {
  const found = POPULAR_GAMES.find((g) => g.name.toLowerCase() === name.trim().toLowerCase());
  if (found) return { color: found.color, short: found.short };
  const palette = ['#EF5338', '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const parts = name.trim().split(/\s+/);
  const short =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : name.trim().slice(0, 2).toUpperCase();
  return { color: palette[hash % palette.length], short: short || 'GM' };
}

export interface BootstrapPayload {
  token?: string;
  me: AuthUser;
  users: Record<string, PublicUser>;
  servers: Server[];
  friendships: Friendship[];
  dmThreads: DMThread[];
  presence: Record<string, PresenceStatus>;
  voiceStates: Record<string, VoiceParticipant[]>;
  presets: {
    avatars: string[];
    banners: string[];
  };
  smtpConfigured: boolean;
  officialServer?: OfficialServerSummary | null;
  shopItems?: ShopItem[];
  quests?: Quest[];
  questProgress?: QuestProgress[];
  giveaways?: Giveaway[];
  events?: ServerEvent[];
}

export const STRIKE_LOGO_URL = '/assets/aistudio/Orange_S_Chat_App_Icon_6f8377dd.png';
export const AUTH_HERO_IMAGE = '/src/assets/images/strike_auth_hero_1797762123182.jpg';

export const STATUS_LABELS: Record<PresenceStatus, string> = {
  online: 'Online',
  idle: 'Idle',
  dnd: 'Do Not Disturb',
  invisible: 'Invisible',
  offline: 'Offline',
};

export const STATUS_COLORS: Record<PresenceStatus, string> = {
  online: 'bg-[#16A34A]',
  idle: 'bg-[#D97706]',
  dnd: 'bg-[#DC2626]',
  invisible: 'bg-[#64748B]',
  offline: 'bg-[#4B5563]',
};

export const QUICK_REACTIONS = ['👍', '🔥', '😂', '❤️', '🎯', '👀'];
export const FLARE_EXTRA_REACTIONS = ['🚀', '👑', '💎', '🎮', '✨', '🏆'];

export interface FrameOption {
  id: string;
  label: string;
  minPlan: FlarePlan;
  ringClass: string;
}

export const AVATAR_FRAMES: FrameOption[] = [
  { id: 'none', label: 'None', minPlan: 'free', ringClass: '' },
  {
    id: 'ember',
    label: 'Ember',
    minPlan: 'flare_basic',
    ringClass: 'ring-2 ring-[#EF5338] ring-offset-2 ring-offset-[#1C2029]',
  },
  {
    id: 'solar',
    label: 'Solar Halo',
    minPlan: 'flare',
    ringClass: 'p-[2.5px] bg-gradient-to-tr from-[#FF512F] via-[#F09819] to-[#FFD200]',
  },
  {
    id: 'crimson',
    label: 'Crimson Crest',
    minPlan: 'flare',
    ringClass: 'p-[2.5px] bg-gradient-to-tr from-[#DC2626] via-[#EF5338] to-[#FB923C]',
  },
  {
    id: 'mint',
    label: 'Mint Arc',
    minPlan: 'flare_basic',
    ringClass: 'p-[2px] bg-gradient-to-tr from-[#059669] to-[#34D399]',
  },
  {
    id: 'obsidian',
    label: 'Chrome',
    minPlan: 'flare',
    ringClass: 'p-[2.5px] bg-gradient-to-tr from-[#64748B] via-[#E2E8F0] to-[#334155]',
  },
];

export interface AvatarDecorationOption {
  id: string;
  label: string;
  minPlan: FlarePlan;
  previewColor: string;
}

export const AVATAR_DECORATIONS: AvatarDecorationOption[] = [
  { id: 'none', label: 'None', minPlan: 'free', previewColor: '#374151' },
  { id: 'orbit', label: 'Orbit Ring', minPlan: 'flare_basic', previewColor: '#EF5338' },
  { id: 'glow', label: 'Ember Aura', minPlan: 'flare_basic', previewColor: '#F97316' },
  { id: 'prism', label: 'Prism Spin', minPlan: 'flare', previewColor: '#A855F7' },
  { id: 'flame', label: 'Flare Halo', minPlan: 'flare', previewColor: '#FF512F' },
  { id: 'cyber', label: 'Cyber Pulse', minPlan: 'flare', previewColor: '#06B6D4' },
  { id: 'sparkles', label: 'Starlight', minPlan: 'flare', previewColor: '#FACC15' },
];

export interface ProfileEffectOption {
  id: string;
  label: string;
  desc: string;
  minPlan: FlarePlan;
  previewBg: string;
}

export const PROFILE_EFFECTS: ProfileEffectOption[] = [
  { id: 'none', label: 'None', desc: 'Clean static banner', minPlan: 'free', previewBg: '#1C2029' },
  {
    id: 'aurora',
    label: 'Aurora Drift',
    desc: 'Shimmering northern-lights wash',
    minPlan: 'flare_basic',
    previewBg: 'linear-gradient(120deg, #0ea5e9, #6366f1, #10b981)',
  },
  {
    id: 'sparks',
    label: 'Ember Sparks',
    desc: 'Rising glowing embers',
    minPlan: 'flare_basic',
    previewBg: 'linear-gradient(180deg, #1f1412, #ef5338)',
  },
  {
    id: 'pulse',
    label: 'Solar Pulse',
    desc: 'Breathing radiant glow',
    minPlan: 'flare_basic',
    previewBg: 'radial-gradient(circle, #f59e0b, #1c1917)',
  },
  {
    id: 'rain',
    label: 'Neon Rain',
    desc: 'Angled electric rain streaks',
    minPlan: 'flare',
    previewBg: 'linear-gradient(135deg, #0f172a, #06b6d4)',
  },
  {
    id: 'sakura',
    label: 'Sakura Petals',
    desc: 'Drifting blossom petals',
    minPlan: 'flare',
    previewBg: 'linear-gradient(135deg, #3b1d2e, #f472b6)',
  },
  {
    id: 'confetti',
    label: 'Confetti Glow',
    desc: 'Floating celebratory sparks',
    minPlan: 'flare',
    previewBg: 'linear-gradient(135deg, #1e1b4b, #eab308, #ec4899)',
  },
  {
    id: 'cyber',
    label: 'Cyber Scan',
    desc: 'Animated holo scanlines',
    minPlan: 'flare',
    previewBg: 'linear-gradient(180deg, #090d16, #22d3ee)',
  },
];

export interface NameColorOption {
  id: string;
  label: string;
  minPlan: FlarePlan;
  className: string;
  swatch: string;
}

export const NAME_COLORS: NameColorOption[] = [
  { id: 'default', label: 'Default', minPlan: 'free', className: 'text-white', swatch: '#E8ECF2' },
  {
    id: 'ember',
    label: 'Ember',
    minPlan: 'flare_basic',
    className: 'text-[#FF7A59]',
    swatch: '#FF7A59',
  },
  {
    id: 'gold',
    label: 'Solar Gold',
    minPlan: 'flare',
    className: 'bg-gradient-to-r from-[#F59E0B] via-[#FDE68A] to-[#F97316] bg-clip-text text-transparent',
    swatch: '#F59E0B',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    minPlan: 'flare',
    className: 'bg-gradient-to-r from-[#FF512F] to-[#F09819] bg-clip-text text-transparent',
    swatch: '#FF512F',
  },
  {
    id: 'mint',
    label: 'Mint',
    minPlan: 'flare_basic',
    className: 'text-[#34D399]',
    swatch: '#34D399',
  },
  {
    id: 'ice',
    label: 'Ice',
    minPlan: 'flare',
    className: 'bg-gradient-to-r from-[#93C5FD] to-[#E0F2FE] bg-clip-text text-transparent',
    swatch: '#93C5FD',
  },
];

export const BANNER_GRADIENTS: Array<{ id: string; label: string; value: string; minPlan: FlarePlan }> = [
  { id: 'none', label: 'Solid color', value: 'none', minPlan: 'free' },
  {
    id: 'flame',
    label: 'Strike Flame',
    value: 'linear-gradient(135deg, #FF512F 0%, #F09819 100%)',
    minPlan: 'flare_basic',
  },
  {
    id: 'ember-dusk',
    label: 'Ember Dusk',
    value: 'linear-gradient(135deg, #1E293B 0%, #EF5338 100%)',
    minPlan: 'flare_basic',
  },
  {
    id: 'deep-steel',
    label: 'Deep Steel',
    value: 'linear-gradient(135deg, #0F2027 0%, #2C5364 100%)',
    minPlan: 'flare',
  },
  {
    id: 'plum-dusk',
    label: 'Plum Dusk',
    value: 'linear-gradient(135deg, #42275A 0%, #734B6D 100%)',
    minPlan: 'flare',
  },
  {
    id: 'emerald-mist',
    label: 'Emerald Mist',
    value: 'linear-gradient(135deg, #134E5E 0%, #71B280 100%)',
    minPlan: 'flare',
  },
];

export function hasPlanAccess(userPlan: FlarePlan, required: FlarePlan): boolean {
  const rank: Record<FlarePlan, number> = { free: 0, flare_basic: 1, flare: 2 };
  return (rank[userPlan] ?? 0) >= (rank[required] ?? 0);
}

export function getNameColorClass(nameColorId?: string): string {
  return NAME_COLORS.find((c) => c.id === nameColorId)?.className || 'text-white';
}

export function getServerBoostLevel(boosts: number): { level: number; label: string; nextAt: number } {
  if (boosts >= 6) return { level: 3, label: 'Level 3', nextAt: 6 };
  if (boosts >= 3) return { level: 2, label: 'Level 2', nextAt: 6 };
  if (boosts >= 1) return { level: 1, label: 'Level 1', nextAt: 3 };
  return { level: 0, label: 'No tier', nextAt: 1 };
}

export const PLAN_LABELS: Record<FlarePlan, string> = {
  free: 'Free',
  flare_basic: 'Flare Basic',
  flare: 'Flare',
};

export type PolicyPageId = 'contact' | 'pricing' | 'privacy' | 'terms';

export const SUPPORT_EMAIL = 'tanishqsangwan970@gmail.com';

export interface FlarePlanTier {
  id: FlarePlan;
  name: string;
  tagline: string;
  priceInr: string;
  priceAmount: number;
  billingNote: string;
  perks: string[];
}

export const FLARE_PLAN_TIERS: FlarePlanTier[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Everything to get talking',
    priceInr: '₹0',
    priceAmount: 0,
    billingNote: 'Free forever',
    perks: [
      'Unlimited servers, text & voice channels',
      'Custom avatar & solid profile banner',
      '3 MB image uploads',
      '190-character About me bio',
    ],
  },
  {
    id: 'flare_basic',
    name: 'Flare Basic',
    tagline: 'For everyday regulars',
    priceInr: '₹199',
    priceAmount: 199,
    billingNote: 'per month (INR)',
    perks: [
      'Flare Basic badge beside your name',
      'Gradient profile banners & 2 avatar rings',
      'Ember & Mint display name colors',
      '6 MB image uploads',
    ],
  },
  {
    id: 'flare',
    name: 'Flare',
    tagline: 'For creators & server leaders',
    priceInr: '₹499',
    priceAmount: 499,
    billingNote: 'per month (INR)',
    perks: [
      'All 5 avatar rings & 3 gradient name styles',
      'Full gradient banner collection & 380-char bio',
      '2 Server Boosts included to level up servers',
      '10 MB uploads & extended chat reaction bar',
    ],
  },
];
