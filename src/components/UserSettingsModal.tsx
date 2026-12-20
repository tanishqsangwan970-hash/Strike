import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Award,
  Ban,
  Bell,
  BellOff,
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Globe,
  Headphones,
  Keyboard,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Palette,
  RotateCcw,
  Shield,
  Smartphone,
  Sparkles,
  Upload,
  User,
  UserCircle,
  Volume2,
  X,
} from 'lucide-react';
import { api, fileToDataUrl } from '../lib/api';
import { playPingSound } from '../lib/mentions';
import {
  ChatBackground,
  formatMessageTimestamp,
  getNotificationPermissionState,
  MessageDisplayMode,
  MessageFontSize,
  StrikeTheme,
  TimeFormatMode,
  UserPreferences,
} from '../lib/preferences';
import {
  ActivityKind,
  AuthUser,
  AVATAR_DECORATIONS,
  AVATAR_FRAMES,
  BANNER_GRADIENTS,
  formatActivityLabel,
  getGameBadgeMeta,
  getNameColorClass,
  hasPlanAccess,
  NAME_COLORS,
  PLAN_LABELS,
  PolicyPageId,
  POPULAR_GAMES,
  PROFILE_EFFECTS,
  PublicUser,
  Server,
  ShopItem,
  ShopItemCategory,
  STATUS_COLORS,
  STATUS_LABELS,
  UserStatus,
} from '../types';
import { Avatar, FlareBadge } from './Avatar';
import { ProfileEffectOverlay } from './ProfileEffectOverlay';

export type UserSettingsTab =
  | 'account'
  | 'profiles'
  | 'privacy'
  | 'devices'
  | 'flare'
  | 'appearance'
  | 'accessibility'
  | 'voice'
  | 'chat'
  | 'notifications'
  | 'activity'
  | 'keybinds'
  | 'language';

interface UserSettingsModalProps {
  me: AuthUser;
  users: Record<string, PublicUser>;
  servers: Server[];
  shopItems: ShopItem[];
  presetAvatars: string[];
  presetBanners: string[];
  prefs: UserPreferences;
  initialTab?: UserSettingsTab;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onResetPrefs: () => void;
  onUserUpdated: (me: AuthUser, user: PublicUser) => void;
  onOpenFlare: () => void;
  onOpenPolicy: (page: PolicyPageId) => void;
  onLogout: () => void;
  onClose: () => void;
}

const STATUS_OPTIONS: UserStatus[] = ['online', 'idle', 'dnd', 'invisible'];

const THEME_OPTIONS: Array<{
  id: StrikeTheme;
  label: string;
  desc: string;
  swatch: string;
  sidebarSwatch: string;
}> = [
  { id: 'dark', label: 'Slate Dark', desc: 'Default Strike balance', swatch: '#1C2029', sidebarSwatch: '#161920' },
  { id: 'midnight', label: 'Midnight', desc: 'Deep blue-black contrast', swatch: '#111626', sidebarSwatch: '#0D111E' },
  { id: 'amoled', label: 'Onyx Black', desc: 'Pure OLED dark surfaces', swatch: '#08090C', sidebarSwatch: '#030405' },
  { id: 'ash', label: 'Soft Ash', desc: 'Slightly lifted charcoal', swatch: '#252B38', sidebarSwatch: '#1F2430' },
];

const BACKGROUND_OPTIONS: Array<{
  id: ChatBackground;
  label: string;
  desc: string;
  preview: string;
}> = [
  { id: 'default', label: 'Default', desc: 'Clean solid slate', preview: '#1C2029' },
  {
    id: 'ember',
    label: 'Ember Glow',
    desc: 'Warm coral & amber wash',
    preview: 'radial-gradient(circle at 20% 20%, rgba(239,83,56,0.45), #1C2029 70%)',
  },
  {
    id: 'nebula',
    label: 'Nebula',
    desc: 'Soft indigo & violet mist',
    preview: 'radial-gradient(circle at 20% 20%, rgba(99,102,241,0.5), #141726 70%)',
  },
  {
    id: 'emerald',
    label: 'Emerald Dusk',
    desc: 'Deep forest aurora',
    preview: 'radial-gradient(circle at 20% 20%, rgba(16,185,129,0.45), #131E1D 70%)',
  },
  {
    id: 'ocean',
    label: 'Ocean Abyss',
    desc: 'Calm cyan & teal vignette',
    preview: 'radial-gradient(circle at 50% 0%, rgba(14,165,233,0.45), #111926 70%)',
  },
  {
    id: 'grid',
    label: 'Carbon Grid',
    desc: 'Crisp studio grid lines',
    preview:
      'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px), #1C2029',
  },
];

const LOCALE_OPTIONS = [
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)' },
  { id: 'en-IN', label: 'English (India)' },
  { id: 'es-ES', label: 'Español' },
  { id: 'fr-FR', label: 'Français' },
  { id: 'de-DE', label: 'Deutsch' },
  { id: 'ja-JP', label: '日本語' },
];

const KEYBIND_LIST = [
  { action: 'Close settings or modal', keys: ['Esc'] },
  { action: 'Send message', keys: ['Enter'] },
  { action: 'Add a line break', keys: ['Shift', 'Enter'] },
  { action: 'Open @mention autocomplete', keys: ['@'] },
  { action: 'Navigate @mention suggestions', keys: ['↑', '↓'] },
  { action: 'Select highlighted mention', keys: ['Tab'] },
  { action: 'Save message edit', keys: ['Enter'] },
  { action: 'Cancel message edit', keys: ['Esc'] },
];

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start sm:items-center justify-between gap-4 py-3.5 border-b border-white/[0.06] last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-white">{title}</div>
        {description && <p className="text-xs text-[#8B93A7] mt-0.5 leading-relaxed">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors ${
        checked ? 'bg-[#EF5338]' : 'bg-[#2C3342]'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-5">
      <h2 className="font-[var(--font-display)] text-2xl font-bold text-white tracking-tight">
        {title}
      </h2>
      {subtitle && <p className="text-sm text-[#8B93A7] mt-1">{subtitle}</p>}
    </div>
  );
}

function getBrowserSummary(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent;
  let browser = 'Web Browser';
  if (ua.includes('Edg/')) browser = 'Microsoft Edge';
  else if (ua.includes('Chrome/')) browser = 'Google Chrome';
  else if (ua.includes('Firefox/')) browser = 'Mozilla Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome')) browser = 'Safari';

  let os = 'Desktop';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`;
}

export function UserSettingsModal({
  me,
  users,
  servers,
  shopItems,
  presetAvatars,
  presetBanners,
  prefs,
  initialTab = 'account',
  onUpdatePrefs,
  onResetPrefs,
  onUserUpdated,
  onOpenFlare,
  onOpenPolicy,
  onLogout,
  onClose,
}: UserSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<UserSettingsTab>(initialTab);
  const [revealEmail, setRevealEmail] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Account quick status state
  const [quickCustomStatus, setQuickCustomStatus] = useState(me.customStatus || '');
  const [savingAccount, setSavingAccount] = useState(false);

  // Profile editor state
  const [displayName, setDisplayName] = useState(me.displayName);
  const [username, setUsername] = useState(me.username);
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl);
  const [avatarFrame, setAvatarFrame] = useState(me.avatarFrame || 'none');
  const [avatarDecoration, setAvatarDecoration] = useState(me.avatarDecoration || 'none');
  const [profileEffect, setProfileEffect] = useState(me.profileEffect || 'none');
  const [nameColor, setNameColor] = useState(me.nameColor || 'default');
  const [bannerColor, setBannerColor] = useState(me.bannerColor);
  const [bannerGradient, setBannerGradient] = useState(me.bannerGradient || 'none');
  const [profileBadge, setProfileBadge] = useState(me.profileBadge || '');
  const [pronouns, setPronouns] = useState(me.pronouns);
  const [bio, setBio] = useState(me.bio);
  const [customStatus, setCustomStatus] = useState(me.customStatus);
  const [status, setStatus] = useState<UserStatus>(me.status);
  const [uploading, setUploading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Game activity & collection state
  const [actName, setActName] = useState(me.activity?.name || '');
  const [actKind, setActKind] = useState<ActivityKind>(me.activity?.kind || 'playing');
  const [actDetails, setActDetails] = useState(me.activity?.details || '');
  const [collectionDraft, setCollectionDraft] = useState<string[]>(me.gameCollection || []);
  const [newGameInput, setNewGameInput] = useState('');
  const [savingActivity, setSavingActivity] = useState(false);

  // Privacy: block search
  const [blockSearch, setBlockSearch] = useState('');

  // Notifications permission
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState(),
  );

  // Voice & Video devices + Mic Test
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [deviceError, setDeviceError] = useState('');
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const micTestStreamRef = useRef<MediaStream | null>(null);
  const micTestCtxRef = useRef<AudioContext | null>(null);
  const micTestRafRef = useRef<number | null>(null);

  const isOwner = Boolean(me.isOwner);
  const canCustomizeTheme = isOwner || me.plan !== 'free';
  const maxBio = me.plan === 'flare' || isOwner ? 380 : 190;
  const ownedItemIds = useMemo(() => new Set(me.ownedItemIds || []), [me.ownedItemIds]);

  function hasShopUnlock(category: ShopItemCategory, rewardValue: string): boolean {
    if (isOwner) return true;
    return shopItems.some(
      (item) => ownedItemIds.has(item.id) && item.category === category && item.rewardValue === rewardValue,
    );
  }

  const availableBadges = useMemo(
    () =>
      Array.from(
        new Set(
          shopItems
            .filter((item) => item.category === 'badge' && (isOwner || ownedItemIds.has(item.id)))
            .map((item) => item.rewardValue),
        ),
      ),
    [shopItems, isOwner, ownedItemIds],
  );

  // Keep synced when `me` updates
  useEffect(() => {
    setDisplayName(me.displayName);
    setUsername(me.username);
    setAvatarUrl(me.avatarUrl);
    setAvatarFrame(me.avatarFrame || 'none');
    setAvatarDecoration(me.avatarDecoration || 'none');
    setProfileEffect(me.profileEffect || 'none');
    setNameColor(me.nameColor || 'default');
    setBannerColor(me.bannerColor);
    setBannerGradient(me.bannerGradient || 'none');
    setProfileBadge(me.profileBadge || '');
    setPronouns(me.pronouns);
    setBio(me.bio);
    setCustomStatus(me.customStatus);
    setQuickCustomStatus(me.customStatus || '');
    setStatus(me.status);
  }, [me]);

  // Flash notice helper
  function showNotice(kind: 'ok' | 'err', text: string) {
    setNotice({ kind, text });
    window.setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 3200);
  }

  // Escape key closes modal
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (confirmLogout) setConfirmLogout(false);
        else onClose();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, confirmLogout]);

  // Stop mic test cleanly
  function stopMicTest() {
    if (micTestRafRef.current !== null) {
      cancelAnimationFrame(micTestRafRef.current);
      micTestRafRef.current = null;
    }
    if (micTestStreamRef.current) {
      micTestStreamRef.current.getTracks().forEach((t) => t.stop());
      micTestStreamRef.current = null;
    }
    if (micTestCtxRef.current) {
      void micTestCtxRef.current.close().catch(() => {});
      micTestCtxRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  }

  useEffect(() => {
    return () => stopMicTest();
  }, []);

  // Load media devices when Voice tab opens
  useEffect(() => {
    if (activeTab !== 'voice') {
      stopMicTest();
      return;
    }
    let cancelled = false;
    async function loadDevices() {
      if (!navigator.mediaDevices?.enumerateDevices) {
        setDeviceError('Media device listing is not supported in this browser.');
        return;
      }
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if (cancelled) return;
        setAudioInputs(list.filter((d) => d.kind === 'audioinput'));
        setAudioOutputs(list.filter((d) => d.kind === 'audiooutput'));
        setVideoInputs(list.filter((d) => d.kind === 'videoinput'));
        setDeviceError('');
      } catch {
        if (!cancelled) setDeviceError('Unable to list microphones or speakers.');
      }
    }
    void loadDevices();
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  async function toggleMicTest() {
    if (micTesting) {
      stopMicTest();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setDeviceError('Microphone testing is not supported in this browser.');
      return;
    }
    setDeviceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: prefs.inputDeviceId ? { ideal: prefs.inputDeviceId } : undefined,
          echoCancellation: prefs.echoCancellation,
          noiseSuppression: prefs.noiseSuppression,
          autoGainControl: prefs.autoGainControl,
        },
      });
      micTestStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      micTestCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setMicTesting(true);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const scaled = Math.min(100, Math.round((avg / 110) * prefs.inputVolume));
        setMicLevel(scaled);
        micTestRafRef.current = requestAnimationFrame(tick);
      };
      tick();

      // Re-enumerate so labels populate after permission grant
      const list = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(list.filter((d) => d.kind === 'audioinput'));
      setAudioOutputs(list.filter((d) => d.kind === 'audiooutput'));
      setVideoInputs(list.filter((d) => d.kind === 'videoinput'));
    } catch {
      setDeviceError('Microphone permission denied or no microphone available.');
      stopMicTest();
    }
  }

  async function handleQuickStatusUpdate(nextStatus: UserStatus) {
    setSavingAccount(true);
    try {
      const res = await api.updateProfile({ status: nextStatus });
      onUserUpdated(res.me, res.user);
      showNotice('ok', `Status updated to ${STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleSaveCustomStatus() {
    setSavingAccount(true);
    try {
      const res = await api.updateProfile({ customStatus: quickCustomStatus.trim() });
      onUserUpdated(res.me, res.user);
      showNotice('ok', 'Custom status saved.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not save custom status.');
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      showNotice('err', 'Profile image must be smaller than 3 MB.');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, file.name);
      setAvatarUrl(uploaded.url);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not upload avatar.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        avatarUrl,
        avatarFrame,
        avatarDecoration,
        profileEffect,
        nameColor,
        bannerColor,
        bannerGradient,
        profileBadge,
        pronouns: pronouns.trim(),
        bio: bio.trim(),
        customStatus: customStatus.trim(),
        status,
        completeProfile: true,
      });
      onUserUpdated(res.me, res.user);
      showNotice('ok', 'Profile changes saved.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveActivity(nextActivity: { name: string; kind: ActivityKind; details?: string } | null) {
    setSavingActivity(true);
    try {
      const res = await api.updateProfile({
        activity: nextActivity
          ? {
              name: nextActivity.name.trim(),
              kind: nextActivity.kind,
              details: nextActivity.details?.trim() || undefined,
              startedAt: new Date().toISOString(),
            }
          : null,
      });
      onUserUpdated(res.me, res.user);
      if (nextActivity) {
        setActName(nextActivity.name);
        setActKind(nextActivity.kind);
        setActDetails(nextActivity.details || '');
        showNotice('ok', `Now showing: ${formatActivityLabel(res.me.activity)}`);
      } else {
        setActName('');
        setActDetails('');
        showNotice('ok', 'Activity cleared.');
      }
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update activity.');
    } finally {
      setSavingActivity(false);
    }
  }

  async function handleSaveGameCollection(nextList: string[]) {
    setSavingActivity(true);
    try {
      const res = await api.updateProfile({ gameCollection: nextList });
      onUserUpdated(res.me, res.user);
      setCollectionDraft(res.me.gameCollection || []);
      showNotice('ok', 'Game Collection updated.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update Game Collection.');
    } finally {
      setSavingActivity(false);
    }
  }

  async function handleRequestDesktopNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      showNotice('err', 'Desktop notifications are not supported in this browser.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        onUpdatePrefs({ desktopNotifications: true });
        showNotice('ok', 'Desktop notifications enabled.');
      } else if (result === 'denied') {
        onUpdatePrefs({ desktopNotifications: false });
        showNotice('err', 'Notification permission was blocked by your browser.');
      }
    } catch {
      showNotice('err', 'Could not request notification permission.');
    }
  }

  function handleTestNotification() {
    playPingSound();
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('Strike', {
          body: 'Notifications are working! You will be alerted when someone pings you.',
        });
        showNotice('ok', 'Sent a test notification.');
        return;
      } catch {
        // Fallback notice below
      }
    }
    showNotice('ok', 'Played test ping sound.');
  }

  function copyUserId() {
    void navigator.clipboard?.writeText(me.id);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  }

  function maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return '••••••••';
    return `${'*'.repeat(Math.min(local.length, 8))}@${domain}`;
  }

  function toggleMutedServer(serverId: string) {
    const set = new Set(prefs.mutedServerIds);
    if (set.has(serverId)) set.delete(serverId);
    else set.add(serverId);
    onUpdatePrefs({ mutedServerIds: Array.from(set) });
  }

  function toggleBlockedUser(userId: string) {
    const set = new Set(prefs.blockedUserIds);
    if (set.has(userId)) set.delete(userId);
    else set.add(userId);
    onUpdatePrefs({ blockedUserIds: Array.from(set) });
  }

  const blockableCandidates = useMemo(() => {
    const q = blockSearch.trim().toLowerCase();
    return Object.values(users).filter((u) => {
      if (u.id === me.id) return false;
      if (prefs.blockedUserIds.includes(u.id)) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q)
      );
    });
  }, [users, me.id, prefs.blockedUserIds, blockSearch]);

  const activeGradient =
    BANNER_GRADIENTS.find((g) => g.id === bannerGradient && g.value !== 'none')?.value || null;
  const accountGradient =
    BANNER_GRADIENTS.find((g) => g.id === me.bannerGradient && g.value !== 'none')?.value || null;

  const navGroups: Array<{
    heading: string;
    items: Array<{ id: UserSettingsTab; label: string; icon: React.ReactNode }>;
  }> = [
    {
      heading: 'User Settings',
      items: [
        { id: 'account', label: 'My Account', icon: <User className="w-4 h-4" /> },
        { id: 'profiles', label: 'Profiles', icon: <UserCircle className="w-4 h-4" /> },
        { id: 'privacy', label: 'Privacy & Safety', icon: <Shield className="w-4 h-4" /> },
        { id: 'devices', label: 'Devices & Session', icon: <Smartphone className="w-4 h-4" /> },
      ],
    },
    {
      heading: 'Billing Settings',
      items: [
        { id: 'flare', label: 'Strike Flare', icon: <Flame className="w-4 h-4 text-[#F59E0B]" /> },
      ],
    },
    {
      heading: 'App Settings',
      items: [
        { id: 'appearance', label: 'Appearance', icon: <Palette className="w-4 h-4" /> },
        { id: 'accessibility', label: 'Accessibility', icon: <Accessibility className="w-4 h-4" /> },
        { id: 'voice', label: 'Voice & Video', icon: <Mic className="w-4 h-4" /> },
        { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
        { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
        { id: 'activity', label: 'Game Activity', icon: <Gamepad2 className="w-4 h-4 text-[#4ADE80]" /> },
        { id: 'keybinds', label: 'Keybinds', icon: <Keyboard className="w-4 h-4" /> },
        { id: 'language', label: 'Language & Time', icon: <Globe className="w-4 h-4" /> },
      ],
    },
  ];

  const allFlatTabs = navGroups.flatMap((g) => g.items);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User Settings"
      className="fixed inset-0 z-50 bg-[#1C2029] flex flex-col md:flex-row overflow-hidden"
    >
      {/* Mobile top bar + horizontal tabs */}
      <div className="md:hidden bg-[#161920] border-b border-white/[0.06] shrink-0">
        <div className="flex items-center justify-between px-4 h-12">
          <div className="flex items-center gap-2 min-w-0">
            <Avatar src={me.avatarUrl} name={me.displayName} size="xs" frame={me.avatarFrame} />
            <span className="text-sm font-semibold text-white truncate">User Settings</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              aria-label="Log out"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#F87171] hover:bg-[#DC2626]/15"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto strike-scroll px-3 pb-2.5">
          {allFlatTabs.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#EF5338] text-white'
                    : 'text-[#8B93A7] bg-white/[0.04] hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Discord-style left navigation sidebar */}
      <aside className="hidden md:flex w-[240px] lg:w-[264px] bg-[#161920] border-r border-white/[0.06] flex-col shrink-0">
        <div className="flex-1 overflow-y-auto strike-scroll px-3 py-6 space-y-5">
          {navGroups.map((group, idx) => (
            <div key={group.heading} className={idx > 0 ? 'pt-3 border-t border-white/[0.06]' : ''}>
              <div className="px-2.5 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6B7488]">
                {group.heading}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-sm font-medium transition-colors text-left ${
                        active
                          ? 'bg-white/[0.11] text-white'
                          : 'text-[#8B93A7] hover:text-[#E8ECF2] hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className={active ? 'text-white' : 'text-[#6B7488]'}>{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="pt-3 border-t border-white/[0.06] space-y-0.5">
            <div className="px-2.5 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6B7488]">
              Policies
            </div>
            {(
              [
                ['pricing', 'Pricing'],
                ['contact', 'Contact'],
                ['privacy', 'Privacy Policy'],
                ['terms', 'Terms'],
              ] as Array<[PolicyPageId, string]>
            ).map(([page, label]) => (
              <button
                key={page}
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPolicy(page);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#8B93A7] hover:text-white hover:bg-white/[0.04] transition-colors"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-sm font-medium text-[#F87171] hover:bg-[#DC2626]/15 transition-colors"
            >
              <span>Log Out</span>
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 overflow-y-auto strike-scroll relative">
        {/* Desktop ESC close button */}
        <div className="hidden md:flex flex-col items-center gap-1 fixed top-6 right-7 z-20">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close User Settings"
            className="w-10 h-10 rounded-full border border-white/[0.16] bg-[#161920]/90 flex items-center justify-center text-[#CBD2DF] hover:text-white hover:border-white/[0.35] hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="text-[10px] font-mono font-semibold text-[#8B93A7] tracking-wider">ESC</span>
        </div>

        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-10 md:pr-24 pb-20">
          {/* Status Notice */}
          {notice && (
            <div
              role="status"
              className={`mb-5 px-4 py-2.5 rounded-xl text-xs font-medium border flex items-center justify-between gap-3 ${
                notice.kind === 'ok'
                  ? 'bg-[#10B981]/15 border-[#10B981]/35 text-[#6EE7B7]'
                  : 'bg-[#DC2626]/15 border-[#DC2626]/35 text-[#FCA5A5]'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* MY ACCOUNT */}
          {activeTab === 'account' && (
            <div className="space-y-6">
              <SectionHeading
                title="My Account"
                subtitle="Manage your Strike identity, login details, and online presence."
              />

              <div className="rounded-2xl bg-[#12141A] border border-white/[0.08] overflow-hidden shadow-xl">
                <div
                  className="h-24 w-full"
                  style={
                    accountGradient
                      ? { backgroundImage: accountGradient }
                      : { backgroundColor: me.bannerColor || '#1E222B' }
                  }
                />
                <div className="px-5 pb-5">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 -mt-10 mb-5">
                    <div className="flex items-end gap-3.5 min-w-0">
                      <Avatar
                        src={me.avatarUrl}
                        name={me.displayName}
                        size="xl"
                        frame={me.avatarFrame}
                        status={me.status}
                        showStatus
                        ringColor="border-[#12141A]"
                      />
                      <div className="pb-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-lg font-bold truncate ${getNameColorClass(me.nameColor)}`}>
                            {me.displayName}
                          </span>
                          <FlareBadge plan={me.plan} size="xs" />
                          {isOwner && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F59E0B]/20 text-[10px] font-semibold text-[#FDE68A]">
                              <Crown className="w-3 h-3" />
                              Owner
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[#8B93A7]">
                          @{me.username}#{me.tag}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profiles')}
                      className="px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white transition-colors shrink-0 self-start sm:self-auto"
                    >
                      Edit User Profile
                    </button>
                  </div>

                  <div className="rounded-xl bg-[#181B23] border border-white/[0.06] divide-y divide-white/[0.06] px-4">
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7488]">
                          Display Name
                        </div>
                        <div className="text-sm text-white truncate mt-0.5">{me.displayName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('profiles')}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white shrink-0"
                      >
                        Edit
                      </button>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7488]">
                          Username
                        </div>
                        <div className="text-sm font-mono text-white truncate mt-0.5">
                          @{me.username}#{me.tag}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('profiles')}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white shrink-0"
                      >
                        Edit
                      </button>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7488]">
                          Email
                        </div>
                        <div className="text-sm text-white font-mono truncate mt-0.5">
                          {revealEmail ? me.email : maskEmail(me.email)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRevealEmail((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white shrink-0"
                      >
                        {revealEmail ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{revealEmail ? 'Hide' : 'Reveal'}</span>
                      </button>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7488]">
                          User ID
                        </div>
                        <div className="text-xs font-mono text-[#CBD2DF] truncate mt-0.5">{me.id}</div>
                      </div>
                      <button
                        type="button"
                        onClick={copyUserId}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white shrink-0"
                      >
                        {copiedId ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Status & Custom Status */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Online Status</h3>
                  <p className="text-xs text-[#8B93A7] mt-0.5">Choose how friends and server members see you.</p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STATUS_OPTIONS.map((opt) => {
                    const active = me.status === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={savingAccount}
                        onClick={() => void handleQuickStatusUpdate(opt)}
                        className={`px-3 py-2.5 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                          active
                            ? 'bg-[#EF5338]/15 border-[#EF5338]/50 text-white'
                            : 'bg-[#12141A] border-white/[0.06] text-[#CBD2DF] hover:border-white/[0.18]'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_COLORS[opt]}`} />
                        <span className="text-xs font-medium truncate">{STATUS_LABELS[opt]}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={quickCustomStatus}
                    onChange={(e) => setQuickCustomStatus(e.target.value)}
                    maxLength={60}
                    placeholder="Set a custom status (e.g. Working on something cool)…"
                    className="flex-1 h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingAccount}
                    onClick={() => void handleSaveCustomStatus()}
                    className="px-4 h-10 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-xs font-semibold text-white transition-colors shrink-0"
                  >
                    Save Status
                  </button>
                </div>
              </div>

              {/* Account Security info */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Sign-In Method</h3>
                <p className="text-xs text-[#8B93A7] leading-relaxed">
                  Your account uses passwordless email one-time codes (OTP). No password is stored. Sessions stay active safely in your browser until you log out.
                </p>
                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmLogout(true)}
                    className="px-4 py-2 rounded-lg border border-[#DC2626]/40 text-xs font-semibold text-[#F87171] hover:bg-[#DC2626]/15 transition-colors"
                  >
                    Log Out of This Device
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PROFILES */}
          {activeTab === 'profiles' && (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-6">
              <SectionHeading
                title="Profiles"
                subtitle="Customize your avatar, banner, bio, pronouns, and style across Strike."
              />

              {/* Live preview card */}
              <div className="rounded-2xl bg-[#12141A] border border-white/[0.08] overflow-hidden">
                <div
                  className="h-24 w-full relative overflow-hidden"
                  style={
                    activeGradient
                      ? { backgroundImage: activeGradient }
                      : { backgroundColor: bannerColor || '#1E222B' }
                  }
                >
                  <ProfileEffectOverlay effect={profileEffect} />
                </div>
                <div className="px-5 pb-4">
                  <div className="-mt-9 flex items-end justify-between gap-3 relative z-[2]">
                    <Avatar
                      src={avatarUrl}
                      name={displayName || me.displayName}
                      size="xl"
                      frame={avatarFrame}
                      decoration={avatarDecoration}
                      status={status}
                      showStatus
                      ringColor="border-[#12141A]"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Uploading…' : 'Upload Avatar'}</span>
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                    <span className={`text-base font-bold ${getNameColorClass(nameColor)}`}>
                      {displayName || me.displayName}
                    </span>
                    <FlareBadge plan={me.plan} size="xs" />
                    {profileBadge && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-medium text-[#E8ECF2]">
                        <Award className="w-3 h-3 text-[#F59E0B]" />
                        {profileBadge}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-[#8B93A7]">
                    @{username || me.username}#{me.tag}
                    {pronouns && <span className="ml-2 font-sans text-[#CBD2DF]">· {pronouns}</span>}
                  </div>
                  {customStatus && (
                    <div className="text-xs text-[#CBD2DF] mt-1.5">{customStatus}</div>
                  )}
                  <p className="text-xs text-[#A3ABC0] mt-2 whitespace-pre-wrap leading-relaxed">
                    {bio.trim() || 'No bio written yet.'}
                  </p>
                </div>
              </div>

              {/* Preset Avatars */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#8B93A7]">
                  Preset Avatars
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {presetAvatars.map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setAvatarUrl(src)}
                      className={`rounded-full p-0.5 border-2 transition-colors ${
                        avatarUrl === src ? 'border-[#EF5338]' : 'border-transparent hover:border-white/30'
                      }`}
                    >
                      <Avatar src={src} name="Preset" size="md" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Fields */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#CBD2DF]">Display Name</span>
                    <input
                      type="text"
                      required
                      maxLength={32}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#CBD2DF]">Username</span>
                    <input
                      type="text"
                      required
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm font-mono text-white focus:border-[#EF5338] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#CBD2DF]">Pronouns</span>
                    <input
                      type="text"
                      maxLength={32}
                      placeholder="e.g. he/him, she/her, they/them"
                      value={pronouns}
                      onChange={(e) => setPronouns(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#CBD2DF]">Custom Status</span>
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="What are you up to?"
                      value={customStatus}
                      onChange={(e) => setCustomStatus(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="space-y-1.5 block">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD2DF]">Bio / About Me</span>
                    <span className="text-[11px] font-mono text-[#6B7488] tabular-nums">
                      {bio.length}/{maxBio}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={maxBio}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell people a bit about yourself…"
                    className="w-full p-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none resize-none"
                  />
                </label>
              </div>

              {/* Colors, Gradients, Frames, Name colors, Badges */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-5">
                <div className="space-y-2">
                  <span className="text-xs font-medium text-[#CBD2DF]">Banner Color</span>
                  <div className="flex flex-wrap gap-2">
                    {presetBanners.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => {
                          setBannerColor(color);
                          setBannerGradient('none');
                        }}
                        style={{ backgroundColor: color }}
                        aria-label={`Banner color ${color}`}
                        className={`w-9 h-9 rounded-lg border-2 transition-transform ${
                          bannerGradient === 'none' && bannerColor === color
                            ? 'border-white scale-105'
                            : 'border-white/10'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-[#CBD2DF]">Banner Gradient</span>
                  <div className="flex flex-wrap gap-2">
                    {BANNER_GRADIENTS.map((g) => {
                      const unlocked =
                        g.id === 'none' ||
                        isOwner ||
                        hasPlanAccess(me.plan, g.minPlan) ||
                        hasShopUnlock('banner', g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setBannerGradient(g.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            bannerGradient === g.id
                              ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                              : unlocked
                                ? 'border-white/[0.08] bg-[#12141A] text-[#CBD2DF] hover:border-white/25'
                                : 'border-white/[0.04] bg-[#12141A]/50 text-[#6B7488] cursor-not-allowed'
                          }`}
                        >
                          {!unlocked && <Lock className="w-3 h-3" />}
                          <span>{g.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-[#CBD2DF]">Avatar Ring</span>
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_FRAMES.map((frame) => {
                      const unlocked =
                        frame.id === 'none' ||
                        isOwner ||
                        hasPlanAccess(me.plan, frame.minPlan) ||
                        hasShopUnlock('frame', frame.id);
                      return (
                        <button
                          key={frame.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setAvatarFrame(frame.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            avatarFrame === frame.id
                              ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                              : unlocked
                                ? 'border-white/[0.08] bg-[#12141A] text-[#CBD2DF] hover:border-white/25'
                                : 'border-white/[0.04] bg-[#12141A]/50 text-[#6B7488] cursor-not-allowed'
                          }`}
                        >
                          {!unlocked && <Lock className="w-3 h-3" />}
                          <span>{frame.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#CBD2DF]">
                      Animated Avatar Decoration
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF7A2F]/15 text-[10px] font-semibold text-[#FF9B5C]">
                      <Flame className="w-2.5 h-2.5" />
                      Flare Perk
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_DECORATIONS.map((deco) => {
                      const unlocked =
                        deco.id === 'none' ||
                        isOwner ||
                        hasPlanAccess(me.plan, deco.minPlan);
                      return (
                        <button
                          key={deco.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setAvatarDecoration(deco.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            avatarDecoration === deco.id
                              ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                              : unlocked
                                ? 'border-white/[0.08] bg-[#12141A] text-[#CBD2DF] hover:border-white/25'
                                : 'border-white/[0.04] bg-[#12141A]/50 text-[#6B7488] cursor-not-allowed'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: deco.previewColor }}
                          />
                          {!unlocked && <Lock className="w-3 h-3" />}
                          <span>{deco.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#CBD2DF]">
                      Animated Profile Effect
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF7A2F]/15 text-[10px] font-semibold text-[#FF9B5C]">
                      <Sparkles className="w-2.5 h-2.5" />
                      Flare Perk
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PROFILE_EFFECTS.map((fx) => {
                      const unlocked =
                        fx.id === 'none' ||
                        isOwner ||
                        hasPlanAccess(me.plan, fx.minPlan);
                      const active = profileEffect === fx.id;
                      return (
                        <button
                          key={fx.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setProfileEffect(fx.id)}
                          className={`rounded-xl border p-2 text-left transition-colors ${
                            active
                              ? 'border-[#EF5338] bg-[#EF5338]/15'
                              : unlocked
                                ? 'border-white/[0.08] bg-[#12141A] hover:border-white/25'
                                : 'border-white/[0.04] bg-[#12141A]/50 opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <div
                            className="h-9 rounded-lg relative overflow-hidden mb-1.5 border border-white/[0.08]"
                            style={{ background: fx.previewBg }}
                          >
                            <ProfileEffectOverlay effect={fx.id} />
                            {!unlocked && (
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/70 text-[#CBD2DF] flex items-center justify-center">
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-semibold text-white truncate">
                            {fx.label}
                          </div>
                          <div className="text-[10px] text-[#8B93A7] truncate">
                            {fx.minPlan === 'free'
                              ? 'Free'
                              : fx.minPlan === 'flare_basic'
                                ? 'Flare Basic'
                                : 'Flare'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-[#CBD2DF]">Name Color</span>
                  <div className="flex flex-wrap gap-2">
                    {NAME_COLORS.map((color) => {
                      const unlocked =
                        color.id === 'default' ||
                        isOwner ||
                        hasPlanAccess(me.plan, color.minPlan) ||
                        hasShopUnlock('name_color', color.id);
                      return (
                        <button
                          key={color.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setNameColor(color.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            nameColor === color.id
                              ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                              : unlocked
                                ? 'border-white/[0.08] bg-[#12141A] text-[#CBD2DF] hover:border-white/25'
                                : 'border-white/[0.04] bg-[#12141A]/50 text-[#6B7488] cursor-not-allowed'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: color.swatch }}
                          />
                          {!unlocked && <Lock className="w-3 h-3" />}
                          <span>{color.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {availableBadges.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#CBD2DF]">Equipped Profile Badge</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setProfileBadge('')}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                          !profileBadge
                            ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                            : 'border-white/[0.08] bg-[#12141A] text-[#CBD2DF]'
                        }`}
                      >
                        None
                      </button>
                      {availableBadges.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setProfileBadge(b)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                            profileBadge === b
                              ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                              : 'border-white/[0.08] bg-[#12141A] text-[#CBD2DF]'
                          }`}
                        >
                          <Award className="w-3 h-3 text-[#F59E0B]" />
                          <span>{b}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 rounded-xl bg-[#EF5338] hover:bg-[#F2674E] text-sm font-semibold text-white transition-colors"
                >
                  {savingProfile ? 'Saving…' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          )}

          {/* PRIVACY & SAFETY */}
          {activeTab === 'privacy' && (
            <div className="space-y-6">
              <SectionHeading
                title="Privacy & Safety"
                subtitle="Control who can reach you and manage blocked members on this device."
              />

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Allow direct messages from server members"
                  description="Preference for receiving direct message notifications from people who share a server with you."
                >
                  <Toggle
                    checked={prefs.allowDmsFromServers}
                    onChange={(v) => onUpdatePrefs({ allowDmsFromServers: v })}
                    label="Allow direct messages from server members"
                  />
                </SettingRow>
                <SettingRow
                  title="Hide sensitive image previews"
                  description="Collapse attached images behind a click-to-reveal prompt when you prefer extra caution."
                >
                  <Toggle
                    checked={prefs.filterExplicitPreview}
                    onChange={(v) => onUpdatePrefs({ filterExplicitPreview: v })}
                    label="Hide sensitive image previews"
                  />
                </SettingRow>
              </div>

              {/* Blocked Users */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Ban className="w-4 h-4 text-[#F87171]" />
                      <span>Blocked Users</span>
                    </h3>
                    <p className="text-xs text-[#8B93A7] mt-0.5">
                      Messages from blocked users are hidden in your chat view and won't trigger sounds or toasts.
                    </p>
                  </div>
                </div>

                {prefs.blockedUserIds.length === 0 ? (
                  <p className="text-xs text-[#6B7488] py-2">You haven't blocked anyone.</p>
                ) : (
                  <div className="space-y-2">
                    {prefs.blockedUserIds.map((uid) => {
                      const u = users[uid];
                      return (
                        <div
                          key={uid}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#12141A] border border-white/[0.06]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={u?.avatarUrl} name={u?.displayName || 'User'} size="sm" />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-white truncate">
                                {u?.displayName || 'Unknown user'}
                              </div>
                              <div className="text-[11px] font-mono text-[#6B7488] truncate">
                                {u ? `@${u.username}#${u.tag}` : uid}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleBlockedUser(uid)}
                            className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white shrink-0"
                          >
                            Unblock
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <input
                    type="text"
                    value={blockSearch}
                    onChange={(e) => setBlockSearch(e.target.value)}
                    placeholder="Search known members to block…"
                    className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                  />
                  {blockSearch.trim() && (
                    <div className="max-h-40 overflow-y-auto strike-scroll space-y-1">
                      {blockableCandidates.slice(0, 6).map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#12141A]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar src={u.avatarUrl} name={u.displayName} size="xs" />
                            <span className="text-xs text-white truncate">{u.displayName}</span>
                            <span className="text-[11px] font-mono text-[#6B7488] truncate">
                              @{u.username}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              toggleBlockedUser(u.id);
                              setBlockSearch('');
                            }}
                            className="px-2.5 py-1 rounded bg-[#DC2626]/20 hover:bg-[#DC2626]/35 text-[11px] font-semibold text-[#FCA5A5] shrink-0"
                          >
                            Block
                          </button>
                        </div>
                      ))}
                      {blockableCandidates.length === 0 && (
                        <p className="text-xs text-[#6B7488] px-2 py-1">No matching members found.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* DEVICES & SESSION */}
          {activeTab === 'devices' && (
            <div className="space-y-6">
              <SectionHeading
                title="Devices & Session"
                subtitle="Your active session stays signed in securely on this browser until you log out."
              />

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-[#10B981]/15 text-[#4ADE80] flex items-center justify-center shrink-0">
                  <Monitor className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-white">{getBrowserSummary()}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#10B981]/15 text-[10px] font-semibold text-[#6EE7B7]">
                      Active Now
                    </span>
                  </div>
                  <p className="text-xs text-[#8B93A7]">
                    Signed in as <span className="text-[#CBD2DF] font-mono">{me.email}</span>
                  </p>
                  <p className="text-[11px] text-[#6B7488]">
                    Session persists automatically when you close and reopen your browser (up to 90 days).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmLogout(true)}
                  className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white transition-colors"
                >
                  Log Out This Session
                </button>
              </div>
            </div>
          )}

          {/* STRIKE FLARE */}
          {activeTab === 'flare' && (
            <div className="space-y-6">
              <SectionHeading
                title="Strike Flare"
                subtitle="Your subscription tier, server boosts, and Sparks wallet."
              />

              <div className="rounded-2xl bg-gradient-to-br from-[#EF5338]/20 via-[#181B23] to-[#12141A] border border-[#EF5338]/30 p-6 space-y-4">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#FFB4A3]">
                      Current Plan
                    </div>
                    <div className="text-2xl font-bold text-white flex items-center gap-2">
                      <Flame className="w-6 h-6 text-[#EF5338]" />
                      <span>{PLAN_LABELS[me.plan]}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFlare();
                    }}
                    className="px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white transition-colors"
                  >
                    Open Flare Hub
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 pt-2">
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] p-4">
                    <div className="flex items-center gap-2 text-xs text-[#8B93A7]">
                      <Sparkles className="w-4 h-4 text-[#F59E0B]" />
                      <span>Sparks Balance</span>
                    </div>
                    <div className="text-xl font-bold text-white mt-1 tabular-nums">
                      {isOwner ? '∞ Unlimited' : (me.sparks || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/25 border border-white/[0.06] p-4">
                    <div className="flex items-center gap-2 text-xs text-[#8B93A7]">
                      <Flame className="w-4 h-4 text-[#EF5338]" />
                      <span>Available Server Boosts</span>
                    </div>
                    <div className="text-xl font-bold text-white mt-1 tabular-nums">
                      {me.availableBoosts || 0}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* APPEARANCE */}
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <SectionHeading
                title="Appearance"
                subtitle="Adjust theme darkness, chat spacing, and text sizing."
              />

              {/* Live Preview */}
              <div className="rounded-2xl bg-[#1C2029] border border-white/[0.08] p-4 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7488]">
                  Message Preview
                </div>
                <div className={prefs.messageDisplay === 'compact' ? 'space-y-1' : 'space-y-3'}>
                  {[
                    {
                      author: me.displayName,
                      text: 'Hey everyone! Checking out the new Strike settings layout.',
                      time: formatMessageTimestamp(new Date().toISOString(), prefs.timeFormat, prefs.locale),
                    },
                    {
                      author: 'Aiden',
                      text: 'Cozy and compact modes both look super crisp right now.',
                      time: formatMessageTimestamp(new Date().toISOString(), prefs.timeFormat, prefs.locale),
                    },
                  ].map((sample, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      {(prefs.messageDisplay === 'cozy' || prefs.showAvatarsInCompact) && (
                        <Avatar src={i === 0 ? me.avatarUrl : undefined} name={sample.author} size={prefs.messageDisplay === 'compact' ? 'xs' : 'md'} />
                      )}
                      <div className="min-w-0 flex-1">
                        {prefs.messageDisplay === 'cozy' ? (
                          <>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white">{sample.author}</span>
                              <span className="text-[11px] font-mono text-[#6B7488] tabular-nums">
                                {sample.time}
                              </span>
                            </div>
                            <p
                              className={`text-[#D8DEE9] leading-relaxed ${
                                prefs.fontSize === 'small'
                                  ? 'text-[13px]'
                                  : prefs.fontSize === 'large'
                                    ? 'text-[17px]'
                                    : 'text-[15px]'
                              }`}
                            >
                              {sample.text}
                            </p>
                          </>
                        ) : (
                          <p
                            className={`text-[#D8DEE9] leading-snug ${
                              prefs.fontSize === 'small'
                                ? 'text-[13px]'
                                : prefs.fontSize === 'large'
                                  ? 'text-[17px]'
                                  : 'text-[14px]'
                            }`}
                          >
                            <span className="text-[10px] font-mono text-[#6B7488] mr-2 tabular-nums">
                              {new Date().toLocaleTimeString(prefs.locale, {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: prefs.timeFormat === '12h',
                              })}
                            </span>
                            <span className="font-semibold text-white mr-1.5">{sample.author}:</span>
                            {sample.text}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Themes (Flare Basic+ or Owner) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#8B93A7]">
                    Color Theme
                  </div>
                  {!canCustomizeTheme && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF7A2F]/15 text-[10px] font-semibold text-[#FF9B5C]">
                      <Flame className="w-2.5 h-2.5" />
                      Flare Basic required
                    </span>
                  )}
                </div>

                {!canCustomizeTheme && (
                  <div className="rounded-xl bg-[#FF7A2F]/10 border border-[#FF7A2F]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[#FDE6D2]">
                      Unlock custom color themes and chat backgrounds with{' '}
                      <span className="font-semibold text-white">Flare Basic</span> or higher.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenFlare();
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white whitespace-nowrap"
                    >
                      Get Flare
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {THEME_OPTIONS.map((t) => {
                    const locked = t.id !== 'dark' && !canCustomizeTheme;
                    const active = (canCustomizeTheme ? prefs.theme : 'dark') === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          if (locked) {
                            showNotice('err', 'Flare Basic or higher is required for custom themes.');
                            return;
                          }
                          onUpdatePrefs({ theme: t.id });
                        }}
                        className={`rounded-xl border p-3 text-left transition-colors relative ${
                          active
                            ? 'border-[#EF5338] bg-[#EF5338]/10'
                            : locked
                              ? 'border-white/[0.05] bg-[#181B23]/60 opacity-65 hover:opacity-85'
                              : 'border-white/[0.08] bg-[#181B23] hover:border-white/25'
                        }`}
                      >
                        <div className="h-10 rounded-lg overflow-hidden border border-white/[0.1] flex mb-2 relative">
                          <div className="w-1/3 h-full" style={{ backgroundColor: t.sidebarSwatch }} />
                          <div className="flex-1 h-full" style={{ backgroundColor: t.swatch }} />
                          {locked && (
                            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/75 text-[#CBD2DF] flex items-center justify-center">
                              <Lock className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white">{t.label}</div>
                        <div className="text-[10px] text-[#8B93A7] mt-0.5">{t.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Chat Backgrounds (Flare Basic+ or Owner) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#8B93A7]">
                    Chat Background
                  </div>
                  {!canCustomizeTheme && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF7A2F]/15 text-[10px] font-semibold text-[#FF9B5C]">
                      <Lock className="w-2.5 h-2.5" />
                      Flare Basic+
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {BACKGROUND_OPTIONS.map((bg) => {
                    const locked = bg.id !== 'default' && !canCustomizeTheme;
                    const active =
                      (canCustomizeTheme ? prefs.chatBackground || 'default' : 'default') === bg.id;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => {
                          if (locked) {
                            showNotice(
                              'err',
                              'Flare Basic or higher is required for custom chat backgrounds.',
                            );
                            return;
                          }
                          onUpdatePrefs({ chatBackground: bg.id });
                        }}
                        className={`rounded-xl border p-2.5 text-left transition-colors ${
                          active
                            ? 'border-[#EF5338] bg-[#EF5338]/10'
                            : locked
                              ? 'border-white/[0.05] bg-[#181B23]/60 opacity-65 hover:opacity-85'
                              : 'border-white/[0.08] bg-[#181B23] hover:border-white/25'
                        }`}
                      >
                        <div
                          className="h-11 rounded-lg border border-white/[0.1] mb-2 relative overflow-hidden"
                          style={{
                            background: bg.preview,
                            backgroundSize: bg.id === 'grid' ? '14px 14px' : undefined,
                          }}
                        >
                          {locked && (
                            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/75 text-[#CBD2DF] flex items-center justify-center">
                              <Lock className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white">{bg.label}</div>
                        <div className="text-[10px] text-[#8B93A7] mt-0.5">{bg.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Message Display */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Message Display"
                  description="Cozy shows large avatars and grouped spacing. Compact fits more messages on screen."
                >
                  <div className="flex rounded-lg bg-[#111318] p-1 border border-white/[0.06]">
                    {(['cozy', 'compact'] as MessageDisplayMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onUpdatePrefs({ messageDisplay: mode })}
                        className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                          prefs.messageDisplay === mode
                            ? 'bg-[#EF5338] text-white'
                            : 'text-[#8B93A7] hover:text-white'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </SettingRow>

                {prefs.messageDisplay === 'compact' && (
                  <SettingRow
                    title="Show mini avatars in compact mode"
                    description="Display small profile pictures beside names when compact spacing is active."
                  >
                    <Toggle
                      checked={prefs.showAvatarsInCompact}
                      onChange={(v) => onUpdatePrefs({ showAvatarsInCompact: v })}
                      label="Show mini avatars in compact mode"
                    />
                  </SettingRow>
                )}

                <SettingRow
                  title="Chat Font Size"
                  description="Adjust the readability of messages inside channels and direct messages."
                >
                  <div className="flex rounded-lg bg-[#111318] p-1 border border-white/[0.06]">
                    {(['small', 'default', 'large'] as MessageFontSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdatePrefs({ fontSize: sz })}
                        className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                          prefs.fontSize === sz
                            ? 'bg-[#EF5338] text-white'
                            : 'text-[#8B93A7] hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </SettingRow>
              </div>
            </div>
          )}

          {/* ACCESSIBILITY */}
          {activeTab === 'accessibility' && (
            <div className="space-y-6">
              <SectionHeading
                title="Accessibility"
                subtitle="Tailor motion, contrast, and color intensity for comfort."
              />

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Enable Reduced Motion"
                  description="Minimize transitions and animated effects across Strike."
                >
                  <Toggle
                    checked={prefs.reducedMotion}
                    onChange={(v) => onUpdatePrefs({ reducedMotion: v })}
                    label="Enable Reduced Motion"
                  />
                </SettingRow>
                <SettingRow
                  title="High-contrast mention highlights"
                  description="Make @mentions and direct pings stand out with stronger borders and contrast."
                >
                  <Toggle
                    checked={prefs.highContrastMentions}
                    onChange={(v) => onUpdatePrefs({ highContrastMentions: v })}
                    label="High-contrast mention highlights"
                  />
                </SettingRow>
                <div className="py-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-white">Saturation</div>
                      <p className="text-xs text-[#8B93A7] mt-0.5">
                        Adjust color intensity across the interface ({prefs.saturation}%).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ saturation: 100 })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-[#CBD2DF]"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={120}
                    step={5}
                    value={prefs.saturation}
                    onChange={(e) => onUpdatePrefs({ saturation: Number(e.target.value) })}
                    className="w-full accent-[#EF5338]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* VOICE & VIDEO */}
          {activeTab === 'voice' && (
            <div className="space-y-6">
              <SectionHeading
                title="Voice & Video"
                subtitle="Configure your microphone, speakers, camera, and audio processing."
              />

              {deviceError && (
                <div className="px-4 py-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5]">
                  {deviceError}
                </div>
              )}

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#CBD2DF] flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-[#8B93A7]" />
                      Input Device
                    </span>
                    <select
                      value={prefs.inputDeviceId}
                      onChange={(e) => onUpdatePrefs({ inputDeviceId: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white focus:border-[#EF5338] focus:outline-none"
                    >
                      <option value="">System Default Microphone</option>
                      {audioInputs.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Microphone ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-[#CBD2DF] flex items-center gap-1.5">
                      <Headphones className="w-3.5 h-3.5 text-[#8B93A7]" />
                      Output Device
                    </span>
                    <select
                      value={prefs.outputDeviceId}
                      onChange={(e) => onUpdatePrefs({ outputDeviceId: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white focus:border-[#EF5338] focus:outline-none"
                    >
                      <option value="">System Default Speakers</option>
                      {audioOutputs.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Speaker ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#CBD2DF]">Input Volume</span>
                      <span className="font-mono text-[#8B93A7] tabular-nums">{prefs.inputVolume}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.inputVolume}
                      onChange={(e) => onUpdatePrefs({ inputVolume: Number(e.target.value) })}
                      className="w-full accent-[#EF5338]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#CBD2DF]">Output Volume</span>
                      <span className="font-mono text-[#8B93A7] tabular-nums">{prefs.outputVolume}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.outputVolume}
                      onChange={(e) => onUpdatePrefs({ outputVolume: Number(e.target.value) })}
                      className="w-full accent-[#EF5338]"
                    />
                  </div>
                </div>

                {/* Live Mic Test */}
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-white">Mic Test</div>
                      <p className="text-[11px] text-[#8B93A7]">
                        Verify your microphone input level before joining a voice room.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleMicTest()}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                        micTesting
                          ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                          : 'bg-[#EF5338] hover:bg-[#F2674E] text-white'
                      }`}
                    >
                      {micTesting ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>{micTesting ? 'Stop Test' : "Let's Check"}</span>
                    </button>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#111318] overflow-hidden border border-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#10B981] via-[#F59E0B] to-[#EF5338] transition-[width] duration-75"
                      style={{ width: `${micLevel}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Camera selector */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-[#CBD2DF]">Camera Device</span>
                  <select
                    value={prefs.videoDeviceId}
                    onChange={(e) => onUpdatePrefs({ videoDeviceId: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white focus:border-[#EF5338] focus:outline-none"
                  >
                    <option value="">System Default Camera</option>
                    {videoInputs.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Audio processing toggles */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Echo Cancellation"
                  description="Prevent speaker audio from feeding back into your microphone."
                >
                  <Toggle
                    checked={prefs.echoCancellation}
                    onChange={(v) => onUpdatePrefs({ echoCancellation: v })}
                    label="Echo Cancellation"
                  />
                </SettingRow>
                <SettingRow
                  title="Noise Suppression"
                  description="Reduce background hum, fans, and keyboard clicks."
                >
                  <Toggle
                    checked={prefs.noiseSuppression}
                    onChange={(v) => onUpdatePrefs({ noiseSuppression: v })}
                    label="Noise Suppression"
                  />
                </SettingRow>
                <SettingRow
                  title="Automatic Gain Control"
                  description="Keep your voice level balanced automatically when speaking louder or softer."
                >
                  <Toggle
                    checked={prefs.autoGainControl}
                    onChange={(v) => onUpdatePrefs({ autoGainControl: v })}
                    label="Automatic Gain Control"
                  />
                </SettingRow>
              </div>
            </div>
          )}

          {/* CHAT */}
          {activeTab === 'chat' && (
            <div className="space-y-6">
              <SectionHeading
                title="Chat"
                subtitle="Control how images, reactions, typing status, and sending behave."
              />

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Show images inline"
                  description="Automatically display uploaded images right inside chat messages."
                >
                  <Toggle
                    checked={prefs.showImagesInline}
                    onChange={(v) => onUpdatePrefs({ showImagesInline: v })}
                    label="Show images inline"
                  />
                </SettingRow>
                <SettingRow
                  title="Show emoji reactions"
                  description="Display reaction pills underneath messages."
                >
                  <Toggle
                    checked={prefs.showReactions}
                    onChange={(v) => onUpdatePrefs({ showReactions: v })}
                    label="Show emoji reactions"
                  />
                </SettingRow>
                <SettingRow
                  title="Show typing indicators"
                  description="Display when other members are typing below the message feed."
                >
                  <Toggle
                    checked={prefs.showTypingIndicator}
                    onChange={(v) => onUpdatePrefs({ showTypingIndicator: v })}
                    label="Show typing indicators"
                  />
                </SettingRow>
                <SettingRow
                  title="Press Enter to send"
                  description="When disabled, press Ctrl+Enter / Cmd+Enter or click Send to post."
                >
                  <Toggle
                    checked={prefs.enterToSend}
                    onChange={(v) => onUpdatePrefs({ enterToSend: v })}
                    label="Press Enter to send"
                  />
                </SettingRow>
              </div>
            </div>
          )}

          {/* NOTIFICATIONS */}
          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <SectionHeading
                title="Notifications"
                subtitle="Choose how Strike alerts you for mentions, direct messages, and calls."
              />

              {/* Desktop Notification Banner */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#EF5338]" />
                    <span>Desktop Browser Notifications</span>
                  </div>
                  <p className="text-xs text-[#8B93A7]">
                    Permission status:{' '}
                    <span className="font-mono text-[#CBD2DF] capitalize">{notifPermission}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
                    <button
                      type="button"
                      onClick={() => void handleRequestDesktopNotifications()}
                      className="px-3.5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white"
                    >
                      Enable Desktop Alerts
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleTestNotification}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Test Alert</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Show desktop notifications"
                  description="Send a browser notification when someone pings you while the tab is in the background."
                >
                  <Toggle
                    checked={prefs.desktopNotifications && notifPermission === 'granted'}
                    onChange={(v) => {
                      if (v && notifPermission !== 'granted') {
                        void handleRequestDesktopNotifications();
                      } else {
                        onUpdatePrefs({ desktopNotifications: v });
                      }
                    }}
                    label="Show desktop notifications"
                  />
                </SettingRow>
                <SettingRow
                  title="Notification sounds"
                  description="Play a ping chime when you receive a mention or direct message ping."
                >
                  <Toggle
                    checked={prefs.notificationSound}
                    onChange={(v) => onUpdatePrefs({ notificationSound: v })}
                    label="Notification sounds"
                  />
                </SettingRow>
                <SettingRow
                  title="Call ringtones & tones"
                  description="Play dialing, ringing, and connect sounds during 1-on-1 calls."
                >
                  <Toggle
                    checked={prefs.callSounds}
                    onChange={(v) => onUpdatePrefs({ callSounds: v })}
                    label="Call ringtones"
                  />
                </SettingRow>
                <SettingRow
                  title="In-app ping popups"
                  description="Display a quick banner in the corner when you're mentioned in another channel."
                >
                  <Toggle
                    checked={prefs.pingToasts}
                    onChange={(v) => onUpdatePrefs({ pingToasts: v })}
                    label="In-app ping popups"
                  />
                </SettingRow>
                <SettingRow
                  title="Alert on @everyone and @here"
                  description="Receive sounds and popup alerts for server-wide announcements."
                >
                  <Toggle
                    checked={prefs.notifyOnEveryone}
                    onChange={(v) => onUpdatePrefs({ notifyOnEveryone: v })}
                    label="Alert on @everyone and @here"
                  />
                </SettingRow>
                <SettingRow
                  title="Unread ping badges"
                  description="Show red numeric counters on channels, DMs, and servers with unread mentions."
                >
                  <Toggle
                    checked={prefs.unreadBadge}
                    onChange={(v) => onUpdatePrefs({ unreadBadge: v })}
                    label="Unread ping badges"
                  />
                </SettingRow>
                <SettingRow
                  title="Show unread count in browser tab"
                  description="Display your unread mention total in the tab title (e.g. (2) Strike)."
                >
                  <Toggle
                    checked={prefs.flashTaskbarTitle}
                    onChange={(v) => onUpdatePrefs({ flashTaskbarTitle: v })}
                    label="Show unread count in browser tab"
                  />
                </SettingRow>
              </div>

              {/* Per-server Mute Overrides */}
              {servers.length > 0 && (
                <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Server Mute Overrides</h3>
                    <p className="text-xs text-[#8B93A7] mt-0.5">
                      Silence mention sounds, popups, and desktop alerts for specific servers.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {servers.map((srv) => {
                      const muted = prefs.mutedServerIds.includes(srv.id);
                      return (
                        <div
                          key={srv.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#12141A] border border-white/[0.06]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {srv.iconUrl ? (
                              <img
                                src={srv.iconUrl}
                                alt={srv.name}
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                            ) : (
                              <div
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0"
                                style={{ backgroundColor: srv.accentColor || '#EF5338' }}
                              >
                                {srv.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span className="text-sm font-medium text-white truncate">{srv.name}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleMutedServer(srv.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors ${
                              muted
                                ? 'bg-[#DC2626]/20 text-[#FCA5A5] hover:bg-[#DC2626]/30'
                                : 'bg-white/[0.07] text-[#CBD2DF] hover:bg-white/[0.14]'
                            }`}
                          >
                            {muted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                            <span>{muted ? 'Muted' : 'Active'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* KEYBINDS */}
          {activeTab === 'keybinds' && (
            <div className="space-y-6">
              <SectionHeading
                title="Keybinds"
                subtitle="Quick keyboard shortcuts available across Strike."
              />

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] divide-y divide-white/[0.06] px-5">
                {KEYBIND_LIST.map((item) => (
                  <div key={item.action} className="py-3.5 flex items-center justify-between gap-4">
                    <span className="text-sm text-[#CBD2DF]">{item.action}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-2 py-1 rounded-md bg-[#111318] border border-white/[0.12] text-[11px] font-mono font-semibold text-white shadow-sm"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* GAME ACTIVITY */}
          {activeTab === 'activity' && (
            <div className="space-y-6">
              <SectionHeading
                title="Game Activity"
                subtitle="Show friends what you're playing live in DMs, your profile panel, and servers."
              />

              {/* Current Activity Card */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    {me.activity?.name ? (
                      <>
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-xs font-extrabold text-white shrink-0"
                          style={{ backgroundColor: getGameBadgeMeta(me.activity.name).color }}
                        >
                          {getGameBadgeMeta(me.activity.name).short}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-[#4ADE80]">
                            Active Now
                          </div>
                          <div className="text-sm font-bold text-white truncate">
                            {formatActivityLabel(me.activity)}
                          </div>
                          {me.activity.details && (
                            <div className="text-xs text-[#8B93A7] truncate">{me.activity.details}</div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-2.5 text-sm text-[#8B93A7]">
                        <Gamepad2 className="w-5 h-5 text-[#6B7488]" />
                        <span>No game activity active right now.</span>
                      </div>
                    )}
                  </div>
                  {me.activity?.name && (
                    <button
                      type="button"
                      disabled={savingActivity}
                      onClick={() => void handleSaveActivity(null)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#DC2626]/20 hover:bg-[#DC2626]/30 text-xs font-semibold text-[#FCA5A5] shrink-0"
                    >
                      Clear Activity
                    </button>
                  )}
                </div>

                {/* Custom activity form */}
                <div className="pt-3 border-t border-white/[0.06] space-y-3">
                  <div className="grid sm:grid-cols-[140px_1fr] gap-3">
                    <select
                      value={actKind}
                      onChange={(e) => setActKind(e.target.value as ActivityKind)}
                      className="h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white focus:border-[#EF5338] focus:outline-none"
                    >
                      <option value="playing">Playing</option>
                      <option value="streaming">Streaming</option>
                      <option value="listening">Listening to</option>
                      <option value="watching">Watching</option>
                    </select>
                    <input
                      type="text"
                      maxLength={64}
                      value={actName}
                      onChange={(e) => setActName(e.target.value)}
                      placeholder="Enter a game or activity (e.g. Roblox, Minecraft, Valorant)…"
                      className="h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={64}
                      value={actDetails}
                      onChange={(e) => setActDetails(e.target.value)}
                      placeholder="Optional status detail (e.g. Ranked match · Duo queue)"
                      className="flex-1 h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingActivity || !actName.trim()}
                      onClick={() =>
                        void handleSaveActivity({
                          name: actName,
                          kind: actKind,
                          details: actDetails,
                        })
                      }
                      className="px-5 h-10 rounded-lg bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-xs font-semibold text-white shrink-0"
                    >
                      Set Activity
                    </button>
                  </div>
                </div>

                {/* Quick-pick games */}
                <div className="pt-2 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7488]">
                    Quick Start Playing
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {POPULAR_GAMES.map((g) => {
                      const active =
                        me.activity?.name.toLowerCase() === g.name.toLowerCase() &&
                        me.activity.kind === 'playing';
                      return (
                        <button
                          key={g.name}
                          type="button"
                          disabled={savingActivity}
                          onClick={() =>
                            void handleSaveActivity({
                              name: g.name,
                              kind: 'playing',
                              details: actDetails || undefined,
                            })
                          }
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[#16A34A]/20 border-[#16A34A]/50 text-[#86EFAC]'
                              : 'bg-[#12141A] border-white/[0.08] text-[#CBD2DF] hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded text-[9px] font-extrabold text-white flex items-center justify-center"
                            style={{ backgroundColor: g.color }}
                          >
                            {g.short[0]}
                          </span>
                          <span>{g.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Game Collection */}
              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Game Collection (up to 6)</h3>
                  <p className="text-xs text-[#8B93A7] mt-0.5">
                    Pick your favorite games to show on your DM profile card.
                  </p>
                </div>

                {collectionDraft.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {collectionDraft.map((game) => {
                      const meta = getGameBadgeMeta(game);
                      return (
                        <span
                          key={game}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#12141A] border border-white/[0.1] text-xs font-medium text-white"
                        >
                          <span
                            className="w-5 h-5 rounded text-[9px] font-extrabold text-white flex items-center justify-center"
                            style={{ backgroundColor: meta.color }}
                          >
                            {meta.short}
                          </span>
                          <span>{game}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = collectionDraft.filter((g) => g !== game);
                              void handleSaveGameCollection(next);
                            }}
                            className="text-[#8B93A7] hover:text-white"
                            aria-label={`Remove ${game}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={48}
                    value={newGameInput}
                    onChange={(e) => setNewGameInput(e.target.value)}
                    placeholder="Add a game to your collection…"
                    className="flex-1 h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingActivity || !newGameInput.trim() || collectionDraft.length >= 6}
                    onClick={() => {
                      const trimmed = newGameInput.trim();
                      if (!trimmed || collectionDraft.some((g) => g.toLowerCase() === trimmed.toLowerCase())) {
                        return;
                      }
                      setNewGameInput('');
                      void handleSaveGameCollection([...collectionDraft, trimmed].slice(0, 6));
                    }}
                    className="px-4 h-9 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] disabled:opacity-50 text-xs font-semibold text-white"
                  >
                    Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_GAMES.filter(
                    (g) => !collectionDraft.some((x) => x.toLowerCase() === g.name.toLowerCase()),
                  ).map((g) => (
                    <button
                      key={g.name}
                      type="button"
                      disabled={savingActivity || collectionDraft.length >= 6}
                      onClick={() => void handleSaveGameCollection([...collectionDraft, g.name].slice(0, 6))}
                      className="px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-40 text-[11px] text-[#CBD2DF]"
                    >
                      + {g.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* LANGUAGE & TIME */}
          {activeTab === 'language' && (
            <div className="space-y-6">
              <SectionHeading
                title="Language & Time"
                subtitle="Choose your preferred regional formatting and clock style."
              />

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] px-5 py-1">
                <SettingRow
                  title="Region / Format Locale"
                  description="Used for dates and timestamps throughout chat."
                >
                  <select
                    value={prefs.locale}
                    onChange={(e) => onUpdatePrefs({ locale: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-xs text-white focus:border-[#EF5338] focus:outline-none"
                  >
                    {LOCALE_OPTIONS.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </SettingRow>

                <SettingRow
                  title="Time Format"
                  description={`Preview: ${formatMessageTimestamp(
                    new Date().toISOString(),
                    prefs.timeFormat,
                    prefs.locale,
                  )}`}
                >
                  <div className="flex rounded-lg bg-[#111318] p-1 border border-white/[0.06]">
                    {(['12h', '24h'] as TimeFormatMode[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => onUpdatePrefs({ timeFormat: fmt })}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                          prefs.timeFormat === fmt
                            ? 'bg-[#EF5338] text-white'
                            : 'text-[#8B93A7] hover:text-white'
                        }`}
                      >
                        {fmt === '12h' ? '12-hour' : '24-hour'}
                      </button>
                    ))}
                  </div>
                </SettingRow>
              </div>

              <div className="rounded-2xl bg-[#181B23] border border-white/[0.06] p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-white">Reset App Preferences</div>
                  <p className="text-xs text-[#8B93A7] mt-0.5">
                    Restore theme, notification, chat, and audio preferences to Strike defaults.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onResetPrefs();
                    showNotice('ok', 'Preferences reset to defaults.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Log Out confirmation dialog (no window.confirm) */}
      {confirmLogout && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#181B23] border border-white/[0.1] p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Log Out</h3>
            <p className="text-sm text-[#8B93A7]">
              Are you sure you want to log out of <span className="text-white font-medium">{me.email}</span>?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmLogout(false)}
                className="px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLogout(false);
                  onClose();
                  onLogout();
                }}
                className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
