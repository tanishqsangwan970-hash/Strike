import React, { useRef, useState } from 'react';
import { Check, Copy, Globe, Hash, RefreshCw, Trash2, Upload, Volume2, X } from 'lucide-react';
import { api, fileToDataUrl } from '../lib/api';
import { OfficialServerSummary, PublicUser, Server } from '../types';
import { Avatar } from './Avatar';

interface CreateOrJoinModalProps {
  initialTab?: 'create' | 'join';
  officialServer?: OfficialServerSummary | null;
  joinedServerIds?: string[];
  onClose: () => void;
  onServerCreated: (server: Server) => void;
  onServerJoined: (server: Server, users: Record<string, PublicUser>) => void;
  onOpenServer?: (serverId: string) => void;
}

const SERVER_COLORS = ['#EF5338', '#2563EB', '#059669', '#D97706', '#6D28D9', '#334155'];

export function CreateOrJoinServerModal({
  initialTab = 'create',
  officialServer,
  joinedServerIds = [],
  onClose,
  onServerCreated,
  onServerJoined,
  onOpenServer,
}: CreateOrJoinModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>(initialTab);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accentColor, setAccentColor] = useState('#EF5338');
  const [iconUrl, setIconUrl] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [joiningOfficial, setJoiningOfficial] = useState(false);
  const [officialIconFailed, setOfficialIconFailed] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function handleIconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, file.name);
      setIconUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.createServer({ name, description, accentColor, iconUrl });
      onServerCreated(res.server);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create server.');
    } finally {
      setLoading(false);
    }
  }

  async function joinWithCode(code: string, isOfficial = false) {
    setError('');
    if (isOfficial) setJoiningOfficial(true);
    else setLoading(true);
    try {
      const res = await api.joinByInvite(code);
      onServerJoined(res.server, res.users);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join server.');
    } finally {
      if (isOfficial) setJoiningOfficial(false);
      else setLoading(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    await joinWithCode(inviteCode, false);
  }

  const alreadyJoinedOfficial = officialServer ? joinedServerIds.includes(officialServer.id) : false;
  const officialInitials = officialServer
    ? officialServer.name
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'SO';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#181B23] border border-white/[0.08] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h2 className="font-[var(--font-display)] text-lg font-bold text-white">
            {tab === 'create' ? 'Create a server' : 'Join a server'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#111318]">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError('');
              }}
              className={`py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'create' ? 'bg-[#232834] text-white' : 'text-[#8B93A7] hover:text-white'
              }`}
            >
              Create server
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('join');
                setError('');
              }}
              className={`py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'join' ? 'bg-[#232834] text-white' : 'text-[#8B93A7] hover:text-white'
              }`}
            >
              Join with invite
            </button>
          </div>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreate} className="p-6 space-y-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-16 h-16 rounded-2xl shrink-0 overflow-hidden flex flex-col items-center justify-center border border-dashed border-white/25 hover:border-[#EF5338] text-[#8B93A7] hover:text-white transition-colors"
                style={iconUrl ? undefined : { backgroundColor: `${accentColor}22` }}
              >
                {iconUrl ? (
                  <img src={iconUrl} alt="Server icon" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span className="text-[10px] mt-1">{uploading ? '…' : 'Icon'}</span>
                  </>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleIconUpload}
                className="hidden"
              />
              <div className="space-y-2 flex-1">
                <span className="text-xs font-medium text-[#CBD2DF]">Theme color</span>
                <div className="flex items-center gap-2">
                  {SERVER_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setAccentColor(color)}
                      style={{ backgroundColor: color }}
                      aria-label={`Select color ${color}`}
                      className={`w-6 h-6 rounded-full ${
                        accentColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-[#181B23]' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-server-name" className="text-sm font-medium text-[#CBD2DF]">
                Server name
              </label>
              <input
                id="new-server-name"
                type="text"
                required
                maxLength={40}
                placeholder="Late Night Squad"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-server-desc" className="text-sm font-medium text-[#CBD2DF]">
                Description
              </label>
              <input
                id="new-server-desc"
                type="text"
                maxLength={180}
                placeholder="What is this server about?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
            </div>

            {error && <p className="text-sm text-[#F87171]">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-sm text-[#CBD2DF] hover:bg-white/[0.06] whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || uploading}
                className="px-5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap"
              >
                {loading ? 'Creating…' : 'Create server'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-5">
            {officialServer && (
              <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#EF5338]">
                    Official server
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#8B93A7]">
                    <Globe className="w-3 h-3" />
                    <span>Open to everyone</span>
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-white"
                    style={
                      officialServer.iconUrl && !officialIconFailed
                        ? undefined
                        : { backgroundColor: officialServer.accentColor || '#EF5338' }
                    }
                  >
                    {officialServer.iconUrl && !officialIconFailed ? (
                      <img
                        src={officialServer.iconUrl}
                        alt={officialServer.name}
                        referrerPolicy="no-referrer"
                        onError={() => setOfficialIconFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{officialInitials}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white truncate">
                      {officialServer.name}
                    </div>
                    <p className="text-xs text-[#8B93A7] line-clamp-2 mt-0.5">
                      {officialServer.description || 'The official community server for Strike.'}
                    </p>
                  </div>
                  {alreadyJoinedOfficial ? (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenServer?.(officialServer.id);
                        onClose();
                      }}
                      className="px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    >
                      Open
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={joiningOfficial || loading}
                      onClick={() => void joinWithCode(officialServer.inviteCode, true)}
                      className="px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    >
                      {joiningOfficial ? 'Joining…' : 'Join'}
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] text-[#8B93A7]">
                  <span className="tabular-nums">
                    {officialServer.memberCount}{' '}
                    {officialServer.memberCount === 1 ? 'member' : 'members'}
                  </span>
                  <span className="font-mono text-[#CBD2DF]">
                    Code: {officialServer.inviteCode}
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={handleJoin} className="space-y-4">
              {officialServer && (
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/[0.06]" />
                  <span className="text-[11px] text-[#6B7488]">or enter an invite code</span>
                  <div className="h-px flex-1 bg-white/[0.06]" />
                </div>
              )}
              {!officialServer && (
                <p className="text-sm text-[#8B93A7]">
                  Enter an invite code or paste a Strike invite link shared by a friend.
                </p>
              )}
              <div className="space-y-1.5">
                <label htmlFor="join-invite-code" className="text-sm font-medium text-[#CBD2DF]">
                  Invite code or link
                </label>
                <input
                  id="join-invite-code"
                  type="text"
                  required
                  placeholder="e.g. 62JA5T or paste invite link"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm font-mono text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                />
              </div>

              {error && <p className="text-sm text-[#F87171]">{error}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg text-sm text-[#CBD2DF] hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || joiningOfficial}
                  className="px-5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap"
                >
                  {loading ? 'Joining…' : 'Join server'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

interface InviteModalProps {
  server: Server;
  friends: PublicUser[];
  onClose: () => void;
  onServerUpdated: (server: Server) => void;
  onInviteFriend: (friend: PublicUser, inviteLink: string) => Promise<void>;
}

export function InviteModal({ server, friends, onClose, onServerUpdated, onInviteFriend }: InviteModalProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [rotating, setRotating] = useState(false);
  const [sentIds, setSentIds] = useState<string[]>([]);

  const inviteUrl = `${window.location.origin}/?invite=${server.inviteCode}`;

  async function copy(text: string, kind: 'code' | 'link') {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1800);
  }

  async function rotate() {
    setRotating(true);
    try {
      const res = await api.rotateInvite(server.id);
      onServerUpdated(res.server);
    } finally {
      setRotating(false);
    }
  }

  async function sendToFriend(friend: PublicUser) {
    await onInviteFriend(friend, inviteUrl);
    setSentIds((prev) => [...prev, friend.id]);
  }

  const eligibleFriends = friends.filter((f) => !server.members.some((m) => m.userId === f.id));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#181B23] border border-white/[0.08] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h2 className="font-[var(--font-display)] text-lg font-bold text-white truncate">
            Invite friends to {server.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#8B93A7]">Invite code</span>
              <button
                type="button"
                onClick={() => void rotate()}
                disabled={rotating}
                className="inline-flex items-center gap-1 text-xs text-[#8B93A7] hover:text-white transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${rotating ? 'animate-spin' : ''}`} />
                <span>New code</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-11 px-4 rounded-lg bg-[#111318] border border-white/[0.1] flex items-center font-mono text-base font-semibold tracking-[0.2em] text-white tabular-nums">
                {server.inviteCode}
              </div>
              <button
                type="button"
                onClick={() => void copy(server.inviteCode, 'code')}
                className="h-11 px-4 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-sm font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
              >
                {copied === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied === 'code' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[#8B93A7]">Invite link</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                className="flex-1 h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs font-mono text-[#CBD2DF]"
              />
              <button
                type="button"
                onClick={() => void copy(inviteUrl, 'link')}
                className="h-10 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white whitespace-nowrap"
              >
                {copied === 'link' ? 'Copied' : 'Copy link'}
              </button>
            </div>
          </div>

          {eligibleFriends.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              <span className="text-xs font-medium text-[#8B93A7]">Send directly to friends</span>
              <div className="space-y-1 max-h-40 overflow-y-auto strike-scroll">
                {eligibleFriends.map((friend) => {
                  const sent = sentIds.includes(friend.id);
                  return (
                    <div
                      key={friend.id}
                      className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/[0.04]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={friend.avatarUrl} name={friend.displayName} size="sm" />
                        <span className="text-sm text-white truncate">{friend.displayName}</span>
                      </div>
                      <button
                        type="button"
                        disabled={sent}
                        onClick={() => void sendToFriend(friend)}
                        className="px-3 py-1 rounded-md text-xs font-medium border border-[#EF5338]/50 text-[#EF5338] hover:bg-[#EF5338] hover:text-white disabled:border-white/10 disabled:text-[#8B93A7] disabled:bg-transparent transition-colors whitespace-nowrap"
                      >
                        {sent ? 'Sent' : 'Invite'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface CreateChannelModalProps {
  server: Server;
  defaultType?: 'text' | 'voice';
  onClose: () => void;
  onChannelCreated: (server: Server, channelId: string) => void;
}

export function CreateChannelModal({
  server,
  defaultType = 'text',
  onClose,
  onChannelCreated,
}: CreateChannelModalProps) {
  const [type, setType] = useState<'text' | 'voice'>(defaultType);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(defaultType === 'voice' ? 'Voice Channels' : 'Text Channels');
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.createChannel(server.id, { name, type, category, topic });
      onChannelCreated(res.server, res.channel.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create channel.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#181B23] border border-white/[0.08] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h2 className="font-[var(--font-display)] text-lg font-bold text-white">Create channel</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channel modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setType('text');
                setCategory('Text Channels');
              }}
              className={`p-3 rounded-lg border text-left transition-colors ${
                type === 'text'
                  ? 'border-[#EF5338] bg-[#EF5338]/10 text-white'
                  : 'border-white/[0.08] bg-[#111318] text-[#8B93A7] hover:text-white'
              }`}
            >
              <Hash className="w-4 h-4 mb-1.5" />
              <div className="text-sm font-semibold">Text</div>
              <div className="text-xs opacity-75">Send messages and images</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setType('voice');
                setCategory('Voice Channels');
              }}
              className={`p-3 rounded-lg border text-left transition-colors ${
                type === 'voice'
                  ? 'border-[#EF5338] bg-[#EF5338]/10 text-white'
                  : 'border-white/[0.08] bg-[#111318] text-[#8B93A7] hover:text-white'
              }`}
            >
              <Volume2 className="w-4 h-4 mb-1.5" />
              <div className="text-sm font-semibold">Voice</div>
              <div className="text-xs opacity-75">Talk live with your crew</div>
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ch-name" className="text-sm font-medium text-[#CBD2DF]">
              Channel name
            </label>
            <input
              id="ch-name"
              type="text"
              required
              maxLength={64}
              placeholder={type === 'text' ? '🎮・clips-and-highlights' : '🔊・Ranked Queue'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {['💬', '🎮', '🔥', '📢', '🎉', '🎵', '📌', '⭐', '・', '│', '✦'].map((sym) => (
                <button
                  key={`ch-${sym}`}
                  type="button"
                  onClick={() => setName((prev) => (prev + sym).slice(0, 64))}
                  className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-xs text-[#CBD2DF] transition-colors"
                  title={`Insert ${sym}`}
                >
                  {sym}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#6B7488]">
              Emojis, spaces, and special characters are allowed.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ch-category" className="text-sm font-medium text-[#CBD2DF]">
              Category
            </label>
            <input
              id="ch-category"
              type="text"
              maxLength={48}
              placeholder="╭・📌 Text Channels"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {['📌', '💬', '🎧', '🎮', '⚡', '👑', '・', '│', '「', '」'].map((sym) => (
                <button
                  key={`cat-${sym}`}
                  type="button"
                  onClick={() => setCategory((prev) => (prev + sym).slice(0, 48))}
                  className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-xs text-[#CBD2DF] transition-colors"
                  title={`Insert ${sym}`}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ch-topic" className="text-sm font-medium text-[#CBD2DF]">
              Topic
            </label>
            <input
              id="ch-topic"
              type="text"
              maxLength={140}
              placeholder="Optional description"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
            />
          </div>

          {error && <p className="text-sm text-[#F87171]">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-[#CBD2DF] hover:bg-white/[0.06]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap"
            >
              {loading ? 'Creating…' : 'Create channel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ServerSettingsModalProps {
  server: Server;
  isOwner: boolean;
  onClose: () => void;
  onServerUpdated: (server: Server) => void;
  onServerDeleted: (serverId: string) => void;
}

export function ServerSettingsModal({
  server,
  isOwner,
  onClose,
  onServerUpdated,
  onServerDeleted,
}: ServerSettingsModalProps) {
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await api.updateServer(server.id, { name, description });
      onServerUpdated(res.server);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setError('');
    setSaving(true);
    try {
      await api.deleteServer(server.id);
      onServerDeleted(server.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#181B23] border border-white/[0.08] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
          <h2 className="font-[var(--font-display)] text-lg font-bold text-white">Server settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="edit-server-name" className="text-sm font-medium text-[#CBD2DF]">
              Server name
            </label>
            <input
              id="edit-server-name"
              type="text"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-server-desc" className="text-sm font-medium text-[#CBD2DF]">
              Description
            </label>
            <textarea
              id="edit-server-desc"
              rows={3}
              maxLength={180}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white resize-none focus:border-[#EF5338] focus:outline-none"
            />
          </div>

          {error && <p className="text-sm text-[#F87171]">{error}</p>}

          <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
            {isOwner ? (
              confirmDelete ? (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#DC2626] text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirm delete</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs font-medium text-[#F87171] hover:underline whitespace-nowrap"
                >
                  Delete server
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-sm text-[#CBD2DF] hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
