import { useCallback, useEffect, useState } from 'react';

export type StrikeTheme = 'dark' | 'midnight' | 'amoled' | 'ash';
export type ChatBackground = 'default' | 'ember' | 'nebula' | 'emerald' | 'grid' | 'ocean';
export type MessageDisplayMode = 'cozy' | 'compact';
export type MessageFontSize = 'small' | 'default' | 'large';
export type TimeFormatMode = '12h' | '24h';

export interface UserPreferences {
  // Appearance
  theme: StrikeTheme;
  chatBackground: ChatBackground;
  messageDisplay: MessageDisplayMode;
  fontSize: MessageFontSize;
  showAvatarsInCompact: boolean;

  // Accessibility
  reducedMotion: boolean;
  highContrastMentions: boolean;
  saturation: number; // 50 - 120

  // Chat & Media
  showImagesInline: boolean;
  showReactions: boolean;
  showTypingIndicator: boolean;
  enterToSend: boolean;

  // Notifications
  desktopNotifications: boolean;
  notificationSound: boolean;
  callSounds: boolean;
  pingToasts: boolean;
  notifyOnEveryone: boolean;
  unreadBadge: boolean;
  flashTaskbarTitle: boolean;
  mutedServerIds: string[];

  // Voice & Video
  inputDeviceId: string;
  outputDeviceId: string;
  videoDeviceId: string;
  inputVolume: number; // 0 - 100
  outputVolume: number; // 0 - 100
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;

  // Privacy & Safety
  allowDmsFromServers: boolean;
  filterExplicitPreview: boolean;
  blockedUserIds: string[];

  // Language & Time
  locale: string;
  timeFormat: TimeFormatMode;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  chatBackground: 'default',
  messageDisplay: 'cozy',
  fontSize: 'default',
  showAvatarsInCompact: false,

  reducedMotion: false,
  highContrastMentions: false,
  saturation: 100,

  showImagesInline: true,
  showReactions: true,
  showTypingIndicator: true,
  enterToSend: true,

  desktopNotifications: false,
  notificationSound: true,
  callSounds: true,
  pingToasts: true,
  notifyOnEveryone: true,
  unreadBadge: true,
  flashTaskbarTitle: true,
  mutedServerIds: [],

  inputDeviceId: '',
  outputDeviceId: '',
  videoDeviceId: '',
  inputVolume: 100,
  outputVolume: 100,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,

  allowDmsFromServers: true,
  filterExplicitPreview: false,
  blockedUserIds: [],

  locale: typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US',
  timeFormat: '12h',
};

const STORAGE_KEY = 'strike.userSettings.v1';

export function loadUserPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      mutedServerIds: Array.isArray(parsed.mutedServerIds)
        ? parsed.mutedServerIds.filter((id): id is string => typeof id === 'string')
        : [],
      blockedUserIds: Array.isArray(parsed.blockedUserIds)
        ? parsed.blockedUserIds.filter((id): id is string => typeof id === 'string')
        : [],
      saturation:
        typeof parsed.saturation === 'number'
          ? Math.max(50, Math.min(120, parsed.saturation))
          : 100,
      inputVolume:
        typeof parsed.inputVolume === 'number'
          ? Math.max(0, Math.min(100, parsed.inputVolume))
          : 100,
      outputVolume:
        typeof parsed.outputVolume === 'number'
          ? Math.max(0, Math.min(100, parsed.outputVolume))
          : 100,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyPreferencesToDocument(
  prefs: UserPreferences,
  canCustomizeTheme = false,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.strikeTheme = canCustomizeTheme ? prefs.theme : 'dark';
  root.dataset.strikeBg = canCustomizeTheme ? prefs.chatBackground || 'default' : 'default';
  root.classList.toggle('strike-reduce-motion', prefs.reducedMotion);
  root.style.filter = prefs.saturation === 100 ? '' : `saturate(${prefs.saturation}%)`;
}

export function useUserPreferences(canCustomizeTheme = false) {
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadUserPreferences());

  useEffect(() => {
    applyPreferencesToDocument(prefs, canCustomizeTheme);
    saveUserPreferences(prefs);
  }, [prefs, canCustomizeTheme]);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFERENCES);
  }, []);

  return { prefs, updatePrefs, resetPrefs };
}

export function formatMessageClock(
  iso: string,
  timeFormat: TimeFormatMode = '12h',
  locale?: string,
): string {
  const date = new Date(iso);
  try {
    return date.toLocaleTimeString(locale || undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: timeFormat === '12h',
    });
  } catch {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: timeFormat === '12h',
    });
  }
}

export function formatMessageTimestamp(
  iso: string,
  timeFormat: TimeFormatMode = '12h',
  locale?: string,
): string {
  const date = new Date(iso);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const time = formatMessageClock(iso, timeFormat, locale);
  if (isToday) return `Today at ${time}`;
  try {
    return `${date.toLocaleDateString(locale || undefined, { month: 'short', day: 'numeric' })} at ${time}`;
  } catch {
    return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${time}`;
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}
