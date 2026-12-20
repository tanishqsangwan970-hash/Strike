import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import nodemailer from 'nodemailer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ActivityKind,
  ALLOWED_FRAMES,
  ALLOWED_GRADIENTS,
  ALLOWED_NAME_COLORS,
  BANNER_COLORS,
  buildOfficialServerSummary,
  BUILT_IN_BOTS,
  ChannelRecord,
  EventLocationType,
  FlarePlan,
  FriendshipRecord,
  GiveawayRecord,
  loadDatabase,
  messageBucketKey,
  MessageRecord,
  OFFICIAL_OWNER_EMAIL,
  PRESET_AVATARS,
  QuestRecord,
  sanitizePublicUser,
  saveDatabase,
  ServerBotRecord,
  ServerEventRecord,
  ServerRecord,
  ShopItemCategory,
  ShopItemRecord,
  UPLOADS_DIR,
  UserRecord,
  UserStatus,
  WebhookRecord,
  generateInviteCode,
  generateTag,
  getDmThreadId,
} from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE_NAME = 'strike_session';
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
const SESSION_MAX_AGE_SEC = Math.floor(SESSION_TTL_MS / 1000);
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 25 * 1000; // 25 seconds
const MAX_OTP_ATTEMPTS = 5;
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-z0-9_.]{2,24}$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

interface OtpChallenge {
  email: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

interface AuthedRequest extends Request {
  authUser?: UserRecord;
  sessionToken?: string;
}

interface WsClient {
  socket: WebSocket;
  userId: string;
  voiceChannelId?: string;
  muted: boolean;
  deafened: boolean;
}

const db = loadDatabase();
if (!db.sessions) db.sessions = {};
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || db.sessionSecret || crypto.randomBytes(32).toString('hex');
if (!db.sessionSecret) {
  db.sessionSecret = SESSION_SECRET;
  saveDatabase(db);
}
const otpChallenges = new Map<string, OtpChallenge>();
const wsClients = new Set<WsClient>();

// Clean up expired OTP challenges periodically
setInterval(() => {
  const now = Date.now();
  for (const [email, challenge] of otpChallenges.entries()) {
    if (challenge.expiresAt < now) {
      otpChallenges.delete(email);
    }
  }
}, 60 * 1000).unref();

function hashWithSalt(value: string, salt: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`${salt}:${value}`).digest('hex');
}

function hashToken(token: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const email = input.trim().toLowerCase();
  if (email.length > 160 || !EMAIL_RE.test(email)) return null;
  return email;
}

function isValidImageUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  if (
    url.startsWith('/api/uploads/') ||
    url.startsWith('/src/assets/') ||
    url.startsWith('/assets/aistudio/')
  ) {
    return !url.includes('..') && !url.includes('\\');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeChannelName(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

function sanitizeCategoryName(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
}

async function sendOtpEmail(email: string, code: string): Promise<{ sent: boolean; mode: 'smtp' | 'preview' }> {
  if (!isSmtpConfigured()) {
    return { sent: false, mode: 'preview' };
  }
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT?.trim() || 587);
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();
  const from = process.env.SMTP_FROM?.trim() || user;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from,
    to: email,
    subject: `${code} is your Strike verification code`,
    text: `Your Strike verification code is ${code}. It expires in 5 minutes.`,
    html: `<div style="font-family:sans-serif;background:#12141a;color:#e8ecf2;padding:32px;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#ef5338;">Strike</h2>
      <p style="margin:0 0 16px;color:#b4bccb;">Use the verification code below to sign in to your account. It expires in 5 minutes.</p>
      <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:16px 24px;background:#1c2029;border-radius:8px;display:inline-block;color:#ffffff;">${code}</div>
    </div>`,
  });
  return { sent: true, mode: 'smtp' };
}

function detectImageExtension(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;
  // PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { ext: '.png', mime: 'image/png' };
  }
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // GIF
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) {
    return { ext: '.gif', mime: 'image/gif' };
  }
  // WEBP (RIFF....WEBP)
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

function getOnlineUserIds(): Set<string> {
  const online = new Set<string>();
  for (const client of wsClients) {
    const user = db.users[client.userId];
    if (user && user.status !== 'invisible') {
      online.add(client.userId);
    }
  }
  return online;
}

function getUserPresenceMap() {
  const onlineIds = getOnlineUserIds();
  const map: Record<string, UserStatus | 'offline'> = {};
  for (const user of Object.values(db.users)) {
    map[user.id] = onlineIds.has(user.id) ? user.status : 'offline';
  }
  return map;
}

function getVoiceStateSnapshot() {
  const byChannel: Record<string, Array<{ userId: string; muted: boolean; deafened: boolean }>> = {};
  for (const client of wsClients) {
    if (!client.voiceChannelId) continue;
    if (!byChannel[client.voiceChannelId]) {
      byChannel[client.voiceChannelId] = [];
    }
    const existing = byChannel[client.voiceChannelId].find((p) => p.userId === client.userId);
    if (!existing) {
      byChannel[client.voiceChannelId].push({
        userId: client.userId,
        muted: client.muted,
        deafened: client.deafened,
      });
    }
  }
  return byChannel;
}

function sendJson(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastToAll(payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const client of wsClients) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(raw);
    }
  }
}

function broadcastToUsers(userIds: Iterable<string>, payload: unknown): void {
  const targetSet = new Set(userIds);
  const raw = JSON.stringify(payload);
  for (const client of wsClients) {
    if (targetSet.has(client.userId) && client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(raw);
    }
  }
}

function broadcastToServer(serverId: string, payload: unknown): void {
  const server = db.servers[serverId];
  if (!server) return;
  broadcastToUsers(
    server.members.map((m) => m.userId),
    payload,
  );
}

function findServerByChannel(channelId: string): { server: ServerRecord; channel: ChannelRecord } | null {
  for (const server of Object.values(db.servers)) {
    const channel = server.channels.find((c) => c.id === channelId);
    if (channel) return { server, channel };
  }
  return null;
}

function isMember(server: ServerRecord, userId: string): boolean {
  return server.members.some((m) => m.userId === userId);
}

function getMemberRole(server: ServerRecord, userId: string): 'owner' | 'admin' | 'member' | null {
  return server.members.find((m) => m.userId === userId)?.role ?? null;
}

function isOwnerUser(user: UserRecord): boolean {
  return user.email.toLowerCase() === OFFICIAL_OWNER_EMAIL.toLowerCase();
}

function sanitizeAuthUser(user: UserRecord) {
  return {
    ...sanitizePublicUser(user),
    email: user.email,
    sparks: typeof user.sparks === 'number' ? user.sparks : 0,
    isOwner: isOwnerUser(user),
  };
}

function hasShopUnlock(user: UserRecord, category: ShopItemCategory, rewardValue: string): boolean {
  if (isOwnerUser(user)) return true;
  const owned = Array.isArray(user.ownedItemIds) ? user.ownedItemIds : [];
  if (owned.length === 0) return false;
  return Object.values(db.shopItems || {}).some(
    (item) =>
      owned.includes(item.id) &&
      item.category === category &&
      item.rewardValue === rewardValue,
  );
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildUserBootstrap(user: UserRecord) {
  const servers = Object.values(db.servers).filter((s) => isMember(s, user.id));
  const friendships = Object.values(db.friendships).filter(
    (f) => f.requesterId === user.id || f.recipientId === user.id,
  );
  const dmThreads = Object.values(db.dmThreads).filter((t) => t.participantIds.includes(user.id));

  // Collect all relevant users (members of user's servers, friends, DM partners, self)
  const visibleUserIds = new Set<string>([user.id]);
  for (const server of servers) {
    for (const member of server.members) {
      visibleUserIds.add(member.userId);
    }
  }
  for (const f of friendships) {
    visibleUserIds.add(f.requesterId);
    visibleUserIds.add(f.recipientId);
  }
  for (const t of dmThreads) {
    visibleUserIds.add(t.participantIds[0]);
    visibleUserIds.add(t.participantIds[1]);
  }

  const users: Record<string, ReturnType<typeof sanitizePublicUser>> = {};
  for (const uid of visibleUserIds) {
    const u = db.users[uid];
    if (u) users[uid] = sanitizePublicUser(u);
  }

  const presence = getUserPresenceMap();
  const visiblePresence: Record<string, UserStatus | 'offline'> = {};
  for (const uid of visibleUserIds) {
    visiblePresence[uid] = presence[uid] || 'offline';
  }

  return {
    me: sanitizeAuthUser(user),
    users,
    servers,
    friendships,
    dmThreads,
    presence: visiblePresence,
    voiceStates: getVoiceStateSnapshot(),
    presets: {
      avatars: PRESET_AVATARS,
      banners: BANNER_COLORS,
    },
    smtpConfigured: isSmtpConfigured(),
    officialServer: buildOfficialServerSummary(db),
    shopItems: Object.values(db.shopItems || {}),
    quests: Object.values(db.quests || {}),
    questProgress: Object.values(db.questProgress || {}).filter((p) => p.userId === user.id),
    giveaways: Object.values(db.giveaways || {}),
    events: Object.values(db.events || {}).filter((ev) =>
      servers.some((s) => s.id === ev.serverId),
    ),
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: http.IncomingMessage): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https' || ('encrypted' in req.socket && Boolean((req.socket as { encrypted?: boolean }).encrypted));
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

const SESSION_RENEW_THRESHOLD_MS = 60 * 24 * 60 * 60 * 1000; // renew if under 60 days left

function getSessionFromToken(token: string | undefined): { user: UserRecord; renewed: boolean } | null {
  if (!token || token.length < 20) return null;
  const tokenHash = hashToken(token);
  const store = db.sessions || {};
  const session = store[tokenHash];
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt < now) {
    delete store[tokenHash];
    saveDatabase(db);
    return null;
  }
  const user = db.users[session.userId];
  if (!user) return null;
  let renewed = false;
  if (session.expiresAt - now < SESSION_RENEW_THRESHOLD_MS) {
    session.expiresAt = now + SESSION_TTL_MS;
    saveDatabase(db);
    renewed = true;
  }
  return { user, renewed };
}

function isSafeCookieMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'strike') {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (typeof origin === 'string' && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const cookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] || '';
  const token = bearerToken || cookieToken;
  const usedCookie = !bearerToken && Boolean(cookieToken);

  if (usedCookie && !isSafeCookieMutation(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }

  const resolved = getSessionFromToken(token);
  if (!resolved) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  if (resolved.renewed && usedCookie) {
    setSessionCookie(req, res, token);
  }
  req.authUser = resolved.user;
  req.sessionToken = token;
  next();
}

function createOrFetchUserByEmail(email: string): UserRecord {
  const existing = Object.values(db.users).find((u) => u.email === email);
  if (existing) {
    return existing;
  }

  const localPart = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.]/g, '') || 'player';
  const baseUsername = localPart.slice(0, 20).padEnd(2, 'x');
  const displayName = email
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 28);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const newUser: UserRecord = {
    id,
    email,
    username: baseUsername,
    tag: generateTag(),
    displayName: displayName || baseUsername,
    avatarUrl: PRESET_AVATARS[crypto.randomInt(0, PRESET_AVATARS.length)],
    avatarFrame: 'none',
    nameColor: 'default',
    bannerColor: BANNER_COLORS[crypto.randomInt(0, BANNER_COLORS.length)],
    bannerGradient: 'none',
    bio: '',
    pronouns: '',
    customStatus: '',
    status: 'online',
    plan: 'free',
    availableBoosts: 0,
    boostedServerIds: [],
    profileCompleted: false,
    createdAt: now,
  };

  db.users[id] = newUser;
  saveDatabase(db);
  return newUser;
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
app.use(express.json({ limit: '15mb' }));

// Safe uploaded media endpoint
app.get('/api/uploads/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]+\.(png|jpg|gif|webp)$/i.test(filename)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  if (!fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

// Upload image (avatars & chat attachments)
app.post('/api/uploads', requireAuth, (req: AuthedRequest, res) => {
  const { dataUrl, filename } = req.body || {};
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    res.status(400).json({ error: 'Please select a PNG, JPG, WEBP, or GIF image.' });
    return;
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    res.status(400).json({ error: 'Malformed image payload.' });
    return;
  }
  const base64 = dataUrl.slice(commaIdx + 1);
  const buffer = Buffer.from(base64, 'base64');
  const plan = req.authUser?.plan || 'free';
  const maxBytes =
    plan === 'flare' ? 10 * 1024 * 1024 : plan === 'flare_basic' ? 6 * 1024 * 1024 : MAX_UPLOAD_BYTES;
  if (buffer.length === 0 || buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    res.status(400).json({ error: `Image must be smaller than ${maxMb} MB on your current plan.` });
    return;
  }
  const detected = detectImageExtension(buffer);
  if (!detected) {
    res.status(400).json({ error: 'Only PNG, JPG, GIF, and WEBP image files are supported.' });
    return;
  }
  const storedName = `${crypto.randomUUID()}${detected.ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }
  fs.writeFileSync(targetPath, buffer);
  res.json({
    url: `/api/uploads/${storedName}`,
    name: typeof filename === 'string' ? filename.slice(0, 80) : `image${detected.ext}`,
    type: detected.mime,
  });
});

// Step 1: Request Email OTP
app.post('/api/auth/request-otp', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!email) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const existing = otpChallenges.get(email);
  const now = Date.now();
  if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
    res.status(429).json({ error: `Please wait ${waitSec}s before requesting a new code.` });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashWithSalt(code, salt);

  otpChallenges.set(email, {
    email,
    codeHash,
    salt,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  });

  try {
    const delivery = await sendOtpEmail(email, code);
    res.json({
      ok: true,
      email,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      deliveryMode: delivery.mode,
      // Only include previewCode when SMTP is not configured so the user can test in preview
      previewCode: delivery.mode === 'preview' ? code : undefined,
    });
  } catch (err) {
    console.error('OTP email send failed:', err);
    otpChallenges.delete(email);
    res.status(502).json({ error: 'Could not send verification email. Check your SMTP settings.' });
  }
});

// Step 2: Verify Email OTP & issue server-verified Bearer token
app.post('/api/auth/verify-otp', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '') : '';
  if (!email || code.length !== 6) {
    res.status(400).json({ error: 'Enter the 6-digit verification code sent to your email.' });
    return;
  }

  const challenge = otpChallenges.get(email);
  if (!challenge) {
    res.status(400).json({ error: 'No active code found for this email. Request a new code.' });
    return;
  }
  if (Date.now() > challenge.expiresAt) {
    otpChallenges.delete(email);
    res.status(400).json({ error: 'Verification code expired. Please request a new one.' });
    return;
  }
  if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
    otpChallenges.delete(email);
    res.status(429).json({ error: 'Too many incorrect attempts. Request a new verification code.' });
    return;
  }

  const candidateHash = hashWithSalt(code, challenge.salt);
  if (!safeEqualHex(candidateHash, challenge.codeHash)) {
    challenge.attempts += 1;
    res.status(401).json({
      error: `Invalid code. ${MAX_OTP_ATTEMPTS - challenge.attempts} attempts remaining.`,
    });
    return;
  }

  otpChallenges.delete(email);
  const user = createOrFetchUserByEmail(email);
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const now = Date.now();
  if (!db.sessions) db.sessions = {};
  db.sessions[tokenHash] = {
    tokenHash,
    userId: user.id,
    email: user.email,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  saveDatabase(db);
  setSessionCookie(req, res, token);

  res.json({
    token,
    ...buildUserBootstrap(user),
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken && db.sessions) {
    delete db.sessions[hashToken(req.sessionToken)];
    saveDatabase(db);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken) {
    setSessionCookie(req, res, req.sessionToken);
  }
  res.json(buildUserBootstrap(req.authUser!));
});

app.get('/api/servers/official', requireAuth, (_req: AuthedRequest, res) => {
  res.json({ officialServer: buildOfficialServerSummary(db) });
});

// Setup or update profile / avatar / banner / status
app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body || {};

  if (body.displayName !== undefined) {
    const val = String(body.displayName).trim().slice(0, 32);
    if (val.length < 1) {
      res.status(400).json({ error: 'Display name cannot be empty.' });
      return;
    }
    user.displayName = val;
  }

  if (body.username !== undefined) {
    const val = String(body.username).trim().toLowerCase();
    if (!USERNAME_RE.test(val)) {
      res.status(400).json({
        error: 'Username must be 2–24 characters using letters, numbers, underscores, or dots.',
      });
      return;
    }
    // Check uniqueness for same username#tag pair
    const conflict = Object.values(db.users).find(
      (u) => u.id !== user.id && u.username === val && u.tag === user.tag,
    );
    if (conflict) {
      user.tag = generateTag();
    }
    user.username = val;
  }

  if (body.avatarUrl !== undefined) {
    if (!isValidImageUrl(body.avatarUrl)) {
      res.status(400).json({ error: 'Invalid avatar image URL.' });
      return;
    }
    user.avatarUrl = body.avatarUrl;
  }

  if (body.bannerColor !== undefined) {
    if (typeof body.bannerColor === 'string' && HEX_COLOR_RE.test(body.bannerColor)) {
      user.bannerColor = body.bannerColor;
    }
  }

  if (body.avatarFrame !== undefined) {
    const frame = String(body.avatarFrame);
    if ((ALLOWED_FRAMES as readonly string[]).includes(frame)) {
      const requiresFlare = frame === 'solar' || frame === 'crimson' || frame === 'obsidian';
      const requiresBasic = frame === 'ember' || frame === 'mint';
      const unlocked =
        frame === 'none' || isOwnerUser(user) || hasShopUnlock(user, 'frame', frame);
      if (!unlocked && requiresFlare && user.plan !== 'flare') {
        res.status(403).json({ error: 'Upgrade to Flare or buy this ring in the Spark Shop.' });
        return;
      }
      if (!unlocked && requiresBasic && user.plan === 'free') {
        res.status(403).json({ error: 'Activate Flare Basic or buy this ring in the Spark Shop.' });
        return;
      }
      user.avatarFrame = frame;
    }
  }

  if (body.avatarDecoration !== undefined) {
    const deco = String(body.avatarDecoration);
    const flareBasicDecos = ['orbit', 'glow'];
    const flareDecos = ['prism', 'flame', 'cyber', 'sparkles'];
    if (deco === 'none' || flareBasicDecos.includes(deco) || flareDecos.includes(deco)) {
      const unlocked = deco === 'none' || isOwnerUser(user);
      if (!unlocked && flareDecos.includes(deco) && user.plan !== 'flare') {
        res.status(403).json({ error: 'Upgrade to Flare to equip this animated avatar decoration.' });
        return;
      }
      if (!unlocked && flareBasicDecos.includes(deco) && user.plan === 'free') {
        res.status(403).json({ error: 'Activate Flare Basic or Flare to equip avatar decorations.' });
        return;
      }
      user.avatarDecoration = deco;
    }
  }

  if (body.profileEffect !== undefined) {
    const fx = String(body.profileEffect);
    const flareBasicFx = ['aurora', 'sparks', 'pulse'];
    const flareFx = ['rain', 'sakura', 'confetti', 'cyber'];
    if (fx === 'none' || flareBasicFx.includes(fx) || flareFx.includes(fx)) {
      const unlocked = fx === 'none' || isOwnerUser(user);
      if (!unlocked && flareFx.includes(fx) && user.plan !== 'flare') {
        res.status(403).json({ error: 'Upgrade to Flare to equip this animated profile effect.' });
        return;
      }
      if (!unlocked && flareBasicFx.includes(fx) && user.plan === 'free') {
        res.status(403).json({ error: 'Activate Flare Basic or Flare to equip profile animations.' });
        return;
      }
      user.profileEffect = fx;
    }
  }

  if (body.nameColor !== undefined) {
    const color = String(body.nameColor);
    if ((ALLOWED_NAME_COLORS as readonly string[]).includes(color)) {
      const requiresFlare = color === 'gold' || color === 'sunset' || color === 'ice';
      const requiresBasic = color === 'ember' || color === 'mint';
      const unlocked =
        color === 'default' || isOwnerUser(user) || hasShopUnlock(user, 'name_color', color);
      if (!unlocked && requiresFlare && user.plan !== 'flare') {
        res.status(403).json({ error: 'Upgrade to Flare or buy this name color in the Spark Shop.' });
        return;
      }
      if (!unlocked && requiresBasic && user.plan === 'free') {
        res.status(403).json({ error: 'Activate Flare Basic or buy this name color in the Spark Shop.' });
        return;
      }
      user.nameColor = color;
    }
  }

  if (body.bannerGradient !== undefined) {
    const grad = String(body.bannerGradient);
    if ((ALLOWED_GRADIENTS as readonly string[]).includes(grad)) {
      const unlocked =
        grad === 'none' || isOwnerUser(user) || hasShopUnlock(user, 'banner', grad);
      if (!unlocked && user.plan === 'free') {
        res.status(403).json({ error: 'Gradient profile banners require Flare or a Spark Shop unlock.' });
        return;
      }
      user.bannerGradient = grad;
    }
  }

  if (body.profileBadge !== undefined) {
    const badge = String(body.profileBadge).trim().slice(0, 24);
    if (!badge || hasShopUnlock(user, 'badge', badge)) {
      user.profileBadge = badge;
    } else {
      res.status(403).json({ error: 'Unlock this badge in the Spark Shop first.' });
      return;
    }
  }

  if (body.bio !== undefined) {
    const maxBio = user.plan === 'flare' || isOwnerUser(user) ? 380 : 190;
    user.bio = String(body.bio).trim().slice(0, maxBio);
  }

  if (body.pronouns !== undefined) {
    user.pronouns = String(body.pronouns).trim().slice(0, 32);
  }

  if (body.customStatus !== undefined) {
    user.customStatus = String(body.customStatus).trim().slice(0, 64);
  }

  if (body.status !== undefined) {
    const allowed: UserStatus[] = ['online', 'idle', 'dnd', 'invisible'];
    if (allowed.includes(body.status)) {
      user.status = body.status;
    }
  }

  if (body.activity !== undefined) {
    if (body.activity === null) {
      user.activity = null;
    } else if (typeof body.activity === 'object' && body.activity) {
      const act = body.activity as Record<string, unknown>;
      const name = String(act.name || '').trim().slice(0, 64);
      const validKinds: ActivityKind[] = ['playing', 'streaming', 'listening', 'watching'];
      const kind = validKinds.includes(act.kind as ActivityKind)
        ? (act.kind as ActivityKind)
        : 'playing';
      if (!name) {
        user.activity = null;
      } else {
        user.activity = {
          name,
          kind,
          details: act.details ? String(act.details).trim().slice(0, 64) : undefined,
          state: act.state ? String(act.state).trim().slice(0, 64) : undefined,
          startedAt:
            user.activity && user.activity.name.toLowerCase() === name.toLowerCase()
              ? user.activity.startedAt
              : new Date().toISOString(),
        };
      }
    }
  }

  if (body.gameCollection !== undefined && Array.isArray(body.gameCollection)) {
    const cleanedGames: string[] = [];
    const seen = new Set<string>();
    for (const entry of body.gameCollection) {
      const g = String(entry || '').trim().slice(0, 48);
      if (g && !seen.has(g.toLowerCase())) {
        seen.add(g.toLowerCase());
        cleanedGames.push(g);
      }
      if (cleanedGames.length >= 6) break;
    }
    user.gameCollection = cleanedGames;
  }

  if (body.completeProfile === true) {
    user.profileCompleted = true;
  }

  saveDatabase(db);
  const publicUser = sanitizePublicUser(user);
  broadcastToAll({ type: 'user:updated', user: publicUser });
  const onlineIds = getOnlineUserIds();
  broadcastToAll({
    type: 'presence:update',
    userId: user.id,
    status: onlineIds.has(user.id) ? user.status : 'offline',
  });

  res.json({ me: sanitizeAuthUser(user), user: publicUser });
});

// Flare membership plan switching (preview unlock, persisted per account)
app.post('/api/flare/plan', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const plan = req.body?.plan as FlarePlan;
  if (plan !== 'free' && plan !== 'flare_basic' && plan !== 'flare') {
    res.status(400).json({ error: 'Invalid Flare plan.' });
    return;
  }

  user.plan = plan;
  if (plan === 'flare') {
    const used = user.boostedServerIds?.length || 0;
    user.availableBoosts = Math.max(0, 2 - used);
  } else {
    // Release active boosts when downgrading below Flare
    for (const sid of user.boostedServerIds || []) {
      const srv = db.servers[sid];
      if (srv) {
        srv.boostedBy = srv.boostedBy.filter((id) => id !== user.id);
        srv.boosts = srv.boostedBy.length;
        broadcastToServer(srv.id, { type: 'server:updated', server: srv });
      }
    }
    user.boostedServerIds = [];
    user.availableBoosts = 0;
    if (plan === 'free') {
      user.avatarFrame = 'none';
      user.avatarDecoration = 'none';
      user.profileEffect = 'none';
      user.nameColor = 'default';
      user.bannerGradient = 'none';
      user.bio = user.bio.slice(0, 190);
    } else {
      if (user.avatarFrame === 'solar' || user.avatarFrame === 'crimson' || user.avatarFrame === 'obsidian') {
        user.avatarFrame = 'ember';
      }
      if (['prism', 'flame', 'cyber', 'sparkles'].includes(user.avatarDecoration || '')) {
        user.avatarDecoration = 'orbit';
      }
      if (['rain', 'sakura', 'confetti', 'cyber'].includes(user.profileEffect || '')) {
        user.profileEffect = 'aurora';
      }
      if (user.nameColor === 'gold' || user.nameColor === 'sunset' || user.nameColor === 'ice') {
        user.nameColor = 'ember';
      }
    }
  }

  saveDatabase(db);
  const publicUser = sanitizePublicUser(user);
  broadcastToAll({ type: 'user:updated', user: publicUser });
  res.json({ me: sanitizeAuthUser(user), user: publicUser });
});

// Server boost toggle (Flare perk)
app.post('/api/servers/:serverId/boost', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  server.boostedBy = Array.isArray(server.boostedBy) ? server.boostedBy : [];
  user.boostedServerIds = Array.isArray(user.boostedServerIds) ? user.boostedServerIds : [];

  const alreadyBoosted = server.boostedBy.includes(user.id);
  if (alreadyBoosted) {
    server.boostedBy = server.boostedBy.filter((id) => id !== user.id);
    user.boostedServerIds = user.boostedServerIds.filter((id) => id !== server.id);
    user.availableBoosts = user.plan === 'flare' ? Math.max(0, 2 - user.boostedServerIds.length) : 0;
  } else {
    if (user.plan !== 'flare') {
      res.status(403).json({ error: 'Server Boosts are included with Strike Flare.' });
      return;
    }
    if ((user.availableBoosts || 0) <= 0) {
      res.status(400).json({ error: 'You have used all 2 Flare Server Boosts.' });
      return;
    }
    server.boostedBy.push(user.id);
    user.boostedServerIds.push(server.id);
    user.availableBoosts = Math.max(0, 2 - user.boostedServerIds.length);
  }
  server.boosts = server.boostedBy.length;
  saveDatabase(db);

  const publicUser = sanitizePublicUser(user);
  broadcastToServer(server.id, { type: 'server:updated', server });
  broadcastToAll({ type: 'user:updated', user: publicUser });
  res.json({ server, me: sanitizeAuthUser(user), user: publicUser });
});

// Servers: create
app.post('/api/servers', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const name = String(req.body?.name || '').trim().slice(0, 40);
  const description = String(req.body?.description || '').trim().slice(0, 180);
  const accentColor =
    typeof req.body?.accentColor === 'string' && HEX_COLOR_RE.test(req.body.accentColor)
      ? req.body.accentColor
      : '#EF5338';
  const iconUrl = isValidImageUrl(req.body?.iconUrl) ? req.body.iconUrl : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Server name must be at least 2 characters.' });
    return;
  }

  const serverId = crypto.randomUUID();
  const inviteCode = generateInviteCode();
  const now = new Date().toISOString();

  const generalChannel: ChannelRecord = {
    id: crypto.randomUUID(),
    serverId,
    name: 'general',
    type: 'text',
    category: 'Text Channels',
    topic: `Welcome to ${name}.`,
    createdAt: now,
  };
  const announcementsChannel: ChannelRecord = {
    id: crypto.randomUUID(),
    serverId,
    name: 'announcements',
    type: 'text',
    category: 'Information',
    topic: 'Updates and important notes for members.',
    createdAt: now,
  };
  const voiceChannel: ChannelRecord = {
    id: crypto.randomUUID(),
    serverId,
    name: 'General Voice',
    type: 'voice',
    category: 'Voice Channels',
    topic: 'Voice hangout room.',
    createdAt: now,
  };

  const server: ServerRecord = {
    id: serverId,
    name,
    description,
    iconUrl,
    accentColor,
    bannerColor: '#1E222B',
    verificationLevel: 'low',
    explicitFilter: 'members_without_roles',
    defaultNotifications: 'mentions',
    systemChannelId: generalChannel.id,
    defaultSlowmodeSec: 0,
    ownerId: user.id,
    inviteCode,
    boosts: 0,
    boostedBy: [],
    roles: [],
    bans: [],
    customEmojis: [],
    auditLog: [],
    members: [{ userId: user.id, role: 'owner', roleIds: [], joinedAt: now }],
    channels: [announcementsChannel, generalChannel, voiceChannel],
    createdAt: now,
  };

  db.servers[serverId] = server;
  db.invites[inviteCode] = {
    code: inviteCode,
    serverId,
    createdBy: user.id,
    uses: 0,
    createdAt: now,
  };
  db.messages[messageBucketKey('channel', generalChannel.id)] = [];
  db.messages[messageBucketKey('channel', announcementsChannel.id)] = [];
  saveDatabase(db);

  res.status(201).json({ server });
});

function appendAudit(server: ServerRecord, actorId: string, action: string, detail: string): void {
  if (!Array.isArray(server.auditLog)) server.auditLog = [];
  server.auditLog.unshift({
    id: crypto.randomUUID(),
    actorId,
    action,
    detail,
    createdAt: new Date().toISOString(),
  });
  if (server.auditLog.length > 80) {
    server.auditLog = server.auditLog.slice(0, 80);
  }
}

function canAdminServer(server: ServerRecord, userId: string): boolean {
  const member = server.members.find((m) => m.userId === userId);
  if (!member) return false;
  if (member.role === 'owner' || member.role === 'admin') return true;
  if (Array.isArray(member.roleIds) && Array.isArray(server.roles)) {
    return member.roleIds.some((rid) => server.roles!.find((r) => r.id === rid)?.permissions.administrator);
  }
  return false;
}

// Servers: update settings (Overview + Moderation)
app.patch('/api/servers/:serverId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  if (!canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only server owners or admins can edit server settings.' });
    return;
  }
  const changed: string[] = [];
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 40);
    if (name.length < 2) {
      res.status(400).json({ error: 'Server name must be at least 2 characters.' });
      return;
    }
    if (name !== server.name) changed.push(`name to "${name}"`);
    server.name = name;
  }
  if (req.body?.description !== undefined) {
    const desc = String(req.body.description).trim().slice(0, 180);
    if (desc !== server.description) changed.push('description');
    server.description = desc;
  }
  if (req.body?.iconUrl !== undefined) {
    const nextIcon = isValidImageUrl(req.body.iconUrl) ? req.body.iconUrl : '';
    if (nextIcon !== server.iconUrl) changed.push('server icon');
    server.iconUrl = nextIcon;
  }
  if (typeof req.body?.accentColor === 'string' && HEX_COLOR_RE.test(req.body.accentColor)) {
    server.accentColor = req.body.accentColor;
    changed.push('accent color');
  }
  if (typeof req.body?.bannerColor === 'string' && HEX_COLOR_RE.test(req.body.bannerColor)) {
    server.bannerColor = req.body.bannerColor;
    changed.push('banner color');
  }
  if (['none', 'low', 'medium', 'high'].includes(req.body?.verificationLevel)) {
    server.verificationLevel = req.body.verificationLevel;
    changed.push(`verification level (${req.body.verificationLevel})`);
  }
  if (['disabled', 'members_without_roles', 'all_members'].includes(req.body?.explicitFilter)) {
    server.explicitFilter = req.body.explicitFilter;
    changed.push('content filter');
  }
  if (['all', 'mentions'].includes(req.body?.defaultNotifications)) {
    server.defaultNotifications = req.body.defaultNotifications;
    changed.push('default notifications');
  }
  if (typeof req.body?.systemChannelId === 'string') {
    if (!req.body.systemChannelId || server.channels.some((c) => c.id === req.body.systemChannelId)) {
      server.systemChannelId = req.body.systemChannelId;
      changed.push('welcome channel');
    }
  }
  if (typeof req.body?.defaultSlowmodeSec === 'number') {
    const val = Math.max(0, Math.min(300, Math.round(req.body.defaultSlowmodeSec)));
    server.defaultSlowmodeSec = val;
    changed.push(`slowmode (${val}s)`);
  }
  if (changed.length > 0) {
    appendAudit(server, user.id, 'Server updated', `Updated ${changed.join(', ')}`);
  }
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

// Servers: delete
app.delete('/api/servers/:serverId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  if (server.ownerId !== user.id) {
    res.status(403).json({ error: 'Only the server owner can delete this server.' });
    return;
  }
  const memberIds = server.members.map((m) => m.userId);
  for (const ch of server.channels) {
    delete db.messages[messageBucketKey('channel', ch.id)];
  }
  for (const [code, inv] of Object.entries(db.invites)) {
    if (inv.serverId === server.id) delete db.invites[code];
  }
  delete db.servers[server.id];
  saveDatabase(db);
  broadcastToUsers(memberIds, { type: 'server:deleted', serverId: server.id });
  res.json({ ok: true });
});

// Servers: list invites
app.get('/api/servers/:serverId/invites', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  const invites = Object.values(db.invites).filter((inv) => inv.serverId === server.id);
  res.json({ invites });
});

// Servers: create/rotate invite code
app.post('/api/servers/:serverId/invites', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  let code = generateInviteCode();
  while (db.invites[code]) {
    code = generateInviteCode();
  }
  const invite = {
    code,
    serverId: server.id,
    createdBy: user.id,
    uses: 0,
    createdAt: new Date().toISOString(),
  };
  db.invites[code] = invite;
  server.inviteCode = code;
  appendAudit(server, user.id, 'Invite created', `Generated invite code ${code}`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ invite, server });
});

// Servers: revoke invite
app.delete('/api/servers/:serverId/invites/:code', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can revoke invites.' });
    return;
  }
  const code = String(req.params.code || '').toUpperCase();
  const inv = db.invites[code];
  if (!inv || inv.serverId !== server.id) {
    res.status(404).json({ error: 'Invite code not found.' });
    return;
  }
  delete db.invites[code];
  if (server.inviteCode === code) {
    const remaining = Object.values(db.invites).find((x) => x.serverId === server.id);
    if (remaining) {
      server.inviteCode = remaining.code;
    } else {
      const nextCode = generateInviteCode();
      db.invites[nextCode] = {
        code: nextCode,
        serverId: server.id,
        createdBy: user.id,
        uses: 0,
        createdAt: new Date().toISOString(),
      };
      server.inviteCode = nextCode;
    }
  }
  appendAudit(server, user.id, 'Invite revoked', `Revoked invite code ${code}`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ invites: Object.values(db.invites).filter((x) => x.serverId === server.id), server });
});

// Roles CRUD
app.post('/api/servers/:serverId/roles', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can manage roles.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 28);
  if (name.length < 1) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }
  const color =
    typeof req.body?.color === 'string' && HEX_COLOR_RE.test(req.body.color)
      ? req.body.color
      : '#EF5338';
  const perms = req.body?.permissions || {};
  const role = {
    id: crypto.randomUUID(),
    name,
    color,
    hoist: Boolean(req.body?.hoist),
    permissions: {
      administrator: Boolean(perms.administrator),
      manageChannels: Boolean(perms.manageChannels),
      manageMessages: Boolean(perms.manageMessages),
      manageInvites: Boolean(perms.manageInvites),
      kickMembers: Boolean(perms.kickMembers),
      banMembers: Boolean(perms.banMembers),
    },
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray(server.roles)) server.roles = [];
  server.roles.push(role);
  appendAudit(server, user.id, 'Role created', `Created role "${name}"`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.status(201).json({ role, server });
});

app.patch('/api/servers/:serverId/roles/:roleId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can manage roles.' });
    return;
  }
  const role = (server.roles || []).find((r) => r.id === req.params.roleId);
  if (!role) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 28);
    if (name.length >= 1) role.name = name;
  }
  if (typeof req.body?.color === 'string' && HEX_COLOR_RE.test(req.body.color)) {
    role.color = req.body.color;
  }
  if (req.body?.hoist !== undefined) role.hoist = Boolean(req.body.hoist);
  if (req.body?.permissions && typeof req.body.permissions === 'object') {
    const p = req.body.permissions;
    role.permissions = {
      administrator: Boolean(p.administrator),
      manageChannels: Boolean(p.manageChannels),
      manageMessages: Boolean(p.manageMessages),
      manageInvites: Boolean(p.manageInvites),
      kickMembers: Boolean(p.kickMembers),
      banMembers: Boolean(p.banMembers),
    };
  }
  appendAudit(server, user.id, 'Role updated', `Updated role "${role.name}"`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

app.delete('/api/servers/:serverId/roles/:roleId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can manage roles.' });
    return;
  }
  const target = (server.roles || []).find((r) => r.id === req.params.roleId);
  server.roles = (server.roles || []).filter((r) => r.id !== req.params.roleId);
  for (const m of server.members) {
    if (Array.isArray(m.roleIds)) {
      m.roleIds = m.roleIds.filter((id) => id !== req.params.roleId);
    }
  }
  if (target) appendAudit(server, user.id, 'Role deleted', `Deleted role "${target.name}"`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

// Custom Server Emojis CRUD
app.post('/api/servers/:serverId/emojis', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can add server emojis.' });
    return;
  }
  const name = String(req.body?.name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
  if (name.length < 2) {
    res.status(400).json({ error: 'Emoji name must be at least 2 letters or numbers.' });
    return;
  }
  if (!isValidImageUrl(req.body?.url)) {
    res.status(400).json({ error: 'Upload a valid emoji image first.' });
    return;
  }
  if (!Array.isArray(server.customEmojis)) server.customEmojis = [];
  if (server.customEmojis.length >= 25) {
    res.status(400).json({ error: 'This server has reached the 25 emoji limit.' });
    return;
  }
  server.customEmojis.push({
    id: crypto.randomUUID(),
    name,
    url: req.body.url,
    uploadedBy: user.id,
    createdAt: new Date().toISOString(),
  });
  appendAudit(server, user.id, 'Emoji added', `Added custom emoji :${name}:`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.status(201).json({ server });
});

app.delete('/api/servers/:serverId/emojis/:emojiId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can remove server emojis.' });
    return;
  }
  const existing = (server.customEmojis || []).find((e) => e.id === req.params.emojiId);
  server.customEmojis = (server.customEmojis || []).filter((e) => e.id !== req.params.emojiId);
  if (existing) appendAudit(server, user.id, 'Emoji removed', `Removed emoji :${existing.name}:`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

// Member moderation: update role / custom roles / nickname
app.patch('/api/servers/:serverId/members/:userId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can manage members.' });
    return;
  }
  const member = server.members.find((m) => m.userId === req.params.userId);
  if (!member) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  if (req.body?.role && member.role !== 'owner') {
    if (req.body.role === 'admin' || req.body.role === 'member') {
      member.role = req.body.role;
    }
  }
  if (Array.isArray(req.body?.roleIds)) {
    const validIds = new Set((server.roles || []).map((r) => r.id));
    member.roleIds = req.body.roleIds.filter((id: unknown) => typeof id === 'string' && validIds.has(id));
  }
  if (req.body?.nickname !== undefined) {
    member.nickname = String(req.body.nickname).trim().slice(0, 32);
  }
  const targetUser = db.users[member.userId];
  appendAudit(
    server,
    user.id,
    'Member updated',
    `Updated permissions for ${targetUser?.displayName || 'member'}`,
  );
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

app.post('/api/servers/:serverId/members/:userId/kick', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can kick members.' });
    return;
  }
  const targetId = req.params.userId;
  const member = server.members.find((m) => m.userId === targetId);
  if (!member) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  if (member.role === 'owner' || targetId === user.id) {
    res.status(400).json({ error: 'You cannot kick the server owner or yourself.' });
    return;
  }
  server.members = server.members.filter((m) => m.userId !== targetId);
  const targetUser = db.users[targetId];
  appendAudit(server, user.id, 'Member kicked', `Kicked ${targetUser?.displayName || 'member'}`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  broadcastToUsers([targetId], { type: 'server:deleted', serverId: server.id });
  res.json({ server });
});

app.post('/api/servers/:serverId/members/:userId/ban', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can ban members.' });
    return;
  }
  const targetId = req.params.userId;
  const member = server.members.find((m) => m.userId === targetId);
  if (member?.role === 'owner' || targetId === user.id) {
    res.status(400).json({ error: 'You cannot ban the server owner or yourself.' });
    return;
  }
  const reason = String(req.body?.reason || '').trim().slice(0, 140);
  if (!Array.isArray(server.bans)) server.bans = [];
  if (!server.bans.some((b) => b.userId === targetId)) {
    server.bans.push({
      userId: targetId,
      reason,
      bannedBy: user.id,
      createdAt: new Date().toISOString(),
    });
  }
  server.members = server.members.filter((m) => m.userId !== targetId);
  const targetUser = db.users[targetId];
  appendAudit(
    server,
    user.id,
    'Member banned',
    `Banned ${targetUser?.displayName || 'member'}${reason ? ` (${reason})` : ''}`,
  );
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  broadcastToUsers([targetId], { type: 'server:deleted', serverId: server.id });
  res.json({ server });
});

app.delete('/api/servers/:serverId/bans/:userId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can manage bans.' });
    return;
  }
  const targetId = req.params.userId;
  server.bans = (server.bans || []).filter((b) => b.userId !== targetId);
  const targetUser = db.users[targetId];
  appendAudit(server, user.id, 'Member unbanned', `Unbanned ${targetUser?.displayName || 'user'}`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

// Join server by invite code
app.post('/api/invites/join', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const raw = String(req.body?.code || '').trim();
  let code = raw;
  const queryMatch = raw.match(/[?&]invite=([A-Za-z0-9]+)/i);
  if (queryMatch) {
    code = queryMatch[1];
  } else {
    const pathMatch = raw.match(/\/invite\/([A-Za-z0-9]+)/i);
    if (pathMatch) {
      code = pathMatch[1];
    }
  }
  code = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const invite = db.invites[code];
  if (!invite) {
    res.status(404).json({ error: 'Invite code not found or expired.' });
    return;
  }
  const server = db.servers[invite.serverId];
  if (!server) {
    res.status(404).json({ error: 'That server no longer exists.' });
    return;
  }
  if ((server.bans || []).some((b) => b.userId === user.id)) {
    res.status(403).json({ error: 'You are banned from joining this server.' });
    return;
  }
  if (!isMember(server, user.id)) {
    server.members.push({ userId: user.id, role: 'member', roleIds: [], joinedAt: new Date().toISOString() });
    invite.uses += 1;
    appendAudit(server, user.id, 'Member joined', `Joined via invite ${code}`);
    saveDatabase(db);
    broadcastToServer(server.id, { type: 'user:updated', user: sanitizePublicUser(user) });
    broadcastToServer(server.id, { type: 'server:updated', server });
  }
  const memberUsers: Record<string, ReturnType<typeof sanitizePublicUser>> = {};
  for (const member of server.members) {
    const u = db.users[member.userId];
    if (u) memberUsers[u.id] = sanitizePublicUser(u);
  }
  res.json({ server, users: memberUsers });
});

// Channels: create
app.post('/api/servers/:serverId/channels', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  if (!canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can create channels.' });
    return;
  }
  const type = req.body?.type === 'voice' ? 'voice' : 'text';
  const name = sanitizeChannelName(String(req.body?.name || ''));
  if (name.length < 1) {
    res.status(400).json({ error: 'Channel name cannot be empty.' });
    return;
  }
  const category =
    sanitizeCategoryName(
      String(req.body?.category || (type === 'voice' ? 'Voice Channels' : 'Text Channels')),
    ) || (type === 'voice' ? 'Voice Channels' : 'Text Channels');
  const topic = String(req.body?.topic || '').trim().slice(0, 140);

  const channel: ChannelRecord = {
    id: crypto.randomUUID(),
    serverId: server.id,
    name,
    type,
    category,
    topic,
    slowmodeSec: 0,
    createdAt: new Date().toISOString(),
  };
  server.channels.push(channel);
  if (type === 'text') {
    db.messages[messageBucketKey('channel', channel.id)] = [];
  }
  appendAudit(server, user.id, 'Channel created', `Created ${type} channel #${name}`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.status(201).json({ channel, server });
});

// Channels: update or reorder
app.patch('/api/servers/:serverId/channels/:channelId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can edit channels.' });
    return;
  }
  const idx = server.channels.findIndex((c) => c.id === req.params.channelId);
  if (idx === -1) {
    res.status(404).json({ error: 'Channel not found.' });
    return;
  }
  const channel = server.channels[idx];
  if (req.body?.move === 'up' && idx > 0) {
    const tmp = server.channels[idx - 1];
    server.channels[idx - 1] = channel;
    server.channels[idx] = tmp;
  } else if (req.body?.move === 'down' && idx < server.channels.length - 1) {
    const tmp = server.channels[idx + 1];
    server.channels[idx + 1] = channel;
    server.channels[idx] = tmp;
  }
  if (req.body?.name !== undefined) {
    const nextName = sanitizeChannelName(String(req.body.name));
    if (nextName.length >= 1) channel.name = nextName;
  }
  if (req.body?.category !== undefined) {
    const cat = sanitizeCategoryName(String(req.body.category));
    if (cat) channel.category = cat;
  }
  if (req.body?.topic !== undefined) {
    channel.topic = String(req.body.topic).trim().slice(0, 140);
  }
  if (typeof req.body?.slowmodeSec === 'number') {
    channel.slowmodeSec = Math.max(0, Math.min(300, Math.round(req.body.slowmodeSec)));
  }
  appendAudit(server, user.id, 'Channel updated', `Updated channel #${channel.name}`);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

// Channels: delete
app.delete('/api/servers/:serverId/channels/:channelId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  if (!canAdminServer(server, user.id)) {
    res.status(403).json({ error: 'Only owners or admins can delete channels.' });
    return;
  }
  if (server.channels.length <= 1) {
    res.status(400).json({ error: 'A server must keep at least one channel.' });
    return;
  }
  server.channels = server.channels.filter((c) => c.id !== req.params.channelId);
  delete db.messages[messageBucketKey('channel', req.params.channelId)];
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ server });
});

// Leave server
app.post('/api/servers/:serverId/leave', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  if (server.ownerId === user.id) {
    res.status(400).json({ error: 'Owners must delete the server rather than leaving it.' });
    return;
  }
  server.members = server.members.filter((m) => m.userId !== user.id);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'server:updated', server });
  res.json({ ok: true });
});

// Messages: fetch history
app.get('/api/messages/:scopeType/:targetId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const scopeType = req.params.scopeType === 'dm' ? 'dm' : 'channel';
  const targetId = req.params.targetId;

  if (scopeType === 'channel') {
    const found = findServerByChannel(targetId);
    if (!found || !isMember(found.server, user.id)) {
      res.status(403).json({ error: 'You do not have access to this channel.' });
      return;
    }
  } else {
    const thread = db.dmThreads[targetId];
    if (!thread || !thread.participantIds.includes(user.id)) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }
  }

  const bucket = db.messages[messageBucketKey(scopeType, targetId)] || [];
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const filtered = query ? bucket.filter((m) => m.content.toLowerCase().includes(query)) : bucket;
  res.json({ messages: filtered.slice(-150) });
});

// Messages: create
app.post('/api/messages/:scopeType/:targetId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const scopeType = req.params.scopeType === 'dm' ? 'dm' : 'channel';
  const targetId = req.params.targetId;
  const content = String(req.body?.content || '').trim().slice(0, 2000);
  const replyToId = typeof req.body?.replyToId === 'string' ? req.body.replyToId : undefined;
  const attachment =
    req.body?.attachment && isValidImageUrl(req.body.attachment.url)
      ? {
          url: String(req.body.attachment.url),
          name: String(req.body.attachment.name || 'image').slice(0, 80),
          type: String(req.body.attachment.type || 'image/png').slice(0, 40),
        }
      : undefined;

  if (!content && !attachment) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  let notifyUsers: string[] = [];
  if (scopeType === 'channel') {
    const found = findServerByChannel(targetId);
    if (!found || !isMember(found.server, user.id)) {
      res.status(403).json({ error: 'You do not have access to this channel.' });
      return;
    }
    notifyUsers = found.server.members.map((m) => m.userId);
  } else {
    const thread = db.dmThreads[targetId];
    if (!thread || !thread.participantIds.includes(user.id)) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }
    thread.lastMessageAt = new Date().toISOString();
    notifyUsers = [...thread.participantIds];
  }

  const msg: MessageRecord = {
    id: crypto.randomUUID(),
    scopeType,
    targetId,
    authorId: user.id,
    content,
    replyToId,
    attachment,
    reactions: [],
    pinned: false,
    createdAt: new Date().toISOString(),
  };

  const key = messageBucketKey(scopeType, targetId);
  if (!db.messages[key]) db.messages[key] = [];
  db.messages[key].push(msg);
  if (db.messages[key].length > 500) {
    db.messages[key] = db.messages[key].slice(-500);
  }
  saveDatabase(db);

  broadcastToUsers(notifyUsers, { type: 'message:created', message: msg });

  // Run enabled server bots when user sends a command in a server channel
  if (scopeType === 'channel' && content) {
    const found = findServerByChannel(targetId);
    if (found) {
      maybeRunServerBots(found.server, targetId, user, content, notifyUsers);
    }
  }

  res.status(201).json({ message: msg });
});

// Messages: edit
app.patch('/api/messages/:scopeType/:targetId/:messageId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const scopeType = req.params.scopeType === 'dm' ? 'dm' : 'channel';
  const { targetId, messageId } = req.params;
  const key = messageBucketKey(scopeType, targetId);
  const bucket = db.messages[key] || [];
  const msg = bucket.find((m) => m.id === messageId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }

  let notifyUsers: string[] = [];
  if (scopeType === 'channel') {
    const found = findServerByChannel(targetId);
    if (!found || !isMember(found.server, user.id)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const role = getMemberRole(found.server, user.id);
    if (req.body?.pinned !== undefined && (role === 'owner' || role === 'admin' || msg.authorId === user.id)) {
      msg.pinned = Boolean(req.body.pinned);
    } else if (msg.authorId !== user.id) {
      res.status(403).json({ error: 'You can only edit your own messages.' });
      return;
    }
    notifyUsers = found.server.members.map((m) => m.userId);
  } else {
    const thread = db.dmThreads[targetId];
    if (!thread || !thread.participantIds.includes(user.id)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (req.body?.pinned !== undefined) {
      msg.pinned = Boolean(req.body.pinned);
    } else if (msg.authorId !== user.id) {
      res.status(403).json({ error: 'You can only edit your own messages.' });
      return;
    }
    notifyUsers = [...thread.participantIds];
  }

  if (req.body?.content !== undefined) {
    const content = String(req.body.content).trim().slice(0, 2000);
    if (!content && !msg.attachment) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    msg.content = content;
    msg.editedAt = new Date().toISOString();
  }

  saveDatabase(db);
  broadcastToUsers(notifyUsers, { type: 'message:updated', message: msg });
  res.json({ message: msg });
});

// Messages: toggle reaction
app.post('/api/messages/:scopeType/:targetId/:messageId/react', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const scopeType = req.params.scopeType === 'dm' ? 'dm' : 'channel';
  const { targetId, messageId } = req.params;
  const emoji = String(req.body?.emoji || '').trim().slice(0, 8);
  if (!emoji) {
    res.status(400).json({ error: 'Emoji required.' });
    return;
  }

  let notifyUsers: string[] = [];
  if (scopeType === 'channel') {
    const found = findServerByChannel(targetId);
    if (!found || !isMember(found.server, user.id)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    notifyUsers = found.server.members.map((m) => m.userId);
  } else {
    const thread = db.dmThreads[targetId];
    if (!thread || !thread.participantIds.includes(user.id)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    notifyUsers = [...thread.participantIds];
  }

  const bucket = db.messages[messageBucketKey(scopeType, targetId)] || [];
  const msg = bucket.find((m) => m.id === messageId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }

  let reaction = msg.reactions.find((r) => r.emoji === emoji);
  if (!reaction) {
    reaction = { emoji, userIds: [user.id] };
    msg.reactions.push(reaction);
  } else if (reaction.userIds.includes(user.id)) {
    reaction.userIds = reaction.userIds.filter((id) => id !== user.id);
    if (reaction.userIds.length === 0) {
      msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
    }
  } else {
    reaction.userIds.push(user.id);
  }

  saveDatabase(db);
  broadcastToUsers(notifyUsers, { type: 'message:updated', message: msg });
  res.json({ message: msg });
});

// Messages: delete
app.delete('/api/messages/:scopeType/:targetId/:messageId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const scopeType = req.params.scopeType === 'dm' ? 'dm' : 'channel';
  const { targetId, messageId } = req.params;
  const key = messageBucketKey(scopeType, targetId);
  const bucket = db.messages[key] || [];
  const msg = bucket.find((m) => m.id === messageId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }

  let notifyUsers: string[] = [];
  if (scopeType === 'channel') {
    const found = findServerByChannel(targetId);
    if (!found || !isMember(found.server, user.id)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const role = getMemberRole(found.server, user.id);
    if (msg.authorId !== user.id && role !== 'owner' && role !== 'admin') {
      res.status(403).json({ error: 'You cannot delete this message.' });
      return;
    }
    notifyUsers = found.server.members.map((m) => m.userId);
  } else {
    const thread = db.dmThreads[targetId];
    if (!thread || !thread.participantIds.includes(user.id) || msg.authorId !== user.id) {
      res.status(403).json({ error: 'You can only delete your own messages.' });
      return;
    }
    notifyUsers = [...thread.participantIds];
  }

  db.messages[key] = bucket.filter((m) => m.id !== messageId);
  saveDatabase(db);
  broadcastToUsers(notifyUsers, {
    type: 'message:deleted',
    scopeType,
    targetId,
    messageId,
  });
  res.json({ ok: true });
});

// Friends: add by username#tag, username, or email
app.post('/api/friends/request', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const query = String(req.body?.query || '').trim().toLowerCase();
  if (!query) {
    res.status(400).json({ error: 'Enter a friend username#tag or email address.' });
    return;
  }

  let target: UserRecord | undefined;
  if (query.includes('@')) {
    target = Object.values(db.users).find((u) => u.email === query);
  } else if (query.includes('#')) {
    const [name, tag] = query.split('#');
    target = Object.values(db.users).find((u) => u.username === name.trim() && u.tag === tag.trim());
  } else {
    target = Object.values(db.users).find((u) => u.username === query);
  }

  if (!target) {
    res.status(404).json({ error: 'No user found with that handle or email. Ask them to sign in to Strike first!' });
    return;
  }
  if (target.id === user.id) {
    res.status(400).json({ error: 'You cannot add yourself as a friend.' });
    return;
  }

  const pairId = getDmThreadId(user.id, target.id);
  const existing = db.friendships[pairId];
  const now = new Date().toISOString();

  if (existing?.status === 'accepted') {
    res.status(400).json({ error: 'You are already friends with this user.' });
    return;
  }
  if (existing?.status === 'pending' && existing.requesterId === user.id) {
    res.status(400).json({ error: 'Friend request already sent.' });
    return;
  }

  const friendship: FriendshipRecord = existing
    ? { ...existing, status: 'accepted', updatedAt: now } // mutual request auto-accepts
    : {
        id: pairId,
        requesterId: user.id,
        recipientId: target.id,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };

  db.friendships[pairId] = friendship;
  saveDatabase(db);

  broadcastToUsers([user.id, target.id], {
    type: 'friend:updated',
    friendship,
    users: {
      [user.id]: sanitizePublicUser(user),
      [target.id]: sanitizePublicUser(target),
    },
  });
  res.status(201).json({
    friendship,
    targetUser: sanitizePublicUser(target),
  });
});

// Friends: accept / decline / remove
app.patch('/api/friends/:friendshipId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const friendship = db.friendships[req.params.friendshipId];
  if (!friendship) {
    res.status(404).json({ error: 'Friend request not found.' });
    return;
  }
  if (friendship.requesterId !== user.id && friendship.recipientId !== user.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }

  const action = req.body?.action;
  if (action === 'accept' && friendship.recipientId === user.id) {
    friendship.status = 'accepted';
    friendship.updatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcastToUsers([friendship.requesterId, friendship.recipientId], {
      type: 'friend:updated',
      friendship,
    });
    res.json({ friendship });
    return;
  }
  if (action === 'decline' || action === 'remove') {
    const ids = [friendship.requesterId, friendship.recipientId];
    delete db.friendships[friendship.id];
    saveDatabase(db);
    broadcastToUsers(ids, { type: 'friend:removed', friendshipId: friendship.id });
    res.json({ ok: true });
    return;
  }
  res.status(400).json({ error: 'Invalid friend action.' });
});

// Direct messages: open or create thread
app.post('/api/dms', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const targetUserId = String(req.body?.userId || '');
  const targetUser = db.users[targetUserId];
  if (!targetUser || targetUserId === user.id) {
    res.status(400).json({ error: 'Select a valid member to message.' });
    return;
  }
  const threadId = getDmThreadId(user.id, targetUserId);
  let thread = db.dmThreads[threadId];
  if (!thread) {
    const sorted = [user.id, targetUserId].sort() as [string, string];
    const now = new Date().toISOString();
    thread = {
      id: threadId,
      participantIds: sorted,
      createdAt: now,
      lastMessageAt: now,
    };
    db.dmThreads[threadId] = thread;
    db.messages[messageBucketKey('dm', threadId)] = [];
    saveDatabase(db);
    broadcastToUsers([user.id, targetUserId], {
      type: 'dm:created',
      thread,
      users: {
        [user.id]: sanitizePublicUser(user),
        [targetUserId]: sanitizePublicUser(targetUser),
      },
    });
  }
  res.json({ thread, targetUser: sanitizePublicUser(targetUser) });
});

// Discover community members (for Invite / Find Friends helper)
app.get('/api/users/directory', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const list = Object.values(db.users)
    .filter((u) => u.id !== user.id)
    .filter((u) => {
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        `${u.username}#${u.tag}`.toLowerCase().includes(q)
      );
    })
    .slice(0, 20)
    .map(sanitizePublicUser);
  res.json({ users: list });
});

// Sparks Economy, Shop, Quests, Giveaways & Owner Panel routes
function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || !isOwnerUser(req.authUser)) {
    res.status(403).json({ error: 'Only the Strike owner can perform this action.' });
    return;
  }
  next();
}

const VALID_SHOP_CATEGORIES: ShopItemCategory[] = ['frame', 'name_color', 'banner', 'badge'];

app.get('/api/economy', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  res.json({
    me: sanitizeAuthUser(user),
    shopItems: Object.values(db.shopItems || {}),
    quests: Object.values(db.quests || {}),
    questProgress: Object.values(db.questProgress || {}).filter((p) => p.userId === user.id),
    giveaways: Object.values(db.giveaways || {}),
  });
});

app.post('/api/shop/:itemId/buy', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const item = (db.shopItems || {})[req.params.itemId];
  if (!item) {
    res.status(404).json({ error: 'Shop item not found.' });
    return;
  }
  user.ownedItemIds = Array.isArray(user.ownedItemIds) ? user.ownedItemIds : [];
  if (user.ownedItemIds.includes(item.id) || isOwnerUser(user)) {
    res.json({ me: sanitizeAuthUser(user), user: sanitizePublicUser(user), item });
    return;
  }
  const balance = typeof user.sparks === 'number' ? user.sparks : 0;
  if (balance < item.cost) {
    res.status(400).json({ error: `You need ${item.cost} Sparks to buy ${item.name}.` });
    return;
  }
  user.sparks = balance - item.cost;
  user.ownedItemIds.push(item.id);
  saveDatabase(db);
  const publicUser = sanitizePublicUser(user);
  broadcastToAll({ type: 'user:updated', user: publicUser });
  res.json({ me: sanitizeAuthUser(user), user: publicUser, item });
});

app.post('/api/owner/shop', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const name = String(req.body?.name || '').trim().slice(0, 48);
  const description = String(req.body?.description || '').trim().slice(0, 160);
  const category = req.body?.category as ShopItemCategory;
  const rewardValue = String(req.body?.rewardValue || '').trim().slice(0, 160);
  const cost = Math.max(0, Math.min(1000000, Math.round(Number(req.body?.cost || 0))));
  if (!name || !VALID_SHOP_CATEGORIES.includes(category) || !rewardValue) {
    res.status(400).json({ error: 'Provide a valid item name, category, and reward value.' });
    return;
  }
  if (!db.shopItems) db.shopItems = {};
  const item: ShopItemRecord = {
    id: crypto.randomUUID(),
    name,
    description,
    category,
    rewardValue,
    cost,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.shopItems[item.id] = item;
  saveDatabase(db);
  const shopItems = Object.values(db.shopItems);
  broadcastToAll({ type: 'shop:updated', shopItems });
  res.status(201).json({ item, shopItems });
});

app.delete('/api/owner/shop/:itemId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  if (!db.shopItems || !db.shopItems[req.params.itemId]) {
    res.status(404).json({ error: 'Shop item not found.' });
    return;
  }
  delete db.shopItems[req.params.itemId];
  saveDatabase(db);
  const shopItems = Object.values(db.shopItems);
  broadcastToAll({ type: 'shop:updated', shopItems });
  res.json({ shopItems });
});

app.post('/api/owner/quests', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = String(req.body?.title || '').trim().slice(0, 64);
  const gameName = String(req.body?.gameName || '').trim().slice(0, 48);
  const description = String(req.body?.description || '').trim().slice(0, 220);
  const durationMinutes = Math.max(1, Math.min(1440, Math.round(Number(req.body?.durationMinutes || 15))));
  const rewardSparks = Math.max(1, Math.min(1000000, Math.round(Number(req.body?.rewardSparks || 100))));
  const actionUrl = isSafeHttpUrl(req.body?.actionUrl) ? req.body.actionUrl.trim() : undefined;
  if (!title || !gameName) {
    res.status(400).json({ error: 'Quest title and game/activity name are required.' });
    return;
  }
  if (!db.quests) db.quests = {};
  const quest: QuestRecord = {
    id: crypto.randomUUID(),
    title,
    gameName,
    description,
    durationMinutes,
    rewardSparks,
    actionUrl,
    active: true,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.quests[quest.id] = quest;
  saveDatabase(db);
  const quests = Object.values(db.quests);
  broadcastToAll({ type: 'quest:updated', quests });
  res.status(201).json({ quest, quests });
});

app.patch('/api/owner/quests/:questId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const quest = (db.quests || {})[req.params.questId];
  if (!quest) {
    res.status(404).json({ error: 'Quest not found.' });
    return;
  }
  if (req.body?.title !== undefined) {
    const val = String(req.body.title).trim().slice(0, 64);
    if (val) quest.title = val;
  }
  if (req.body?.gameName !== undefined) {
    const val = String(req.body.gameName).trim().slice(0, 48);
    if (val) quest.gameName = val;
  }
  if (req.body?.description !== undefined) {
    quest.description = String(req.body.description).trim().slice(0, 220);
  }
  if (req.body?.durationMinutes !== undefined) {
    quest.durationMinutes = Math.max(1, Math.min(1440, Math.round(Number(req.body.durationMinutes || 15))));
  }
  if (req.body?.rewardSparks !== undefined) {
    quest.rewardSparks = Math.max(1, Math.min(1000000, Math.round(Number(req.body.rewardSparks || 100))));
  }
  if (req.body?.actionUrl !== undefined) {
    quest.actionUrl = isSafeHttpUrl(req.body.actionUrl) ? req.body.actionUrl.trim() : undefined;
  }
  if (req.body?.active !== undefined) {
    quest.active = Boolean(req.body.active);
  }
  saveDatabase(db);
  const quests = Object.values(db.quests!);
  broadcastToAll({ type: 'quest:updated', quests });
  res.json({ quest, quests });
});

app.delete('/api/owner/quests/:questId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  if (!db.quests || !db.quests[req.params.questId]) {
    res.status(404).json({ error: 'Quest not found.' });
    return;
  }
  delete db.quests[req.params.questId];
  saveDatabase(db);
  const quests = Object.values(db.quests);
  broadcastToAll({ type: 'quest:updated', quests });
  res.json({ quests });
});

app.post('/api/quests/:questId/start', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const quest = (db.quests || {})[req.params.questId];
  if (!quest || !quest.active) {
    res.status(404).json({ error: 'Active quest not found.' });
    return;
  }
  if (!db.questProgress) db.questProgress = {};
  const key = `${user.id}:${quest.id}`;
  if (!db.questProgress[key]) {
    db.questProgress[key] = {
      questId: quest.id,
      userId: user.id,
      startedAt: new Date().toISOString(),
    };
    saveDatabase(db);
  }
  res.json({ progress: db.questProgress[key] });
});

app.post('/api/quests/:questId/claim', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const quest = (db.quests || {})[req.params.questId];
  if (!quest) {
    res.status(404).json({ error: 'Quest not found.' });
    return;
  }
  if (!db.questProgress) db.questProgress = {};
  const key = `${user.id}:${quest.id}`;
  const prog = db.questProgress[key];
  if (!prog) {
    res.status(400).json({ error: 'Start the quest first.' });
    return;
  }
  if (prog.claimedAt) {
    res.status(400).json({ error: 'Quest reward already claimed.' });
    return;
  }
  const elapsedMs = Date.now() - new Date(prog.startedAt).getTime();
  if (elapsedMs < quest.durationMinutes * 60 * 1000) {
    res.status(400).json({ error: 'Quest timer has not finished yet.' });
    return;
  }
  prog.claimedAt = new Date().toISOString();
  user.sparks = (typeof user.sparks === 'number' ? user.sparks : 0) + quest.rewardSparks;
  saveDatabase(db);
  const publicUser = sanitizePublicUser(user);
  res.json({ me: sanitizeAuthUser(user), user: publicUser, progress: prog, earned: quest.rewardSparks });
});

app.post('/api/owner/giveaways', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = String(req.body?.title || '').trim().slice(0, 64);
  const description = String(req.body?.description || '').trim().slice(0, 220);
  const rewardSparks = Math.max(1, Math.min(1000000, Math.round(Number(req.body?.rewardSparks || 100))));
  const winnerCount = Math.max(1, Math.min(20, Math.round(Number(req.body?.winnerCount || 1))));
  const durationMinutes = Math.max(1, Math.min(10080, Math.round(Number(req.body?.durationMinutes || 60))));
  const serverId = typeof req.body?.serverId === 'string' && db.servers[req.body.serverId] ? req.body.serverId : undefined;
  const channelId =
    serverId && typeof req.body?.channelId === 'string' && db.servers[serverId].channels.some((c) => c.id === req.body.channelId)
      ? req.body.channelId
      : undefined;
  if (!title) {
    res.status(400).json({ error: 'Giveaway title is required.' });
    return;
  }
  if (!db.giveaways) db.giveaways = {};
  const giveaway: GiveawayRecord = {
    id: crypto.randomUUID(),
    title,
    description,
    serverId,
    channelId,
    rewardSparks,
    winnerCount,
    endsAt: new Date(Date.now() + durationMinutes * 60 * 1000).toISOString(),
    status: 'active',
    entrantIds: [],
    winnerIds: [],
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.giveaways[giveaway.id] = giveaway;
  saveDatabase(db);
  broadcastToAll({ type: 'giveaway:updated', giveaway });
  res.status(201).json({ giveaway, giveaways: Object.values(db.giveaways) });
});

app.post('/api/giveaways/:giveawayId/enter', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const giveaway = (db.giveaways || {})[req.params.giveawayId];
  if (!giveaway) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  if (giveaway.status !== 'active') {
    res.status(400).json({ error: 'This giveaway has already ended.' });
    return;
  }
  if (!giveaway.entrantIds.includes(user.id)) {
    giveaway.entrantIds.push(user.id);
    saveDatabase(db);
    broadcastToAll({ type: 'giveaway:updated', giveaway });
  }
  res.json({ giveaway });
});

app.post('/api/owner/giveaways/:giveawayId/draw', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const giveaway = (db.giveaways || {})[req.params.giveawayId];
  if (!giveaway) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  if (giveaway.status === 'ended') {
    res.status(400).json({ error: 'Winners have already been drawn.' });
    return;
  }
  const pool = [...giveaway.entrantIds];
  const winners: string[] = [];
  while (pool.length > 0 && winners.length < giveaway.winnerCount) {
    const idx = crypto.randomInt(0, pool.length);
    const [picked] = pool.splice(idx, 1);
    winners.push(picked);
    const winnerUser = db.users[picked];
    if (winnerUser) {
      winnerUser.sparks = (typeof winnerUser.sparks === 'number' ? winnerUser.sparks : 0) + giveaway.rewardSparks;
      broadcastToUsers([winnerUser.id], { type: 'economy:sparks', sparks: winnerUser.sparks });
    }
  }
  giveaway.winnerIds = winners;
  giveaway.status = 'ended';
  saveDatabase(db);
  broadcastToAll({ type: 'giveaway:updated', giveaway });
  res.json({ giveaway, giveaways: Object.values(db.giveaways!) });
});

app.delete('/api/owner/giveaways/:giveawayId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  if (!db.giveaways || !db.giveaways[req.params.giveawayId]) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  delete db.giveaways[req.params.giveawayId];
  saveDatabase(db);
  broadcastToAll({ type: 'giveaway:deleted', giveawayId: req.params.giveawayId });
  res.json({ ok: true, giveaways: Object.values(db.giveaways) });
});

app.post('/api/owner/sparks/grant', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const amount = Math.round(Number(req.body?.amount || 0));
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1000000) {
    res.status(400).json({ error: 'Enter a valid Spark amount.' });
    return;
  }
  const targetId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
  const query = typeof req.body?.query === 'string' ? req.body.query.trim().toLowerCase() : '';
  let target: UserRecord | undefined = targetId ? db.users[targetId] : undefined;
  if (!target && query) {
    if (query.includes('@')) {
      target = Object.values(db.users).find((u) => u.email.toLowerCase() === query);
    } else if (query.includes('#')) {
      const [uname, tag] = query.split('#');
      target = Object.values(db.users).find((u) => u.username === uname.trim() && u.tag === tag.trim());
    } else {
      target = Object.values(db.users).find((u) => u.username === query || u.displayName.toLowerCase() === query);
    }
  }
  if (!target) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  target.sparks = Math.max(0, (typeof target.sparks === 'number' ? target.sparks : 0) + amount);
  saveDatabase(db);
  const publicUser = sanitizePublicUser(target);
  broadcastToUsers([target.id], { type: 'economy:sparks', sparks: target.sparks });
  broadcastToAll({ type: 'user:updated', user: publicUser });
  res.json({ user: publicUser, sparks: target.sparks });
});

// ==================== Bots, Webhooks & Server Events ====================

function canManageServerByRole(server: ServerRecord, userId: string): boolean {
  if (server.ownerId === userId) return true;
  const member = server.members.find((m) => m.userId === userId);
  if (!member) return false;
  if (member.role === 'admin' || member.role === 'owner') return true;
  return (member.roleIds || []).some(
    (rid) => (server.roles || []).find((r) => r.id === rid)?.permissions.administrator,
  );
}

function buildPublicWebhook(req: Request | null, wh: WebhookRecord, includeSecret: boolean) {
  const proto = req ? (isHttpsRequest(req) ? 'https' : 'http') : 'https';
  const host = req
    ? String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim()
    : '';
  const url = includeSecret && host ? `${proto}://${host}/api/webhooks/${wh.id}/${wh.token}` : undefined;
  return {
    id: wh.id,
    serverId: wh.serverId,
    channelId: wh.channelId,
    name: wh.name,
    avatarUrl: wh.avatarUrl,
    createdBy: wh.createdBy,
    createdAt: wh.createdAt,
    lastUsedAt: wh.lastUsedAt,
    ...(includeSecret ? { token: wh.token, url } : {}),
  };
}

function postBotMessage(
  server: ServerRecord,
  channelId: string,
  bot: { name: string; color?: string; avatarUrl?: string; webhookId?: string },
  content: string,
  notifyUsers?: string[],
): MessageRecord {
  const msg: MessageRecord = {
    id: crypto.randomUUID(),
    scopeType: 'channel',
    targetId: channelId,
    authorId: `bot:${bot.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'strike'}`,
    content: content.slice(0, 2000),
    reactions: [],
    pinned: false,
    isBot: true,
    botName: bot.name.slice(0, 40),
    botColor: bot.color || '#EF5338',
    botAvatar: bot.avatarUrl,
    webhookId: bot.webhookId,
    createdAt: new Date().toISOString(),
  };
  const key = messageBucketKey('channel', channelId);
  if (!db.messages[key]) db.messages[key] = [];
  db.messages[key].push(msg);
  if (db.messages[key].length > 500) {
    db.messages[key] = db.messages[key].slice(-500);
  }
  saveDatabase(db);
  broadcastToUsers(
    notifyUsers || server.members.map((m) => m.userId),
    { type: 'message:created', message: msg },
  );
  return msg;
}

function maybeRunServerBots(
  server: ServerRecord,
  channelId: string,
  author: UserRecord,
  content: string,
  notifyUsers: string[],
): void {
  const serverBots = Object.values(db.bots || {}).filter(
    (b) => b.serverId === server.id && b.enabled,
  );
  if (serverBots.length === 0) return;

  const trimmed = content.trim();
  const findByDir = (dirId: string) =>
    serverBots.find((b) => b.directoryBotId === dirId);

  const strikeBot = findByDir('strikebot');
  const welcomeBot = findByDir('welcomebot');
  const gameBot = findByDir('gamebot');
  const alertBot = findByDir('alertbot');

  const firstSpace = trimmed.indexOf(' ');
  const cmdRaw = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
  const arg = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();

  // Built-in commands
  if (cmdRaw === '/help') {
    const lines = ['Available bot commands in this server:'];
    for (const bot of serverBots) {
      if (bot.isBuiltIn && bot.directoryBotId) {
        const def = BUILT_IN_BOTS.find((d) => d.id === bot.directoryBotId);
        if (def) {
          lines.push(`• ${def.name}: ${def.commands.map((c) => c.cmd).join(', ')}`);
        }
      } else {
        lines.push(`• ${bot.name}: ${bot.prefix}ping, ${bot.prefix}about`);
      }
    }
    const responder = strikeBot || serverBots[0];
    postBotMessage(server, channelId, { name: responder.name, color: responder.avatarColor, avatarUrl: responder.avatarUrl }, lines.join('\n'), notifyUsers);
    return;
  }

  if (strikeBot) {
    if (cmdRaw === '/ping') {
      const ms = Math.max(8, Math.floor(Math.random() * 28) + 12);
      postBotMessage(server, channelId, { name: strikeBot.name, color: strikeBot.avatarColor, avatarUrl: strikeBot.avatarUrl }, `Pong! 🏓 Latency: ${ms}ms`, notifyUsers);
      return;
    }
    if (cmdRaw === '/roll') {
      const max = Math.max(2, Math.min(10000, Number(arg) || 6));
      const rolled = crypto.randomInt(1, max + 1);
      postBotMessage(server, channelId, { name: strikeBot.name, color: strikeBot.avatarColor, avatarUrl: strikeBot.avatarUrl }, `🎲 ${author.displayName} rolled **${rolled}** (1–${max})`, notifyUsers);
      return;
    }
    if (cmdRaw === '/coinflip') {
      const result = crypto.randomInt(0, 2) === 0 ? 'Heads' : 'Tails';
      postBotMessage(server, channelId, { name: strikeBot.name, color: strikeBot.avatarColor, avatarUrl: strikeBot.avatarUrl }, `🪙 ${author.displayName} flipped **${result}**!`, notifyUsers);
      return;
    }
    if (cmdRaw === '/serverinfo') {
      const textCount = server.channels.filter((c) => c.type === 'text').length;
      const voiceCount = server.channels.filter((c) => c.type === 'voice').length;
      postBotMessage(
        server,
        channelId,
        { name: strikeBot.name, color: strikeBot.avatarColor, avatarUrl: strikeBot.avatarUrl },
        `Server: ${server.name}\nMembers: ${server.members.length} · Text channels: ${textCount} · Voice rooms: ${voiceCount} · Boosts: ${server.boosts || 0}`,
        notifyUsers,
      );
      return;
    }
    if (cmdRaw === '/poll') {
      const question = arg || 'Quick poll — react below!';
      const pollMsg = postBotMessage(
        server,
        channelId,
        { name: strikeBot.name, color: strikeBot.avatarColor, avatarUrl: strikeBot.avatarUrl },
        `📊 POLL by ${author.displayName}: ${question}\nReact with 👍 or 👎 below.`,
        notifyUsers,
      );
      pollMsg.reactions = [
        { emoji: '👍', userIds: [] },
        { emoji: '👎', userIds: [] },
      ];
      saveDatabase(db);
      broadcastToUsers(notifyUsers, { type: 'message:updated', message: pollMsg });
      return;
    }
  }

  if (welcomeBot) {
    if (cmdRaw === '/welcome') {
      postBotMessage(
        server,
        channelId,
        { name: welcomeBot.name, color: welcomeBot.avatarColor, avatarUrl: welcomeBot.avatarUrl },
        `👋 Welcome to ${server.name}! ${server.description || 'Say hello and enjoy your stay!'}`,
        notifyUsers,
      );
      return;
    }
    if (cmdRaw === '/rules') {
      postBotMessage(
        server,
        channelId,
        { name: welcomeBot.name, color: welcomeBot.avatarColor, avatarUrl: welcomeBot.avatarUrl },
        `📜 ${server.name} Guidelines:\n1. Be respectful to everyone.\n2. Keep spam and scams out.\n3. Use the right channels and have fun!`,
        notifyUsers,
      );
      return;
    }
  }

  if (gameBot) {
    if (cmdRaw === '/8ball') {
      const answers = [
        'It is certain.',
        'Without a doubt.',
        'Looks very good!',
        'Ask again later.',
        'Hard to tell right now.',
        'My sources say no.',
        'Very doubtful.',
        'Absolutely yes!',
      ];
      const pick = answers[crypto.randomInt(0, answers.length)];
      postBotMessage(
        server,
        channelId,
        { name: gameBot.name, color: gameBot.avatarColor, avatarUrl: gameBot.avatarUrl },
        `🎱 ${arg ? `"${arg}" → ` : ''}${pick}`,
        notifyUsers,
      );
      return;
    }
    if (cmdRaw === '/choose') {
      const opts = arg.split('|').map((s) => s.trim()).filter(Boolean);
      if (opts.length >= 2) {
        const pick = opts[crypto.randomInt(0, opts.length)];
        postBotMessage(server, channelId, { name: gameBot.name, color: gameBot.avatarColor, avatarUrl: gameBot.avatarUrl }, `🎯 I choose: ${pick}`, notifyUsers);
      } else {
        postBotMessage(server, channelId, { name: gameBot.name, color: gameBot.avatarColor, avatarUrl: gameBot.avatarUrl }, `Usage: /choose Option A | Option B | Option C`, notifyUsers);
      }
      return;
    }
    if (cmdRaw === '/team') {
      const players = arg.split(',').map((s) => s.trim()).filter(Boolean);
      if (players.length < 2) {
        postBotMessage(server, channelId, { name: gameBot.name, color: gameBot.avatarColor, avatarUrl: gameBot.avatarUrl }, `Usage: /team Alice, Bob, Sam, Kai`, notifyUsers);
      } else {
        const shuffled = [...players];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = crypto.randomInt(0, i + 1);
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const mid = Math.ceil(shuffled.length / 2);
        postBotMessage(
          server,
          channelId,
          { name: gameBot.name, color: gameBot.avatarColor, avatarUrl: gameBot.avatarUrl },
          `⚔️ Teams ready!\nTeam A: ${shuffled.slice(0, mid).join(', ')}\nTeam B: ${shuffled.slice(mid).join(', ')}`,
          notifyUsers,
        );
      }
      return;
    }
  }

  if (alertBot) {
    if (cmdRaw === '/announce') {
      if (arg) {
        postBotMessage(
          server,
          channelId,
          { name: alertBot.name, color: alertBot.avatarColor, avatarUrl: alertBot.avatarUrl },
          `📢 ANNOUNCEMENT from ${author.displayName}:\n${arg}`,
          notifyUsers,
        );
      }
      return;
    }
    if (cmdRaw === '/events') {
      const upcoming = Object.values(db.events || {})
        .filter((e) => e.serverId === server.id)
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
        .slice(0, 5);
      const reply = upcoming.length
        ? `📅 Upcoming events in ${server.name}:\n${upcoming
            .map((e) => `• ${e.title} — ${new Date(e.startsAt).toLocaleString()} (${e.interestedUserIds.length} interested)`)
            .join('\n')}`
        : `📅 No upcoming events in ${server.name} yet. Create one from the server menu!`;
      postBotMessage(server, channelId, { name: alertBot.name, color: alertBot.avatarColor, avatarUrl: alertBot.avatarUrl }, reply, notifyUsers);
      return;
    }
  }

  // Custom bots respond to their configured prefix + ping/about
  for (const bot of serverBots) {
    if (bot.isBuiltIn) continue;
    const prefix = (bot.prefix || '!').toLowerCase();
    if (cmdRaw === `${prefix}ping`) {
      postBotMessage(server, channelId, { name: bot.name, color: bot.avatarColor, avatarUrl: bot.avatarUrl }, `Online and ready! (${bot.name})`, notifyUsers);
      return;
    }
    if (cmdRaw === `${prefix}about` || cmdRaw === `${prefix}help`) {
      postBotMessage(
        server,
        channelId,
        { name: bot.name, color: bot.avatarColor, avatarUrl: bot.avatarUrl },
        `${bot.name}: ${bot.description || 'Custom Strike bot'}\nCommands: ${bot.prefix}ping, ${bot.prefix}about`,
        notifyUsers,
      );
      return;
    }
  }
}

// Get integrations (webhooks + bots + directory)
app.get('/api/servers/:serverId/integrations', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  const canManage = canManageServerByRole(server, user.id);
  const webhooks = Object.values(db.webhooks || {})
    .filter((w) => w.serverId === server.id)
    .map((w) => buildPublicWebhook(req, w, canManage));
  const bots = Object.values(db.bots || {}).filter((b) => b.serverId === server.id);
  res.json({ webhooks, bots, botDirectory: BUILT_IN_BOTS, canManage });
});

// Create webhook
app.post('/api/servers/:serverId/webhooks', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only server admins can manage webhooks.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 48);
  const channelId = String(req.body?.channelId || '').trim();
  const avatarUrlRaw = req.body?.avatarUrl;
  const avatarUrl =
    avatarUrlRaw && (isSafeHttpUrl(avatarUrlRaw) || isValidImageUrl(avatarUrlRaw))
      ? String(avatarUrlRaw).trim()
      : undefined;
  const channel = server.channels.find((c) => c.id === channelId && c.type === 'text');
  if (!name || !channel) {
    res.status(400).json({ error: 'Provide a webhook name and a valid text channel.' });
    return;
  }
  if (!db.webhooks) db.webhooks = {};
  const wh: WebhookRecord = {
    id: crypto.randomUUID(),
    serverId: server.id,
    channelId: channel.id,
    name,
    avatarUrl,
    token: crypto.randomBytes(24).toString('base64url'),
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.webhooks[wh.id] = wh;
  saveDatabase(db);
  res.status(201).json({ webhook: buildPublicWebhook(req, wh, true) });
});

// Delete webhook
app.delete('/api/servers/:serverId/webhooks/:webhookId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only server admins can manage webhooks.' });
    return;
  }
  const wh = (db.webhooks || {})[req.params.webhookId];
  if (!wh || wh.serverId !== server.id) {
    res.status(404).json({ error: 'Webhook not found.' });
    return;
  }
  delete db.webhooks![wh.id];
  saveDatabase(db);
  res.json({ ok: true });
});

// Test webhook send (authenticated admin)
app.post('/api/servers/:serverId/webhooks/:webhookId/test', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only server admins can test webhooks.' });
    return;
  }
  const wh = (db.webhooks || {})[req.params.webhookId];
  if (!wh || wh.serverId !== server.id) {
    res.status(404).json({ error: 'Webhook not found.' });
    return;
  }
  const content = String(req.body?.content || `Webhook "${wh.name}" is connected and working!`).trim().slice(0, 1500);
  wh.lastUsedAt = new Date().toISOString();
  const msg = postBotMessage(server, wh.channelId, {
    name: wh.name,
    color: '#3B82F6',
    avatarUrl: wh.avatarUrl,
    webhookId: wh.id,
  }, content);
  res.status(201).json({ message: msg, webhook: buildPublicWebhook(req, wh, true) });
});

// Public incoming webhook receiver (secret token validated with timingSafeEqual)
const webhookRateMap = new Map<string, number[]>();
app.post('/api/webhooks/:webhookId/:token', (req, res) => {
  const wh = (db.webhooks || {})[req.params.webhookId];
  if (!wh) {
    res.status(404).json({ error: 'Webhook not found.' });
    return;
  }
  const provided = Buffer.from(String(req.params.token || ''), 'utf8');
  const expected = Buffer.from(wh.token, 'utf8');
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    res.status(401).json({ error: 'Invalid webhook token.' });
    return;
  }
  const server = db.servers[wh.serverId];
  if (!server) {
    res.status(404).json({ error: 'Server no longer exists.' });
    return;
  }

  // Simple per-webhook rate limit (max 20 msgs / 60s)
  const now = Date.now();
  const recent = (webhookRateMap.get(wh.id) || []).filter((ts) => now - ts < 60_000);
  if (recent.length >= 20) {
    res.status(429).json({ error: 'Webhook rate limit exceeded. Try again shortly.' });
    return;
  }
  recent.push(now);
  webhookRateMap.set(wh.id, recent);

  const content = String(req.body?.content || '').trim().slice(0, 2000);
  if (!content) {
    res.status(400).json({ error: 'Webhook payload requires a non-empty content field.' });
    return;
  }
  const displayName = String(req.body?.username || wh.name).trim().slice(0, 48) || wh.name;
  const rawAvatar = req.body?.avatarUrl || req.body?.avatar_url;
  const avatarUrl = isSafeHttpUrl(rawAvatar) ? String(rawAvatar).trim() : wh.avatarUrl;

  wh.lastUsedAt = new Date().toISOString();
  const msg = postBotMessage(server, wh.channelId, {
    name: displayName,
    color: '#3B82F6',
    avatarUrl,
    webhookId: wh.id,
  }, content);
  res.status(201).json({ ok: true, messageId: msg.id });
});

// Add built-in or custom bot to server
app.post('/api/servers/:serverId/bots', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only server admins can add bots.' });
    return;
  }
  if (!db.bots) db.bots = {};

  const directoryBotId = typeof req.body?.directoryBotId === 'string' ? req.body.directoryBotId.trim() : '';
  if (directoryBotId) {
    const def = BUILT_IN_BOTS.find((b) => b.id === directoryBotId);
    if (!def) {
      res.status(404).json({ error: 'Bot not found in App Directory.' });
      return;
    }
    const existing = Object.values(db.bots).find(
      (b) => b.serverId === server.id && b.directoryBotId === def.id,
    );
    if (existing) {
      res.json({ bot: existing });
      return;
    }
    const bot: ServerBotRecord = {
      id: crypto.randomUUID(),
      serverId: server.id,
      directoryBotId: def.id,
      name: def.name,
      description: def.description,
      prefix: def.prefix,
      avatarColor: def.avatarColor,
      isBuiltIn: true,
      enabled: true,
      createdBy: user.id,
      createdAt: new Date().toISOString(),
    };
    db.bots[bot.id] = bot;
    saveDatabase(db);
    res.status(201).json({ bot });
    return;
  }

  const name = String(req.body?.name || '').trim().slice(0, 32);
  const description = String(req.body?.description || '').trim().slice(0, 140);
  const prefix = String(req.body?.prefix || '!').trim().slice(0, 3) || '!';
  const avatarColor = HEX_COLOR_RE.test(String(req.body?.avatarColor || ''))
    ? String(req.body.avatarColor)
    : '#EF5338';
  if (!name) {
    res.status(400).json({ error: 'Enter a bot name.' });
    return;
  }
  const bot: ServerBotRecord = {
    id: crypto.randomUUID(),
    serverId: server.id,
    name,
    description,
    prefix,
    avatarColor,
    isBuiltIn: false,
    enabled: true,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.bots[bot.id] = bot;
  saveDatabase(db);
  res.status(201).json({ bot });
});

app.patch('/api/servers/:serverId/bots/:botId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only server admins can update bots.' });
    return;
  }
  const bot = (db.bots || {})[req.params.botId];
  if (!bot || bot.serverId !== server.id) {
    res.status(404).json({ error: 'Bot not found.' });
    return;
  }
  if (typeof req.body?.enabled === 'boolean') bot.enabled = req.body.enabled;
  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    bot.name = req.body.name.trim().slice(0, 32);
  }
  if (typeof req.body?.prefix === 'string' && req.body.prefix.trim()) {
    bot.prefix = req.body.prefix.trim().slice(0, 3);
  }
  saveDatabase(db);
  res.json({ bot });
});

app.delete('/api/servers/:serverId/bots/:botId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only server admins can remove bots.' });
    return;
  }
  const bot = (db.bots || {})[req.params.botId];
  if (!bot || bot.serverId !== server.id) {
    res.status(404).json({ error: 'Bot not found.' });
    return;
  }
  delete db.bots![bot.id];
  saveDatabase(db);
  res.json({ ok: true });
});

// Server Events
app.get('/api/servers/:serverId/events', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  const events = Object.values(db.events || {})
    .filter((e) => e.serverId === server.id)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  res.json({ events });
});

app.post('/api/servers/:serverId/events', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 80);
  const description = String(req.body?.description || '').trim().slice(0, 500);
  const locationType: EventLocationType =
    req.body?.locationType === 'text' || req.body?.locationType === 'external'
      ? req.body.locationType
      : 'voice';
  const channelId =
    locationType !== 'external' && typeof req.body?.channelId === 'string'
      ? req.body.channelId
      : undefined;
  const externalLocation =
    locationType === 'external'
      ? String(req.body?.externalLocation || '').trim().slice(0, 160)
      : undefined;
  const startsAtDate = new Date(String(req.body?.startsAt || ''));
  if (!title || Number.isNaN(startsAtDate.getTime())) {
    res.status(400).json({ error: 'Provide an event title and valid start date/time.' });
    return;
  }
  if (locationType === 'external' && !externalLocation) {
    res.status(400).json({ error: 'Provide a location or link for this event.' });
    return;
  }
  if (
    locationType === 'external' &&
    externalLocation &&
    /^https?:\/\//i.test(externalLocation) &&
    !isSafeHttpUrl(externalLocation)
  ) {
    res.status(400).json({ error: 'External event link must be a valid http or https URL.' });
    return;
  }
  const endsAtRaw = req.body?.endsAt ? new Date(String(req.body.endsAt)) : null;
  const endsAt = endsAtRaw && !Number.isNaN(endsAtRaw.getTime()) ? endsAtRaw.toISOString() : undefined;
  const coverColor = HEX_COLOR_RE.test(String(req.body?.coverColor || ''))
    ? String(req.body.coverColor)
    : '#EF5338';

  if (!db.events) db.events = {};
  const event: ServerEventRecord = {
    id: crypto.randomUUID(),
    serverId: server.id,
    title,
    description,
    locationType,
    channelId,
    externalLocation,
    startsAt: startsAtDate.toISOString(),
    endsAt,
    coverColor,
    interestedUserIds: [user.id],
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  db.events[event.id] = event;
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'event:updated', event });
  res.status(201).json({ event });
});

app.post('/api/servers/:serverId/events/:eventId/interested', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  const event = (db.events || {})[req.params.eventId];
  if (!event || event.serverId !== server.id) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }
  const set = new Set(event.interestedUserIds || []);
  if (set.has(user.id)) set.delete(user.id);
  else set.add(user.id);
  event.interestedUserIds = Array.from(set);
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'event:updated', event });
  res.json({ event });
});

app.delete('/api/servers/:serverId/events/:eventId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const server = db.servers[req.params.serverId];
  if (!server || !isMember(server, user.id)) {
    res.status(404).json({ error: 'Server not found.' });
    return;
  }
  const event = (db.events || {})[req.params.eventId];
  if (!event || event.serverId !== server.id) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }
  if (event.createdBy !== user.id && !canManageServerByRole(server, user.id)) {
    res.status(403).json({ error: 'Only the event host or server admins can delete this event.' });
    return;
  }
  delete db.events![event.id];
  saveDatabase(db);
  broadcastToServer(server.id, { type: 'event:deleted', serverId: server.id, eventId: event.id });
  res.json({ ok: true });
});

// Live SFW GIF & Meme search endpoints (no API key required; auto-upgrades if GIPHY_API_KEY is set)
interface MediaItem {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  source: string;
}

const mediaCache = new Map<string, { expiresAt: number; items: MediaItem[] }>();
const MEDIA_HDRS = { 'User-Agent': 'StrikeChatApp/1.0' };
const NEKOS_REACTIONS = new Map<string, string>([
  ['laugh', 'laugh'], ['lol', 'laugh'], ['haha', 'laugh'], ['funny', 'laugh'],
  ['happy', 'happy'], ['joy', 'happy'], ['yay', 'happy'], ['gg', 'thumbsup'],
  ['dance', 'dance'], ['party', 'dance'], ['vibe', 'dance'], ['music', 'dance'],
  ['clap', 'clap'], ['applause', 'clap'], ['bravo', 'clap'],
  ['wave', 'wave'], ['hi', 'wave'], ['hello', 'wave'], ['bye', 'wave'],
  ['shrug', 'shrug'], ['idk', 'shrug'],
  ['cry', 'cry'], ['sad', 'cry'], ['sob', 'cry'],
  ['shocked', 'shocked'], ['omg', 'shocked'], ['wow', 'shocked'], ['surprised', 'shocked'],
  ['angry', 'angry'], ['mad', 'angry'], ['rage', 'tableflip'], ['tableflip', 'tableflip'],
  ['facepalm', 'facepalm'], ['bruh', 'facepalm'],
  ['smile', 'smile'], ['wink', 'wink'], ['blush', 'blush'], ['smug', 'smug'],
  ['think', 'think'], ['hmm', 'think'], ['confused', 'confused'],
  ['salute', 'salute'], ['respect', 'salute'], ['f', 'salute'],
  ['thumbsup', 'thumbsup'], ['nice', 'thumbsup'], ['ok', 'nod'], ['yes', 'nod'], ['no', 'nope'], ['nope', 'nope'],
  ['hug', 'hug'], ['love', 'hug'], ['highfive', 'highfive'], ['handshake', 'handshake'],
  ['sleep', 'sleep'], ['tired', 'yawn'], ['bored', 'bored'],
  ['sip', 'sip'], ['tea', 'sip'], ['bonk', 'bonk'], ['yeet', 'yeet'], ['run', 'run'], ['lurk', 'lurk'], ['stare', 'stare'], ['pat', 'pat'], ['spin', 'spin'],
]);

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

app.get('/api/media/gifs', requireAuth, async (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 64);
  const cacheKey = `gifs:${q || 'trending'}`;
  const cached = mediaCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ items: cached.items });
    return;
  }

  const items: MediaItem[] = [];
  const seen = new Set<string>();
  const push = (item: MediaItem) => {
    if (!isSafeHttpsUrl(item.url) || seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };

  try {
    // Optional upgrade if server has GIPHY_API_KEY configured
    const giphyKey = process.env.GIPHY_API_KEY?.trim();
    if (giphyKey) {
      const endpoint = q
        ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(q)}&limit=18&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=18&rating=pg-13`;
      const r = await fetch(endpoint, { signal: AbortSignal.timeout(5000), headers: MEDIA_HDRS });
      if (r.ok) {
        const json = (await r.json()) as {
          data?: Array<{
            id: string;
            title?: string;
            images?: { original?: { url?: string }; fixed_width?: { url?: string } };
          }>;
        };
        for (const g of json.data || []) {
          const url = g.images?.fixed_width?.url || g.images?.original?.url;
          const full = g.images?.original?.url || url;
          if (full && url) {
            push({ id: g.id, title: g.title || 'GIF', url: full, previewUrl: url, source: 'giphy' });
          }
        }
      }
    }

    // No-key live GIF sources
    if (items.length < 6) {
      if (q === 'cat' || q === 'cats' || q === 'kitty') {
        const r = await fetch('https://cataas.com/api/cats?tags=gif&limit=12', {
          signal: AbortSignal.timeout(5000),
          headers: MEDIA_HDRS,
        });
        if (r.ok) {
          const arr = (await r.json()) as Array<{ id?: string; _id?: string; tags?: string[] }>;
          for (const c of arr || []) {
            const id = c.id || c._id;
            if (!id) continue;
            const url = `https://cataas.com/cat/${encodeURIComponent(id)}`;
            push({
              id: `cat-${id}`,
              title: (c.tags && c.tags[0]) || 'Cat GIF',
              url,
              previewUrl: url,
              source: 'cataas',
            });
          }
        }
      }

      const words = q.split(/\s+/).filter(Boolean);
      const reactionKey =
        NEKOS_REACTIONS.get(q) || words.map((w) => NEKOS_REACTIONS.get(w)).find(Boolean);
      if (reactionKey) {
        const r = await fetch(`https://nekos.best/api/v2/${reactionKey}?amount=12`, {
          signal: AbortSignal.timeout(5000),
          headers: MEDIA_HDRS,
        });
        if (r.ok) {
          const json = (await r.json()) as {
            results?: Array<{ url?: string; anime_name?: string }>;
          };
          for (const g of json.results || []) {
            if (!g.url) continue;
            push({
              id: g.url,
              title: g.anime_name || reactionKey,
              url: g.url,
              previewUrl: g.url,
              source: 'nekos',
            });
          }
        }
      }

      // Live SFW reaction GIFs from meme-api (no key required)
      if (items.length < 12) {
        const sub = !q || q === 'trending' ? 'reactiongifs' : 'gifs';
        const r = await fetch(`https://meme-api.com/gimme/${sub}/18`, {
          signal: AbortSignal.timeout(5000),
          headers: MEDIA_HDRS,
        });
        if (r.ok) {
          const json = (await r.json()) as {
            memes?: Array<{ title?: string; url?: string; nsfw?: boolean; spoiler?: boolean }>;
          };
          const raw = (json.memes || []).filter(
            (m) => !m.nsfw && !m.spoiler && m.url && /\.gif(\?|$)/i.test(m.url),
          );
          const matching =
            q && q !== 'trending'
              ? raw.filter((m) => (m.title || '').toLowerCase().includes(q))
              : raw;
          const chosen = matching.length > 0 ? matching : raw;
          for (const m of chosen) {
            if (!m.url) continue;
            push({
              id: m.url,
              title: (m.title || 'Reaction GIF').slice(0, 80),
              url: m.url,
              previewUrl: m.url,
              source: 'reddit',
            });
          }
        }
      }
    }
  } catch {
    // Gracefully return whatever items succeeded
  }

  const trimmed = items.slice(0, 24);
  if (trimmed.length > 0) {
    mediaCache.set(cacheKey, { expiresAt: Date.now() + 60_000, items: trimmed });
  }
  res.json({ items: trimmed });
});

app.get('/api/media/memes', requireAuth, async (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 64);
  const mode = req.query.mode === 'templates' ? 'templates' : 'fresh';
  const cacheKey = `memes:${mode}:${mode === 'templates' ? 'all' : q || 'feed'}`;
  const cached = mediaCache.get(cacheKey);

  let items: MediaItem[] = [];
  if (cached && cached.expiresAt > Date.now()) {
    items = cached.items;
  } else {
    const seen = new Set<string>();
    const push = (item: MediaItem) => {
      if (!isSafeHttpsUrl(item.url) || seen.has(item.url)) return;
      seen.add(item.url);
      items.push(item);
    };
    try {
      if (mode === 'templates') {
        const r = await fetch('https://api.imgflip.com/get_memes', {
          signal: AbortSignal.timeout(5000),
          headers: MEDIA_HDRS,
        });
        if (r.ok) {
          const json = (await r.json()) as {
            data?: { memes?: Array<{ id: string; name: string; url: string }> };
          };
          for (const m of json.data?.memes || []) {
            push({
              id: `tpl-${m.id}`,
              title: m.name,
              url: m.url,
              previewUrl: m.url,
              source: 'imgflip',
            });
          }
        }
        if (items.length > 0) {
          mediaCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, items });
        }
      } else {
        const r = await fetch('https://meme-api.com/gimme/memes/20', {
          signal: AbortSignal.timeout(5000),
          headers: MEDIA_HDRS,
        });
        if (r.ok) {
          const json = (await r.json()) as {
            memes?: Array<{ title?: string; url?: string; nsfw?: boolean; spoiler?: boolean }>;
          };
          for (const m of json.memes || []) {
            if (m.nsfw || m.spoiler || !m.url) continue;
            if (!/\.(png|jpe?g|webp|gif)(\?|$)/i.test(m.url)) continue;
            push({
              id: m.url,
              title: (m.title || 'Meme').slice(0, 80),
              url: m.url,
              previewUrl: m.url,
              source: 'reddit',
            });
          }
        }
        if (items.length > 0) {
          mediaCache.set(cacheKey, { expiresAt: Date.now() + 60_000, items });
        }
      }
    } catch {
      // Return empty or partial items gracefully
    }
  }

  const filtered = q
    ? items.filter((m) => m.title.toLowerCase().includes(q))
    : items;
  res.json({ items: (filtered.length > 0 ? filtered : items).slice(0, mode === 'templates' ? 48 : 24) });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (socket, req) => {
  let clientRef: WsClient | null = null;
  const upgradeCookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] || '';
  const authTimeout = setTimeout(() => {
    if (!clientRef) {
      socket.close(4001, 'Auth timeout');
    }
  }, 8000);

  socket.on('message', (raw) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (data.type === 'auth') {
      const providedToken = typeof data.token === 'string' && data.token ? data.token : upgradeCookieToken;
      const resolved = getSessionFromToken(providedToken || undefined);
      if (!resolved) {
        sendJson(socket, { type: 'auth:error', error: 'Invalid session' });
        socket.close(4003, 'Unauthorized');
        return;
      }
      const user = resolved.user;
      clearTimeout(authTimeout);
      clientRef = { socket, userId: user.id, muted: false, deafened: false };
      wsClients.add(clientRef);
      sendJson(socket, {
        type: 'auth:ok',
        presence: getUserPresenceMap(),
        voiceStates: getVoiceStateSnapshot(),
      });
      if (user.status !== 'invisible') {
        broadcastToAll({ type: 'presence:update', userId: user.id, status: user.status });
      }
      return;
    }

    if (!clientRef) return;

    if (data.type === 'typing:start' || data.type === 'typing:stop') {
      const scopeType = data.scopeType === 'dm' ? 'dm' : 'channel';
      const targetId = typeof data.targetId === 'string' ? data.targetId : '';
      if (!targetId) return;
      let notifyUsers: string[] = [];
      if (scopeType === 'channel') {
        const found = findServerByChannel(targetId);
        if (!found || !isMember(found.server, clientRef.userId)) return;
        notifyUsers = found.server.members.map((m) => m.userId).filter((id) => id !== clientRef!.userId);
      } else {
        const thread = db.dmThreads[targetId];
        if (!thread || !thread.participantIds.includes(clientRef.userId)) return;
        notifyUsers = thread.participantIds.filter((id) => id !== clientRef!.userId);
      }
      broadcastToUsers(notifyUsers, {
        type: data.type,
        scopeType,
        targetId,
        userId: clientRef.userId,
      });
      return;
    }

    if (data.type === 'voice:join') {
      const channelId = typeof data.channelId === 'string' ? data.channelId : '';
      const found = findServerByChannel(channelId);
      if (!found || found.channel.type !== 'voice' || !isMember(found.server, clientRef.userId)) return;
      const previous = clientRef.voiceChannelId;
      clientRef.voiceChannelId = channelId;
      clientRef.muted = Boolean(data.muted);
      clientRef.deafened = Boolean(data.deafened);
      broadcastToAll({ type: 'voice:state', voiceStates: getVoiceStateSnapshot() });
      if (previous !== channelId) {
        for (const peer of wsClients) {
          if (peer !== clientRef && peer.voiceChannelId === channelId) {
            sendJson(peer.socket, {
              type: 'voice:peer-joined',
              channelId,
              userId: clientRef.userId,
            });
          }
        }
      }
      return;
    }

    if (data.type === 'voice:update') {
      if (!clientRef.voiceChannelId) return;
      clientRef.muted = Boolean(data.muted);
      clientRef.deafened = Boolean(data.deafened);
      broadcastToAll({ type: 'voice:state', voiceStates: getVoiceStateSnapshot() });
      return;
    }

    if (data.type === 'voice:leave') {
      const channelId = clientRef.voiceChannelId;
      clientRef.voiceChannelId = undefined;
      if (channelId) {
        broadcastToAll({ type: 'voice:state', voiceStates: getVoiceStateSnapshot() });
        for (const peer of wsClients) {
          if (peer.voiceChannelId === channelId) {
            sendJson(peer.socket, { type: 'voice:peer-left', channelId, userId: clientRef.userId });
          }
        }
      }
      return;
    }

    // Relay WebRTC SDP / ICE signaling between real peers in the same voice channel
    if (data.type === 'voice:signal') {
      const toUserId = typeof data.toUserId === 'string' ? data.toUserId : '';
      if (!clientRef.voiceChannelId || !toUserId) return;
      for (const peer of wsClients) {
        if (peer.userId === toUserId && peer.voiceChannelId === clientRef.voiceChannelId) {
          sendJson(peer.socket, {
            type: 'voice:signal',
            fromUserId: clientRef.userId,
            channelId: clientRef.voiceChannelId,
            signal: data.signal,
          });
        }
      }
    }
  });

  socket.on('close', () => {
    clearTimeout(authTimeout);
    if (!clientRef) return;
    const userId = clientRef.userId;
    const voiceChannelId = clientRef.voiceChannelId;
    wsClients.delete(clientRef);
    const stillConnected = Array.from(wsClients).some((c) => c.userId === userId);
    if (!stillConnected) {
      broadcastToAll({ type: 'presence:update', userId, status: 'offline' });
    }
    if (voiceChannelId) {
      broadcastToAll({ type: 'voice:state', voiceStates: getVoiceStateSnapshot() });
      for (const peer of wsClients) {
        if (peer.voiceChannelId === voiceChannelId) {
          sendJson(peer.socket, { type: 'voice:peer-left', channelId: voiceChannelId, userId });
        }
      }
    }
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Strike server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Strike server:', err);
  process.exit(1);
});
