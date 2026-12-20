import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Bot,
  Check,
  Copy,
  Crown,
  Hash,
  Link2,
  Plus,
  Rocket,
  ScrollText,
  Search,
  Shield,
  Smile,
  Trash2,
  Upload,
  UserMinus,
  Users,
  Volume2,
  Webhook,
  X,
} from 'lucide-react';
import { api, fileToDataUrl } from '../lib/api';
import {
  AuthUser,
  getServerBoostLevel,
  PublicUser,
  Server,
  ServerInvite,
  ServerRole,
  ServerRolePermissions,
} from '../types';
import { Avatar } from './Avatar';
import { ServerIntegrationsPanel } from './ServerIntegrationsPanel';

type SettingsSection =
  | 'overview'
  | 'roles'
  | 'channels'
  | 'emoji'
  | 'moderation'
  | 'members'
  | 'invites'
  | 'audit'
  | 'boosts'
  | 'integrations'
  | 'directory';

interface ServerSettingsViewProps {
  server: Server;
  me: AuthUser;
  users: Record<string, PublicUser>;
  onClose: () => void;
  onServerUpdated: (server: Server) => void;
  onServerDeleted: (serverId: string) => void;
  onUserUpdated: (me: AuthUser, user: PublicUser) => void;
  onOpenFlare: () => void;
}

const ROLE_COLORS = [
  '#EF5338',
  '#F59E0B',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#94A3B8',
];

const BANNER_SWATCHES = [
  '#1E222B',
  '#EF5338',
  '#B8432E',
  '#264653',
  '#2E4057',
  '#3A3347',
  '#1F3A33',
];

const EMPTY_PERMS: ServerRolePermissions = {
  administrator: false,
  manageChannels: false,
  manageMessages: false,
  manageInvites: true,
  kickMembers: false,
  banMembers: false,
};

const PERMISSION_ITEMS: Array<{ key: keyof ServerRolePermissions; label: string; desc: string }> = [
  { key: 'administrator', label: 'Administrator', desc: 'Full access to all server settings and actions.' },
  { key: 'manageChannels', label: 'Manage channels', desc: 'Create, edit, reorder, and delete channels.' },
  { key: 'manageMessages', label: 'Manage messages', desc: 'Pin or remove messages posted by other members.' },
  { key: 'manageInvites', label: 'Create invites', desc: 'Generate and share server invite links.' },
  { key: 'kickMembers', label: 'Kick members', desc: 'Remove members from the server.' },
  { key: 'banMembers', label: 'Ban members', desc: 'Permanently block accounts from rejoining.' },
];

export function ServerSettingsView({
  server,
  me,
  users,
  onClose,
  onServerUpdated,
  onServerDeleted,
  onUserUpdated,
  onOpenFlare,
}: ServerSettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>('overview');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const myMember = server.members.find((m) => m.userId === me.id);
  const isOwner = server.ownerId === me.id;
  const canEdit =
    isOwner ||
    myMember?.role === 'admin' ||
    (myMember?.roleIds || []).some(
      (rid) => (server.roles || []).find((r) => r.id === rid)?.permissions.administrator,
    );

  // Overview draft state
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description);
  const [iconUrl, setIconUrl] = useState(server.iconUrl);
  const [accentColor, setAccentColor] = useState(server.accentColor);
  const [bannerColor, setBannerColor] = useState(server.bannerColor || '#1E222B');
  const [defaultNotifications, setDefaultNotifications] = useState<'all' | 'mentions'>(
    server.defaultNotifications || 'mentions',
  );
  const [systemChannelId, setSystemChannelId] = useState(server.systemChannelId || '');
  const [verificationLevel, setVerificationLevel] = useState<'none' | 'low' | 'medium' | 'high'>(
    server.verificationLevel || 'low',
  );
  const [explicitFilter, setExplicitFilter] = useState<'disabled' | 'members_without_roles' | 'all_members'>(
    server.explicitFilter || 'members_without_roles',
  );
  const [defaultSlowmodeSec, setDefaultSlowmodeSec] = useState(server.defaultSlowmodeSec || 0);

  // Roles state
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState('#EF5338');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(server.roles?.[0]?.id || null);

  // Channels state
  const [newChName, setNewChName] = useState('');
  const [newChType, setNewChType] = useState<'text' | 'voice'>('text');
  const [newChCategory, setNewChCategory] = useState('Text Channels');
  const [editingChId, setEditingChId] = useState<string | null>(null);
  const [editChName, setEditChName] = useState('');
  const [editChTopic, setEditChTopic] = useState('');
  const [editChSlowmode, setEditChSlowmode] = useState(0);

  // Emoji state
  const [emojiName, setEmojiName] = useState('');
  const emojiFileRef = useRef<HTMLInputElement | null>(null);
  const iconFileRef = useRef<HTMLInputElement | null>(null);

  // Members state
  const [memberSearch, setMemberSearch] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banTargetId, setBanTargetId] = useState<string | null>(null);

  // Invites state
  const [invites, setInvites] = useState<ServerInvite[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Delete server confirm
  const [confirmDelete, setConfirmDelete] = useState(false);

  // ESC to close
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    setName(server.name);
    setDescription(server.description);
    setIconUrl(server.iconUrl);
    setAccentColor(server.accentColor);
    setBannerColor(server.bannerColor || '#1E222B');
    setDefaultNotifications(server.defaultNotifications || 'mentions');
    setSystemChannelId(server.systemChannelId || '');
    setVerificationLevel(server.verificationLevel || 'low');
    setExplicitFilter(server.explicitFilter || 'members_without_roles');
    setDefaultSlowmodeSec(server.defaultSlowmodeSec || 0);
  }, [server.id, server.name, server.description, server.iconUrl, server.accentColor, server.bannerColor, server.defaultNotifications, server.systemChannelId, server.verificationLevel, server.explicitFilter, server.defaultSlowmodeSec]);

  useEffect(() => {
    if (section === 'invites') {
      api
        .listServerInvites(server.id)
        .then((res) => setInvites(res.invites))
        .catch(() => {});
    }
  }, [section, server.id]);

  function flash(msg: string) {
    setError('');
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2500);
  }

  const overviewDirty =
    name !== server.name ||
    description !== server.description ||
    iconUrl !== server.iconUrl ||
    accentColor !== server.accentColor ||
    bannerColor !== (server.bannerColor || '#1E222B') ||
    defaultNotifications !== (server.defaultNotifications || 'mentions') ||
    systemChannelId !== (server.systemChannelId || '') ||
    verificationLevel !== (server.verificationLevel || 'low') ||
    explicitFilter !== (server.explicitFilter || 'members_without_roles') ||
    defaultSlowmodeSec !== (server.defaultSlowmodeSec || 0);

  function resetDraft() {
    setName(server.name);
    setDescription(server.description);
    setIconUrl(server.iconUrl);
    setAccentColor(server.accentColor);
    setBannerColor(server.bannerColor || '#1E222B');
    setDefaultNotifications(server.defaultNotifications || 'mentions');
    setSystemChannelId(server.systemChannelId || '');
    setVerificationLevel(server.verificationLevel || 'low');
    setExplicitFilter(server.explicitFilter || 'members_without_roles');
    setDefaultSlowmodeSec(server.defaultSlowmodeSec || 0);
  }

  async function saveOverview() {
    setError('');
    setBusy(true);
    try {
      const res = await api.updateServer(server.id, {
        name,
        description,
        iconUrl,
        accentColor,
        bannerColor,
        defaultNotifications,
        systemChannelId,
        verificationLevel,
        explicitFilter,
        defaultSlowmodeSec,
      });
      onServerUpdated(res.server);
      flash('Server settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }

  async function handleIconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, file.name);
      setIconUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleEmojiUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const cleanName = emojiName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleanName.length < 2) {
      setError('Enter an emoji name (at least 2 letters or numbers) before uploading.');
      e.target.value = '';
      return;
    }
    setError('');
    setBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, file.name);
      const res = await api.addServerEmoji(server.id, { name: cleanName, url: uploaded.url });
      onServerUpdated(res.server);
      setEmojiName('');
      flash(`Added :${cleanName}: emoji.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add emoji.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setError('');
    setBusy(true);
    try {
      const res = await api.createRole(server.id, {
        name: newRoleName.trim(),
        color: newRoleColor,
        hoist: false,
        permissions: EMPTY_PERMS,
      });
      onServerUpdated(res.server);
      setSelectedRoleId(res.role.id);
      setNewRoleName('');
      flash(`Created role "${res.role.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create role.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateRole(role: ServerRole, patch: Partial<ServerRole>) {
    setError('');
    try {
      const res = await api.updateRole(server.id, role.id, patch);
      onServerUpdated(res.server);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    }
  }

  async function handleDeleteRole(roleId: string) {
    setError('');
    try {
      const res = await api.deleteRole(server.id, roleId);
      onServerUpdated(res.server);
      if (selectedRoleId === roleId) setSelectedRoleId(null);
      flash('Role deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete role.');
    }
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!newChName.trim()) return;
    setError('');
    setBusy(true);
    try {
      const res = await api.createChannel(server.id, {
        name: newChName.trim(),
        type: newChType,
        category: newChCategory,
      });
      onServerUpdated(res.server);
      setNewChName('');
      flash(`Created #${res.channel.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create channel.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveChannel(channelId: string) {
    setError('');
    try {
      const res = await api.updateChannel(server.id, channelId, {
        name: editChName,
        topic: editChTopic,
        slowmodeSec: editChSlowmode,
      });
      onServerUpdated(res.server);
      setEditingChId(null);
      flash('Channel updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update channel.');
    }
  }

  async function handleBoostToggle() {
    if (me.plan !== 'flare') {
      onClose();
      onOpenFlare();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await api.toggleServerBoost(server.id);
      onServerUpdated(res.server);
      onUserUpdated(res.me, res.user);
      flash(
        res.server.boostedBy.includes(me.id)
          ? `Boosted ${res.server.name}!`
          : `Removed boost from ${res.server.name}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update boost.');
    } finally {
      setBusy(false);
    }
  }

  const roles = server.roles || [];
  const selectedRole = roles.find((r) => r.id === selectedRoleId) || roles[0] || null;
  const bans = server.bans || [];
  const customEmojis = server.customEmojis || [];
  const auditLog = server.auditLog || [];
  const boostLevel = getServerBoostLevel(server.boosts || 0);
  const boostedByMe = (server.boostedBy || []).includes(me.id);

  const filteredMembers = server.members.filter((m) => {
    const u = users[m.userId];
    if (!u) return false;
    if (!memberSearch.trim()) return true;
    const q = memberSearch.toLowerCase();
    return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
  });

  const navGroups: Array<{
    heading: string;
    items: Array<{ id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }>;
  }> = [
    {
      heading: server.name,
      items: [
        { id: 'overview', label: 'Overview', icon: Shield },
        { id: 'roles', label: 'Roles', icon: Crown },
        { id: 'channels', label: 'Channels', icon: Hash },
        { id: 'emoji', label: 'Emoji', icon: Smile },
      ],
    },
    {
      heading: 'Moderation',
      items: [
        { id: 'moderation', label: 'Safety & bans', icon: Ban },
        { id: 'audit', label: 'Audit log', icon: ScrollText },
      ],
    },
    {
      heading: 'Community',
      items: [
        { id: 'members', label: 'Members', icon: Users },
        { id: 'invites', label: 'Invites', icon: Link2 },
        { id: 'boosts', label: 'Server boosts', icon: Rocket },
      ],
    },
    {
      heading: 'Apps',
      items: [
        { id: 'integrations', label: 'Integrations', icon: Webhook },
        { id: 'directory', label: 'App Directory', icon: Bot },
      ],
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex flex-col md:flex-row bg-[#1C2029] text-[#E8ECF2] overflow-hidden h-dvh w-full">
      {/* Mobile / Narrow Header + Horizontal Tabs */}
      <div className="md:hidden shrink-0 bg-[#161920] border-b border-white/[0.06]">
        <div className="px-4 h-14 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">{server.name}</div>
            <div className="text-[11px] text-[#6B7488]">Server settings</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close server settings"
            className="w-8 h-8 rounded-full border border-white/20 flex items-center justify-center text-[#8B93A7] hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-3 pb-2.5 flex items-center gap-1.5 overflow-x-auto strike-scroll">
          {navGroups.flatMap((g) => g.items).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white/[0.12] text-white'
                    : 'bg-white/[0.04] text-[#8B93A7] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex w-[220px] lg:w-[250px] bg-[#161920] border-r border-white/[0.06] flex-col py-6 px-3 overflow-y-auto strike-scroll shrink-0">
        <div className="space-y-6 flex-1">
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-0.5">
              <div className="px-3 pb-1.5 text-[11px] font-semibold text-[#6B7488] truncate">
                {group.heading}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setError('');
                    }}
                    className={`w-full px-3 py-2 rounded-md text-sm font-medium flex items-center gap-2.5 transition-colors ${
                      active
                        ? 'bg-white/[0.1] text-white'
                        : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}

          {isOwner && (
            <div className="pt-4 border-t border-white/[0.06]">
              {confirmDelete ? (
                <div className="px-2 space-y-2">
                  <p className="text-xs text-[#FCA5A5]">Permanently delete {server.name}?</p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void api.deleteServer(server.id).then(() => {
                          onServerDeleted(server.id);
                          onClose();
                        });
                      }}
                      className="flex-1 py-1.5 rounded bg-[#DC2626] text-xs font-semibold text-white"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="flex-1 py-1.5 rounded bg-white/[0.08] text-xs text-[#CBD2DF]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full px-3 py-2 rounded-md text-sm font-medium text-[#F87171] hover:bg-[#DC2626]/15 flex items-center gap-2.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete server</span>
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main settings viewport */}
      <main className="flex-1 relative overflow-y-auto strike-scroll">
        {/* ESC close control (desktop placement) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close server settings"
          className="hidden md:flex fixed top-6 right-6 z-20 flex-col items-center gap-1 text-[#8B93A7] hover:text-white transition-colors"
        >
          <span className="w-9 h-9 rounded-full border border-white/25 hover:border-white flex items-center justify-center">
            <X className="w-4 h-4" />
          </span>
          <span className="text-[10px] font-mono">ESC</span>
        </button>

        <div className="max-w-3xl mx-auto px-4 sm:px-8 lg:px-10 py-6 md:py-10 pb-24 space-y-6">
          {!canEdit && (section === 'overview' || section === 'roles' || section === 'channels' || section === 'emoji' || section === 'moderation') && (
            <div className="rounded-lg border border-white/[0.08] bg-[#161920] px-4 py-3 text-xs text-[#9AA3B5]">
              Viewing in read-only mode. Only server owners and admins can edit these settings.
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-2.5 text-sm text-[#FCA5A5]">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/10 px-4 py-2.5 text-sm text-[#86EFAC]">
              {notice}
            </div>
          )}

          {/* OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">
                  Server overview
                </h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Customize how {server.name} looks and behaves for every member.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-6 items-start">
                <div className="flex flex-col items-center gap-2 shrink-0">
                  <div
                    className="w-24 h-24 rounded-3xl overflow-hidden flex items-center justify-center text-2xl font-bold text-white border border-white/[0.1]"
                    style={iconUrl ? undefined : { backgroundColor: accentColor }}
                  >
                    {iconUrl ? (
                      <img src={iconUrl} alt={name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => iconFileRef.current?.click()}
                        className="text-xs font-medium text-[#EF5338] hover:underline"
                      >
                        Upload icon
                      </button>
                      {iconUrl && (
                        <button
                          type="button"
                          onClick={() => setIconUrl('')}
                          className="text-xs text-[#8B93A7] hover:text-white"
                        >
                          Remove
                        </button>
                      )}
                      <input
                        ref={iconFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleIconUpload}
                        className="hidden"
                      />
                    </div>
                  )}
                </div>

                <div className="flex-1 w-full space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="sv-name" className="text-xs font-semibold text-[#CBD2DF]">
                      Server name
                    </label>
                    <input
                      id="sv-name"
                      type="text"
                      disabled={!canEdit}
                      maxLength={40}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60 focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="sv-desc" className="text-xs font-semibold text-[#CBD2DF]">
                      Description
                    </label>
                    <textarea
                      id="sv-desc"
                      rows={3}
                      disabled={!canEdit}
                      maxLength={180}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full p-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60 resize-none focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-5 pt-5 border-t border-white/[0.06]">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-[#CBD2DF]">Accent color</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {ROLE_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setAccentColor(color)}
                        style={{ backgroundColor: color }}
                        aria-label={`Accent ${color}`}
                        className={`w-7 h-7 rounded-full ${
                          accentColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1C2029]' : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-[#CBD2DF]">Banner color</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {BANNER_SWATCHES.map((color) => (
                      <button
                        key={color}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setBannerColor(color)}
                        style={{ backgroundColor: color }}
                        aria-label={`Banner ${color}`}
                        className={`w-7 h-7 rounded-md ${
                          bannerColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1C2029]' : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-5 pt-5 border-t border-white/[0.06]">
                <div className="space-y-1.5">
                  <label htmlFor="sv-system-ch" className="text-xs font-semibold text-[#CBD2DF]">
                    Welcome / system channel
                  </label>
                  <select
                    id="sv-system-ch"
                    disabled={!canEdit}
                    value={systemChannelId}
                    onChange={(e) => setSystemChannelId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60 focus:border-[#EF5338] focus:outline-none"
                  >
                    <option value="">No system channel</option>
                    {server.channels
                      .filter((c) => c.type === 'text')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sv-notif" className="text-xs font-semibold text-[#CBD2DF]">
                    Default notifications
                  </label>
                  <select
                    id="sv-notif"
                    disabled={!canEdit}
                    value={defaultNotifications}
                    onChange={(e) => setDefaultNotifications(e.target.value as 'all' | 'mentions')}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60 focus:border-[#EF5338] focus:outline-none"
                  >
                    <option value="all">All messages</option>
                    <option value="mentions">Only @mentions</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ROLES */}
          {section === 'roles' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Roles</h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Organize your server with colored roles and granular permissions.
                </p>
              </div>

              {canEdit && (
                <form onSubmit={handleCreateRole} className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    placeholder="New role name (e.g. Moderator)"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    maxLength={28}
                    className="flex-1 min-w-[200px] h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {ROLE_COLORS.slice(0, 5).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewRoleColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-6 h-6 rounded-full ${newRoleColor === c ? 'ring-2 ring-white' : ''}`}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !newRoleName.trim()}
                    className="h-10 px-4 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create role</span>
                  </button>
                </form>
              )}

              {roles.length === 0 ? (
                <div className="py-12 text-center rounded-xl border border-white/[0.06] bg-[#161920] text-sm text-[#8B93A7]">
                  No custom roles yet. Create your first role above.
                </div>
              ) : (
                <div className="grid md:grid-cols-[200px_1fr] gap-5">
                  <div className="space-y-1">
                    {roles.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRoleId(r.id)}
                        className={`w-full px-3 py-2 rounded-lg text-left text-sm flex items-center gap-2 transition-colors ${
                          selectedRole?.id === r.id
                            ? 'bg-white/[0.1] text-white font-medium'
                            : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                        <span className="truncate">{r.name}</span>
                      </button>
                    ))}
                  </div>

                  {selectedRole && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#161920] p-5 space-y-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-4 h-4 rounded-full"
                            style={{ backgroundColor: selectedRole.color }}
                          />
                          <h3 className="font-[var(--font-display)] text-lg font-bold text-white">
                            {selectedRole.name}
                          </h3>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRole(selectedRole.id)}
                            className="text-xs font-medium text-[#F87171] hover:underline"
                          >
                            Delete role
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between py-2 border-y border-white/[0.06]">
                        <div>
                          <div className="text-sm font-medium text-white">Display separately</div>
                          <div className="text-xs text-[#8B93A7]">
                            Show role label alongside members in the roster.
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void handleUpdateRole(selectedRole, { hoist: !selectedRole.hoist })}
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                            selectedRole.hoist ? 'bg-[#16A34A]' : 'bg-white/[0.15]'
                          }`}
                        >
                          <span
                            className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                              selectedRole.hoist ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-[#8B93A7]">Permissions</div>
                        {PERMISSION_ITEMS.map((perm) => {
                          const enabled = selectedRole.permissions[perm.key];
                          return (
                            <div key={perm.key} className="flex items-center justify-between gap-4">
                              <div>
                                <div className="text-sm text-[#E8ECF2]">{perm.label}</div>
                                <div className="text-xs text-[#6B7488]">{perm.desc}</div>
                              </div>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  void handleUpdateRole(selectedRole, {
                                    permissions: { ...selectedRole.permissions, [perm.key]: !enabled },
                                  })
                                }
                                className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors ${
                                  enabled ? 'bg-[#EF5338]' : 'bg-white/[0.15]'
                                }`}
                              >
                                <span
                                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                                    enabled ? 'translate-x-5' : 'translate-x-0'
                                  }`}
                                />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* CHANNELS */}
          {section === 'channels' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Channels</h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Reorder channels, adjust slowmode timers, edit topics, or create new rooms.
                </p>
              </div>

              {canEdit && (
                <form onSubmit={handleCreateChannel} className="space-y-2">
                  <div className="grid sm:grid-cols-[1fr_110px_160px_auto] gap-2.5">
                    <input
                      type="text"
                      maxLength={64}
                      placeholder="🎮・channel-name"
                      value={newChName}
                      onChange={(e) => setNewChName(e.target.value)}
                      className="h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                    />
                    <select
                      value={newChType}
                      onChange={(e) => {
                        const t = e.target.value as 'text' | 'voice';
                        setNewChType(t);
                        setNewChCategory(t === 'voice' ? 'Voice Channels' : 'Text Channels');
                      }}
                      className="h-10 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                    >
                      <option value="text">Text</option>
                      <option value="voice">Voice</option>
                    </select>
                    <input
                      type="text"
                      maxLength={48}
                      value={newChCategory}
                      onChange={(e) => setNewChCategory(e.target.value)}
                      placeholder="📌 Category"
                      className="h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy || !newChName.trim()}
                      className="h-10 px-4 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                  <p className="text-[11px] text-[#6B7488]">
                    Emojis, unicode symbols, spaces, and special characters are supported in channel and category names.
                  </p>
                </form>
              )}

              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#161920]">
                {server.channels.map((ch, idx) => {
                  const isEditing = editingChId === ch.id;
                  return (
                    <div key={ch.id} className="p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {ch.type === 'text' ? (
                            <Hash className="w-4 h-4 text-[#8B93A7] shrink-0" />
                          ) : (
                            <Volume2 className="w-4 h-4 text-[#8B93A7] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">{ch.name}</div>
                            <div className="text-xs text-[#6B7488] truncate">
                              {ch.category}
                              {ch.slowmodeSec ? ` · ${ch.slowmodeSec}s slowmode` : ''}
                              {ch.topic ? ` · ${ch.topic}` : ''}
                            </div>
                          </div>
                        </div>
                        {canEdit && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              aria-label="Move up"
                              onClick={() =>
                                void api
                                  .updateChannel(server.id, ch.id, { move: 'up' })
                                  .then((r) => onServerUpdated(r.server))
                              }
                              className="w-7 h-7 rounded hover:bg-white/[0.08] disabled:opacity-30 flex items-center justify-center text-[#8B93A7]"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === server.channels.length - 1}
                              aria-label="Move down"
                              onClick={() =>
                                void api
                                  .updateChannel(server.id, ch.id, { move: 'down' })
                                  .then((r) => onServerUpdated(r.server))
                              }
                              className="w-7 h-7 rounded hover:bg-white/[0.08] disabled:opacity-30 flex items-center justify-center text-[#8B93A7]"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingChId(isEditing ? null : ch.id);
                                setEditChName(ch.name);
                                setEditChTopic(ch.topic);
                                setEditChSlowmode(ch.slowmodeSec || 0);
                              }}
                              className="px-2.5 py-1 rounded text-xs text-[#CBD2DF] hover:bg-white/[0.08]"
                            >
                              Edit
                            </button>
                            {server.channels.length > 1 && (
                              <button
                                type="button"
                                aria-label="Delete channel"
                                onClick={() =>
                                  void api
                                    .deleteChannel(server.id, ch.id)
                                    .then((r) => onServerUpdated(r.server))
                                }
                                className="w-7 h-7 rounded hover:bg-[#DC2626]/20 flex items-center justify-center text-[#8B93A7] hover:text-[#F87171]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {isEditing && (
                        <div className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/[0.05]">
                          <input
                            type="text"
                            maxLength={64}
                            value={editChName}
                            onChange={(e) => setEditChName(e.target.value)}
                            placeholder="Channel name (emojis allowed)"
                            className="h-9 px-3 rounded-md bg-[#111318] border border-white/[0.1] text-xs text-white"
                          />
                          <input
                            type="text"
                            maxLength={140}
                            value={editChTopic}
                            onChange={(e) => setEditChTopic(e.target.value)}
                            placeholder="Channel topic"
                            className="h-9 px-3 rounded-md bg-[#111318] border border-white/[0.1] text-xs text-white"
                          />
                          <div className="flex gap-2">
                            <select
                              value={editChSlowmode}
                              onChange={(e) => setEditChSlowmode(Number(e.target.value))}
                              className="h-9 px-2 rounded-md bg-[#111318] border border-white/[0.1] text-xs text-white flex-1"
                            >
                              <option value={0}>No slowmode</option>
                              <option value={5}>5s slowmode</option>
                              <option value={15}>15s slowmode</option>
                              <option value={30}>30s slowmode</option>
                              <option value={60}>60s slowmode</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleSaveChannel(ch.id)}
                              className="h-9 px-3 rounded-md bg-[#EF5338] text-xs font-semibold text-white"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* EMOJI */}
          {section === 'emoji' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Emoji</h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Upload custom server emojis ({customEmojis.length} / 25 slots used).
                </p>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    placeholder="Emoji shortcode (e.g. hype)"
                    value={emojiName}
                    onChange={(e) => setEmojiName(e.target.value)}
                    maxLength={24}
                    className="flex-1 min-w-[200px] h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm font-mono text-white focus:border-[#EF5338] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => emojiFileRef.current?.click()}
                    className="h-10 px-4 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload emoji</span>
                  </button>
                  <input
                    ref={emojiFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleEmojiUpload}
                    className="hidden"
                  />
                </div>
              )}

              {customEmojis.length === 0 ? (
                <div className="py-12 text-center rounded-xl border border-white/[0.06] bg-[#161920] text-sm text-[#8B93A7]">
                  No custom emojis uploaded yet.
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {customEmojis.map((em) => (
                    <div
                      key={em.id}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#161920] border border-white/[0.07]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img src={em.url} alt={em.name} className="w-8 h-8 rounded object-cover" />
                        <span className="text-xs font-mono text-white truncate">:{em.name}:</span>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          aria-label={`Delete emoji ${em.name}`}
                          onClick={() =>
                            void api
                              .deleteServerEmoji(server.id, em.id)
                              .then((r) => onServerUpdated(r.server))
                          }
                          className="text-[#8B93A7] hover:text-[#F87171]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MODERATION */}
          {section === 'moderation' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">
                  Safety & bans
                </h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Control verification requirements, content filtering, slowmode, and banned accounts.
                </p>
              </div>

              <div className="space-y-4 rounded-xl border border-white/[0.07] bg-[#161920] p-5">
                <div className="space-y-1.5">
                  <label htmlFor="mod-verify" className="text-sm font-semibold text-white">
                    Verification level
                  </label>
                  <select
                    id="mod-verify"
                    disabled={!canEdit}
                    value={verificationLevel}
                    onChange={(e) =>
                      setVerificationLevel(e.target.value as 'none' | 'low' | 'medium' | 'high')
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60"
                  >
                    <option value="none">None — Unrestricted</option>
                    <option value="low">Low — Must have a verified email on Strike</option>
                    <option value="medium">Medium — Registered on Strike for 5+ minutes</option>
                    <option value="high">High — Server member for 10+ minutes</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mod-filter" className="text-sm font-semibold text-white">
                    Explicit media filter
                  </label>
                  <select
                    id="mod-filter"
                    disabled={!canEdit}
                    value={explicitFilter}
                    onChange={(e) =>
                      setExplicitFilter(
                        e.target.value as 'disabled' | 'members_without_roles' | 'all_members',
                      )
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60"
                  >
                    <option value="disabled">Do not scan media content</option>
                    <option value="members_without_roles">Scan messages from members without roles</option>
                    <option value="all_members">Scan messages from all members</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mod-slow" className="text-sm font-semibold text-white">
                    Default slowmode
                  </label>
                  <select
                    id="mod-slow"
                    disabled={!canEdit}
                    value={defaultSlowmodeSec}
                    onChange={(e) => setDefaultSlowmodeSec(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-60"
                  >
                    <option value={0}>Off</option>
                    <option value={5}>5 seconds</option>
                    <option value={15}>15 seconds</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>1 minute</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-white/[0.06]">
                <h2 className="text-base font-bold text-white tabular-nums">
                  Banned members ({bans.length})
                </h2>
                {bans.length === 0 ? (
                  <p className="text-sm text-[#8B93A7]">No banned accounts on this server.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#161920]">
                    {bans.map((b) => {
                      const u = users[b.userId];
                      return (
                        <div key={b.userId} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">
                              {u?.displayName || 'Banned user'}
                            </div>
                            <div className="text-xs text-[#8B93A7]">
                              {b.reason || 'No reason provided'}
                            </div>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                void api
                                  .unbanMember(server.id, b.userId)
                                  .then((r) => onServerUpdated(r.server))
                              }
                              className="px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white"
                            >
                              Unban
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MEMBERS */}
          {section === 'members' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white tabular-nums">
                  Members ({server.members.length})
                </h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Manage roles, admin access, kicks, and bans.
                </p>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#6B7488] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members"
                  className="w-full h-10 pl-10 pr-4 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                />
              </div>

              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#161920]">
                {filteredMembers.map((member) => {
                  const u = users[member.userId];
                  if (!u) return null;
                  const canModerate = canEdit && member.role !== 'owner' && member.userId !== me.id;
                  return (
                    <div key={member.userId} className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={u.avatarUrl} name={u.displayName} size="sm" frame={u.avatarFrame} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-white truncate">
                                {u.displayName}
                              </span>
                              {member.role === 'owner' && (
                                <span className="text-[11px] text-[#F59E0B] font-medium">Owner</span>
                              )}
                              {member.role === 'admin' && (
                                <span className="text-[11px] text-[#EF5338] font-medium">Admin</span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-[#6B7488]">
                              @{u.username}#{u.tag}
                            </div>
                          </div>
                        </div>

                        {canModerate && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                void api
                                  .updateServerMember(server.id, member.userId, {
                                    role: member.role === 'admin' ? 'member' : 'admin',
                                  })
                                  .then((r) => onServerUpdated(r.server))
                              }
                              className="px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white"
                            >
                              {member.role === 'admin' ? 'Demote' : 'Make admin'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void api
                                  .kickMember(server.id, member.userId)
                                  .then((r) => onServerUpdated(r.server))
                              }
                              className="px-2.5 py-1.5 rounded-md bg-white/[0.06] hover:bg-[#D97706]/25 text-xs text-[#FCD34D] inline-flex items-center gap-1"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              <span>Kick</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setBanTargetId(banTargetId === member.userId ? null : member.userId)}
                              className="px-2.5 py-1.5 rounded-md bg-[#DC2626]/15 hover:bg-[#DC2626] text-xs text-[#FCA5A5] hover:text-white inline-flex items-center gap-1"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Ban</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {canEdit && roles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pl-11">
                          {roles.map((r) => {
                            const has = (member.roleIds || []).includes(r.id);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  const next = has
                                    ? (member.roleIds || []).filter((id) => id !== r.id)
                                    : [...(member.roleIds || []), r.id];
                                  void api
                                    .updateServerMember(server.id, member.userId, { roleIds: next })
                                    .then((res) => onServerUpdated(res.server));
                                }}
                                className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                                  has
                                    ? 'bg-white/[0.1] border-white/25 text-white'
                                    : 'bg-transparent border-white/[0.06] text-[#6B7488] hover:text-white'
                                }`}
                              >
                                <span
                                  className="inline-block w-2 h-2 rounded-full mr-1.5"
                                  style={{ backgroundColor: r.color }}
                                />
                                {r.name}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {banTargetId === member.userId && (
                        <div className="flex gap-2 pl-11 pt-1">
                          <input
                            type="text"
                            placeholder="Optional ban reason"
                            value={banReason}
                            onChange={(e) => setBanReason(e.target.value)}
                            className="flex-1 h-8 px-3 rounded bg-[#111318] border border-white/[0.1] text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void api
                                .banMember(server.id, member.userId, banReason)
                                .then((r) => {
                                  onServerUpdated(r.server);
                                  setBanTargetId(null);
                                  setBanReason('');
                                })
                            }
                            className="h-8 px-3 rounded bg-[#DC2626] text-xs font-semibold text-white"
                          >
                            Confirm ban
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* INVITES */}
          {section === 'invites' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Invites</h1>
                  <p className="text-sm text-[#8B93A7] mt-1">
                    Track active invite links, usage counts, or revoke codes anytime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void api.rotateInvite(server.id).then((res) => {
                      onServerUpdated(res.server);
                      setInvites((prev) => [res.invite, ...prev]);
                      flash(`Created invite code ${res.invite.code}.`);
                    })
                  }
                  className="h-9 px-4 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white whitespace-nowrap"
                >
                  Create invite
                </button>
              </div>

              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#161920]">
                {invites.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#8B93A7]">
                    No active invite links found.
                  </div>
                ) : (
                  invites.map((inv) => {
                    const creator = users[inv.createdBy];
                    const link = `${window.location.origin}/?invite=${inv.code}`;
                    return (
                      <div key={inv.code} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-semibold text-white tracking-wider">
                            {inv.code}
                          </div>
                          <div className="text-xs text-[#8B93A7] tabular-nums">
                            Created by {creator?.displayName || 'System'} · {inv.uses} use
                            {inv.uses === 1 ? '' : 's'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(link).catch(() => {});
                              setCopiedCode(inv.code);
                              window.setTimeout(() => setCopiedCode(null), 1500);
                            }}
                            className="h-8 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white inline-flex items-center gap-1"
                          >
                            {copiedCode === inv.code ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedCode === inv.code ? 'Copied' : 'Copy link'}</span>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                void api.revokeServerInvite(server.id, inv.code).then((res) => {
                                  setInvites(res.invites);
                                  onServerUpdated(res.server);
                                })
                              }
                              className="h-8 px-2.5 rounded-md hover:bg-[#DC2626]/20 text-xs text-[#F87171]"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* AUDIT LOG */}
          {section === 'audit' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Audit log</h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Recent administrative actions performed in {server.name}.
                </p>
              </div>

              {auditLog.length === 0 ? (
                <div className="py-12 text-center rounded-xl border border-white/[0.06] bg-[#161920] text-sm text-[#8B93A7]">
                  No administrative changes logged yet.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#161920]">
                  {auditLog.map((entry) => {
                    const actor = users[entry.actorId];
                    return (
                      <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm text-white">
                            <span className="font-semibold">{actor?.displayName || 'Member'}</span>
                            <span className="text-[#8B93A7]"> · {entry.action}</span>
                          </div>
                          <div className="text-xs text-[#8B93A7] truncate">{entry.detail}</div>
                        </div>
                        <span className="text-[11px] font-mono text-[#6B7488] whitespace-nowrap tabular-nums">
                          {new Date(entry.createdAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SERVER BOOSTS */}
          {section === 'boosts' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">
                  Server boosts
                </h1>
                <p className="text-sm text-[#8B93A7] mt-1">
                  Level up {server.name} using Flare Server Boosts.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#161920] p-6 space-y-5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <div className="font-[var(--font-display)] text-2xl font-bold text-white tabular-nums">
                      {server.boosts || 0} boost{(server.boosts || 0) === 1 ? '' : 's'}
                    </div>
                    <div className="text-xs text-[#8B93A7]">
                      {boostLevel.level > 0 ? `Currently ${boostLevel.label}` : 'No boost tier unlocked yet'}
                      {boostLevel.level < 3 ? ` · Next level at ${boostLevel.nextAt} boosts` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBoostToggle()}
                    className="h-10 px-5 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>
                      {me.plan !== 'flare'
                        ? 'Get Flare to boost'
                        : boostedByMe
                          ? 'Remove my boost'
                          : 'Boost this server'}
                    </span>
                  </button>
                </div>

                <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#FF512F] to-[#F09819] transition-all"
                    style={{ width: `${Math.min(100, ((server.boosts || 0) / 6) * 100)}%` }}
                  />
                </div>

                <div className="grid sm:grid-cols-3 gap-3 text-xs">
                  {[
                    { lvl: 'Level 1', req: '1 boost', desc: 'Boost badge & highlighted server tier' },
                    { lvl: 'Level 2', req: '3 boosts', desc: 'Expanded emoji slots & priority support' },
                    { lvl: 'Level 3', req: '6 boosts', desc: 'Peak server badge & prestige status' },
                  ].map((tier) => (
                    <div key={tier.lvl} className="p-3 rounded-lg bg-[#111318] border border-white/[0.06] space-y-1">
                      <div className="font-semibold text-white">{tier.lvl}</div>
                      <div className="text-[#FF9B5C] font-mono tabular-nums">{tier.req}</div>
                      <div className="text-[#8B93A7]">{tier.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'integrations' && (
            <ServerIntegrationsPanel server={server} canEdit={canEdit} mode="integrations" />
          )}

          {section === 'directory' && (
            <ServerIntegrationsPanel server={server} canEdit={canEdit} mode="directory" />
          )}
        </div>

        {/* Sticky unsaved changes bar (Discord signature UX) */}
        {canEdit && overviewDirty && (section === 'overview' || section === 'moderation') && (
          <div className="fixed bottom-5 left-1/2 md:left-[calc(50%+125px)] -translate-x-1/2 z-30 w-[min(640px,92vw)] rounded-xl bg-[#111318] border border-white/[0.12] px-4 py-3 flex items-center justify-between gap-4 shadow-2xl">
            <span className="text-sm text-[#E8ECF2] truncate">Careful — you have unsaved changes.</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={resetDraft}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#CBD2DF] hover:underline"
              >
                Reset
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveOverview()}
                className="px-4 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-xs font-semibold text-white whitespace-nowrap"
              >
                {busy ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
