import {
  AuthUser,
  BootstrapPayload,
  BuiltInBotDef,
  Channel,
  DMThread,
  EventLocationType,
  Friendship,
  Giveaway,
  Message,
  MessageAttachment,
  OfficialServerSummary,
  PublicUser,
  Quest,
  QuestProgress,
  Server,
  ServerBot,
  ServerEvent,
  ServerInvite,
  ServerRole,
  ServerRolePermissions,
  ServerWebhook,
  ShopItem,
  ShopItemCategory,
  UserActivity,
  UserStatus,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let sessionToken: string | null = null;

export function setAuthToken(token: string | null): void {
  sessionToken = token;
}

export function getAuthToken(): string | null {
  return sessionToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'strike',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  const res = await fetch(path, { ...options, credentials: 'same-origin', headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  requestOtp(email: string) {
    return request<{
      ok: boolean;
      email: string;
      expiresInSec: number;
      deliveryMode?: 'smtp' | 'preview';
      previewCode?: string;
    }>('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  verifyOtp(email: string, code: string) {
    return request<BootstrapPayload & { token: string }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
  },

  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  bootstrap() {
    return request<BootstrapPayload>('/api/bootstrap');
  },

  getOfficialServer() {
    return request<{ officialServer: OfficialServerSummary | null }>('/api/servers/official');
  },

  uploadImage(dataUrl: string, filename: string) {
    return request<MessageAttachment>('/api/uploads', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename }),
    });
  },

  updateProfile(patch: {
    displayName?: string;
    username?: string;
    avatarUrl?: string;
    avatarFrame?: string;
    avatarDecoration?: string;
    profileEffect?: string;
    nameColor?: string;
    bannerColor?: string;
    bannerGradient?: string;
    profileBadge?: string;
    bio?: string;
    pronouns?: string;
    customStatus?: string;
    status?: UserStatus;
    activity?: UserActivity | null;
    gameCollection?: string[];
    completeProfile?: boolean;
  }) {
    return request<{ me: AuthUser; user: PublicUser }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  getEconomy() {
    return request<{
      me: AuthUser;
      shopItems: ShopItem[];
      quests: Quest[];
      questProgress: QuestProgress[];
      giveaways: Giveaway[];
    }>('/api/economy');
  },

  buyShopItem(itemId: string) {
    return request<{ me: AuthUser; user: PublicUser; item: ShopItem }>(`/api/shop/${itemId}/buy`, {
      method: 'POST',
    });
  },

  createShopItem(payload: {
    name: string;
    description: string;
    category: ShopItemCategory;
    rewardValue: string;
    cost: number;
  }) {
    return request<{ item: ShopItem; shopItems: ShopItem[] }>('/api/owner/shop', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteShopItem(itemId: string) {
    return request<{ shopItems: ShopItem[] }>(`/api/owner/shop/${itemId}`, { method: 'DELETE' });
  },

  createQuest(payload: {
    title: string;
    gameName: string;
    description: string;
    durationMinutes: number;
    rewardSparks: number;
    actionUrl?: string;
  }) {
    return request<{ quest: Quest; quests: Quest[] }>('/api/owner/quests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateQuest(
    questId: string,
    patch: Partial<{
      title: string;
      gameName: string;
      description: string;
      durationMinutes: number;
      rewardSparks: number;
      actionUrl: string;
      active: boolean;
    }>,
  ) {
    return request<{ quest: Quest; quests: Quest[] }>(`/api/owner/quests/${questId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteQuest(questId: string) {
    return request<{ quests: Quest[] }>(`/api/owner/quests/${questId}`, { method: 'DELETE' });
  },

  startQuest(questId: string) {
    return request<{ progress: QuestProgress }>(`/api/quests/${questId}/start`, { method: 'POST' });
  },

  claimQuest(questId: string) {
    return request<{ me: AuthUser; user: PublicUser; progress: QuestProgress; earned: number }>(
      `/api/quests/${questId}/claim`,
      { method: 'POST' },
    );
  },

  createGiveaway(payload: {
    title: string;
    description: string;
    rewardSparks: number;
    winnerCount: number;
    durationMinutes: number;
    serverId?: string;
    channelId?: string;
  }) {
    return request<{ giveaway: Giveaway; giveaways: Giveaway[] }>('/api/owner/giveaways', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  enterGiveaway(giveawayId: string) {
    return request<{ giveaway: Giveaway }>(`/api/giveaways/${giveawayId}/enter`, { method: 'POST' });
  },

  drawGiveaway(giveawayId: string) {
    return request<{ giveaway: Giveaway; giveaways: Giveaway[] }>(`/api/owner/giveaways/${giveawayId}/draw`, {
      method: 'POST',
    });
  },

  deleteGiveaway(giveawayId: string) {
    return request<{ ok: boolean; giveaways: Giveaway[] }>(`/api/owner/giveaways/${giveawayId}`, {
      method: 'DELETE',
    });
  },

  grantSparks(payload: { userId?: string; query?: string; amount: number }) {
    return request<{ user: PublicUser; sparks: number }>('/api/owner/sparks/grant', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  setFlarePlan(plan: 'free' | 'flare_basic' | 'flare') {
    return request<{ me: AuthUser; user: PublicUser }>('/api/flare/plan', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    });
  },

  toggleServerBoost(serverId: string) {
    return request<{ server: Server; me: AuthUser; user: PublicUser }>(`/api/servers/${serverId}/boost`, {
      method: 'POST',
    });
  },

  createServer(payload: { name: string; description?: string; iconUrl?: string; accentColor?: string }) {
    return request<{ server: Server }>('/api/servers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateServer(
    serverId: string,
    patch: {
      name?: string;
      description?: string;
      iconUrl?: string;
      accentColor?: string;
      bannerColor?: string;
      verificationLevel?: 'none' | 'low' | 'medium' | 'high';
      explicitFilter?: 'disabled' | 'members_without_roles' | 'all_members';
      defaultNotifications?: 'all' | 'mentions';
      systemChannelId?: string;
      defaultSlowmodeSec?: number;
    },
  ) {
    return request<{ server: Server }>(`/api/servers/${serverId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteServer(serverId: string) {
    return request<{ ok: boolean }>(`/api/servers/${serverId}`, { method: 'DELETE' });
  },

  leaveServer(serverId: string) {
    return request<{ ok: boolean }>(`/api/servers/${serverId}/leave`, { method: 'POST' });
  },

  listServerInvites(serverId: string) {
    return request<{ invites: ServerInvite[] }>(`/api/servers/${serverId}/invites`);
  },

  revokeServerInvite(serverId: string, code: string) {
    return request<{ invites: ServerInvite[]; server: Server }>(`/api/servers/${serverId}/invites/${code}`, {
      method: 'DELETE',
    });
  },

  rotateInvite(serverId: string) {
    return request<{ invite: ServerInvite; server: Server }>(`/api/servers/${serverId}/invites`, {
      method: 'POST',
    });
  },

  createRole(
    serverId: string,
    payload: { name: string; color: string; hoist: boolean; permissions: ServerRolePermissions },
  ) {
    return request<{ role: ServerRole; server: Server }>(`/api/servers/${serverId}/roles`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateRole(
    serverId: string,
    roleId: string,
    patch: Partial<{ name: string; color: string; hoist: boolean; permissions: ServerRolePermissions }>,
  ) {
    return request<{ server: Server }>(`/api/servers/${serverId}/roles/${roleId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteRole(serverId: string, roleId: string) {
    return request<{ server: Server }>(`/api/servers/${serverId}/roles/${roleId}`, {
      method: 'DELETE',
    });
  },

  addServerEmoji(serverId: string, payload: { name: string; url: string }) {
    return request<{ server: Server }>(`/api/servers/${serverId}/emojis`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteServerEmoji(serverId: string, emojiId: string) {
    return request<{ server: Server }>(`/api/servers/${serverId}/emojis/${emojiId}`, {
      method: 'DELETE',
    });
  },

  updateServerMember(
    serverId: string,
    userId: string,
    patch: { role?: 'admin' | 'member'; roleIds?: string[]; nickname?: string },
  ) {
    return request<{ server: Server }>(`/api/servers/${serverId}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  kickMember(serverId: string, userId: string) {
    return request<{ server: Server }>(`/api/servers/${serverId}/members/${userId}/kick`, {
      method: 'POST',
    });
  },

  banMember(serverId: string, userId: string, reason?: string) {
    return request<{ server: Server }>(`/api/servers/${serverId}/members/${userId}/ban`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  unbanMember(serverId: string, userId: string) {
    return request<{ server: Server }>(`/api/servers/${serverId}/bans/${userId}`, {
      method: 'DELETE',
    });
  },

  joinByInvite(code: string) {
    return request<{ server: Server; users: Record<string, PublicUser> }>('/api/invites/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  createChannel(
    serverId: string,
    payload: { name: string; type: 'text' | 'voice'; category?: string; topic?: string },
  ) {
    return request<{ channel: Channel; server: Server }>(`/api/servers/${serverId}/channels`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateChannel(
    serverId: string,
    channelId: string,
    patch: {
      name?: string;
      category?: string;
      topic?: string;
      slowmodeSec?: number;
      move?: 'up' | 'down';
    },
  ) {
    return request<{ server: Server }>(`/api/servers/${serverId}/channels/${channelId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteChannel(serverId: string, channelId: string) {
    return request<{ server: Server }>(`/api/servers/${serverId}/channels/${channelId}`, {
      method: 'DELETE',
    });
  },

  getMessages(scopeType: 'channel' | 'dm', targetId: string, query?: string) {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return request<{ messages: Message[] }>(`/api/messages/${scopeType}/${targetId}${qs}`);
  },

  sendMessage(
    scopeType: 'channel' | 'dm',
    targetId: string,
    payload: { content: string; replyToId?: string; attachment?: MessageAttachment },
  ) {
    return request<{ message: Message }>(`/api/messages/${scopeType}/${targetId}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  editMessage(
    scopeType: 'channel' | 'dm',
    targetId: string,
    messageId: string,
    payload: { content?: string; pinned?: boolean },
  ) {
    return request<{ message: Message }>(`/api/messages/${scopeType}/${targetId}/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  toggleReaction(scopeType: 'channel' | 'dm', targetId: string, messageId: string, emoji: string) {
    return request<{ message: Message }>(`/api/messages/${scopeType}/${targetId}/${messageId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
  },

  deleteMessage(scopeType: 'channel' | 'dm', targetId: string, messageId: string) {
    return request<{ ok: boolean }>(`/api/messages/${scopeType}/${targetId}/${messageId}`, {
      method: 'DELETE',
    });
  },

  sendFriendRequest(query: string) {
    return request<{ friendship: Friendship; targetUser: PublicUser }>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },

  respondFriend(friendshipId: string, action: 'accept' | 'decline' | 'remove') {
    return request<{ friendship?: Friendship; ok?: boolean }>(`/api/friends/${friendshipId}`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    });
  },

  openDm(userId: string) {
    return request<{ thread: DMThread; targetUser: PublicUser }>('/api/dms', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  searchDirectory(q: string) {
    return request<{ users: PublicUser[] }>(`/api/users/directory?q=${encodeURIComponent(q)}`);
  },

  // Integrations: Webhooks & Bots
  getServerIntegrations(serverId: string) {
    return request<{
      webhooks: ServerWebhook[];
      bots: ServerBot[];
      botDirectory: BuiltInBotDef[];
      canManage: boolean;
    }>(`/api/servers/${serverId}/integrations`);
  },

  createWebhook(serverId: string, payload: { name: string; channelId: string; avatarUrl?: string }) {
    return request<{ webhook: ServerWebhook }>(`/api/servers/${serverId}/webhooks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteWebhook(serverId: string, webhookId: string) {
    return request<{ ok: boolean }>(`/api/servers/${serverId}/webhooks/${webhookId}`, {
      method: 'DELETE',
    });
  },

  testWebhook(serverId: string, webhookId: string, content?: string) {
    return request<{ message: Message; webhook: ServerWebhook }>(
      `/api/servers/${serverId}/webhooks/${webhookId}/test`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      },
    );
  },

  addDirectoryBot(serverId: string, directoryBotId: string) {
    return request<{ bot: ServerBot }>(`/api/servers/${serverId}/bots`, {
      method: 'POST',
      body: JSON.stringify({ directoryBotId }),
    });
  },

  createCustomBot(
    serverId: string,
    payload: { name: string; description: string; prefix: string; avatarColor: string },
  ) {
    return request<{ bot: ServerBot }>(`/api/servers/${serverId}/bots`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateBot(serverId: string, botId: string, patch: { enabled?: boolean; name?: string; prefix?: string }) {
    return request<{ bot: ServerBot }>(`/api/servers/${serverId}/bots/${botId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteBot(serverId: string, botId: string) {
    return request<{ ok: boolean }>(`/api/servers/${serverId}/bots/${botId}`, {
      method: 'DELETE',
    });
  },

  // Server Events
  getServerEvents(serverId: string) {
    return request<{ events: ServerEvent[] }>(`/api/servers/${serverId}/events`);
  },

  createServerEvent(
    serverId: string,
    payload: {
      title: string;
      description: string;
      locationType: EventLocationType;
      channelId?: string;
      externalLocation?: string;
      startsAt: string;
      endsAt?: string;
      coverColor: string;
    },
  ) {
    return request<{ event: ServerEvent }>(`/api/servers/${serverId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleEventInterested(serverId: string, eventId: string) {
    return request<{ event: ServerEvent }>(`/api/servers/${serverId}/events/${eventId}/interested`, {
      method: 'POST',
    });
  },

  deleteServerEvent(serverId: string, eventId: string) {
    return request<{ ok: boolean }>(`/api/servers/${serverId}/events/${eventId}`, {
      method: 'DELETE',
    });
  },

  // Media picker (GIFs & Memes)
  getGifs(query = '') {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return request<{
      items: Array<{ id: string; title: string; url: string; previewUrl: string; source: string }>;
    }>(`/api/media/gifs${qs}`);
  },

  getMemes(query = '', mode: 'fresh' | 'templates' = 'fresh') {
    const params = new URLSearchParams({ mode });
    if (query.trim()) params.set('q', query.trim());
    return request<{
      items: Array<{ id: string; title: string; url: string; previewUrl: string; source: string }>;
    }>(`/api/media/memes?${params.toString()}`);
  },
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}
