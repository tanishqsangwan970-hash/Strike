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
  ALLOWED_FRAMES,
  ALLOWED_GRADIENTS,
  ALLOWED_NAME_COLORS,
  BANNER_COLORS,
  buildOfficialServerSummary,
  ChannelRecord,
  DATA_DIR,
  findOfficialServer,
  FriendshipRecord,
  GiveawayRecord,
  loadDatabase,
  messageBucketKey,
  MessageRecord,
  OFFICIAL_OWNER_EMAIL,
  PRESET_AVATARS,
  QuestProgressRecord,
  QuestRecord,
  sanitizePublicUser,
  saveDatabase,
  ServerRecord,
  ShopItemCategory,
  ShopItemRecord,
  UPLOADS_DIR,
  UserRecord,
  UserStatus,
  USING_CUSTOM_DATA_DIR,
  generateInviteCode,
  generateTag,
  getDmThreadId,
} from './server/store.ts';
 
dotenv.config();
 
const PORT = Number(process.env.PORT || 3000);
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 25 * 1000; // 25 seconds
const MAX_OTP_ATTEMPTS = 5;
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB
const SESSION_COOKIE_NAME = 'strike_session';
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year (sliding renewal keeps active accounts signed in)
 
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-z0-9_.]{2,24}$/;
const CHANNEL_RE = /^[a-z0-9-]{2,32}$/;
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
  screenSharing: boolean;
  cameraOn: boolean;
}
 
interface ActiveDmCall {
  callId: string;
  callerId: string;
  calleeId: string;
  video: boolean;
  status: 'ringing' | 'active';
  createdAt: number;
  ringTimer?: NodeJS.Timeout;
}
 
const db = loadDatabase();
if (!db.sessions) db.sessions = {};
if (!db.sessionSecret || typeof db.sessionSecret !== 'string') {
  db.sessionSecret = crypto.randomBytes(32).toString('hex');
  saveDatabase(db);
}
const SESSION_SECRET = process.env.SESSION_SECRET || db.sessionSecret;
const otpChallenges = new Map<string, OtpChallenge>();
const wsClients = new Set<WsClient>();
const activeCalls = new Map<string, ActiveDmCall>();
 
function findActiveCallForUser(userId: string): ActiveDmCall | undefined {
  for (const call of activeCalls.values()) {
    if (call.callerId === userId || call.calleeId === userId) return call;
  }
  return undefined;
}
 
function endActiveCall(
  callId: string,
  reason: 'ended' | 'declined' | 'missed' | 'disconnected',
  byUserId?: string,
): void {
  const call = activeCalls.get(callId);
  if (!call) return;
  if (call.ringTimer) clearTimeout(call.ringTimer);
  activeCalls.delete(callId);
  broadcastToUsers([call.callerId, call.calleeId], {
    type: 'call:ended',
    callId: call.callId,
    reason,
    byUserId,
  });
}
 
// Clean up expired OTP challenges periodically
setInterval(() => {
  const now = Date.now();
  for (const [email, challenge] of otpChallenges.entries()) {
    if (challenge.expiresAt < now) {
      otpChallenges.delete(email);
    }
  }
}, 60 * 1000).unref();
 
// Automatically draw expired active giveaways every 15s
setInterval(() => {
  const now = Date.now();
  const giveaways = Object.values(db.giveaways || {});
  for (const g of giveaways) {
    if (g.status === 'active' && Date.parse(g.endsAt) <= now) {
      drawGiveawayWinners(g);
    }
  }
}, 15 * 1000).unref();
 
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
    url.startsWith('/assets/')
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
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 32);
}
 
type EmailProvider = 'brevo' | 'resend' | 'smtp';
 
function readEnv(name: string): string {
  const raw = process.env[name];
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
 
function parseFromAddress(raw: string): { email: string; name?: string } {
  const match = raw.match(/^\s*([^<>]+?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/);
  if (match) {
    return { name: match[1].trim().replace(/^["']|["']$/g, ''), email: match[2].trim() };
  }
  return { email: raw.trim() };
}
 
function getBrevoFromRaw(): string {
  return readEnv('BREVO_FROM') || readEnv('EMAIL_FROM') || readEnv('SMTP_FROM') || readEnv('SMTP_USER');
}
 
function getResendFromRaw(): string {
  return (
    readEnv('RESEND_FROM') ||
    readEnv('EMAIL_FROM') ||
    readEnv('SMTP_FROM') ||
    'Strike <onboarding@resend.dev>'
  );
}
 
function getEmailProvider(): EmailProvider | null {
  if (readEnv('BREVO_API_KEY') && getBrevoFromRaw()) {
    return 'brevo';
  }
  if (readEnv('RESEND_API_KEY')) {
    return 'resend';
  }
  if (readEnv('SMTP_HOST') && readEnv('SMTP_USER') && readEnv('SMTP_PASS')) {
    return 'smtp';
  }
  return null;
}
 
function isSmtpConfigured(): boolean {
  return getEmailProvider() !== null;
}
 
function buildOtpEmailContent(code: string): { subject: string; text: string; html: string } {
  return {
    subject: `${code} is your Strike verification code`,
    text: `Your Strike verification code is ${code}. It expires in 5 minutes.`,
    html: `<div style="font-family:sans-serif;background:#12141a;color:#e8ecf2;padding:32px;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#ef5338;">Strike</h2>
      <p style="margin:0 0 16px;color:#b4bccb;">Use the verification code below to sign in to your account. It expires in 5 minutes.</p>
      <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:16px 24px;background:#1c2029;border-radius:8px;display:inline-block;color:#ffffff;">${code}</div>
      <p style="margin:16px 0 0;font-size:12px;color:#8691a6;">If you did not request this code, you can safely ignore this email.</p>
    </div>`,
  };
}
 
function createEmailError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
 
async function sendViaBrevo(email: string, content: { subject: string; text: string; html: string }): Promise<void> {
  const apiKey = readEnv('BREVO_API_KEY');
  const sender = parseFromAddress(getBrevoFromRaw());
  if (!EMAIL_RE.test(sender.email)) {
    throw createEmailError('INVALID_SENDER', 'BREVO_FROM / EMAIL_FROM must be a valid verified email address.');
  }
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
      to: [{ email }],
      subject: content.subject,
      textContent: content.text,
      htmlContent: content.html,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw createEmailError(`BREVO_HTTP_${response.status}`, detail.slice(0, 240) || `Brevo returned ${response.status}`);
  }
}
 
async function sendViaResend(email: string, content: { subject: string; text: string; html: string }): Promise<void> {
  const apiKey = readEnv('RESEND_API_KEY');
  const from = getResendFromRaw();
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: content.subject,
      text: content.text,
      html: content.html,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw createEmailError(`RESEND_HTTP_${response.status}`, detail.slice(0, 240) || `Resend returned ${response.status}`);
  }
}
 
async function sendViaSmtp(email: string, content: { subject: string; text: string; html: string }): Promise<void> {
  const host = readEnv('SMTP_HOST');
  const rawPort = Number(readEnv('SMTP_PORT') || 587);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 587;
  const user = readEnv('SMTP_USER');
  const rawPass = readEnv('SMTP_PASS');
  // Gmail App Passwords are often pasted with spaces (e.g. "abcd efgh ijkl mnop").
  const pass = host.toLowerCase() === 'smtp.gmail.com' ? rawPass.replace(/\s+/g, '') : rawPass;
  const secureEnv = readEnv('SMTP_SECURE').toLowerCase();
  const secure =
    secureEnv === 'true' || secureEnv === '1'
      ? true
      : secureEnv === 'false' || secureEnv === '0'
        ? false
        : port === 465;
  const from = readEnv('EMAIL_FROM') || readEnv('SMTP_FROM') || user;
 
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure && port === 587,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    tls: { minVersion: 'TLSv1.2' },
  });
 
  try {
    await transporter.sendMail({
      from,
      to: email,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  } finally {
    transporter.close();
  }
}
 
async function sendOtpEmail(email: string, code: string): Promise<void> {
  const provider = getEmailProvider();
  if (!provider) {
    throw createEmailError('EMAIL_NOT_CONFIGURED', 'No email delivery provider is configured.');
  }
  const content = buildOtpEmailContent(code);
  if (provider === 'brevo') {
    await sendViaBrevo(email, content);
    return;
  }
  if (provider === 'resend') {
    await sendViaResend(email, content);
    return;
  }
  await sendViaSmtp(email, content);
}
 
function describeEmailError(err: unknown): { status: number; message: string } {
  const e = err as { code?: string; name?: string; responseCode?: number; message?: string };
  const code = String(e?.code || '').toUpperCase();
  const msg = String(e?.message || '');
  const lowerMsg = msg.toLowerCase();
 
  if (code === 'EMAIL_NOT_CONFIGURED') {
    return {
      status: 503,
      message:
        'Email verification is not configured on the server. Set BREVO_API_KEY + EMAIL_FROM, RESEND_API_KEY + EMAIL_FROM, or SMTP_HOST/SMTP_USER/SMTP_PASS.',
    };
  }
  if (code === 'INVALID_SENDER') {
    return {
      status: 502,
      message: 'Sender email address is invalid. Check EMAIL_FROM / BREVO_FROM / SMTP_FROM.',
    };
  }
  if (code === 'RESEND_HTTP_403' && lowerMsg.includes('testing emails')) {
    return {
      status: 502,
      message:
        'Resend sandbox can only send to your own account email. Verify a domain in Resend and set EMAIL_FROM, or switch to Brevo with a verified sender email.',
    };
  }
  if (code === 'EAUTH' || code === 'BREVO_HTTP_401' || code === 'RESEND_HTTP_401' || e?.responseCode === 535) {
    return {
      status: 502,
      message:
        'Email provider authentication failed. Check your API key or SMTP username/app password.',
    };
  }
  if (
    code === 'ETIMEDOUT' ||
    code === 'ECONNECTION' ||
    code === 'ECONNREFUSED' ||
    code === 'ESOCKET' ||
    e?.name === 'TimeoutError' ||
    e?.name === 'AbortError'
  ) {
    return {
      status: 502,
      message:
        'Could not reach the email server (connection timed out). Free hosts like Render block outbound SMTP ports 25/465/587 — use BREVO_API_KEY or RESEND_API_KEY over HTTPS instead.',
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      status: 502,
      message: 'Email server host could not be found. Check your SMTP_HOST setting.',
    };
  }
  if (
    code === 'EENVELOPE' ||
    code.startsWith('BREVO_HTTP_400') ||
    code.startsWith('RESEND_HTTP_400') ||
    code.startsWith('RESEND_HTTP_422') ||
    e?.responseCode === 550 ||
    e?.responseCode === 553 ||
    e?.responseCode === 554
  ) {
    return {
      status: 502,
      message:
        'The email provider rejected the sender or recipient address. Verify your EMAIL_FROM / SMTP_FROM address in your provider dashboard.',
    };
  }
  return {
    status: 502,
    message: 'Could not send verification email. Check your email provider settings and server logs.',
  };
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
  const byChannel: Record<
    string,
    Array<{
      userId: string;
      muted: boolean;
      deafened: boolean;
      screenSharing: boolean;
      cameraOn: boolean;
    }>
  > = {};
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
        screenSharing: client.screenSharing,
        cameraOn: client.cameraOn,
      });
    } else {
      existing.muted = existing.muted || client.muted;
      existing.deafened = existing.deafened || client.deafened;
      existing.screenSharing = existing.screenSharing || client.screenSharing;
      existing.cameraOn = existing.cameraOn || client.cameraOn;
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
 
function isAppOwner(user: UserRecord): boolean {
  return user.email.toLowerCase() === OFFICIAL_OWNER_EMAIL.toLowerCase();
}
 
function buildAuthMe(user: UserRecord) {
  return {
    ...user,
    sparks: typeof user.sparks === 'number' ? user.sparks : 0,
    ownedItemIds: Array.isArray(user.ownedItemIds) ? user.ownedItemIds : [],
    profileBadge: typeof user.profileBadge === 'string' ? user.profileBadge : '',
    isOwner: isAppOwner(user),
  };
}
 
function ownsReward(user: UserRecord, category: ShopItemCategory, rewardValue: string): boolean {
  if (isAppOwner(user)) return true;
  const owned = new Set(user.ownedItemIds || []);
  return Object.values(db.shopItems || {}).some(
    (item) => owned.has(item.id) && item.category === category && item.rewardValue === rewardValue,
  );
}
 
function getSortedShopItems(): ShopItemRecord[] {
  return Object.values(db.shopItems || {}).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
 
function getVisibleQuests(user: UserRecord): QuestRecord[] {
  const all = Object.values(db.quests || {}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return isAppOwner(user) ? all : all.filter((q) => q.active);
}
 
function getSortedGiveaways(): GiveawayRecord[] {
  return Object.values(db.giveaways || {}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
 
function isSafeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}
 
function postSystemAnnouncement(serverId: string | undefined, channelId: string | undefined, actorId: string, content: string): void {
  if (!serverId || !channelId) return;
  const srv = db.servers[serverId];
  if (!srv) return;
  const ch = srv.channels.find((c) => c.id === channelId && c.type === 'text');
  if (!ch) return;
  const msg: MessageRecord = {
    id: crypto.randomUUID(),
    scopeType: 'channel',
    targetId: ch.id,
    authorId: actorId,
    content,
    reactions: [],
    pinned: false,
    createdAt: new Date().toISOString(),
  };
  const key = messageBucketKey('channel', ch.id);
  if (!db.messages[key]) db.messages[key] = [];
  db.messages[key].push(msg);
  if (db.messages[key].length > 500) {
    db.messages[key] = db.messages[key].slice(-500);
  }
  broadcastToUsers(
    srv.members.map((m) => m.userId),
    { type: 'message:created', message: msg },
  );
}
 
function drawGiveawayWinners(giveaway: GiveawayRecord): boolean {
  if (giveaway.status === 'ended') return false;
  const pool = Array.from(new Set(giveaway.entrantIds || [])).filter((id) => Boolean(db.users[id]));
  const count = Math.min(Math.max(1, giveaway.winnerCount), pool.length);
  const winners: string[] = [];
  const mutable = [...pool];
  for (let i = 0; i < count; i++) {
    const pickIdx = crypto.randomInt(0, mutable.length);
    winners.push(mutable.splice(pickIdx, 1)[0]);
  }
  giveaway.status = 'ended';
  giveaway.winnerIds = winners;
 
  const winnerNames: string[] = [];
  for (const wid of winners) {
    const w = db.users[wid];
    if (!w) continue;
    w.sparks = (typeof w.sparks === 'number' ? w.sparks : 0) + giveaway.rewardSparks;
    winnerNames.push(w.displayName);
    broadcastToAll({ type: 'user:updated', user: sanitizePublicUser(w) });
    broadcastToUsers([w.id], { type: 'economy:sparks', sparks: w.sparks });
  }
 
  const actorId = db.users[giveaway.createdBy]
    ? giveaway.createdBy
    : Object.values(db.users).find((u) => isAppOwner(u))?.id || winners[0] || '';
  if (actorId && giveaway.serverId && giveaway.channelId) {
    const announcement =
      winnerNames.length > 0
        ? `Giveaway ended: "${giveaway.title}" — Congratulations to ${winnerNames.join(', ')} for winning ${giveaway.rewardSparks} Sparks!`
        : `Giveaway ended: "${giveaway.title}" — No entries were received.`;
    postSystemAnnouncement(giveaway.serverId, giveaway.channelId, actorId, announcement);
  }
 
  saveDatabase(db);
  broadcastToAll({ type: 'giveaway:updated', giveaway });
  return true;
}
 
function buildUserBootstrap(user: UserRecord) {
  const servers = Object.values(db.servers).filter((s) => isMember(s, user.id));
  const friendships = Object.values(db.friendships).filter(
    (f) => f.requesterId === user.id || f.recipientId === user.id,
  );
  const dmThreads = Object.values(db.dmThreads).filter((t) => t.participantIds.includes(user.id));
 
  // Collect all relevant users (members of user's servers, friends, DM partners, giveaway winners, self)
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
  for (const g of Object.values(db.giveaways || {})) {
    for (const wid of g.winnerIds || []) {
      visibleUserIds.add(wid);
    }
  }
  if (isAppOwner(user)) {
    for (const uid of Object.keys(db.users)) {
      visibleUserIds.add(uid);
    }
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
 
  const questProgress = Object.values(db.questProgress || {}).filter((p) => p.userId === user.id);
 
  return {
    me: buildAuthMe(user),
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
    shopItems: getSortedShopItems(),
    quests: getVisibleQuests(user),
    questProgress,
    giveaways: getSortedGiveaways(),
  };
}
 
function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}
 
function isHttpsRequest(req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || forwarded === 'https';
}
 
function isCrossSiteRequest(req: Request): boolean {
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') return true;
  if (fetchSite === 'same-origin' || fetchSite === 'same-site' || fetchSite === 'none') return false;
  // Fallback: check origin vs host
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (origin && host) {
    try {
      return new URL(origin).host !== host;
    } catch {
      return false;
    }
  }
  return false;
}
 
function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const crossSite = isCrossSiteRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    https && crossSite ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) attrs.push('Secure');
  if (https && crossSite) attrs.push('Partitioned');
  res.setHeader('Set-Cookie', attrs.join('; '));
}
 
function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const crossSite = isCrossSiteRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    https && crossSite ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) attrs.push('Secure');
  if (https && crossSite) attrs.push('Partitioned');
  res.setHeader('Set-Cookie', attrs.join('; '));
}
 
function createPersistentSession(user: UserRecord): string {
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
  return token;
}
 
function deletePersistentSession(token: string | undefined): void {
  if (!token || !db.sessions) return;
  const tokenHash = hashToken(token);
  if (db.sessions[tokenHash]) {
    delete db.sessions[tokenHash];
    saveDatabase(db);
  }
}
 
function getSessionFromToken(token: string | undefined, renew = false): UserRecord | null {
  if (!token || token.length < 20 || !db.sessions) return null;
  const tokenHash = hashToken(token);
  const session = db.sessions[tokenHash];
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt < now) {
    delete db.sessions[tokenHash];
    saveDatabase(db);
    return null;
  }
  const user = db.users[session.userId];
  if (!user) return null;
  // Sliding renewal: extend session expiration if more than 12 hours have elapsed since last renewal
  if (renew && session.expiresAt - now < SESSION_TTL_MS - 12 * 60 * 60 * 1000) {
    session.expiresAt = now + SESSION_TTL_MS;
    saveDatabase(db);
  }
  return user;
}
 
function extractTokenFromRequest(req: Request): string {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const bearer = header.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}
 
function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  const user = getSessionFromToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  req.authUser = user;
  req.sessionToken = token;
  next();
}
 
function claimOfficialOwnershipIfNeeded(user: UserRecord): void {
  if (user.email.toLowerCase() !== OFFICIAL_OWNER_EMAIL.toLowerCase()) return;
  const official = findOfficialServer(db);
  if (!official) return;
  let dirty = false;
  if (official.ownerId === 'system') {
    official.ownerId = user.id;
    dirty = true;
  }
  if (!isMember(official, user.id)) {
    const ownerRole = (official.roles || []).find((r) => r.name.toLowerCase() === 'owner');
    official.members.push({
      userId: user.id,
      role: 'owner',
      roleIds: ownerRole ? [ownerRole.id] : [],
      joinedAt: new Date().toISOString(),
    });
    dirty = true;
  }
  if (dirty) {
    const inv = db.invites[official.inviteCode];
    if (inv && inv.createdBy === 'system') {
      inv.createdBy = user.id;
    }
    saveDatabase(db);
  }
}
 
function createOrFetchUserByEmail(email: string): UserRecord {
  const existing = Object.values(db.users).find((u) => u.email === email);
  if (existing) {
    claimOfficialOwnershipIfNeeded(existing);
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
  claimOfficialOwnershipIfNeeded(newUser);
  saveDatabase(db);
  return newUser;
}
 
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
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
 
  if (!isSmtpConfigured()) {
    res.status(503).json({
      error:
        'Email verification service is not configured on the server yet. Set BREVO_API_KEY + EMAIL_FROM, RESEND_API_KEY + EMAIL_FROM, or SMTP_HOST, SMTP_USER, and SMTP_PASS to send OTP emails.',
    });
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
    await sendOtpEmail(email, code);
    res.json({
      ok: true,
      email,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
    });
  } catch (err) {
    const e = err as { code?: string; name?: string; responseCode?: number; message?: string };
    console.error('OTP email send failed:', {
      provider: getEmailProvider() || 'none',
      code: e?.code || e?.name || 'UNKNOWN',
      responseCode: e?.responseCode,
      detail: typeof e?.message === 'string' ? e.message.slice(0, 240) : undefined,
    });
    otpChallenges.delete(email);
    const { status, message } = describeEmailError(err);
    res.status(status).json({ error: message });
  }
});
 
// Step 2: Verify Email OTP & issue server-verified Bearer token
app.post('/api/auth/verify-otp', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const code =
    typeof req.body?.code === 'string' || typeof req.body?.code === 'number'
      ? String(req.body.code).replace(/\D/g, '')
      : '';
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
    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      otpChallenges.delete(email);
      res.status(429).json({ error: 'Too many incorrect attempts. Request a new verification code.' });
      return;
    }
    res.status(401).json({
      error: `Invalid code. ${MAX_OTP_ATTEMPTS - challenge.attempts} attempts remaining.`,
    });
    return;
  }
 
  otpChallenges.delete(email);
  const user = createOrFetchUserByEmail(email);
  const token = createPersistentSession(user);
  setSessionCookie(req, res, token);
 
  res.json({
    token,
    ...buildUserBootstrap(user),
  });
});
 
app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const token = extractTokenFromRequest(req);
  if (token) deletePersistentSession(token);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});
 
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    persistence: USING_CUSTOM_DATA_DIR ? 'custom_disk' : 'local_disk',
    emailProvider: getEmailProvider() || 'none',
  });
});
 
app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken) {
    // Renew sliding session expiry & cookie so active users stay signed in permanently
    getSessionFromToken(req.sessionToken, true);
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
      const unlockedByShopOrOwner = frame === 'none' || ownsReward(user, 'frame', frame);
      if (!unlockedByShopOrOwner) {
        if (requiresFlare && user.plan !== 'flare') {
          res.status(403).json({ error: 'Unlock this avatar ring in the Spark Shop.' });
          return;
        }
        if (requiresBasic && user.plan === 'free') {
          res.status(403).json({ error: 'Unlock this avatar ring in the Spark Shop.' });
          return;
        }
      }
      user.avatarFrame = frame;
    }
  }
 
  if (body.nameColor !== undefined) {
    const color = String(body.nameColor);
    if ((ALLOWED_NAME_COLORS as readonly string[]).includes(color)) {
      const requiresFlare = color === 'gold' || color === 'sunset' || color === 'ice';
      const requiresBasic = color === 'ember' || color === 'mint';
      const unlockedByShopOrOwner = color === 'default' || ownsReward(user, 'name_color', color);
      if (!unlockedByShopOrOwner) {
        if (requiresFlare && user.plan !== 'flare') {
          res.status(403).json({ error: 'Unlock this display name color in the Spark Shop.' });
          return;
        }
        if (requiresBasic && user.plan === 'free') {
          res.status(403).json({ error: 'Unlock this display name color in the Spark Shop.' });
          return;
        }
      }
      user.nameColor = color;
    }
  }
 
  if (body.bannerGradient !== undefined) {
    const grad = String(body.bannerGradient);
    if ((ALLOWED_GRADIENTS as readonly string[]).includes(grad)) {
      const unlockedByShopOrOwner = grad === 'none' || ownsReward(user, 'banner', grad);
      if (!unlockedByShopOrOwner && user.plan === 'free') {
        res.status(403).json({ error: 'Unlock this banner gradient in the Spark Shop.' });
        return;
      }
      user.bannerGradient = grad;
    }
  }
 
  if (body.profileBadge !== undefined) {
    const badge = String(body.profileBadge).trim().slice(0, 20);
    if (badge !== '' && !ownsReward(user, 'badge', badge)) {
      res.status(403).json({ error: 'Unlock this badge in the Spark Shop first.' });
      return;
    }
    user.profileBadge = badge;
  }
 
  if (body.bio !== undefined) {
    const maxBio = user.plan === 'flare' || isAppOwner(user) ? 380 : 190;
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
 
  res.json({ me: buildAuthMe(user), user: publicUser });
});
 
// Flare membership plan switching (locked until live payment links are connected)
app.post('/api/flare/plan', requireAuth, (_req: AuthedRequest, res) => {
  res.status(403).json({ error: 'Strike Flare is coming soon.' });
});
 
// ===== Sparks Economy: Shop, Quests, Giveaways & Owner Controls =====
 
function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = req.authUser;
  if (!user || !isAppOwner(user)) {
    res.status(403).json({ error: 'Only the Strike app owner can perform this action.' });
    return;
  }
  next();
}
 
function broadcastQuestsState(): void {
  const allQuests = Object.values(db.quests || {}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activeQuests = allQuests.filter((q) => q.active);
  for (const client of wsClients) {
    if (client.socket.readyState !== WebSocket.OPEN) continue;
    const u = db.users[client.userId];
    if (!u) continue;
    sendJson(client.socket, {
      type: 'quest:updated',
      quests: isAppOwner(u) ? allQuests : activeQuests,
    });
  }
}
 
app.get('/api/economy', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const questProgress = Object.values(db.questProgress || {}).filter((p) => p.userId === user.id);
  res.json({
    me: buildAuthMe(user),
    shopItems: getSortedShopItems(),
    quests: getVisibleQuests(user),
    questProgress,
    giveaways: getSortedGiveaways(),
  });
});
 
// Buy a Spark Shop item (owner has unlimited Sparks)
app.post('/api/shop/:itemId/buy', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const item = db.shopItems?.[req.params.itemId];
  if (!item) {
    res.status(404).json({ error: 'Shop item not found.' });
    return;
  }
  user.ownedItemIds = Array.isArray(user.ownedItemIds) ? user.ownedItemIds : [];
  user.sparks = typeof user.sparks === 'number' ? user.sparks : 0;
 
  if (user.ownedItemIds.includes(item.id)) {
    res.status(400).json({ error: 'You already own this item.' });
    return;
  }
 
  const owner = isAppOwner(user);
  if (!owner) {
    if (user.sparks < item.cost) {
      res.status(400).json({
        error: `You need ${item.cost - user.sparks} more Sparks to buy ${item.name}.`,
      });
      return;
    }
    user.sparks -= item.cost;
  }
 
  user.ownedItemIds.push(item.id);
 
  // Auto-equip newly bought item for instant satisfaction
  if (item.category === 'frame' && (ALLOWED_FRAMES as readonly string[]).includes(item.rewardValue)) {
    user.avatarFrame = item.rewardValue;
  } else if (
    item.category === 'name_color' &&
    (ALLOWED_NAME_COLORS as readonly string[]).includes(item.rewardValue)
  ) {
    user.nameColor = item.rewardValue;
  } else if (item.category === 'banner' && (ALLOWED_GRADIENTS as readonly string[]).includes(item.rewardValue)) {
    user.bannerGradient = item.rewardValue;
  } else if (item.category === 'badge') {
    user.profileBadge = item.rewardValue;
  }
 
  saveDatabase(db);
  const publicUser = sanitizePublicUser(user);
  broadcastToAll({ type: 'user:updated', user: publicUser });
  res.json({ me: buildAuthMe(user), user: publicUser, item });
});
 
// Owner: add Spark Shop item
app.post('/api/owner/shop', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const name = String(req.body?.name || '').trim().slice(0, 40);
  const description = String(req.body?.description || '').trim().slice(0, 160);
  const category = String(req.body?.category || '') as ShopItemCategory;
  const rawReward = String(req.body?.rewardValue || '').trim();
  const cost = Math.round(Number(req.body?.cost));
 
  if (name.length < 2) {
    res.status(400).json({ error: 'Item name must be at least 2 characters.' });
    return;
  }
  if (!['frame', 'name_color', 'banner', 'badge'].includes(category)) {
    res.status(400).json({ error: 'Select a valid item category.' });
    return;
  }
  if (!Number.isFinite(cost) || cost < 0 || cost > 1_000_000) {
    res.status(400).json({ error: 'Enter a Spark cost between 0 and 1,000,000.' });
    return;
  }
  if (category === 'frame' && !(ALLOWED_FRAMES as readonly string[]).includes(rawReward)) {
    res.status(400).json({ error: 'Choose a valid avatar frame style.' });
    return;
  }
  if (category === 'name_color' && !(ALLOWED_NAME_COLORS as readonly string[]).includes(rawReward)) {
    res.status(400).json({ error: 'Choose a valid display name color.' });
    return;
  }
  if (category === 'banner' && !(ALLOWED_GRADIENTS as readonly string[]).includes(rawReward)) {
    res.status(400).json({ error: 'Choose a valid banner gradient.' });
    return;
  }
  const rewardValue = category === 'badge' ? rawReward.slice(0, 20) : rawReward;
  if (category === 'badge' && rewardValue.length < 2) {
    res.status(400).json({ error: 'Badge label must be 2–20 characters.' });
    return;
  }
 
  const item: ShopItemRecord = {
    id: `shop-${crypto.randomUUID()}`,
    name,
    description: description || `Unlocked with Sparks in the Strike shop.`,
    category,
    rewardValue,
    cost,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
  if (!db.shopItems) db.shopItems = {};
  db.shopItems[item.id] = item;
  saveDatabase(db);
 
  const shopItems = getSortedShopItems();
  broadcastToAll({ type: 'shop:updated', shopItems });
  res.status(201).json({ item, shopItems });
});
 
// Owner: remove Spark Shop item
app.delete('/api/owner/shop/:itemId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const itemId = req.params.itemId;
  if (!db.shopItems?.[itemId]) {
    res.status(404).json({ error: 'Shop item not found.' });
    return;
  }
  delete db.shopItems[itemId];
  saveDatabase(db);
 
  const shopItems = getSortedShopItems();
  broadcastToAll({ type: 'shop:updated', shopItems });
  res.json({ shopItems });
});
 
// Owner: create Quest
app.post('/api/owner/quests', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = String(req.body?.title || '').trim().slice(0, 60);
  const gameName = String(req.body?.gameName || '').trim().slice(0, 40);
  const description = String(req.body?.description || '').trim().slice(0, 240);
  const durationMinutes = Math.round(Number(req.body?.durationMinutes));
  const rewardSparks = Math.round(Number(req.body?.rewardSparks));
  const actionUrl = isSafeHttpUrl(req.body?.actionUrl);
 
  if (title.length < 2 || gameName.length < 2) {
    res.status(400).json({ error: 'Enter both a quest title and a game name.' });
    return;
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 240) {
    res.status(400).json({ error: 'Duration must be between 1 and 240 minutes.' });
    return;
  }
  if (!Number.isFinite(rewardSparks) || rewardSparks < 1 || rewardSparks > 100_000) {
    res.status(400).json({ error: 'Reward must be between 1 and 100,000 Sparks.' });
    return;
  }
 
  const quest: QuestRecord = {
    id: crypto.randomUUID(),
    title,
    gameName,
    description: description || `Play ${gameName} for ${durationMinutes} minute${durationMinutes === 1 ? '' : 's'} to earn ${rewardSparks} Sparks.`,
    durationMinutes,
    rewardSparks,
    actionUrl,
    active: true,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
  };
 
  if (!db.quests) db.quests = {};
  db.quests[quest.id] = quest;
  saveDatabase(db);
  broadcastQuestsState();
  res.status(201).json({ quest, quests: getVisibleQuests(user) });
});
 
// Owner: update Quest (toggle active / edit fields)
app.patch('/api/owner/quests/:questId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const quest = db.quests?.[req.params.questId];
  if (!quest) {
    res.status(404).json({ error: 'Quest not found.' });
    return;
  }
  if (req.body?.title !== undefined) {
    const val = String(req.body.title).trim().slice(0, 60);
    if (val.length >= 2) quest.title = val;
  }
  if (req.body?.gameName !== undefined) {
    const val = String(req.body.gameName).trim().slice(0, 40);
    if (val.length >= 2) quest.gameName = val;
  }
  if (req.body?.description !== undefined) {
    quest.description = String(req.body.description).trim().slice(0, 240);
  }
  if (req.body?.durationMinutes !== undefined) {
    const val = Math.round(Number(req.body.durationMinutes));
    if (Number.isFinite(val) && val >= 1 && val <= 240) quest.durationMinutes = val;
  }
  if (req.body?.rewardSparks !== undefined) {
    const val = Math.round(Number(req.body.rewardSparks));
    if (Number.isFinite(val) && val >= 1 && val <= 100_000) quest.rewardSparks = val;
  }
  if (req.body?.actionUrl !== undefined) {
    quest.actionUrl = isSafeHttpUrl(req.body.actionUrl);
  }
  if (req.body?.active !== undefined) {
    quest.active = Boolean(req.body.active);
  }
 
  saveDatabase(db);
  broadcastQuestsState();
  res.json({ quest, quests: getVisibleQuests(user) });
});
 
// Owner: delete Quest
app.delete('/api/owner/quests/:questId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const questId = req.params.questId;
  if (!db.quests?.[questId]) {
    res.status(404).json({ error: 'Quest not found.' });
    return;
  }
  delete db.quests[questId];
  if (db.questProgress) {
    for (const [key, prog] of Object.entries(db.questProgress)) {
      if (prog.questId === questId) delete db.questProgress[key];
    }
  }
  saveDatabase(db);
  broadcastQuestsState();
  res.json({ quests: getVisibleQuests(user) });
});
 
// Member: start a Quest timer
app.post('/api/quests/:questId/start', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const quest = db.quests?.[req.params.questId];
  if (!quest || !quest.active) {
    res.status(404).json({ error: 'This quest is not currently active.' });
    return;
  }
  if (!db.questProgress) db.questProgress = {};
  const key = `${user.id}__${quest.id}`;
  let progress = db.questProgress[key];
  if (!progress) {
    progress = {
      questId: quest.id,
      userId: user.id,
      startedAt: new Date().toISOString(),
    };
    db.questProgress[key] = progress;
    saveDatabase(db);
  }
  res.json({ progress });
});
 
// Member: claim Quest Sparks reward after duration elapses
app.post('/api/quests/:questId/claim', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const quest = db.quests?.[req.params.questId];
  if (!quest) {
    res.status(404).json({ error: 'Quest not found.' });
    return;
  }
  const key = `${user.id}__${quest.id}`;
  const progress: QuestProgressRecord | undefined = db.questProgress?.[key];
  if (!progress) {
    res.status(400).json({ error: 'Start this quest before claiming the reward.' });
    return;
  }
  if (progress.claimedAt) {
    res.status(400).json({ error: 'You already claimed the reward for this quest.' });
    return;
  }
  const requiredMs = quest.durationMinutes * 60 * 1000;
  const elapsedMs = Date.now() - Date.parse(progress.startedAt);
  if (elapsedMs < requiredMs) {
    const remainingSec = Math.ceil((requiredMs - elapsedMs) / 1000);
    res.status(400).json({
      error: `Keep going! ${remainingSec}s remaining before you can claim ${quest.rewardSparks} Sparks.`,
      remainingSec,
    });
    return;
  }
 
  progress.claimedAt = new Date().toISOString();
  user.sparks = (typeof user.sparks === 'number' ? user.sparks : 0) + quest.rewardSparks;
  saveDatabase(db);
 
  const publicUser = sanitizePublicUser(user);
  broadcastToAll({ type: 'user:updated', user: publicUser });
  res.json({
    me: buildAuthMe(user),
    user: publicUser,
    progress,
    earned: quest.rewardSparks,
  });
});
 
// Owner: start a Giveaway
app.post('/api/owner/giveaways', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = String(req.body?.title || '').trim().slice(0, 80);
  const description = String(req.body?.description || '').trim().slice(0, 240);
  const rewardSparks = Math.round(Number(req.body?.rewardSparks));
  const winnerCount = Math.round(Number(req.body?.winnerCount || 1));
  const durationMinutes = Math.round(Number(req.body?.durationMinutes));
  const serverId = typeof req.body?.serverId === 'string' && db.servers[req.body.serverId] ? req.body.serverId : undefined;
  const channelId =
    serverId &&
    typeof req.body?.channelId === 'string' &&
    db.servers[serverId].channels.some((c) => c.id === req.body.channelId && c.type === 'text')
      ? req.body.channelId
      : undefined;
 
  if (title.length < 2) {
    res.status(400).json({ error: 'Giveaway title must be at least 2 characters.' });
    return;
  }
  if (!Number.isFinite(rewardSparks) || rewardSparks < 1 || rewardSparks > 1_000_000) {
    res.status(400).json({ error: 'Prize must be between 1 and 1,000,000 Sparks.' });
    return;
  }
  if (!Number.isFinite(winnerCount) || winnerCount < 1 || winnerCount > 20) {
    res.status(400).json({ error: 'Winners must be between 1 and 20.' });
    return;
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 43_200) {
    res.status(400).json({ error: 'Duration must be between 1 minute and 30 days.' });
    return;
  }
 
  const now = Date.now();
  const giveaway: GiveawayRecord = {
    id: crypto.randomUUID(),
    title,
    description: description || `Enter now for a chance to win ${rewardSparks} Sparks!`,
    serverId,
    channelId,
    rewardSparks,
    winnerCount,
    endsAt: new Date(now + durationMinutes * 60 * 1000).toISOString(),
    status: 'active',
    entrantIds: [],
    winnerIds: [],
    createdBy: user.id,
    createdAt: new Date(now).toISOString(),
  };
 
  if (!db.giveaways) db.giveaways = {};
  db.giveaways[giveaway.id] = giveaway;
 
  if (serverId && channelId) {
    postSystemAnnouncement(
      serverId,
      channelId,
      user.id,
      `New Giveaway: "${title}" — ${rewardSparks} Sparks × ${winnerCount} winner${winnerCount === 1 ? '' : 's'}! Open the Giveaways tab in Strike to enter.`,
    );
  }
 
  saveDatabase(db);
  broadcastToAll({ type: 'giveaway:updated', giveaway });
  res.status(201).json({ giveaway, giveaways: getSortedGiveaways() });
});
 
// Member: enter an active Giveaway
app.post('/api/giveaways/:giveawayId/enter', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const giveaway = db.giveaways?.[req.params.giveawayId];
  if (!giveaway) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  if (giveaway.status !== 'active' || Date.parse(giveaway.endsAt) <= Date.now()) {
    res.status(400).json({ error: 'This giveaway has already ended.' });
    return;
  }
  giveaway.entrantIds = Array.isArray(giveaway.entrantIds) ? giveaway.entrantIds : [];
  if (!giveaway.entrantIds.includes(user.id)) {
    giveaway.entrantIds.push(user.id);
    saveDatabase(db);
    broadcastToAll({ type: 'giveaway:updated', giveaway });
  }
  res.json({ giveaway });
});
 
// Owner: draw Giveaway winners immediately
app.post('/api/owner/giveaways/:giveawayId/draw', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const giveaway = db.giveaways?.[req.params.giveawayId];
  if (!giveaway) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  if (giveaway.status === 'ended') {
    res.status(400).json({ error: 'Winners have already been drawn for this giveaway.' });
    return;
  }
  drawGiveawayWinners(giveaway);
  res.json({ giveaway, giveaways: getSortedGiveaways() });
});
 
// Owner: delete Giveaway
app.delete('/api/owner/giveaways/:giveawayId', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const giveawayId = req.params.giveawayId;
  if (!db.giveaways?.[giveawayId]) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  delete db.giveaways[giveawayId];
  saveDatabase(db);
  broadcastToAll({ type: 'giveaway:deleted', giveawayId });
  res.json({ ok: true, giveaways: getSortedGiveaways() });
});
 
// Owner: grant or adjust Sparks for any member
app.post('/api/owner/sparks/grant', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const rawUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
  const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim().toLowerCase() : '';
  const amount = Math.round(Number(req.body?.amount));
 
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1_000_000) {
    res.status(400).json({ error: 'Enter a non-zero Spark amount between -1,000,000 and 1,000,000.' });
    return;
  }
 
  let target: UserRecord | undefined;
  if (rawUserId && db.users[rawUserId]) {
    target = db.users[rawUserId];
  } else if (rawQuery) {
    if (rawQuery.includes('@')) {
      target = Object.values(db.users).find((u) => u.email.toLowerCase() === rawQuery);
    } else if (rawQuery.includes('#')) {
      const [name, tag] = rawQuery.split('#');
      target = Object.values(db.users).find((u) => u.username === name.trim() && u.tag === tag.trim());
    } else {
      target = Object.values(db.users).find(
        (u) => u.username === rawQuery || u.displayName.toLowerCase() === rawQuery,
      );
    }
  }
 
  if (!target) {
    res.status(404).json({ error: 'Could not find that member.' });
    return;
  }
 
  target.sparks = Math.max(0, (typeof target.sparks === 'number' ? target.sparks : 0) + amount);
  saveDatabase(db);
 
  const publicUser = sanitizePublicUser(target);
  broadcastToAll({ type: 'user:updated', user: publicUser });
  broadcastToUsers([target.id], { type: 'economy:sparks', sparks: target.sparks });
  res.json({ user: publicUser, sparks: target.sparks });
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
  res.json({ server, me: buildAuthMe(user), user: publicUser });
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
  const rawName = String(req.body?.name || '').trim();
  const name = type === 'text' ? sanitizeChannelName(rawName) : rawName.slice(0, 32);
  if (type === 'text' && !CHANNEL_RE.test(name)) {
    res.status(400).json({ error: 'Text channel name must be 2–32 letters, numbers, or dashes.' });
    return;
  }
  if (type === 'voice' && name.length < 2) {
    res.status(400).json({ error: 'Voice channel name must be at least 2 characters.' });
    return;
  }
  const category =
    String(req.body?.category || (type === 'voice' ? 'Voice Channels' : 'Text Channels'))
      .trim()
      .slice(0, 28) || (type === 'voice' ? 'Voice Channels' : 'Text Channels');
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
    const nextName =
      channel.type === 'text' ? sanitizeChannelName(String(req.body.name)) : String(req.body.name).trim().slice(0, 32);
    if (nextName.length >= 2) channel.name = nextName;
  }
  if (req.body?.category !== undefined) {
    const cat = String(req.body.category).trim().slice(0, 28);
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
    const requester = db.users[friendship.requesterId];
    const recipient = db.users[friendship.recipientId];
    const extraUsers: Record<string, ReturnType<typeof sanitizePublicUser>> = {};
    if (requester) extraUsers[requester.id] = sanitizePublicUser(requester);
    if (recipient) extraUsers[recipient.id] = sanitizePublicUser(recipient);
    broadcastToUsers([friendship.requesterId, friendship.recipientId], {
      type: 'friend:updated',
      friendship,
      users: extraUsers,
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
 
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
 
wss.on('connection', (socket, req) => {
  let clientRef: WsClient | null = null;
  const attachUser = (user: UserRecord) => {
    if (clientRef) {
      sendJson(socket, {
        type: 'auth:ok',
        presence: getUserPresenceMap(),
        voiceStates: getVoiceStateSnapshot(),
      });
      return;
    }
    clientRef = {
      socket,
      userId: user.id,
      muted: false,
      deafened: false,
      screenSharing: false,
      cameraOn: false,
    };
    wsClients.add(clientRef);
    sendJson(socket, {
      type: 'auth:ok',
      presence: getUserPresenceMap(),
      voiceStates: getVoiceStateSnapshot(),
    });
    if (user.status !== 'invisible') {
      broadcastToAll({ type: 'presence:update', userId: user.id, status: user.status });
    }
  };
 
  // Authenticate automatically from HttpOnly session cookie when available
  const cookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME];
  const cookieUser = getSessionFromToken(cookieToken);
  const authTimeout = setTimeout(() => {
    if (!clientRef) {
      socket.close(4001, 'Auth timeout');
    }
  }, 8000);
 
  if (cookieUser) {
    clearTimeout(authTimeout);
    attachUser(cookieUser);
  }
 
  socket.on('message', (raw) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(String(raw));
    } catch {
      return;
    }
 
    if (data.type === 'auth') {
      if (clientRef) {
        sendJson(socket, {
          type: 'auth:ok',
          presence: getUserPresenceMap(),
          voiceStates: getVoiceStateSnapshot(),
        });
        return;
      }
      const user = getSessionFromToken(typeof data.token === 'string' ? data.token : undefined);
      if (!user) {
        sendJson(socket, { type: 'auth:error', error: 'Invalid session' });
        socket.close(4003, 'Unauthorized');
        return;
      }
      clearTimeout(authTimeout);
      attachUser(user);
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
      clientRef.screenSharing = Boolean(data.screenSharing);
      clientRef.cameraOn = Boolean(data.cameraOn);
      broadcastToAll({ type: 'voice:state', voiceStates: getVoiceStateSnapshot() });
      if (previous && previous !== channelId) {
        for (const peer of wsClients) {
          if (peer.voiceChannelId === previous) {
            sendJson(peer.socket, {
              type: 'voice:peer-left',
              channelId: previous,
              userId: clientRef.userId,
            });
          }
        }
      }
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
      if (typeof data.muted === 'boolean') clientRef.muted = data.muted;
      if (typeof data.deafened === 'boolean') clientRef.deafened = data.deafened;
      if (typeof data.screenSharing === 'boolean') clientRef.screenSharing = data.screenSharing;
      if (typeof data.cameraOn === 'boolean') clientRef.cameraOn = data.cameraOn;
      broadcastToAll({ type: 'voice:state', voiceStates: getVoiceStateSnapshot() });
      return;
    }
 
    if (data.type === 'voice:leave') {
      const channelId = clientRef.voiceChannelId;
      clientRef.voiceChannelId = undefined;
      clientRef.screenSharing = false;
      clientRef.cameraOn = false;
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
      return;
    }
 
    // 1-on-1 DM Call signaling (voice, video, and screen sharing)
    if (data.type === 'call:start') {
      const toUserId = typeof data.toUserId === 'string' ? data.toUserId : '';
      const video = Boolean(data.video);
      if (!toUserId || toUserId === clientRef.userId) return;
      const callee = db.users[toUserId];
      const caller = db.users[clientRef.userId];
      if (!callee || !caller) return;
 
      const callId = getDmThreadId(clientRef.userId, toUserId);
      const calleeOnline = Array.from(wsClients).some((c) => c.userId === toUserId);
      if (!calleeOnline) {
        sendJson(clientRef.socket, {
          type: 'call:unavailable',
          callId,
          toUserId,
          reason: 'offline',
        });
        return;
      }
 
      const existingCallerCall = findActiveCallForUser(clientRef.userId);
      if (existingCallerCall && existingCallerCall.callId !== callId) {
        endActiveCall(existingCallerCall.callId, 'ended', clientRef.userId);
      }
 
      const existingCalleeCall = findActiveCallForUser(toUserId);
      if (existingCalleeCall && existingCalleeCall.callId !== callId) {
        sendJson(clientRef.socket, {
          type: 'call:busy',
          callId,
          toUserId,
        });
        return;
      }
 
      const sameCall = activeCalls.get(callId);
      if (sameCall) {
        // Already ringing/active between the same two users; re-notify
        if (sameCall.status === 'active') {
          sendJson(clientRef.socket, {
            type: 'call:accepted',
            callId,
            callerId: sameCall.callerId,
            calleeId: sameCall.calleeId,
            video: sameCall.video,
          });
        }
        return;
      }
 
      const call: ActiveDmCall = {
        callId,
        callerId: clientRef.userId,
        calleeId: toUserId,
        video,
        status: 'ringing',
        createdAt: Date.now(),
      };
      call.ringTimer = setTimeout(() => {
        const cur = activeCalls.get(callId);
        if (cur && cur.status === 'ringing') {
          endActiveCall(callId, 'missed');
        }
      }, 45 * 1000);
      call.ringTimer.unref();
      activeCalls.set(callId, call);
 
      broadcastToUsers([clientRef.userId], {
        type: 'call:ringing',
        callId,
        toUserId,
        peerUser: sanitizePublicUser(callee),
        video,
      });
      broadcastToUsers([toUserId], {
        type: 'call:incoming',
        callId,
        fromUserId: clientRef.userId,
        fromUser: sanitizePublicUser(caller),
        video,
      });
      return;
    }
 
    if (data.type === 'call:accept') {
      const callId = typeof data.callId === 'string' ? data.callId : '';
      const call = activeCalls.get(callId);
      if (!call || call.calleeId !== clientRef.userId || call.status !== 'ringing') return;
      if (call.ringTimer) clearTimeout(call.ringTimer);
      call.status = 'active';
      broadcastToUsers([call.callerId, call.calleeId], {
        type: 'call:accepted',
        callId: call.callId,
        callerId: call.callerId,
        calleeId: call.calleeId,
        video: call.video,
      });
      return;
    }
 
    if (data.type === 'call:decline') {
      const callId = typeof data.callId === 'string' ? data.callId : '';
      const call = activeCalls.get(callId);
      if (!call || (call.calleeId !== clientRef.userId && call.callerId !== clientRef.userId)) return;
      endActiveCall(callId, call.calleeId === clientRef.userId ? 'declined' : 'ended', clientRef.userId);
      return;
    }
 
    if (data.type === 'call:end') {
      const callId = typeof data.callId === 'string' ? data.callId : '';
      const call = activeCalls.get(callId);
      if (!call || (call.callerId !== clientRef.userId && call.calleeId !== clientRef.userId)) return;
      endActiveCall(callId, 'ended', clientRef.userId);
      return;
    }
 
    if (data.type === 'call:media-state') {
      const callId = typeof data.callId === 'string' ? data.callId : '';
      const call = activeCalls.get(callId);
      if (!call || (call.callerId !== clientRef.userId && call.calleeId !== clientRef.userId)) return;
      const otherId = call.callerId === clientRef.userId ? call.calleeId : call.callerId;
      broadcastToUsers([otherId], {
        type: 'call:peer-media',
        callId,
        userId: clientRef.userId,
        muted: Boolean(data.muted),
        deafened: Boolean(data.deafened),
        cameraOn: Boolean(data.cameraOn),
        screenSharing: Boolean(data.screenSharing),
      });
      return;
    }
 
    if (data.type === 'call:signal') {
      const callId = typeof data.callId === 'string' ? data.callId : '';
      const call = activeCalls.get(callId);
      if (!call || (call.callerId !== clientRef.userId && call.calleeId !== clientRef.userId)) return;
      const otherId = call.callerId === clientRef.userId ? call.calleeId : call.callerId;
      broadcastToUsers([otherId], {
        type: 'call:signal',
        callId,
        fromUserId: clientRef.userId,
        signal: data.signal,
      });
      return;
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
      const activeCall = findActiveCallForUser(userId);
      if (activeCall) {
        endActiveCall(activeCall.callId, 'disconnected', userId);
      }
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
    const emailProvider = getEmailProvider();
    console.log(
      `Strike server listening on http://0.0.0.0:${PORT} (data: ${DATA_DIR}, persistent_env=${USING_CUSTOM_DATA_DIR}, email=${emailProvider || 'none'})`,
    );
    if (!emailProvider) {
      console.warn(
        '[Strike email warning] No email provider configured. Set BREVO_API_KEY + EMAIL_FROM (recommended), RESEND_API_KEY + EMAIL_FROM, or SMTP_HOST/SMTP_USER/SMTP_PASS to send OTP emails.',
      );
    } else if (emailProvider === 'resend' && getResendFromRaw().toLowerCase().includes('onboarding@resend.dev')) {
      console.warn(
        '[Strike email warning] Using Resend sandbox sender (onboarding@resend.dev). Resend only delivers sandbox emails to your own Resend account email — verify a domain and set EMAIL_FROM, or switch to Brevo to email all users.',
      );
    } else if (emailProvider === 'smtp') {
      console.warn(
        '[Strike email notice] Using SMTP transport. Note that free hosts like Render block outbound SMTP ports 25/465/587; prefer BREVO_API_KEY or RESEND_API_KEY (HTTPS port 443) if OTP requests time out.',
      );
    }
    if (!USING_CUSTOM_DATA_DIR) {
      console.warn(
        '[Strike persistence warning] Using local ./data folder. On ephemeral hosts like Render, mount a Persistent Disk and set DATA_DIR=/var/data so users, friends, messages, and sessions survive restarts.',
      );
    }
  });
}
 
startServer().catch((err) => {
  console.error('Failed to start Strike server:', err);
  process.exit(1);
});
 