import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Award,
  Calendar,
  ChevronDown,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Gift,
  Hash,
  HeadphoneOff,
  LogOut,
  Menu,
  MessageSquare,
  MicOff,
  Monitor,
  Phone,
  Plus,
  Rocket,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Target,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { isMessageMentioningMe, playPingSound } from '../lib/mentions';
import { useUserPreferences } from '../lib/preferences';
import { useVoiceRoom } from '../lib/useVoiceRoom';
import { playCallTone } from '../lib/webrtc';
import { strikeSocket } from '../lib/ws';
import {
  AuthUser,
  BootstrapPayload,
  DmCallInfo,
  DMThread,
  formatActivityLabel,
  Friendship,
  getGameBadgeMeta,
  getNameColorClass,
  getServerBoostLevel,
  Giveaway,
  Message,
  OfficialServerSummary,
  PolicyPageId,
  PresenceStatus,
  PublicUser,
  Quest,
  QuestProgress,
  Server,
  ServerEvent,
  ShopItem,
  STATUS_LABELS,
  VoiceParticipant,
} from '../types';
import { Avatar, FlareBadge, StrikeMark } from './Avatar';
import { CallOverlay } from './CallOverlay';
import { ChatView } from './ChatView';
import { DmProfilePanel } from './DmProfilePanel';
import { FlareView } from './FlareView';
import { FriendsView } from './FriendsView';
import { ProfileEffectOverlay } from './ProfileEffectOverlay';
import { ProfileSetupModal } from './ProfileSetupModal';
import { ServerEventsModal } from './ServerEventsModal';
import {
  CreateChannelModal,
  CreateOrJoinServerModal,
  InviteModal,
} from './ServerModal';
import { ServerSettingsView } from './ServerSettingsView';
import { SparksHubView, SparksTab } from './SparksHubView';
import { UserSettingsModal, UserSettingsTab } from './UserSettingsModal';
import { VoicePanel } from './VoicePanel';
import { VoiceStageView } from './VoiceStageView';

interface StrikeAppProps {
  initialData: BootstrapPayload;
  pendingInviteCode?: string;
  onConsumeInvite: () => void;
  onLogout: () => void;
  onOpenPolicy: (page: PolicyPageId) => void;
}

export function StrikeApp({
  initialData,
  pendingInviteCode,
  onConsumeInvite,
  onLogout,
  onOpenPolicy,
}: StrikeAppProps) {
  const [me, setMe] = useState<AuthUser>(initialData.me);
  const [users, setUsers] = useState<Record<string, PublicUser>>(initialData.users);
  const [servers, setServers] = useState<Server[]>(initialData.servers);
  const [friendships, setFriendships] = useState<Friendship[]>(initialData.friendships);
  const [dmThreads, setDmThreads] = useState<DMThread[]>(initialData.dmThreads);
  const [presence, setPresence] = useState<Record<string, PresenceStatus>>(initialData.presence);
  const [voiceStates, setVoiceStates] = useState<Record<string, VoiceParticipant[]>>(initialData.voiceStates);
  const [officialServer, setOfficialServer] = useState<OfficialServerSummary | null>(
    initialData.officialServer || null,
  );
  const [shopItems, setShopItems] = useState<ShopItem[]>(initialData.shopItems || []);
  const [quests, setQuests] = useState<Quest[]>(initialData.quests || []);
  const [questProgress, setQuestProgress] = useState<QuestProgress[]>(
    initialData.questProgress || [],
  );
  const [giveaways, setGiveaways] = useState<Giveaway[]>(initialData.giveaways || []);
  const [events, setEvents] = useState<ServerEvent[]>(initialData.events || []);

  // Navigation state
  const [activeServerId, setActiveServerId] = useState<string>(
    initialData.servers[0]?.id || 'home',
  );
  const [activeChannelId, setActiveChannelId] = useState<string>(
    initialData.servers[0]?.channels.find((c) => c.type === 'text')?.id || '',
  );
  const [activeDmId, setActiveDmId] = useState<string | null>(null);
  const [homeTab, setHomeTab] = useState<
    'friends' | 'flare' | 'sparks_shop' | 'sparks_quests' | 'sparks_giveaways' | 'sparks_owner'
  >('friends');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [memberListOpen, setMemberListOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true,
  );
  const [serverMenuOpen, setServerMenuOpen] = useState(false);

  // Messages cache keyed by `${scopeType}:${targetId}`
  const [messagesMap, setMessagesMap] = useState<Record<string, Message[]>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingMap, setTypingMap] = useState<Record<string, string[]>>({});
  const [unreadPings, setUnreadPings] = useState<Record<string, number>>({});
  const [pendingMentionHandle, setPendingMentionHandle] = useState<string | null>(null);
  const [pingToast, setPingToast] = useState<{
    id: string;
    scopeType: 'channel' | 'dm';
    targetId: string;
    serverId?: string;
    senderName: string;
    locationLabel: string;
    preview: string;
  } | null>(null);

  // Voice & Call state
  const [joinedVoiceChannelId, setJoinedVoiceChannelId] = useState<string | null>(null);
  const [viewingVoiceStage, setViewingVoiceStage] = useState(false);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [activeCall, setActiveCall] = useState<DmCallInfo | null>(null);
  const [callMinimized, setCallMinimized] = useState(false);
  const [callNotice, setCallNotice] = useState<string | null>(null);

  // User preferences (stored in localStorage; themes & backgrounds require Flare Basic+ or Owner)
  const canCustomizeTheme = Boolean(me.isOwner) || me.plan !== 'free';
  const { prefs, updatePrefs, resetPrefs } = useUserPreferences(canCustomizeTheme);

  // Modals
  const [showProfileModal, setShowProfileModal] = useState(!initialData.me.profileCompleted);
  const [userSettingsTab, setUserSettingsTab] = useState<UserSettingsTab | null>(null);
  const [serverModal, setServerModal] = useState<'create' | 'join' | null>(null);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [createChannelType, setCreateChannelType] = useState<'text' | 'voice' | null>(null);
  const [showServerSettings, setShowServerSettings] = useState(false);
  const [eventsModalMode, setEventsModalMode] = useState<'list' | 'create' | null>(null);
  const [inspectedUser, setInspectedUser] = useState<PublicUser | null>(null);
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);
  const [bioFeedback, setBioFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (inspectedUser && inspectedUser.id === me.id) {
      setBioDraft(me.bio || '');
      setBioFeedback(null);
    }
  }, [inspectedUser?.id, me.id, me.bio]);

  async function handleSaveInlineBio() {
    setSavingBio(true);
    setBioFeedback(null);
    try {
      const res = await api.updateProfile({ bio: bioDraft.trim() });
      setMe(res.me);
      setUsers((prev) => ({ ...prev, [res.user.id]: res.user }));
      setInspectedUser(res.user);
      setBioFeedback({ kind: 'ok', text: 'Bio saved' });
    } catch (err) {
      setBioFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save bio.',
      });
    } finally {
      setSavingBio(false);
    }
  }

  // Keep refs fresh for WebSocket ping handler
  const meRef = useRef(me);
  const usersRef = useRef(users);
  const serversRef = useRef(servers);
  const presenceRef = useRef(presence);
  const prefsRef = useRef(prefs);
  const activeScopeKeyRef = useRef('');
  const toastTimerRef = useRef<number | null>(null);
  const seenPingIdsRef = useRef<Set<string>>(new Set());

  meRef.current = me;
  usersRef.current = users;
  serversRef.current = servers;
  presenceRef.current = presence;
  prefsRef.current = prefs;

  const activeServer = useMemo(
    () => (activeServerId === 'home' ? null : servers.find((s) => s.id === activeServerId) || null),
    [servers, activeServerId],
  );

  const activeChannel = useMemo(
    () => activeServer?.channels.find((c) => c.id === activeChannelId) || null,
    [activeServer, activeChannelId],
  );

  const activeDmThread = useMemo(
    () => (activeServerId === 'home' && activeDmId ? dmThreads.find((t) => t.id === activeDmId) || null : null),
    [activeServerId, activeDmId, dmThreads],
  );

  const activeVoiceInfo = useMemo(() => {
    if (!joinedVoiceChannelId) return null;
    for (const s of servers) {
      const ch = s.channels.find((c) => c.id === joinedVoiceChannelId);
      if (ch) return { server: s, channel: ch };
    }
    return null;
  }, [joinedVoiceChannelId, servers]);

  // Auto-join invite link passed in URL once signed in
  useEffect(() => {
    if (!pendingInviteCode) return;
    onConsumeInvite();
    api
      .joinByInvite(pendingInviteCode)
      .then((res) => {
        setUsers((prev) => ({ ...prev, ...res.users }));
        setServers((prev) => {
          const exists = prev.some((s) => s.id === res.server.id);
          return exists ? prev.map((s) => (s.id === res.server.id ? res.server : s)) : [...prev, res.server];
        });
        setActiveServerId(res.server.id);
        const firstText = res.server.channels.find((c) => c.type === 'text');
        if (firstText) setActiveChannelId(firstText.id);
      })
      .catch(() => {});
  }, [pendingInviteCode, onConsumeInvite]);

  // WebSocket live event handling (idempotent)
  useEffect(() => {
    const unsubscribe = strikeSocket.subscribe((event) => {
      const type = event.type;

      if (type === 'auth:ok') {
        if (event.presence) setPresence(event.presence as Record<string, PresenceStatus>);
        if (event.voiceStates) setVoiceStates(event.voiceStates as Record<string, VoiceParticipant[]>);
        return;
      }

      if (type === 'presence:update' && typeof event.userId === 'string') {
        setPresence((prev) => ({
          ...prev,
          [event.userId as string]: event.status as PresenceStatus,
        }));
        return;
      }

      if (type === 'voice:state' && event.voiceStates) {
        setVoiceStates(event.voiceStates as Record<string, VoiceParticipant[]>);
        return;
      }

      if (type === 'user:updated' && event.user) {
        const u = event.user as PublicUser;
        setUsers((prev) => ({ ...prev, [u.id]: u }));
        return;
      }

      if (type === 'server:updated' && event.server) {
        const updated = event.server as Server;
        setServers((prev) => {
          const exists = prev.some((s) => s.id === updated.id);
          return exists ? prev.map((s) => (s.id === updated.id ? updated : s)) : [...prev, updated];
        });
        setOfficialServer((cur) =>
          cur && cur.id === updated.id
            ? {
                id: updated.id,
                name: updated.name,
                description: updated.description,
                iconUrl: updated.iconUrl || cur.iconUrl,
                accentColor: updated.accentColor,
                inviteCode: updated.inviteCode,
                memberCount: updated.members.length,
              }
            : cur,
        );
        return;
      }

      if (type === 'server:deleted' && typeof event.serverId === 'string') {
        setServers((prev) => prev.filter((s) => s.id !== event.serverId));
        setEvents((prev) => prev.filter((ev) => ev.serverId !== event.serverId));
        setActiveServerId((cur) => (cur === event.serverId ? 'home' : cur));
        setOfficialServer((cur) => (cur && cur.id === event.serverId ? null : cur));
        return;
      }

      if (type === 'event:updated' && event.event) {
        const updated = event.event as ServerEvent;
        setEvents((prev) => {
          const exists = prev.some((e) => e.id === updated.id);
          return exists ? prev.map((e) => (e.id === updated.id ? updated : e)) : [...prev, updated];
        });
        return;
      }

      if (type === 'event:deleted' && typeof event.eventId === 'string') {
        setEvents((prev) => prev.filter((e) => e.id !== event.eventId));
        return;
      }

      if (type === 'message:created' && event.message) {
        const msg = event.message as Message;
        const key = `${msg.scopeType}:${msg.targetId}`;
        setMessagesMap((prev) => {
          const list = prev[key] || [];
          if (list.some((m) => m.id === msg.id)) return prev; // idempotent
          return { ...prev, [key]: [...list, msg] };
        });

        if (!seenPingIdsRef.current.has(msg.id)) {
          seenPingIdsRef.current.add(msg.id);
          if (seenPingIdsRef.current.size > 300) {
            const first = seenPingIdsRef.current.values().next().value;
            if (first) seenPingIdsRef.current.delete(first);
          }
          const currentMe = meRef.current;
          const currentPresence = presenceRef.current[currentMe.id] || currentMe.status;
          const currentPrefs = prefsRef.current;
          const authorBlocked = currentPrefs.blockedUserIds.includes(msg.authorId);
          let serverId: string | undefined;
          let locationLabel = 'Direct Message';
          if (msg.scopeType === 'channel') {
            for (const s of serversRef.current) {
              const ch = s.channels.find((c) => c.id === msg.targetId);
              if (ch) {
                serverId = s.id;
                locationLabel = `#${ch.name} · ${s.name}`;
                break;
              }
            }
          }
          const isMutedServer = Boolean(serverId && currentPrefs.mutedServerIds.includes(serverId));
          const isGlobalPing =
            msg.scopeType === 'channel' && /@(?:everyone|here)\b/i.test(msg.content || '');
          const isDirectMention =
            !isGlobalPing ||
            new RegExp(`@${currentMe.username}\\b`, 'i').test(msg.content || '');
          const allowGlobalAlert = currentPrefs.notifyOnEveryone || isDirectMention;

          if (
            !authorBlocked &&
            !isMutedServer &&
            allowGlobalAlert &&
            isMessageMentioningMe(msg, currentMe, currentPresence)
          ) {
            const viewingThis = activeScopeKeyRef.current === key;
            const sender = usersRef.current[msg.authorId];
            if ((!viewingThis || document.hidden) && currentPrefs.notificationSound) {
              playPingSound();
            }
            if (
              (!viewingThis || document.hidden) &&
              currentPrefs.desktopNotifications &&
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(sender?.displayName || 'Strike', {
                  body: `${locationLabel}: ${(msg.content || 'Sent an attachment').slice(0, 120)}`,
                });
              } catch {
                // Ignore browser notification errors
              }
            }
            if (!viewingThis) {
              setUnreadPings((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
              if (currentPrefs.pingToasts) {
                setPingToast({
                  id: msg.id,
                  scopeType: msg.scopeType,
                  targetId: msg.targetId,
                  serverId,
                  senderName: sender?.displayName || 'Strike Member',
                  locationLabel,
                  preview: msg.content.slice(0, 90),
                });
                if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
                toastTimerRef.current = window.setTimeout(() => setPingToast(null), 5500);
              }
            }
          }
        }
        return;
      }

      if (type === 'message:updated' && event.message) {
        const msg = event.message as Message;
        const key = `${msg.scopeType}:${msg.targetId}`;
        setMessagesMap((prev) => {
          const list = prev[key] || [];
          return { ...prev, [key]: list.map((m) => (m.id === msg.id ? msg : m)) };
        });
        return;
      }

      if (type === 'message:deleted') {
        const key = `${event.scopeType}:${event.targetId}`;
        setMessagesMap((prev) => ({
          ...prev,
          [key]: (prev[key] || []).filter((m) => m.id !== event.messageId),
        }));
        return;
      }

      if (type === 'typing:start' || type === 'typing:stop') {
        const key = `${event.scopeType}:${event.targetId}`;
        const uid = event.userId as string;
        setTypingMap((prev) => {
          const current = new Set(prev[key] || []);
          if (type === 'typing:start') current.add(uid);
          else current.delete(uid);
          return { ...prev, [key]: Array.from(current) };
        });
        return;
      }

      if (type === 'friend:updated' && event.friendship) {
        const f = event.friendship as Friendship;
        if (event.users) {
          setUsers((prev) => ({ ...prev, ...(event.users as Record<string, PublicUser>) }));
        }
        setFriendships((prev) => {
          const exists = prev.some((x) => x.id === f.id);
          return exists ? prev.map((x) => (x.id === f.id ? f : x)) : [...prev, f];
        });
        return;
      }

      if (type === 'friend:removed' && typeof event.friendshipId === 'string') {
        setFriendships((prev) => prev.filter((f) => f.id !== event.friendshipId));
        return;
      }

      if (type === 'dm:created' && event.thread) {
        const t = event.thread as DMThread;
        if (event.users) {
          setUsers((prev) => ({ ...prev, ...(event.users as Record<string, PublicUser>) }));
        }
        setDmThreads((prev) => (prev.some((x) => x.id === t.id) ? prev : [t, ...prev]));
        return;
      }

      if (type === 'shop:updated' && Array.isArray(event.shopItems)) {
        setShopItems(event.shopItems as ShopItem[]);
        return;
      }

      if (type === 'quest:updated' && Array.isArray(event.quests)) {
        setQuests(event.quests as Quest[]);
        return;
      }

      if (type === 'giveaway:updated' && event.giveaway) {
        const g = event.giveaway as Giveaway;
        setGiveaways((prev) =>
          prev.some((x) => x.id === g.id) ? prev.map((x) => (x.id === g.id ? g : x)) : [g, ...prev],
        );
        return;
      }

      if (type === 'giveaway:deleted' && typeof event.giveawayId === 'string') {
        setGiveaways((prev) => prev.filter((x) => x.id !== event.giveawayId));
        return;
      }

      if (type === 'economy:sparks' && typeof event.sparks === 'number') {
        setMe((cur) => ({ ...cur, sparks: event.sparks as number }));
        return;
      }

      // 1-on-1 DM Call signaling events
      if (type === 'call:incoming' && typeof event.callId === 'string' && typeof event.fromUserId === 'string') {
        const caller = event.fromUser as PublicUser | undefined;
        if (caller) {
          setUsers((prev) => ({ ...prev, [caller.id]: caller }));
        }
        setActiveCall({
          callId: event.callId,
          peerUserId: event.fromUserId,
          video: Boolean(event.video),
          direction: 'incoming',
          status: 'ringing',
        });
        setCallMinimized(false);
        return;
      }

      if (type === 'call:ringing' && typeof event.callId === 'string' && typeof event.toUserId === 'string') {
        const peer = event.peerUser as PublicUser | undefined;
        if (peer) {
          setUsers((prev) => ({ ...prev, [peer.id]: peer }));
        }
        setActiveCall({
          callId: event.callId,
          peerUserId: event.toUserId,
          video: Boolean(event.video),
          direction: 'outgoing',
          status: 'ringing',
        });
        setCallMinimized(false);
        return;
      }

      if (type === 'call:accepted' && typeof event.callId === 'string') {
        setActiveCall((cur) =>
          cur && cur.callId === event.callId
            ? { ...cur, status: 'active', startedAt: cur.startedAt || Date.now() }
            : cur,
        );
        return;
      }

      if (type === 'call:ended' && typeof event.callId === 'string') {
        const reason = String(event.reason || 'ended');
        setActiveCall((cur) => (cur && cur.callId === event.callId ? null : cur));
        setCallMinimized(false);
        if (prefsRef.current.callSounds) playCallTone('end');
        if (reason === 'declined') setCallNotice('Call declined.');
        else if (reason === 'missed') setCallNotice('No answer — call timed out.');
        else if (reason === 'disconnected') setCallNotice('Call ended — peer disconnected.');
        return;
      }

      if (type === 'call:unavailable') {
        setCallNotice('That user is offline right now.');
        return;
      }

      if (type === 'call:busy') {
        setCallNotice('That user is already in another call.');
        return;
      }
    });

    return unsubscribe;
  }, []);

  // Auto-dismiss transient call notices
  useEffect(() => {
    if (!callNotice) return;
    const t = window.setTimeout(() => setCallNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [callNotice]);

  // Persistent multi-peer WebRTC voice/camera/screen-share engine
  const voiceRoom = useVoiceRoom({
    channelId: joinedVoiceChannelId,
    myUserId: me.id,
    muted,
    deafened,
    onSyncServerState: (patch) => {
      if (!joinedVoiceChannelId) return;
      strikeSocket.send({
        type: 'voice:update',
        ...patch,
      });
    },
  });

  // Refresh official server metadata whenever Join modal opens
  useEffect(() => {
    if (serverModal !== 'join') return;
    let cancelled = false;
    api
      .getOfficialServer()
      .then((res) => {
        if (!cancelled) setOfficialServer(res.officialServer);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [serverModal]);

  // Load messages when active channel or DM changes
  const activeScope: { scopeType: 'channel' | 'dm'; targetId: string } | null = useMemo(() => {
    if (activeServerId === 'home' && activeDmThread) {
      return { scopeType: 'dm', targetId: activeDmThread.id };
    }
    if (activeChannel && activeChannel.type === 'text') {
      return { scopeType: 'channel', targetId: activeChannel.id };
    }
    return null;
  }, [activeServerId, activeDmThread, activeChannel]);

  useEffect(() => {
    if (!activeScope) return;
    const key = `${activeScope.scopeType}:${activeScope.targetId}`;
    // Clear unread pings when opening this channel or DM
    setUnreadPings((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    let cancelled = false;
    setLoadingMessages(!messagesMap[key]);
    api
      .getMessages(activeScope.scopeType, activeScope.targetId)
      .then((res) => {
        if (!cancelled) {
          setMessagesMap((prev) => ({ ...prev, [key]: res.messages }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeScope?.scopeType, activeScope?.targetId]);

  function selectServer(server: Server) {
    setActiveServerId(server.id);
    setActiveDmId(null);
    setServerMenuOpen(false);
    setViewingVoiceStage(false);
    const firstText = server.channels.find((c) => c.type === 'text');
    setActiveChannelId(firstText?.id || '');
  }

  function joinVoiceChannel(channelId: string) {
    if (activeCall) {
      strikeSocket.send({ type: 'call:end', callId: activeCall.callId });
      setActiveCall(null);
    }
    if (joinedVoiceChannelId === channelId) {
      setViewingVoiceStage(true);
      setMobileNavOpen(false);
      return;
    }
    setJoinedVoiceChannelId(channelId);
    setViewingVoiceStage(true);
    setMobileNavOpen(false);
    strikeSocket.send({
      type: 'voice:join',
      channelId,
      muted,
      deafened,
      screenSharing: false,
      cameraOn: false,
    });
  }

  function leaveVoiceChannel() {
    setJoinedVoiceChannelId(null);
    setViewingVoiceStage(false);
    strikeSocket.send({ type: 'voice:leave' });
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    if (joinedVoiceChannelId) {
      strikeSocket.send({ type: 'voice:update', muted: next, deafened });
    }
  }

  function toggleDeafen() {
    const next = !deafened;
    setDeafened(next);
    if (joinedVoiceChannelId) {
      strikeSocket.send({ type: 'voice:update', muted: next ? true : muted, deafened: next });
    }
  }

  function handleStartCall(target: PublicUser, video: boolean) {
    if (target.id === me.id) return;
    if (joinedVoiceChannelId) {
      leaveVoiceChannel();
    }
    setInspectedUser(null);
    setCallNotice(null);
    setUsers((prev) => ({ ...prev, [target.id]: target }));
    strikeSocket.send({
      type: 'call:start',
      toUserId: target.id,
      video,
    });
  }

  function handleAcceptCall() {
    if (!activeCall) return;
    if (joinedVoiceChannelId) {
      leaveVoiceChannel();
    }
    strikeSocket.send({ type: 'call:accept', callId: activeCall.callId });
  }

  function handleDeclineCall() {
    if (!activeCall) return;
    strikeSocket.send({ type: 'call:decline', callId: activeCall.callId });
    setActiveCall(null);
  }

  function handleEndCall() {
    if (!activeCall) return;
    strikeSocket.send({ type: 'call:end', callId: activeCall.callId });
    setActiveCall(null);
    setCallMinimized(false);
  }

  async function handleOpenDm(userId: string) {
    const res = await api.openDm(userId);
    setUsers((prev) => ({ ...prev, [res.targetUser.id]: res.targetUser }));
    setDmThreads((prev) => (prev.some((t) => t.id === res.thread.id) ? prev : [res.thread, ...prev]));
    setActiveServerId('home');
    setActiveDmId(res.thread.id);
    setViewingVoiceStage(false);
    setInspectedUser(null);
    setMobileNavOpen(false);
  }

  async function handleInviteFriend(friend: PublicUser, inviteLink: string) {
    const res = await api.openDm(friend.id);
    setDmThreads((prev) => (prev.some((t) => t.id === res.thread.id) ? prev : [res.thread, ...prev]));
    await api.sendMessage('dm', res.thread.id, {
      content: `Join my server ${activeServer?.name || 'on Strike'}: ${inviteLink}`,
    });
  }

  async function handleLeaveServer() {
    if (!activeServer) return;
    await api.leaveServer(activeServer.id);
    setServers((prev) => prev.filter((s) => s.id !== activeServer.id));
    setActiveServerId('home');
    setServerMenuOpen(false);
  }

  async function handleBoostActiveServer() {
    if (!activeServer) return;
    if (me.plan !== 'flare') {
      setServerMenuOpen(false);
      setActiveServerId('home');
      setActiveDmId(null);
      setHomeTab('flare');
      return;
    }
    try {
      const res = await api.toggleServerBoost(activeServer.id);
      setServers((prev) => prev.map((s) => (s.id === res.server.id ? res.server : s)));
      setMe(res.me);
      setUsers((prev) => ({ ...prev, [res.user.id]: res.user }));
    } catch {
      // handled gracefully
    } finally {
      setServerMenuOpen(false);
    }
  }

  async function handleQuickAddFriend(target: PublicUser) {
    const res = await api.sendFriendRequest(`${target.username}#${target.tag}`);
    setFriendships((prev) => {
      const exists = prev.some((f) => f.id === res.friendship.id);
      return exists ? prev.map((f) => (f.id === res.friendship.id ? res.friendship : f)) : [...prev, res.friendship];
    });
    setInspectedUser(null);
  }

  const incomingPendingCount = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === me.id,
  ).length;

  const acceptedFriends: PublicUser[] = friendships
    .filter((f) => f.status === 'accepted')
    .map((f) => users[f.requesterId === me.id ? f.recipientId : f.requesterId])
    .filter((u): u is PublicUser => Boolean(u));

  // Categorized channels for active server
  const channelGroups = useMemo(() => {
    if (!activeServer) return [];
    const grouped = new Map<string, Server['channels']>();
    for (const ch of activeServer.channels) {
      const arr = grouped.get(ch.category) || [];
      arr.push(ch);
      grouped.set(ch.category, arr);
    }
    return Array.from(grouped.entries());
  }, [activeServer]);

  const myRole = activeServer?.members.find((m) => m.userId === me.id)?.role;
  const canManageServer = myRole === 'owner' || myRole === 'admin';
  const canCreateChannel = canManageServer;

  // Online / Offline member roster
  const memberRoster = useMemo(() => {
    if (!activeServer) return { online: [], offline: [] };
    const entries = activeServer.members
      .map((m) => ({ member: m, user: users[m.userId] }))
      .filter((e): e is { member: Server['members'][number]; user: PublicUser } => Boolean(e.user));
    const online = entries.filter((e) => {
      const st = presence[e.user.id] || 'offline';
      return st !== 'offline' && st !== 'invisible';
    });
    const offline = entries.filter((e) => {
      const st = presence[e.user.id] || 'offline';
      return st === 'offline' || st === 'invisible';
    });
    return { online, offline };
  }, [activeServer, users, presence]);

  const activeScopeKey = activeScope ? `${activeScope.scopeType}:${activeScope.targetId}` : '';
  activeScopeKeyRef.current = activeScopeKey;
  const activeMessages = activeScopeKey ? messagesMap[activeScopeKey] || [] : [];
  const activeTypingIds = activeScopeKey ? typingMap[activeScopeKey] || [] : [];
  const activeDmPeer = activeDmThread
    ? users[activeDmThread.participantIds.find((id) => id !== me.id) || '']
    : undefined;

  const mentionableUsers = useMemo(() => {
    if (activeScope?.scopeType === 'channel' && activeServer) {
      return activeServer.members
        .map((m) => users[m.userId])
        .filter((u): u is PublicUser => Boolean(u));
    }
    const list: PublicUser[] = [];
    if (activeDmPeer) list.push(activeDmPeer);
    if (!list.some((u) => u.id === me.id)) list.push(me);
    return list;
  }, [activeScope?.scopeType, activeServer, activeDmPeer, users, me]);

  const homePingCount = useMemo(
    () =>
      Object.entries(unreadPings)
        .filter(([k]) => k.startsWith('dm:'))
        .reduce((sum, [, count]) => sum + count, 0),
    [unreadPings],
  );
  const totalUnreadPings = useMemo(
    () => Object.values(unreadPings).reduce((sum, n) => sum + n, 0),
    [unreadPings],
  );
  const homeBadgeCount = prefs.unreadBadge ? incomingPendingCount + homePingCount : incomingPendingCount;

  useEffect(() => {
    if (prefs.flashTaskbarTitle && totalUnreadPings > 0) {
      document.title = `(${totalUnreadPings > 99 ? '99+' : totalUnreadPings}) Strike`;
    } else {
      document.title = 'Strike';
    }
  }, [prefs.flashTaskbarTitle, totalUnreadPings]);

  function jumpToPing(toast: NonNullable<typeof pingToast>) {
    setPingToast(null);
    if (toast.scopeType === 'channel' && toast.serverId) {
      setActiveServerId(toast.serverId);
      setActiveDmId(null);
      setActiveChannelId(toast.targetId);
    } else if (toast.scopeType === 'dm') {
      setActiveServerId('home');
      setActiveDmId(toast.targetId);
    }
  }

  function handleQuickPingUser(target: PublicUser) {
    if (activeScope?.scopeType === 'channel' && activeServer?.members.some((m) => m.userId === target.id)) {
      setPendingMentionHandle(target.username);
      setInspectedUser(null);
      return;
    }
    if (activeScope?.scopeType === 'dm' && activeDmPeer?.id === target.id) {
      setPendingMentionHandle(target.username);
      setInspectedUser(null);
      return;
    }
    void handleOpenDm(target.id).then(() => {
      setPendingMentionHandle(target.username);
    });
  }

  return (
    <div className="h-dvh w-full flex overflow-hidden bg-[#111318] text-[#E8ECF2] relative">
      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="md:hidden fixed inset-0 z-30 bg-black/60"
        />
      )}

      {/* Left Server Rail + Channel Sidebar */}
      <div
        className={`fixed md:static inset-y-0 left-0 z-40 flex shrink-0 max-w-full transition-transform duration-200 md:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Server Rail */}
        <nav
          aria-label="Servers"
          className="w-[64px] sm:w-[72px] bg-[#111318] border-r border-white/[0.05] flex flex-col items-center py-3 gap-2 overflow-y-auto strike-scroll shrink-0"
        >
          {/* Home / Friends & DMs */}
          <div className="relative group flex items-center justify-center w-full">
            <span
              className={`absolute left-0 w-1 bg-white rounded-r-full transition-all ${
                activeServerId === 'home' ? 'h-9' : 'h-0 group-hover:h-5'
              }`}
            />
            <button
              type="button"
              onClick={() => {
                setActiveServerId('home');
                setActiveDmId(null);
                setViewingVoiceStage(false);
              }}
              title="Friends & Direct Messages"
              aria-label="Friends and Direct Messages"
              className={`relative w-12 h-12 flex items-center justify-center transition-all duration-150 ${
                activeServerId === 'home'
                  ? 'rounded-2xl bg-[#EF5338]'
                  : 'rounded-[24px] bg-[#1E222B] hover:rounded-2xl hover:bg-[#EF5338]'
              }`}
            >
              <StrikeMark className="w-7 h-7" />
              {homeBadgeCount > 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] border-2 border-[#111318] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                  {homeBadgeCount > 99 ? '99+' : homeBadgeCount}
                </span>
              )}
            </button>
          </div>

          <div className="w-8 h-px bg-white/[0.1] my-1 shrink-0" />

          {/* User Servers */}
          {servers.map((srv) => {
            const active = activeServerId === srv.id;
            const serverPings = prefs.unreadBadge
              ? srv.channels.reduce(
                  (sum, ch) => sum + (unreadPings[`channel:${ch.id}`] || 0),
                  0,
                )
              : 0;
            const initials = srv.name
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <div key={srv.id} className="relative group flex items-center justify-center w-full">
                <span
                  className={`absolute left-0 w-1 bg-white rounded-r-full transition-all ${
                    active ? 'h-9' : serverPings > 0 ? 'h-2.5' : 'h-0 group-hover:h-5'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => selectServer(srv)}
                  title={srv.name}
                  aria-label={srv.name}
                  style={srv.iconUrl ? undefined : { backgroundColor: active ? srv.accentColor : '#1E222B' }}
                  className={`relative w-12 h-12 overflow-hidden flex items-center justify-center text-sm font-bold text-white transition-all duration-150 ${
                    active ? 'rounded-2xl' : 'rounded-[24px] hover:rounded-2xl hover:opacity-95'
                  }`}
                >
                  {srv.iconUrl ? (
                    <img
                      src={srv.iconUrl}
                      alt={srv.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                </button>
                {serverPings > 0 && (
                  <span className="pointer-events-none absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] border-2 border-[#111318] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {serverPings > 99 ? '99+' : serverPings}
                  </span>
                )}
              </div>
            );
          })}

          {/* Create Server */}
          <button
            type="button"
            onClick={() => setServerModal('create')}
            title="Create a server"
            aria-label="Create a server"
            className="w-12 h-12 rounded-[24px] hover:rounded-2xl bg-[#1E222B] hover:bg-[#16A34A] text-[#4ADE80] hover:text-white flex items-center justify-center transition-all duration-150 shrink-0"
          >
            <Plus className="w-5 h-5" />
          </button>

          {/* Join by Invite */}
          <button
            type="button"
            onClick={() => setServerModal('join')}
            title="Join a server with invite code"
            aria-label="Join a server with invite code"
            className="w-12 h-12 rounded-[24px] hover:rounded-2xl bg-[#1E222B] hover:bg-[#EF5338] text-[#8B93A7] hover:text-white flex items-center justify-center transition-all duration-150 shrink-0"
          >
            <Compass className="w-5 h-5" />
          </button>
        </nav>

        {/* Channel / DM Sidebar */}
        <aside className="w-[min(240px,calc(100vw-64px))] sm:w-[240px] bg-[#161920] border-r border-white/[0.06] flex flex-col shrink-0">
          {activeServer ? (
            <>
              <div className="relative h-12 px-4 border-b border-white/[0.06] flex items-center justify-between shrink-0">
                <button
                  type="button"
                  onClick={() => setServerMenuOpen((v) => !v)}
                  className="flex-1 flex items-center justify-between text-left min-w-0"
                >
                  <span className="font-[var(--font-display)] text-[15px] font-bold text-white truncate">
                    {activeServer.name}
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#8B93A7] shrink-0 ml-1.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowServerSettings(true);
                    setServerMenuOpen(false);
                  }}
                  title="Server settings"
                  aria-label="Open server settings"
                  className="w-7 h-7 ml-1 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08] shrink-0 transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="md:hidden ml-1 text-[#8B93A7] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>

                {serverMenuOpen && (
                  <div className="absolute left-3 right-3 top-11 z-30 rounded-xl bg-[#111318] border border-white/[0.1] p-1.5 shadow-2xl space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowInviteModal(true);
                        setServerMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-[#EF5338] hover:bg-[#EF5338]/15 flex items-center justify-between"
                    >
                      <span>Invite friends</span>
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBoostActiveServer()}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-[#FF9B5C] hover:bg-[#FF7A2F]/15 flex items-center justify-between"
                    >
                      <span>
                        {(activeServer.boostedBy || []).includes(me.id)
                          ? 'Remove server boost'
                          : 'Boost server'}
                        {activeServer.boosts > 0
                          ? ` (${activeServer.boosts} · ${getServerBoostLevel(activeServer.boosts).label})`
                          : ''}
                      </span>
                      <Rocket className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEventsModalMode('create');
                        setServerMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-[#CBD2DF] hover:bg-white/[0.06] flex items-center justify-between"
                    >
                      <span>Create Event</span>
                      <Calendar className="w-3.5 h-3.5" />
                    </button>
                    {canCreateChannel && (
                      <button
                        type="button"
                        onClick={() => {
                          setCreateChannelType('text');
                          setServerMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-[#CBD2DF] hover:bg-white/[0.06] flex items-center justify-between"
                      >
                        <span>Create channel</span>
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowServerSettings(true);
                        setServerMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-[#CBD2DF] hover:bg-white/[0.06] flex items-center justify-between"
                    >
                      <span>Server settings</span>
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                    {activeServer.ownerId !== me.id && (
                      <button
                        type="button"
                        onClick={() => void handleLeaveServer()}
                        className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-[#F87171] hover:bg-[#DC2626]/15 flex items-center justify-between"
                      >
                        <span>Leave server</span>
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto strike-scroll px-2 py-3 space-y-5">
                {(() => {
                  const serverEvents = events.filter((ev) => ev.serverId === activeServer.id);
                  const activeCount = serverEvents.filter((ev) => {
                    const start = new Date(ev.startsAt).getTime();
                    const end = ev.endsAt ? new Date(ev.endsAt).getTime() : start + 2 * 60 * 60 * 1000;
                    return Date.now() <= end;
                  }).length;
                  return (
                    <div className="pb-2 border-b border-white/[0.05]">
                      <button
                        type="button"
                        onClick={() => {
                          setEventsModalMode('list');
                          setMobileNavOpen(false);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-sm text-[#CBD2DF] hover:text-white hover:bg-white/[0.05] transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Calendar className="w-4 h-4 text-[#8B93A7] shrink-0" />
                          <span className="truncate">Events</span>
                        </span>
                        {activeCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#EF5338]/20 text-[#FFB4A3] text-[10px] font-bold flex items-center justify-center tabular-nums">
                            {activeCount}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })()}
                {channelGroups.map(([category, channels]) => (
                  <div key={category} className="space-y-0.5">
                    <div className="flex items-center justify-between px-2 pb-1">
                      <span className="text-[11px] font-semibold text-[#6B7488] truncate">
                        {category}
                      </span>
                      {canCreateChannel && (
                        <button
                          type="button"
                          onClick={() =>
                            setCreateChannelType(channels[0]?.type === 'voice' ? 'voice' : 'text')
                          }
                          aria-label={`Add channel to ${category}`}
                          className="text-[#6B7488] hover:text-white"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {channels.map((ch) => {
                      const isText = ch.type === 'text';
                      const selected = isText && activeChannelId === ch.id;
                      const voiceMembers = !isText ? voiceStates[ch.id] || [] : [];
                      const isJoinedHere = joinedVoiceChannelId === ch.id;
                      const chPings = prefs.unreadBadge && isText ? unreadPings[`channel:${ch.id}`] || 0 : 0;

                      return (
                        <div key={ch.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (isText) {
                                setActiveChannelId(ch.id);
                                setViewingVoiceStage(false);
                                setMobileNavOpen(false);
                              } else {
                                joinVoiceChannel(ch.id);
                              }
                            }}
                            className={`w-full px-2 py-1.5 rounded-md flex items-center justify-between gap-2 text-sm transition-colors ${
                              (isText && selected && !viewingVoiceStage) || isJoinedHere
                                ? 'bg-white/[0.09] text-white font-medium'
                                : chPings > 0
                                  ? 'text-white font-semibold hover:bg-white/[0.05]'
                                  : 'text-[#8B93A7] hover:text-[#E8ECF2] hover:bg-white/[0.04]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {isText ? (
                                <Hash className="w-4 h-4 shrink-0 text-[#6B7488]" />
                              ) : (
                                <Volume2
                                  className={`w-4 h-4 shrink-0 ${
                                    isJoinedHere ? 'text-[#16A34A]' : 'text-[#6B7488]'
                                  }`}
                                />
                              )}
                              <span className="truncate">{ch.name}</span>
                            </span>
                            {!isText && voiceMembers.some((vm) => vm.screenSharing) && (
                              <span className="px-1.5 py-0.5 rounded bg-[#DC2626] text-[9px] font-bold tracking-wide text-white shrink-0">
                                LIVE
                              </span>
                            )}
                            {chPings > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-[10px] font-bold text-white flex items-center justify-center tabular-nums shrink-0">
                                {chPings > 99 ? '99+' : chPings}
                              </span>
                            )}
                          </button>

                          {!isText && voiceMembers.length > 0 && (
                            <div className="pl-7 pr-2 py-1 space-y-1">
                              {voiceMembers.map((vm) => {
                                const u = users[vm.userId] || (vm.userId === me.id ? me : undefined);
                                if (!u) return null;
                                return (
                                  <div
                                    key={vm.userId}
                                    className="flex items-center justify-between gap-2 text-xs text-[#CBD2DF]"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <Avatar src={u.avatarUrl} name={u.displayName} size="xs" />
                                      <span className="truncate">{u.displayName}</span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0 text-[#8B93A7]">
                                      {vm.screenSharing && (
                                        <span className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-[#DC2626] text-[8px] font-bold text-white">
                                          <Monitor className="w-2.5 h-2.5" />
                                          LIVE
                                        </span>
                                      )}
                                      {vm.cameraOn && <Video className="w-3 h-3 text-[#4ADE80]" />}
                                      {vm.muted && <MicOff className="w-3 h-3" />}
                                      {vm.deafened && <HeadphoneOff className="w-3 h-3" />}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="h-12 px-4 border-b border-white/[0.06] flex items-center justify-between shrink-0">
                <span className="font-[var(--font-display)] text-[15px] font-bold text-white">
                  Strike
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="md:hidden text-[#8B93A7] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto strike-scroll px-2 py-3 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveDmId(null);
                    setHomeTab('friends');
                    setMobileNavOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-lg flex items-center justify-between text-sm font-medium transition-colors ${
                    !activeDmId && homeTab === 'friends'
                      ? 'bg-white/[0.1] text-white'
                      : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="w-4 h-4" />
                    <span>Friends</span>
                  </span>
                  {incomingPendingCount > 0 && (
                    <span className="text-xs font-mono font-semibold text-[#EF5338] tabular-nums">
                      {incomingPendingCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveDmId(null);
                    setHomeTab('flare');
                    setMobileNavOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-lg flex items-center justify-between text-sm font-medium transition-colors ${
                    !activeDmId && homeTab === 'flare'
                      ? 'bg-[#EF5338]/18 text-white'
                      : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Flame className="w-4 h-4 text-[#FF7A2F]" fill="currentColor" />
                    <span>Flare</span>
                  </span>
                  {me.plan !== 'free' && (
                    <span className="text-[11px] font-medium text-[#FF9B5C]">Active</span>
                  )}
                </button>

                {/* Sparks Hub Navigation */}
                <div className="pt-2 space-y-0.5">
                  <div className="px-2 pb-0.5 flex items-center justify-between text-[11px] font-semibold text-[#6B7488]">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#F59E0B]" />
                      Sparks
                    </span>
                    <span className="text-[#FDE68A] tabular-nums">
                      {me.isOwner ? '∞' : (me.sparks || 0).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDmId(null);
                      setHomeTab('sparks_shop');
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 text-sm font-medium transition-colors ${
                      !activeDmId && homeTab === 'sparks_shop'
                        ? 'bg-[#F59E0B]/15 text-[#FDE68A]'
                        : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 text-[#F59E0B]" />
                    <span>Spark Shop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDmId(null);
                      setHomeTab('sparks_quests');
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-lg flex items-center justify-between text-sm font-medium transition-colors ${
                      !activeDmId && homeTab === 'sparks_quests'
                        ? 'bg-[#F59E0B]/15 text-[#FDE68A]'
                        : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Target className="w-4 h-4 text-[#EF5338]" />
                      <span>Quests</span>
                    </span>
                    {quests.filter((q) => q.active).length > 0 && (
                      <span className="text-xs font-mono text-[#F59E0B] tabular-nums">
                        {quests.filter((q) => q.active).length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDmId(null);
                      setHomeTab('sparks_giveaways');
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-lg flex items-center justify-between text-sm font-medium transition-colors ${
                      !activeDmId && homeTab === 'sparks_giveaways'
                        ? 'bg-[#F59E0B]/15 text-[#FDE68A]'
                        : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Gift className="w-4 h-4 text-[#F59E0B]" />
                      <span>Giveaways</span>
                    </span>
                    {giveaways.filter((g) => g.status === 'active').length > 0 && (
                      <span className="text-xs font-mono text-[#4ADE80] tabular-nums">
                        {giveaways.filter((g) => g.status === 'active').length}
                      </span>
                    )}
                  </button>
                  {me.isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDmId(null);
                        setHomeTab('sparks_owner');
                        setMobileNavOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 text-sm font-medium transition-colors ${
                        !activeDmId && homeTab === 'sparks_owner'
                          ? 'bg-[#EF5338]/20 text-white'
                          : 'text-[#FDE68A] hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      <Crown className="w-4 h-4 text-[#F59E0B]" />
                      <span>Owner Panel</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1 pt-2">
                  <div className="px-2 text-[11px] font-semibold text-[#6B7488]">
                    Direct messages
                  </div>
                  {dmThreads.length === 0 ? (
                    <p className="px-2 py-2 text-xs text-[#6B7488]">
                      Add a friend to start a direct message.
                    </p>
                  ) : (
                    dmThreads.map((thread) => {
                      const otherId = thread.participantIds.find((id) => id !== me.id) || '';
                      const peer = users[otherId];
                      if (!peer) return null;
                      const selected = activeDmId === thread.id;
                      const dmPings = prefs.unreadBadge ? unreadPings[`dm:${thread.id}`] || 0 : 0;
                      return (
                        <button
                          key={thread.id}
                          type="button"
                          onClick={() => {
                            setActiveDmId(thread.id);
                            setMobileNavOpen(false);
                          }}
                          className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2.5 text-left transition-colors ${
                            selected
                              ? 'bg-white/[0.1] text-white'
                              : dmPings > 0
                                ? 'text-white font-semibold hover:bg-white/[0.05]'
                                : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                          }`}
                        >
                          <Avatar
                            src={peer.avatarUrl}
                            name={peer.displayName}
                            size="sm"
                            frame={peer.avatarFrame}
                            decoration={peer.avatarDecoration}
                            status={presence[peer.id] || 'offline'}
                            showStatus
                            ringColor="border-[#161920]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium truncate">{peer.displayName}</div>
                            {peer.activity?.name ? (
                              <div className="flex items-center gap-1 text-[11px] text-[#4ADE80] truncate">
                                <Gamepad2 className="w-3 h-3 shrink-0" />
                                <span className="truncate">{formatActivityLabel(peer.activity)}</span>
                              </div>
                            ) : (
                              peer.customStatus && (
                                <div className="text-[11px] text-[#6B7488] truncate">
                                  {peer.customStatus}
                                </div>
                              )
                            )}
                          </div>
                          {dmPings > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-[10px] font-bold text-white flex items-center justify-center tabular-nums shrink-0">
                              {dmPings > 99 ? '99+' : dmPings}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="px-3 py-2.5 border-t border-white/[0.05] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6B7488] shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenPolicy('pricing')}
                  className="hover:text-[#E8ECF2] transition-colors"
                >
                  Pricing
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('contact')}
                  className="hover:text-[#E8ECF2] transition-colors"
                >
                  Contact
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('privacy')}
                  className="hover:text-[#E8ECF2] transition-colors"
                >
                  Privacy
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPolicy('terms')}
                  className="hover:text-[#E8ECF2] transition-colors"
                >
                  Terms
                </button>
              </div>
            </>
          )}

          {/* Voice connection bar */}
          {activeVoiceInfo && (
            <VoicePanel
              channel={activeVoiceInfo.channel}
              serverName={activeVoiceInfo.server.name}
              muted={muted}
              deafened={deafened}
              cameraOn={voiceRoom.cameraOn}
              screenSharing={voiceRoom.screenSharing}
              mediaError={voiceRoom.mediaError}
              viewingStage={viewingVoiceStage}
              onToggleMute={toggleMute}
              onToggleDeafen={toggleDeafen}
              onToggleCamera={() => void voiceRoom.toggleCamera()}
              onToggleScreenShare={() => void voiceRoom.toggleScreenShare()}
              onOpenStage={() => {
                setActiveServerId(activeVoiceInfo.server.id);
                setActiveDmId(null);
                setViewingVoiceStage(true);
              }}
              onLeave={leaveVoiceChannel}
            />
          )}

          {/* Current user dock */}
          <div className="h-[58px] px-2.5 bg-[#12141A] border-t border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setInspectedUser(me)}
              title="View profile & write your bio"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-lg p-1 hover:bg-white/[0.05] transition-colors"
            >
              <Avatar
                src={me.avatarUrl}
                name={me.displayName}
                size="sm"
                frame={me.avatarFrame}
                status={me.status === 'invisible' ? 'invisible' : presence[me.id] || me.status}
                showStatus
                ringColor="border-[#12141A]"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`text-[13px] font-semibold truncate leading-tight ${getNameColorClass(me.nameColor)}`}
                  >
                    {me.displayName}
                  </span>
                  <FlareBadge plan={me.plan} size="xs" />
                </div>
                <div className="text-[11px] text-[#8B93A7] font-mono truncate leading-tight">
                  @{me.username}#{me.tag}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setUserSettingsTab('account')}
              title="User Settings"
              aria-label="User Settings"
              className="w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08] shrink-0 transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </aside>
      </div>

      {/* Main Content Area */}
      {viewingVoiceStage && activeVoiceInfo && activeServerId === activeVoiceInfo.server.id && !activeDmThread ? (
        <VoiceStageView
          channel={activeVoiceInfo.channel}
          serverName={activeVoiceInfo.server.name}
          myUser={me}
          participants={voiceStates[activeVoiceInfo.channel.id] || []}
          users={users}
          muted={muted}
          deafened={deafened}
          cameraOn={voiceRoom.cameraOn}
          screenSharing={voiceRoom.screenSharing}
          localCameraStream={voiceRoom.localCameraStream}
          localScreenStream={voiceRoom.localScreenStream}
          remoteStreams={voiceRoom.remoteStreams}
          mediaError={voiceRoom.mediaError}
          onClearMediaError={voiceRoom.clearMediaError}
          onToggleMute={toggleMute}
          onToggleDeafen={toggleDeafen}
          onToggleCamera={() => void voiceRoom.toggleCamera()}
          onToggleScreenShare={() => void voiceRoom.toggleScreenShare()}
          onLeave={leaveVoiceChannel}
          onBackToChat={() => setViewingVoiceStage(false)}
          onToggleMobileNav={() => setMobileNavOpen(true)}
        />
      ) : activeServerId === 'home' && !activeDmThread ? (
        homeTab === 'flare' ? (
          <FlareView
            me={me}
            servers={servers}
            onUserUpdated={(updatedMe, updatedUser) => {
              setMe(updatedMe);
              setUsers((prev) => ({ ...prev, [updatedUser.id]: updatedUser }));
            }}
            onServerUpdated={(updatedSrv) => {
              setServers((prev) => prev.map((s) => (s.id === updatedSrv.id ? updatedSrv : s)));
            }}
            onOpenPolicy={onOpenPolicy}
            onToggleMobileNav={() => setMobileNavOpen(true)}
          />
        ) : homeTab.startsWith('sparks_') ? (
          <SparksHubView
            me={me}
            users={users}
            servers={servers}
            shopItems={shopItems}
            quests={quests}
            questProgress={questProgress}
            giveaways={giveaways}
            activeTab={homeTab.replace('sparks_', '') as SparksTab}
            onChangeTab={(tab) => setHomeTab(`sparks_${tab}` as typeof homeTab)}
            onToggleMobileNav={() => setMobileNavOpen(true)}
            onUserUpdated={(updatedMe, updatedUser) => {
              setMe(updatedMe);
              setUsers((prev) => ({ ...prev, [updatedUser.id]: updatedUser }));
            }}
            onShopItemsUpdated={(items) => setShopItems(items)}
            onQuestsUpdated={(next) => setQuests(next)}
            onQuestProgressUpdated={(prog) =>
              setQuestProgress((prev) => {
                const exists = prev.some((p) => p.questId === prog.questId);
                return exists
                  ? prev.map((p) => (p.questId === prog.questId ? prog : p))
                  : [...prev, prog];
              })
            }
            onGiveawayUpdated={(g) =>
              setGiveaways((prev) =>
                prev.some((x) => x.id === g.id) ? prev.map((x) => (x.id === g.id ? g : x)) : [g, ...prev],
              )
            }
            onGiveawaysReplaced={(list) => setGiveaways(list)}
            onPublicUserUpdated={(u) => setUsers((prev) => ({ ...prev, [u.id]: u }))}
          />
        ) : (
          <FriendsView
            myUserId={me.id}
            users={users}
            friendships={friendships}
            presence={presence}
            onOpenDm={(uid) => void handleOpenDm(uid)}
            onCallUser={handleStartCall}
            onFriendshipChanged={(friendship, extraUsers) => {
              if (extraUsers) setUsers((prev) => ({ ...prev, ...extraUsers }));
              setFriendships((prev) => {
                const exists = prev.some((f) => f.id === friendship.id);
                return exists
                  ? prev.map((f) => (f.id === friendship.id ? friendship : f))
                  : [...prev, friendship];
              });
            }}
            onFriendshipRemoved={(friendshipId) => {
              setFriendships((prev) => prev.filter((f) => f.id !== friendshipId));
            }}
            onToggleMobileNav={() => setMobileNavOpen(true)}
          />
        )
      ) : activeScope ? (
        <ChatView
          scopeType={activeScope.scopeType}
          targetId={activeScope.targetId}
          title={
            activeScope.scopeType === 'channel'
              ? activeChannel?.name || 'general'
              : activeDmPeer?.displayName || 'Direct Message'
          }
          subtitle={
            activeScope.scopeType === 'channel'
              ? activeChannel?.topic
              : activeDmPeer?.customStatus ||
                (activeDmPeer ? STATUS_LABELS[presence[activeDmPeer.id] || 'offline'] : undefined)
          }
          dmPeer={activeDmPeer}
          myUser={me}
          users={users}
          mentionableUsers={mentionableUsers}
          presence={presence}
          messages={activeMessages}
          loading={loadingMessages}
          canManageMessages={Boolean(canManageServer)}
          showMemberToggle={Boolean(activeServer || activeDmPeer)}
          memberListOpen={memberListOpen}
          typingUserIds={activeTypingIds}
          pendingMentionHandle={pendingMentionHandle}
          onConsumePendingMention={() => setPendingMentionHandle(null)}
          onToggleMemberList={() => setMemberListOpen((v) => !v)}
          onToggleMobileNav={() => setMobileNavOpen(true)}
          onMessageCreated={(msg) => {
            const key = `${msg.scopeType}:${msg.targetId}`;
            setMessagesMap((prev) => {
              const list = prev[key] || [];
              if (list.some((m) => m.id === msg.id)) return prev;
              return { ...prev, [key]: [...list, msg] };
            });
          }}
          onMessageUpdated={(msg) => {
            const key = `${msg.scopeType}:${msg.targetId}`;
            setMessagesMap((prev) => ({
              ...prev,
              [key]: (prev[key] || []).map((m) => (m.id === msg.id ? msg : m)),
            }));
          }}
          onMessageDeleted={(messageId) => {
            setMessagesMap((prev) => ({
              ...prev,
              [activeScopeKey]: (prev[activeScopeKey] || []).filter((m) => m.id !== messageId),
            }));
          }}
          onOpenUserProfile={(u) => setInspectedUser(u)}
          onStartCall={handleStartCall}
          prefs={prefs}
        />
      ) : (
        <div className="flex-1 flex flex-col bg-[#1C2029] min-w-0">
          <div className="md:hidden h-12 px-3 border-b border-white/[0.06] flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06]"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <p className="text-sm text-[#8B93A7]">Select a text channel to start chatting.</p>
            <button
              type="button"
              onClick={() => setCreateChannelType('text')}
              className="px-4 py-2 rounded-lg bg-[#EF5338] text-sm font-semibold text-white"
            >
              Create channel
            </button>
          </div>
        </div>
      )}

      {/* Right DM Profile Panel (matches Discord-style game activity sidebar) */}
      {!activeServer &&
        activeDmPeer &&
        memberListOpen &&
        !(viewingVoiceStage && activeVoiceInfo) && (
          <>
            <div
              onClick={() => setMemberListOpen(false)}
              className="xl:hidden fixed inset-0 z-30 bg-black/50"
            />
            <DmProfilePanel
              peer={activeDmPeer}
              presence={presence[activeDmPeer.id] || 'offline'}
              mutualServers={servers.filter((s) =>
                s.members.some((m) => m.userId === activeDmPeer.id),
              )}
              onViewFullProfile={() => setInspectedUser(activeDmPeer)}
              onCloseMobile={() => setMemberListOpen(false)}
            />
          </>
        )}

      {/* Right Member Roster (inline on xl+, slide-over drawer on phones/tablets/half-screen) */}
      {activeServer && memberListOpen && !(viewingVoiceStage && activeVoiceInfo && activeServerId === activeVoiceInfo.server.id) && (
        <>
          <div
            onClick={() => setMemberListOpen(false)}
            className="xl:hidden fixed inset-0 z-30 bg-black/50"
          />
          <aside className="fixed xl:static inset-y-0 right-0 z-40 flex w-[min(256px,82vw)] xl:w-[240px] bg-[#161920] border-l border-white/[0.06] flex-col overflow-y-auto strike-scroll px-3 py-4 space-y-5 shrink-0 shadow-2xl xl:shadow-none">
            <div className="xl:hidden flex items-center justify-between px-2 pb-2 border-b border-white/[0.06]">
              <span className="text-xs font-semibold text-white">Members</span>
              <button
                type="button"
                onClick={() => setMemberListOpen(false)}
                aria-label="Close member list"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          {memberRoster.online.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 pb-1 text-[11px] font-semibold text-[#6B7488] tabular-nums">
                Online — {memberRoster.online.length}
              </div>
              {memberRoster.online.map(({ member, user }) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => setInspectedUser(user)}
                  className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.05] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Avatar
                    src={user.avatarUrl}
                    name={user.displayName}
                    size="sm"
                    frame={user.avatarFrame}
                    decoration={user.avatarDecoration}
                    status={presence[user.id] || 'online'}
                    showStatus
                    ringColor="border-[#161920]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-sm font-medium truncate ${getNameColorClass(user.nameColor)}`}
                      >
                        {user.displayName}
                      </span>
                      <FlareBadge plan={user.plan} size="xs" />
                      {user.profileBadge && (
                        <span className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[9px] font-bold text-[#FDE68A] shrink-0">
                          {user.profileBadge}
                        </span>
                      )}
                      {member.role === 'owner' && <Crown className="w-3.5 h-3.5 text-[#D97706] shrink-0" />}
                      {member.role === 'admin' && <Shield className="w-3.5 h-3.5 text-[#EF5338] shrink-0" />}
                    </div>
                    {user.activity?.name ? (
                      <div className="flex items-center gap-1 text-[11px] text-[#4ADE80] truncate">
                        <Gamepad2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">{formatActivityLabel(user.activity)}</span>
                      </div>
                    ) : (
                      user.customStatus && (
                        <div className="text-[11px] text-[#8B93A7] truncate">{user.customStatus}</div>
                      )
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {memberRoster.offline.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 pb-1 text-[11px] font-semibold text-[#6B7488] tabular-nums">
                Offline — {memberRoster.offline.length}
              </div>
              {memberRoster.offline.map(({ member, user }) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => setInspectedUser(user)}
                  className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.05] flex items-center gap-2.5 text-left opacity-55 hover:opacity-100 transition-all"
                >
                  <Avatar
                    src={user.avatarUrl}
                    name={user.displayName}
                    size="sm"
                    status="offline"
                    showStatus
                    ringColor="border-[#161920]"
                  />
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-medium text-[#CBD2DF] truncate">
                      {user.displayName}
                    </span>
                    {member.role === 'owner' && <Crown className="w-3.5 h-3.5 text-[#D97706] shrink-0" />}
                  </div>
                </button>
              ))}
            </div>
          )}
          </aside>
        </>
      )}

      {/* User Profile Popover Modal */}
      {inspectedUser && (
        <div
          onClick={() => setInspectedUser(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs max-h-[90dvh] overflow-y-auto strike-scroll rounded-2xl bg-[#181B23] border border-white/[0.1] shadow-2xl my-auto"
          >
            <div
              className="h-20 relative overflow-hidden"
              style={
                inspectedUser.bannerGradient && inspectedUser.bannerGradient !== 'none'
                  ? { backgroundImage: inspectedUser.bannerGradient }
                  : { backgroundColor: inspectedUser.bannerColor || '#232732' }
              }
            >
              <ProfileEffectOverlay effect={inspectedUser.profileEffect} />
              <button
                type="button"
                onClick={() => setInspectedUser(null)}
                aria-label="Close profile"
                className="w-7 h-7 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center absolute top-3 right-3 z-10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 pb-5">
              <div className="-mt-10 mb-3 inline-block rounded-full p-1 bg-[#181B23] relative z-[2]">
                <Avatar
                  src={inspectedUser.avatarUrl}
                  name={inspectedUser.displayName}
                  size="lg"
                  frame={inspectedUser.avatarFrame}
                  decoration={inspectedUser.avatarDecoration}
                  status={presence[inspectedUser.id] || 'offline'}
                  showStatus
                  ringColor="border-[#181B23]"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`font-[var(--font-display)] text-xl font-bold truncate ${getNameColorClass(inspectedUser.nameColor)}`}
                >
                  {inspectedUser.displayName}
                </span>
                <FlareBadge plan={inspectedUser.plan} />
                {inspectedUser.profileBadge && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[10px] font-bold text-[#FDE68A]">
                    <Award className="w-2.5 h-2.5" />
                    {inspectedUser.profileBadge}
                  </span>
                )}
                {inspectedUser.isOwner && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EF5338]/20 border border-[#EF5338]/40 text-[10px] font-bold text-[#FCA5A5]">
                    <Crown className="w-2.5 h-2.5" />
                    Owner
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-[#8B93A7]">
                @{inspectedUser.username}#{inspectedUser.tag}
                {inspectedUser.pronouns ? ` · ${inspectedUser.pronouns}` : ''}
              </div>
              {inspectedUser.customStatus && (
                <div className="mt-3 pt-3 border-t border-white/[0.06] text-xs text-[#CBD2DF]">
                  {inspectedUser.customStatus}
                </div>
              )}
              {inspectedUser.activity?.name && (() => {
                const badge = getGameBadgeMeta(inspectedUser.activity.name);
                return (
                  <div className="mt-3 rounded-xl bg-[#111318] border border-white/[0.08] p-2.5 flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: badge.color }}
                    >
                      {badge.short}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#4ADE80]">
                        {inspectedUser.activity.kind === 'streaming'
                          ? 'Streaming'
                          : inspectedUser.activity.kind === 'listening'
                            ? 'Listening to'
                            : inspectedUser.activity.kind === 'watching'
                              ? 'Watching'
                              : 'Playing'}
                      </div>
                      <div className="text-xs font-semibold text-white truncate">
                        {inspectedUser.activity.name}
                      </div>
                      {inspectedUser.activity.details && (
                        <div className="text-[11px] text-[#8B93A7] truncate">
                          {inspectedUser.activity.details}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
              {inspectedUser.id === me.id ? (
                <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="inline-profile-bio"
                      className="text-[11px] font-semibold text-[#8B93A7]"
                    >
                      Bio / About me
                    </label>
                    <span className="text-[10px] font-mono text-[#6B7488] tabular-nums">
                      {bioDraft.length}/{me.plan === 'flare' || me.isOwner ? 380 : 190}
                    </span>
                  </div>
                  <textarea
                    id="inline-profile-bio"
                    rows={3}
                    maxLength={me.plan === 'flare' || me.isOwner ? 380 : 190}
                    value={bioDraft}
                    onChange={(e) => {
                      setBioDraft(e.target.value);
                      if (bioFeedback) setBioFeedback(null);
                    }}
                    placeholder="Write a short bio about yourself…"
                    className="w-full p-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-xs text-white placeholder:text-[#5B6478] resize-none focus:border-[#EF5338] focus:outline-none"
                  />
                  {bioFeedback && (
                    <p
                      className={`text-[11px] ${
                        bioFeedback.kind === 'ok' ? 'text-[#4ADE80]' : 'text-[#F87171]'
                      }`}
                    >
                      {bioFeedback.text}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={savingBio || bioDraft.trim() === (me.bio || '').trim()}
                      onClick={() => void handleSaveInlineBio()}
                      className="h-9 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                    >
                      {savingBio ? 'Saving…' : 'Save bio'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedUser(null);
                        setUserSettingsTab('profiles');
                      }}
                      className="h-9 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors"
                    >
                      Edit profile
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedUser(null);
                      setUserSettingsTab('activity');
                    }}
                    className="w-full h-8 rounded-lg bg-[#16A34A]/15 hover:bg-[#16A34A]/25 border border-[#16A34A]/35 text-[11px] font-semibold text-[#86EFAC] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{me.activity?.name ? 'Manage game activity' : 'Set game activity'}</span>
                  </button>
                </div>
              ) : (
                <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-1">
                  <div className="text-[11px] font-semibold text-[#8B93A7]">Bio / About me</div>
                  <p
                    className={`text-xs leading-relaxed ${
                      inspectedUser.bio ? 'text-[#CBD2DF]' : 'text-[#6B7488] italic'
                    }`}
                  >
                    {inspectedUser.bio || 'No bio added yet.'}
                  </p>
                </div>
              )}
              {inspectedUser.id !== me.id && (
                <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => void handleOpenDm(inspectedUser.id)}
                    className="h-9 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickPingUser(inspectedUser)}
                    className="h-9 rounded-lg bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/35 text-xs font-semibold text-[#FDE68A] flex items-center justify-center gap-1.5"
                  >
                    <AtSign className="w-3.5 h-3.5" />
                    <span>Ping</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartCall(inspectedUser, false)}
                    className="h-9 rounded-lg bg-[#16A34A]/20 hover:bg-[#16A34A]/35 border border-[#16A34A]/40 text-xs font-semibold text-[#4ADE80] flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartCall(inspectedUser, true)}
                    className="h-9 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Video</span>
                  </button>
                  {!acceptedFriends.some((f) => f.id === inspectedUser.id) && (
                    <button
                      type="button"
                      onClick={() => void handleQuickAddFriend(inspectedUser)}
                      className="col-span-2 h-9 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add friend</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showProfileModal && (
        <ProfileSetupModal
          me={me}
          shopItems={shopItems}
          presetAvatars={initialData.presets.avatars}
          presetBanners={initialData.presets.banners}
          isOnboarding={!me.profileCompleted}
          onSaved={(updatedMe, updatedUser) => {
            setMe(updatedMe);
            setUsers((prev) => ({ ...prev, [updatedUser.id]: updatedUser }));
            setShowProfileModal(false);
          }}
          onClose={me.profileCompleted ? () => setShowProfileModal(false) : undefined}
          onLogout={onLogout}
        />
      )}

      {userSettingsTab && (
        <UserSettingsModal
          me={me}
          users={users}
          servers={servers}
          shopItems={shopItems}
          presetAvatars={initialData.presets.avatars}
          presetBanners={initialData.presets.banners}
          prefs={prefs}
          initialTab={userSettingsTab}
          onUpdatePrefs={updatePrefs}
          onResetPrefs={resetPrefs}
          onUserUpdated={(updatedMe, updatedUser) => {
            setMe(updatedMe);
            setUsers((prev) => ({ ...prev, [updatedUser.id]: updatedUser }));
          }}
          onOpenFlare={() => {
            setActiveServerId('home');
            setActiveDmId(null);
            setHomeTab('flare');
          }}
          onOpenPolicy={onOpenPolicy}
          onLogout={onLogout}
          onClose={() => setUserSettingsTab(null)}
        />
      )}

      {serverModal && (
        <CreateOrJoinServerModal
          initialTab={serverModal}
          officialServer={officialServer}
          joinedServerIds={servers.map((s) => s.id)}
          onClose={() => setServerModal(null)}
          onServerCreated={(srv) => {
            setServers((prev) => [...prev, srv]);
            selectServer(srv);
          }}
          onServerJoined={(srv, extraUsers) => {
            setUsers((prev) => ({ ...prev, ...extraUsers }));
            setServers((prev) =>
              prev.some((s) => s.id === srv.id) ? prev.map((s) => (s.id === srv.id ? srv : s)) : [...prev, srv],
            );
            setOfficialServer((cur) =>
              cur && cur.id === srv.id
                ? {
                    ...cur,
                    name: srv.name,
                    description: srv.description,
                    iconUrl: srv.iconUrl || cur.iconUrl,
                    accentColor: srv.accentColor,
                    inviteCode: srv.inviteCode,
                    memberCount: srv.members.length,
                  }
                : cur,
            );
            selectServer(srv);
          }}
          onOpenServer={(serverId) => {
            const target = servers.find((s) => s.id === serverId);
            if (target) selectServer(target);
          }}
        />
      )}

      {showInviteModal && activeServer && (
        <InviteModal
          server={activeServer}
          friends={acceptedFriends}
          onClose={() => setShowInviteModal(false)}
          onServerUpdated={(updated) =>
            setServers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
          }
          onInviteFriend={handleInviteFriend}
        />
      )}

      {createChannelType && activeServer && (
        <CreateChannelModal
          server={activeServer}
          defaultType={createChannelType}
          onClose={() => setCreateChannelType(null)}
          onChannelCreated={(updated, channelId) => {
            setServers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
            const created = updated.channels.find((c) => c.id === channelId);
            if (created?.type === 'text') setActiveChannelId(channelId);
          }}
        />
      )}

      {showServerSettings && activeServer && (
        <ServerSettingsView
          server={activeServer}
          me={me}
          users={users}
          onClose={() => setShowServerSettings(false)}
          onServerUpdated={(updated) =>
            setServers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
          }
          onServerDeleted={(serverId) => {
            setServers((prev) => prev.filter((s) => s.id !== serverId));
            setActiveServerId('home');
          }}
          onUserUpdated={(updatedMe, updatedUser) => {
            setMe(updatedMe);
            setUsers((prev) => ({ ...prev, [updatedUser.id]: updatedUser }));
          }}
          onOpenFlare={() => {
            setActiveServerId('home');
            setActiveDmId(null);
            setHomeTab('flare');
          }}
        />
      )}

      {eventsModalMode && activeServer && (
        <ServerEventsModal
          server={activeServer}
          me={me}
          users={users}
          events={events.filter((ev) => ev.serverId === activeServer.id)}
          canManageServer={canManageServer}
          initialMode={eventsModalMode}
          onClose={() => setEventsModalMode(null)}
          onEventUpdated={(updated) => {
            setEvents((prev) => {
              const exists = prev.some((e) => e.id === updated.id);
              return exists ? prev.map((e) => (e.id === updated.id ? updated : e)) : [...prev, updated];
            });
          }}
          onEventDeleted={(eventId) => {
            setEvents((prev) => prev.filter((e) => e.id !== eventId));
          }}
          onJoinChannel={(channelId, chType) => {
            setEventsModalMode(null);
            if (chType === 'voice') {
              joinVoiceChannel(channelId);
            } else {
              setActiveChannelId(channelId);
              setViewingVoiceStage(false);
            }
          }}
        />
      )}

      {/* Live Ping Toast */}
      {pingToast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 max-w-xs w-full rounded-xl bg-[#14171E] border border-[#F59E0B]/40 shadow-2xl overflow-hidden flex items-stretch"
        >
          <button
            type="button"
            onClick={() => jumpToPing(pingToast)}
            className="flex-1 px-3.5 py-3 text-left hover:bg-white/[0.04] transition-colors min-w-0"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FDE68A]">
              <AtSign className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              <span className="truncate">{pingToast.senderName} pinged you</span>
            </div>
            <div className="text-[11px] text-[#8B93A7] truncate mt-0.5">{pingToast.locationLabel}</div>
            {pingToast.preview && (
              <p className="text-xs text-[#CBD2DF] truncate mt-1">{pingToast.preview}</p>
            )}
          </button>
          <button
            type="button"
            onClick={() => setPingToast(null)}
            aria-label="Dismiss ping notification"
            className="px-2.5 text-[#6B7488] hover:text-white hover:bg-white/[0.05] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* 1-on-1 DM Call & Screen Share Overlay */}
      {activeCall && users[activeCall.peerUserId] && (
        <CallOverlay
          call={activeCall}
          myUser={me}
          peerUser={users[activeCall.peerUserId]}
          minimized={callMinimized}
          onToggleMinimize={() => setCallMinimized((v) => !v)}
          onAccept={handleAcceptCall}
          onDecline={handleDeclineCall}
          onEnd={handleEndCall}
          callSoundsEnabled={prefs.callSounds}
        />
      )}

      {/* Transient Call Notice */}
      {callNotice && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl bg-[#14171E] border border-white/[0.12] text-xs font-medium text-white shadow-2xl flex items-center gap-2.5"
        >
          <Phone className="w-3.5 h-3.5 text-[#EF5338]" />
          <span>{callNotice}</span>
        </div>
      )}
    </div>
  );
}
