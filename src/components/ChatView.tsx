import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Bot,
  Check,
  Edit3,
  Hash,
  Image as ImageIcon,
  Menu,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  UserCircle,
  Users,
  Video,
  X,
} from 'lucide-react';
import { api, fileToDataUrl } from '../lib/api';
import {
  buildUsernameMap,
  findActiveMentionQuery,
  isMessageMentioningMe,
  parseMessageMentions,
} from '../lib/mentions';
import {
  DEFAULT_PREFERENCES,
  formatMessageClock,
  formatMessageTimestamp,
  UserPreferences,
} from '../lib/preferences';
import { strikeSocket } from '../lib/ws';
import {
  FLARE_EXTRA_REACTIONS,
  getNameColorClass,
  Message,
  MessageAttachment,
  PresenceStatus,
  PublicUser,
  QUICK_REACTIONS,
  STATUS_COLORS,
  STATUS_LABELS,
} from '../types';
import { Avatar, FlareBadge } from './Avatar';
import { ChatMediaPicker, MediaPickerTab } from './ChatMediaPicker';

interface ChatViewProps {
  scopeType: 'channel' | 'dm';
  targetId: string;
  title: string;
  subtitle?: string;
  dmPeer?: PublicUser;
  myUser: PublicUser;
  users: Record<string, PublicUser>;
  mentionableUsers: PublicUser[];
  presence: Record<string, PresenceStatus>;
  messages: Message[];
  loading: boolean;
  canManageMessages: boolean;
  showMemberToggle: boolean;
  memberListOpen: boolean;
  typingUserIds: string[];
  pendingMentionHandle?: string | null;
  onConsumePendingMention?: () => void;
  onToggleMemberList: () => void;
  onToggleMobileNav: () => void;
  onMessageCreated: (msg: Message) => void;
  onMessageUpdated: (msg: Message) => void;
  onMessageDeleted: (messageId: string) => void;
  onOpenUserProfile: (user: PublicUser) => void;
  onStartCall?: (user: PublicUser, video: boolean) => void;
  prefs?: UserPreferences;
}

function formatTime(iso: string, prefs?: UserPreferences): string {
  return formatMessageClock(iso, prefs?.timeFormat || '12h', prefs?.locale);
}

function formatFullTimestamp(iso: string, prefs?: UserPreferences): string {
  return formatMessageTimestamp(iso, prefs?.timeFormat || '12h', prefs?.locale);
}

export function ChatView({
  scopeType,
  targetId,
  title,
  subtitle,
  dmPeer,
  myUser,
  users,
  mentionableUsers,
  presence,
  messages,
  loading,
  canManageMessages,
  showMemberToggle,
  memberListOpen,
  typingUserIds,
  pendingMentionHandle,
  onConsumePendingMention,
  onToggleMemberList,
  onToggleMobileNav,
  onMessageCreated,
  onMessageUpdated,
  onMessageDeleted,
  onOpenUserProfile,
  onStartCall,
  prefs = DEFAULT_PREFERENCES,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [attachment, setAttachment] = useState<MessageAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [reactPickerId, setReactPickerId] = useState<string | null>(null);
  const [showPinned, setShowPinned] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [revealedImages, setRevealedImages] = useState<Set<string>>(() => new Set());
  const [mentionQuery, setMentionQuery] = useState<{ start: number; end: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mediaPickerTab, setMediaPickerTab] = useState<MediaPickerTab | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);

  const usernameMap = useMemo(() => buildUsernameMap(users, myUser), [users, myUser]);

  const mentionSuggestions = useMemo(() => {
    if (!mentionQuery) return [];
    const q = mentionQuery.query.toLowerCase();
    const list: Array<
      | { kind: 'user'; id: string; handle: string; label: string; user: PublicUser }
      | { kind: 'everyone' | 'here'; id: string; handle: string; label: string; description: string }
    > = [];

    if (scopeType === 'channel') {
      if ('everyone'.startsWith(q)) {
        list.push({
          kind: 'everyone',
          id: '__everyone__',
          handle: 'everyone',
          label: '@everyone',
          description: 'Ping all members in this server',
        });
      }
      if ('here'.startsWith(q)) {
        list.push({
          kind: 'here',
          id: '__here__',
          handle: 'here',
          label: '@here',
          description: 'Ping members who are online',
        });
      }
    }

    const sortedMembers = [...mentionableUsers].sort((a, b) => {
      if (a.id === myUser.id) return 1;
      if (b.id === myUser.id) return -1;
      return a.displayName.localeCompare(b.displayName);
    });

    for (const u of sortedMembers) {
      if (
        !q ||
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
      ) {
        list.push({
          kind: 'user',
          id: u.id,
          handle: u.username,
          label: u.displayName,
          user: u,
        });
      }
    }

    return list.slice(0, 8);
  }, [mentionQuery, mentionableUsers, scopeType, myUser.id]);

  useEffect(() => {
    setReplyTo(null);
    setAttachment(null);
    setEditingId(null);
    setReactPickerId(null);
    setSearchQuery('');
    setShowPinned(false);
    setMentionQuery(null);
    setMentionIndex(0);
    setError('');
  }, [scopeType, targetId]);

  useEffect(() => {
    if (!pendingMentionHandle) return;
    const prefix = draft && !draft.endsWith(' ') ? ' ' : '';
    const next = `${draft}${prefix}@${pendingMentionHandle} `;
    setDraft(next);
    setMentionQuery(null);
    onConsumePendingMention?.();
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  }, [pendingMentionHandle]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, targetId]);

  function notifyTyping(active: boolean) {
    if (isTypingRef.current === active) return;
    isTypingRef.current = active;
    strikeSocket.send({
      type: active ? 'typing:start' : 'typing:stop',
      scopeType,
      targetId,
    });
  }

  function handleDraftChange(val: string, cursorPos?: number | null) {
    setDraft(val);
    const active = findActiveMentionQuery(val, cursorPos ?? val.length);
    setMentionQuery(active);
    setMentionIndex(0);
    if (val.trim()) {
      notifyTyping(true);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => notifyTyping(false), 2500);
    } else {
      notifyTyping(false);
    }
  }

  function insertMentionHandle(handle: string) {
    const token = `@${handle} `;
    if (mentionQuery) {
      const next = draft.slice(0, mentionQuery.start) + token + draft.slice(mentionQuery.end);
      setDraft(next);
      setMentionQuery(null);
      setMentionIndex(0);
      const nextCursor = mentionQuery.start + token.length;
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.setSelectionRange(nextCursor, nextCursor);
      }, 0);
      return;
    }
    const prefix = draft && !draft.endsWith(' ') ? ' ' : '';
    const next = `${draft}${prefix}${token}`;
    setDraft(next);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.length, next.length);
    }, 0);
  }

  function openMentionPicker() {
    const input = inputRef.current;
    const pos = input?.selectionStart ?? draft.length;
    const needsSpace = pos > 0 && !/\s/.test(draft[pos - 1]);
    const insert = needsSpace ? ' @' : '@';
    const next = draft.slice(0, pos) + insert + draft.slice(pos);
    const nextPos = pos + insert.length;
    handleDraftChange(next, nextPos);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextPos, nextPos);
    }, 0);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, file.name);
      setAttachment(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSend(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if ((!draft.trim() && !attachment) || sending) return;
    setError('');
    setSending(true);
    notifyTyping(false);
    try {
      const res = await api.sendMessage(scopeType, targetId, {
        content: draft.trim(),
        replyToId: replyTo?.id,
        attachment: attachment || undefined,
      });
      onMessageCreated(res.message);
      setDraft('');
      setMentionQuery(null);
      setReplyTo(null);
      setAttachment(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  function insertEmojiAtCursor(emoji: string) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? start;
    const next = (draft.slice(0, start) + emoji + draft.slice(end)).slice(0, 2000);
    setDraft(next);
    const nextCursor = Math.min(start + emoji.length, next.length);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }

  async function handleSendMediaAttachment(media: MessageAttachment, caption?: string) {
    if (sending) return;
    setError('');
    setSending(true);
    notifyTyping(false);
    try {
      const res = await api.sendMessage(scopeType, targetId, {
        content: caption ? caption.trim() : '',
        replyToId: replyTo?.id,
        attachment: media,
      });
      onMessageCreated(res.message);
      setReplyTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send media.');
    } finally {
      setSending(false);
    }
  }

  async function handleSaveEdit(messageId: string) {
    const text = editDraft.trim();
    if (!text) return;
    try {
      const res = await api.editMessage(scopeType, targetId, messageId, { content: text });
      onMessageUpdated(res.message);
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not edit message.');
    }
  }

  async function handleTogglePin(msg: Message) {
    try {
      const res = await api.editMessage(scopeType, targetId, msg.id, { pinned: !msg.pinned });
      onMessageUpdated(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update pin.');
    }
  }

  async function handleReact(messageId: string, emoji: string) {
    setReactPickerId(null);
    try {
      const res = await api.toggleReaction(scopeType, targetId, messageId, emoji);
      onMessageUpdated(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not react.');
    }
  }

  async function handleDelete(messageId: string) {
    try {
      await api.deleteMessage(scopeType, targetId, messageId);
      onMessageDeleted(messageId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete message.');
    }
  }

  const blockedSet = useMemo(() => new Set(prefs.blockedUserIds), [prefs.blockedUserIds]);
  const isCompact = prefs.messageDisplay === 'compact';
  const msgTextSize =
    prefs.fontSize === 'small'
      ? 'text-[13px]'
      : prefs.fontSize === 'large'
        ? 'text-[17px]'
        : isCompact
          ? 'text-[14px]'
          : 'text-[15px]';

  const displayedMessages = messages.filter((msg) => {
    if (blockedSet.has(msg.authorId)) return false;
    if (showPinned && !msg.pinned) return false;
    if (searchQuery.trim() && !msg.content.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }
    return true;
  });

  const pinnedCount = messages.filter((m) => m.pinned && !blockedSet.has(m.authorId)).length;
  const typingNames = prefs.showTypingIndicator
    ? typingUserIds
        .filter((id) => id !== myUser.id && !blockedSet.has(id))
        .map((id) => users[id]?.displayName)
        .filter(Boolean)
    : [];

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#1C2029] strike-chat-surface">
      {/* Channel / DM header */}
      <header className="h-12 px-2.5 sm:px-4 border-b border-white/[0.06] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label="Open navigation"
            className="md:hidden w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06] shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          {scopeType === 'channel' ? (
            <Hash className="w-4 h-4 text-[#8B93A7] shrink-0" />
          ) : dmPeer ? (
            <Avatar
              src={dmPeer.avatarUrl}
              name={dmPeer.displayName}
              size="xs"
              status={presence[dmPeer.id] || 'offline'}
              showStatus
              ringColor="border-[#1C2029]"
            />
          ) : null}
          <h2 className="text-sm font-semibold text-white truncate">{title}</h2>
          {subtitle && (
            <>
              <span className="hidden lg:inline text-white/20">·</span>
              <span className="hidden lg:inline text-xs text-[#8B93A7] truncate max-w-md">
                {subtitle}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {scopeType === 'dm' && dmPeer && onStartCall && (
            <>
              <button
                type="button"
                onClick={() => onStartCall(dmPeer, false)}
                title={`Start voice call with ${dmPeer.displayName}`}
                aria-label={`Start voice call with ${dmPeer.displayName}`}
                className="w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall(dmPeer, true)}
                title={`Start video call / screen share with ${dmPeer.displayName}`}
                aria-label={`Start video call with ${dmPeer.displayName}`}
                className="w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <Video className="w-4 h-4" />
              </button>
              <div className="h-4 w-px bg-white/[0.1] mx-0.5" />
            </>
          )}
          <button
            type="button"
            onClick={() => setShowPinned((v) => !v)}
            title="Pinned messages"
            aria-label="Toggle pinned messages"
            className={`h-8 px-2 rounded-md flex items-center gap-1 text-xs transition-colors whitespace-nowrap ${
              showPinned ? 'bg-white/[0.12] text-white' : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            {pinnedCount > 0 && <span className="tabular-nums">{pinnedCount}</span>}
          </button>

          {searchOpen ? (
            <div className="flex items-center bg-[#111318] border border-white/[0.1] rounded-md px-2 h-8">
              <Search className="w-3.5 h-3.5 text-[#6B7488] mr-1.5 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages"
                className="w-20 sm:w-40 bg-transparent text-xs text-white placeholder:text-[#5B6478] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Close search"
                className="text-[#8B93A7] hover:text-white ml-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              title="Search messages"
              aria-label="Search messages"
              className="w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          {showMemberToggle && (
            <button
              type="button"
              onClick={onToggleMemberList}
              title={scopeType === 'dm' ? 'Toggle user profile' : 'Toggle member list'}
              aria-label={scopeType === 'dm' ? 'Toggle user profile' : 'Toggle member list'}
              className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                memberListOpen
                  ? 'bg-white/[0.1] text-white'
                  : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              {scopeType === 'dm' ? (
                <UserCircle className="w-4 h-4" />
              ) : (
                <Users className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </header>

      {/* Message stream */}
      <div className="flex-1 overflow-y-auto strike-scroll px-4 py-4 space-y-1">
        {loading ? (
          <div className="py-12 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-start gap-3 animate-pulse">
                <div className="w-10 h-10 rounded-full bg-white/[0.06]" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-32 rounded bg-white/[0.06]" />
                  <div className="h-3.5 w-2/3 rounded bg-white/[0.04]" />
                </div>
              </div>
            ))}
          </div>
        ) : displayedMessages.length === 0 ? (
          <div className="pt-16 pb-8 px-4 max-w-lg space-y-2">
            {scopeType === 'channel' ? (
              <>
                <div className="w-14 h-14 rounded-2xl bg-white/[0.06] flex items-center justify-center mb-4">
                  <Hash className="w-7 h-7 text-white" />
                </div>
                <h3 className="font-[var(--font-display)] text-2xl font-bold text-white">
                  {showPinned ? 'No pinned messages yet' : `Welcome to #${title}`}
                </h3>
                <p className="text-sm text-[#8B93A7]">
                  {showPinned
                    ? 'Pin important messages so your community can find them quickly.'
                    : subtitle || `This is the start of the #${title} channel. Say hello to get things moving.`}
                </p>
              </>
            ) : (
              <>
                {dmPeer && (
                  <Avatar
                    src={dmPeer.avatarUrl}
                    name={dmPeer.displayName}
                    size="xl"
                    status={presence[dmPeer.id] || 'offline'}
                    showStatus
                    ringColor="border-[#1C2029]"
                  />
                )}
                <h3 className="font-[var(--font-display)] text-2xl font-bold text-white pt-2">
                  {dmPeer?.displayName || title}
                </h3>
                <p className="text-sm text-[#8B93A7]">
                  {dmPeer
                    ? `This is the beginning of your direct message history with @${dmPeer.username}#${dmPeer.tag}.`
                    : 'Send a message to start the conversation.'}
                </p>
                {dmPeer && (
                  <p className="text-xs text-[#6B7488]">
                    {STATUS_LABELS[presence[dmPeer.id] || 'offline']}
                    {dmPeer.bio ? ` · ${dmPeer.bio}` : ''}
                  </p>
                )}
              </>
            )}
          </div>
        ) : (
          displayedMessages.map((msg, idx) => {
            const prev = displayedMessages[idx - 1];
            const isBotMsg = Boolean(msg.isBot);
            const author = isBotMsg
              ? undefined
              : users[msg.authorId] || (msg.authorId === myUser.id ? myUser : undefined);
            const authorName = isBotMsg
              ? msg.botName || 'Strike Bot'
              : author?.displayName || 'Strike Member';
            const sameAuthorRecent =
              !msg.replyToId &&
              !isBotMsg &&
              prev &&
              !prev.isBot &&
              prev.authorId === msg.authorId &&
              new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60 * 1000;
            const replyTarget = msg.replyToId ? messages.find((m) => m.id === msg.replyToId) : undefined;
            const replyAuthor = replyTarget ? users[replyTarget.authorId] : undefined;
            const isOwn = !isBotMsg && msg.authorId === myUser.id;
            const isEditing = editingId === msg.id;
            const pingsMe = isMessageMentioningMe(msg, myUser, presence[myUser.id] || myUser.status);

            return (
              <div
                key={msg.id}
                className={`group relative rounded-md px-2 -mx-2 transition-colors ${
                  pingsMe
                    ? prefs.highContrastMentions
                      ? 'bg-[#F59E0B]/[0.18] hover:bg-[#F59E0B]/[0.24] border-l-4 border-[#F59E0B] pl-3'
                      : 'bg-[#F59E0B]/[0.09] hover:bg-[#F59E0B]/[0.13] border-l-2 border-[#F59E0B] pl-3'
                    : 'hover:bg-white/[0.025]'
                } ${isCompact ? 'py-0.5' : sameAuthorRecent ? 'py-0.5' : 'pt-3 pb-0.5'}`}
              >
                {/* Hover action toolbar */}
                {!isEditing && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-2 -top-3 z-10 flex items-center gap-0.5 p-0.5 rounded-lg bg-[#14171E] border border-white/[0.1] shadow-lg">
                    <button
                      type="button"
                      onClick={() => setReactPickerId(reactPickerId === msg.id ? null : msg.id)}
                      aria-label="Add reaction"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08]"
                    >
                      <Smile className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(msg)}
                      aria-label="Reply"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08]"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    {author && !isOwn && (
                      <button
                        type="button"
                        onClick={() => insertMentionHandle(author.username)}
                        title={`Ping @${author.username}`}
                        aria-label={`Ping ${author.displayName}`}
                        className="w-7 h-7 rounded flex items-center justify-center text-[#8B93A7] hover:text-[#FDE68A] hover:bg-[#F59E0B]/15"
                      >
                        <AtSign className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(isOwn || canManageMessages) && (
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(msg)}
                        aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                        className={`w-7 h-7 rounded flex items-center justify-center hover:bg-white/[0.08] ${
                          msg.pinned ? 'text-[#EF5338]' : 'text-[#8B93A7] hover:text-white'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isOwn && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(msg.id);
                          setEditDraft(msg.content);
                        }}
                        aria-label="Edit message"
                        className="w-7 h-7 rounded flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(isOwn || canManageMessages) && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(msg.id)}
                        aria-label="Delete message"
                        className="w-7 h-7 rounded flex items-center justify-center text-[#8B93A7] hover:text-[#F87171] hover:bg-[#DC2626]/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {reactPickerId === msg.id && (
                  <div className="absolute right-2 top-5 z-20 flex items-center gap-1 p-1.5 rounded-lg bg-[#14171E] border border-white/[0.12] shadow-xl flex-wrap max-w-[260px]">
                    {(myUser.plan === 'flare'
                      ? [...QUICK_REACTIONS, ...FLARE_EXTRA_REACTIONS]
                      : QUICK_REACTIONS
                    ).map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleReact(msg.id, emoji)}
                        className="w-8 h-8 rounded hover:bg-white/[0.1] flex items-center justify-center text-base"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                {/* Reply context */}
                {replyTarget && (
                  <div className="flex items-center gap-2 text-xs text-[#8B93A7] pl-12 mb-1 truncate">
                    <Reply className="w-3 h-3 shrink-0 rotate-180 text-[#6B7488]" />
                    <span className="font-medium text-[#CBD2DF]">
                      {replyAuthor?.displayName || 'Member'}
                    </span>
                    <span className="truncate opacity-80">
                      {replyTarget.content || 'Attachment'}
                    </span>
                  </div>
                )}

                <div className="flex items-start gap-2.5 sm:gap-3">
                  {isCompact ? (
                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      <span className="w-[46px] text-[10px] font-mono text-[#6B7488] text-right tabular-nums select-none">
                        {formatTime(msg.createdAt, prefs)}
                      </span>
                      {prefs.showAvatarsInCompact && (
                        <button
                          type="button"
                          onClick={() => author && onOpenUserProfile(author)}
                          className="shrink-0 rounded-full focus-visible:outline-[#EF5338]"
                        >
                          <Avatar
                            src={author?.avatarUrl}
                            name={authorName}
                            size="xs"
                            frame={author?.avatarFrame}
                          />
                        </button>
                      )}
                    </div>
                  ) : sameAuthorRecent ? (
                    <div className="w-10 shrink-0 text-[10px] font-mono text-[#6B7488] opacity-0 group-hover:opacity-100 text-right pt-1 tabular-nums select-none">
                      {formatTime(msg.createdAt, prefs)}
                    </div>
                  ) : isBotMsg ? (
                    msg.botAvatar ? (
                      <img
                        src={msg.botAvatar}
                        alt={authorName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0 mt-0.5 border border-white/[0.1]"
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-full shrink-0 mt-0.5 flex items-center justify-center text-white shadow"
                        style={{ backgroundColor: msg.botColor || '#EF5338' }}
                      >
                        <Bot className="w-5 h-5" />
                      </div>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => author && onOpenUserProfile(author)}
                      className="shrink-0 mt-0.5 rounded-full focus-visible:outline-[#EF5338]"
                    >
                      <Avatar
                        src={author?.avatarUrl}
                        name={authorName}
                        size="md"
                        frame={author?.avatarFrame}
                      />
                    </button>
                  )}

                  <div className="min-w-0 flex-1">
                    {!isCompact && !sameAuthorRecent && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isBotMsg ? (
                          <>
                            <span className="text-[15px] font-semibold text-white leading-tight">
                              {authorName}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider text-white ${
                                msg.webhookId ? 'bg-[#3B82F6]' : 'bg-[#5865F2]'
                              }`}
                            >
                              {msg.webhookId ? 'WEBHOOK' : 'BOT'}
                            </span>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => author && onOpenUserProfile(author)}
                              className={`text-[15px] font-semibold hover:underline leading-tight ${getNameColorClass(author?.nameColor)}`}
                            >
                              {authorName}
                            </button>
                            <FlareBadge plan={author?.plan} size="xs" />
                          </>
                        )}
                        <span className="text-[11px] font-mono text-[#6B7488] tabular-nums ml-0.5">
                          {formatFullTimestamp(msg.createdAt, prefs)}
                        </span>
                        {msg.pinned && (
                          <span className="text-[11px] text-[#EF5338]">Pinned</span>
                        )}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="mt-1 space-y-2 max-w-xl">
                        <input
                          type="text"
                          autoFocus
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveEdit(msg.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-[#EF5338]/60 text-sm text-white focus:outline-none"
                        />
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleSaveEdit(msg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#EF5338] text-white font-medium"
                          >
                            <Check className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-[#8B93A7] hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {msg.content && (
                          <p className={`${msgTextSize} leading-relaxed text-[#D8DEE9] whitespace-pre-wrap break-words`}>
                            {isCompact && (
                              <span className="inline-flex items-center gap-1 mr-1.5 align-baseline">
                                <button
                                  type="button"
                                  onClick={() => author && onOpenUserProfile(author)}
                                  className={`font-semibold hover:underline ${getNameColorClass(author?.nameColor)}`}
                                >
                                  {authorName}
                                </button>
                                <FlareBadge plan={author?.plan} size="xs" />
                                <span className="text-[#8B93A7]">:</span>
                              </span>
                            )}
                            {parseMessageMentions(msg.content, usernameMap, scopeType === 'channel').map(
                              (token, tIdx) => {
                                if (token.type !== 'mention') {
                                  return <React.Fragment key={tIdx}>{token.value}</React.Fragment>;
                                }
                                if (token.mentionKind === 'everyone' || token.mentionKind === 'here') {
                                  return (
                                    <span
                                      key={tIdx}
                                      className={`inline-block px-1 py-px rounded font-semibold ${
                                        prefs.highContrastMentions
                                          ? 'bg-[#F59E0B]/40 text-[#FEF3C7] ring-1 ring-[#F59E0B]/70'
                                          : 'bg-[#F59E0B]/20 text-[#FDE68A]'
                                      }`}
                                    >
                                      {token.value}
                                    </span>
                                  );
                                }
                                const targetUser = token.user;
                                const isSelf = targetUser?.id === myUser.id;
                                return (
                                  <button
                                    key={tIdx}
                                    type="button"
                                    onClick={() => targetUser && onOpenUserProfile(targetUser)}
                                    className={`inline-block px-1 py-px rounded font-semibold transition-colors ${
                                      isSelf
                                        ? prefs.highContrastMentions
                                          ? 'bg-[#F59E0B]/40 text-[#FEF3C7] ring-1 ring-[#F59E0B]/70'
                                          : 'bg-[#F59E0B]/25 text-[#FDE68A] hover:bg-[#F59E0B]/35'
                                        : 'bg-[#EF5338]/20 text-[#FFB4A3] hover:bg-[#EF5338]/30'
                                    }`}
                                  >
                                    {token.value}
                                  </button>
                                );
                              },
                            )}
                            {msg.editedAt && (
                              <span className="ml-1.5 text-[11px] text-[#6B7488]">(edited)</span>
                            )}
                            {isCompact && msg.pinned && (
                              <span className="ml-1.5 text-[10px] text-[#EF5338]">Pinned</span>
                            )}
                          </p>
                        )}
                        {msg.attachment && (
                          (prefs.showImagesInline && !prefs.filterExplicitPreview) || revealedImages.has(msg.id) ? (
                            <a
                              href={msg.attachment.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-block max-w-sm rounded-xl overflow-hidden border border-white/[0.08]"
                            >
                              <img
                                src={msg.attachment.url}
                                alt={msg.attachment.name}
                                referrerPolicy="no-referrer"
                                className="max-h-72 w-auto object-cover"
                              />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedImages((prev) => {
                                  const next = new Set(prev);
                                  next.add(msg.id);
                                  return next;
                                })
                              }
                              className="mt-1.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#14171E] border border-white/[0.08] text-xs text-[#CBD2DF] hover:text-white hover:border-white/20"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-[#EF5338]" />
                              <span>Show image ({msg.attachment.name})</span>
                            </button>
                          )
                        )}
                        {prefs.showReactions && msg.reactions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {msg.reactions.map((r) => {
                              const reacted = r.userIds.includes(myUser.id);
                              return (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  onClick={() => void handleReact(msg.id, r.emoji)}
                                  className={`px-2 py-0.5 rounded-md text-xs flex items-center gap-1 border transition-colors ${
                                    reacted
                                      ? 'bg-[#EF5338]/15 border-[#EF5338]/50 text-white'
                                      : 'bg-[#14171E] border-white/[0.08] text-[#CBD2DF] hover:border-white/20'
                                  }`}
                                >
                                  <span>{r.emoji}</span>
                                  <span className="font-mono tabular-nums text-[11px]">
                                    {r.userIds.length}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="px-4 pb-4 pt-1 shrink-0">
        {error && <p className="text-xs text-[#F87171] mb-1.5 px-1">{error}</p>}

        {replyTo && (
          <div className="flex items-center justify-between px-3 py-1.5 mb-1 rounded-t-lg bg-[#161920] border border-b-0 border-white/[0.08] text-xs text-[#8B93A7]">
            <span className="truncate">
              Replying to{' '}
              <span className="font-semibold text-white">
                {users[replyTo.authorId]?.displayName || 'Member'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="text-[#8B93A7] hover:text-white ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {attachment && (
          <div className="flex items-center gap-3 px-3 py-2 mb-1 rounded-lg bg-[#161920] border border-white/[0.08]">
            <img
              src={attachment.url}
              alt={attachment.name}
              className="w-12 h-12 rounded object-cover"
            />
            <div className="min-w-0 flex-1 text-xs text-[#CBD2DF] truncate">{attachment.name}</div>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label="Remove attachment"
              className="text-[#8B93A7] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="relative">
          {mediaPickerTab && (
            <ChatMediaPicker
              initialTab={mediaPickerTab}
              onSelectEmoji={insertEmojiAtCursor}
              onSendMedia={handleSendMediaAttachment}
              onClose={() => setMediaPickerTab(null)}
            />
          )}

          {mentionQuery && mentionSuggestions.length > 0 && (
            <div
              role="listbox"
              aria-label="Mention suggestions"
              className="absolute bottom-full left-0 right-0 mb-2 z-30 rounded-xl bg-[#14171E] border border-white/[0.1] shadow-2xl overflow-hidden py-1"
            >
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#6B7488]">
                {scopeType === 'channel' ? 'Ping members or everyone' : 'Ping in direct message'}
              </div>
              {mentionSuggestions.map((item, idx) => {
                const selected = idx === mentionIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setMentionIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMentionHandle(item.handle);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                      selected ? 'bg-white/[0.09] text-white' : 'text-[#CBD2DF] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.kind === 'user' ? (
                        <div className="relative shrink-0">
                          <Avatar src={item.user.avatarUrl} name={item.user.displayName} size="xs" />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#14171E] ${
                              STATUS_COLORS[presence[item.user.id] || 'offline']
                            }`}
                          />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-[#F59E0B]/20 text-[#FDE68A] flex items-center justify-center shrink-0">
                          <AtSign className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <span className="text-sm font-medium truncate">
                        {item.kind === 'user' ? item.user.displayName : item.label}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-[#6B7488] truncate shrink-0">
                      {item.kind === 'user' ? `@${item.user.username}` : item.description}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <form
            onSubmit={(e) => void handleSend(e)}
            className={`flex items-center gap-2 px-3 py-2 bg-[#252A36] border border-white/[0.06] ${
              replyTo ? 'rounded-b-xl' : 'rounded-xl'
            }`}
          >
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              title="Attach image"
              aria-label="Attach image"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08] shrink-0 transition-colors"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={openMentionPicker}
              title="Ping someone (@)"
              aria-label="Mention someone"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-[#FDE68A] hover:bg-[#F59E0B]/15 shrink-0 transition-colors"
            >
              <AtSign className="w-4 h-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFileSelect}
              className="hidden"
            />

            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value, e.target.selectionStart)}
              onClick={(e) => {
                const target = e.target as HTMLInputElement;
                const active = findActiveMentionQuery(target.value, target.selectionStart ?? target.value.length);
                setMentionQuery(active);
              }}
              onKeyDown={(e) => {
                if (mentionQuery && mentionSuggestions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setMentionIndex((i) => (i + 1) % mentionSuggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setMentionIndex((i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length);
                    return;
                  }
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault();
                    const picked = mentionSuggestions[mentionIndex] || mentionSuggestions[0];
                    if (picked) insertMentionHandle(picked.handle);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setMentionQuery(null);
                    return;
                  }
                }
                if (e.key === 'Enter' && !prefs.enterToSend && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  return;
                }
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !prefs.enterToSend) {
                  e.preventDefault();
                  void handleSend(e as unknown as React.FormEvent);
                  return;
                }
              }}
              placeholder={
                scopeType === 'channel'
                  ? `Message #${title} (type @ to ping)`
                  : `Message @${title} (type @ to ping)`
              }
              maxLength={2000}
              className="flex-1 bg-transparent text-[15px] text-white placeholder:text-[#6B7488] focus:outline-none min-w-0"
            />

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setMediaPickerTab((cur) => (cur === 'gif' ? null : 'gif'))}
                title="Send GIF"
                aria-label="Open GIF picker"
                className={`h-8 px-1.5 rounded-lg flex items-center justify-center text-[10px] font-extrabold tracking-tight border transition-colors ${
                  mediaPickerTab === 'gif'
                    ? 'bg-[#EF5338]/20 border-[#EF5338]/50 text-[#FFB4A3]'
                    : 'border-white/[0.15] text-[#CBD2DF] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                GIF
              </button>
              <button
                type="button"
                onClick={() => setMediaPickerTab((cur) => (cur === 'meme' ? null : 'meme'))}
                title="Send Meme"
                aria-label="Open Meme picker"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  mediaPickerTab === 'meme'
                    ? 'bg-[#EF5338]/20 text-[#FFB4A3]'
                    : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMediaPickerTab((cur) => (cur === 'emoji' ? null : 'emoji'))}
                title="Insert Emoji"
                aria-label="Open Emoji picker"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  mediaPickerTab === 'emoji'
                    ? 'bg-[#EF5338]/20 text-[#FFB4A3]'
                    : 'text-[#8B93A7] hover:text-[#FDE68A] hover:bg-white/[0.08]'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={sending || uploading || (!draft.trim() && !attachment)}
              aria-label="Send message"
              className="w-8 h-8 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:bg-white/[0.08] disabled:text-[#6B7488] text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        <div className="h-4 mt-1 px-1 text-[11px] text-[#8B93A7]">
          {typingNames.length > 0 && (
            <span>
              <span className="font-semibold text-[#CBD2DF]">{typingNames.join(', ')}</span>{' '}
              {typingNames.length === 1 ? 'is' : 'are'} typing…
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
