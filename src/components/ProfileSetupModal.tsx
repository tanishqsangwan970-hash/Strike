import React, { useRef, useState } from 'react';
import { Award, Camera, Check, Lock, LogOut, Upload, X } from 'lucide-react';
import { api, fileToDataUrl } from '../lib/api';
import {
  AuthUser,
  AVATAR_FRAMES,
  BANNER_GRADIENTS,
  getNameColorClass,
  hasPlanAccess,
  NAME_COLORS,
  PublicUser,
  ShopItem,
  ShopItemCategory,
  STATUS_COLORS,
  STATUS_LABELS,
  UserStatus,
} from '../types';
import { Avatar, FlareBadge } from './Avatar';

interface ProfileSetupModalProps {
  me: AuthUser;
  shopItems?: ShopItem[];
  presetAvatars: string[];
  presetBanners: string[];
  isOnboarding: boolean;
  onSaved: (me: AuthUser, user: PublicUser) => void;
  onClose?: () => void;
  onLogout?: () => void;
}

const STATUS_OPTIONS: UserStatus[] = ['online', 'idle', 'dnd', 'invisible'];

export function ProfileSetupModal({
  me,
  shopItems = [],
  presetAvatars,
  presetBanners,
  isOnboarding,
  onSaved,
  onClose,
  onLogout,
}: ProfileSetupModalProps) {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [username, setUsername] = useState(me.username);
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl);
  const [avatarFrame, setAvatarFrame] = useState(me.avatarFrame || 'none');
  const [nameColor, setNameColor] = useState(me.nameColor || 'default');
  const [bannerColor, setBannerColor] = useState(me.bannerColor);
  const [bannerGradient, setBannerGradient] = useState(me.bannerGradient || 'none');
  const [profileBadge, setProfileBadge] = useState(me.profileBadge || '');
  const [pronouns, setPronouns] = useState(me.pronouns);
  const [bio, setBio] = useState(me.bio);
  const [customStatus, setCustomStatus] = useState(me.customStatus);
  const [status, setStatus] = useState<UserStatus>(me.status);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const ownedItemIds = new Set(me.ownedItemIds || []);
  const isOwner = Boolean(me.isOwner);
  function hasShopUnlock(category: ShopItemCategory, rewardValue: string): boolean {
    if (isOwner) return true;
    return shopItems.some(
      (item) => ownedItemIds.has(item.id) && item.category === category && item.rewardValue === rewardValue,
    );
  }
  const availableBadges = Array.from(
    new Set(
      shopItems
        .filter((item) => item.category === 'badge' && (isOwner || ownedItemIds.has(item.id)))
        .map((item) => item.rewardValue),
    ),
  );

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Profile image must be smaller than 3 MB.');
      return;
    }
    setError('');
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, file.name);
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload avatar.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await api.updateProfile({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        avatarUrl,
        avatarFrame,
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
      onSaved(res.me, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto md:overflow-hidden strike-scroll rounded-2xl bg-[#181B23] border border-white/[0.08] shadow-2xl my-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/[0.06] sticky top-0 z-10 bg-[#181B23]">
          <div>
            <h2 className="font-[var(--font-display)] text-xl font-bold text-white">
              {isOnboarding ? 'Set up your Strike profile' : 'Edit profile'}
            </h2>
            <p className="text-xs text-[#8B93A7] mt-0.5">
              {me.email}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>#{me.tag}</span>
            </p>
          </div>
          {!isOnboarding && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile editor"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid md:grid-cols-[1.25fr_0.9fr] divide-y md:divide-y-0 md:divide-x divide-white/[0.06]">
          {/* Controls */}
          <div className="p-4 sm:p-6 space-y-5 md:max-h-[72dvh] md:overflow-y-auto strike-scroll">
            {/* Avatar chooser */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#CBD2DF]">Profile picture</span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Uploading…' : 'Upload photo'}</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {presetAvatars.map((preset) => {
                  const selected = avatarUrl === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAvatarUrl(preset)}
                      aria-label="Select preset avatar"
                      className={`relative rounded-full p-0.5 transition-transform ${
                        selected ? 'ring-2 ring-[#EF5338] scale-105' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <Avatar src={preset} name="Preset" size="md" />
                      {selected && (
                        <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#EF5338] text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  aria-label="Upload custom picture"
                  className="w-10 h-10 rounded-full border border-dashed border-white/25 hover:border-[#EF5338] flex items-center justify-center text-[#8B93A7] hover:text-white transition-colors"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="profile-display" className="text-sm font-medium text-[#CBD2DF]">
                  Display name
                </label>
                <input
                  id="profile-display"
                  type="text"
                  required
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-username" className="text-sm font-medium text-[#CBD2DF]">
                  Username
                </label>
                <input
                  id="profile-username"
                  type="text"
                  required
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                  className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm font-mono text-white focus:border-[#EF5338] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="profile-pronouns" className="text-sm font-medium text-[#CBD2DF]">
                  Pronouns
                </label>
                <input
                  id="profile-pronouns"
                  type="text"
                  maxLength={32}
                  placeholder="Optional"
                  value={pronouns}
                  onChange={(e) => setPronouns(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-status-text" className="text-sm font-medium text-[#CBD2DF]">
                  Custom status
                </label>
                <input
                  id="profile-status-text"
                  type="text"
                  maxLength={64}
                  placeholder="Playing, building, chilling…"
                  value={customStatus}
                  onChange={(e) => setCustomStatus(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="profile-bio" className="text-sm font-medium text-[#CBD2DF]">
                  Bio / About me
                </label>
                <span className="text-[11px] font-mono text-[#6B7488] tabular-nums">
                  {bio.length}/{me.plan === 'flare' || isOwner ? 380 : 190}
                </span>
              </div>
              <textarea
                id="profile-bio"
                rows={3}
                maxLength={me.plan === 'flare' || isOwner ? 380 : 190}
                placeholder="Write a short bio so friends know who you are and what you are into."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full p-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] resize-none focus:border-[#EF5338] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-[#CBD2DF]">Avatar ring</span>
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_FRAMES.map((frame) => {
                  const unlocked =
                    frame.id === 'none' ||
                    hasPlanAccess(me.plan, frame.minPlan) ||
                    hasShopUnlock('frame', frame.id);
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => setAvatarFrame(frame.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium border inline-flex items-center gap-1 whitespace-nowrap ${
                        avatarFrame === frame.id
                          ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                          : unlocked
                            ? 'border-white/[0.08] bg-[#111318] text-[#8B93A7] hover:text-white'
                            : 'border-white/[0.05] bg-[#111318] text-[#5B6478] cursor-not-allowed'
                      }`}
                    >
                      <span>{frame.label}</span>
                      {!unlocked && <Lock className="w-3 h-3" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-[#CBD2DF]">Display name color</span>
              <div className="flex flex-wrap gap-1.5">
                {NAME_COLORS.map((c) => {
                  const unlocked =
                    c.id === 'default' ||
                    hasPlanAccess(me.plan, c.minPlan) ||
                    hasShopUnlock('name_color', c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => setNameColor(c.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap ${
                        nameColor === c.id
                          ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                          : unlocked
                            ? 'border-white/[0.08] bg-[#111318] text-[#8B93A7] hover:text-white'
                            : 'border-white/[0.05] bg-[#111318] text-[#5B6478] cursor-not-allowed'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.swatch }} />
                      <span>{c.label}</span>
                      {!unlocked && <Lock className="w-3 h-3" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-[#CBD2DF]">Banner color</span>
              <div className="flex items-center gap-2 flex-wrap">
                {presetBanners.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Banner color ${color}`}
                    onClick={() => {
                      setBannerColor(color);
                      setBannerGradient('none');
                    }}
                    style={{ backgroundColor: color }}
                    className={`w-7 h-7 rounded-md transition-transform ${
                      bannerGradient === 'none' && bannerColor === color
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-[#181B23] scale-105'
                        : ''
                    }`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {BANNER_GRADIENTS.filter((g) => g.id !== 'none').map((grad) => {
                  const unlocked =
                    hasPlanAccess(me.plan, grad.minPlan) || hasShopUnlock('banner', grad.value);
                  return (
                    <button
                      key={grad.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => setBannerGradient(grad.value)}
                      style={{ backgroundImage: grad.value }}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium text-white inline-flex items-center gap-1 border ${
                        bannerGradient === grad.value
                          ? 'border-white ring-1 ring-[#EF5338]'
                          : unlocked
                            ? 'border-transparent opacity-90 hover:opacity-100'
                            : 'border-white/10 opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <span>{grad.label}</span>
                      {!unlocked && <Lock className="w-2.5 h-2.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {availableBadges.length > 0 && (
              <div className="space-y-2">
                <span className="text-sm font-medium text-[#CBD2DF]">Profile badge</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setProfileBadge('')}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border whitespace-nowrap ${
                      profileBadge === ''
                        ? 'border-[#EF5338] bg-[#EF5338]/15 text-white'
                        : 'border-white/[0.08] bg-[#111318] text-[#8B93A7] hover:text-white'
                    }`}
                  >
                    None
                  </button>
                  {availableBadges.map((badge) => (
                    <button
                      key={badge}
                      type="button"
                      onClick={() => setProfileBadge(badge)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border inline-flex items-center gap-1 whitespace-nowrap ${
                        profileBadge === badge
                          ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FDE68A]'
                          : 'border-white/[0.08] bg-[#111318] text-[#CBD2DF] hover:text-white'
                      }`}
                    >
                      <Award className="w-3 h-3 text-[#F59E0B]" />
                      <span>{badge}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <span className="text-sm font-medium text-[#CBD2DF]">Online status</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setStatus(opt)}
                    className={`px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 border transition-colors whitespace-nowrap ${
                      status === opt
                        ? 'bg-white/[0.08] border-[#EF5338] text-white'
                        : 'bg-[#111318] border-white/[0.06] text-[#8B93A7] hover:text-white'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_COLORS[opt]}`} />
                    <span className="truncate">{STATUS_LABELS[opt]}</span>
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-[#F87171]">
                {error}
              </p>
            )}
          </div>

          {/* Live profile card preview */}
          <div className="p-4 sm:p-6 bg-[#13161C] flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="text-xs font-medium text-[#8B93A7]">Live profile preview</div>
              <div className="rounded-xl overflow-hidden bg-[#1C2029] border border-white/[0.06]">
                <div
                  className="h-20 w-full"
                  style={
                    bannerGradient !== 'none'
                      ? { backgroundImage: bannerGradient }
                      : { backgroundColor: bannerColor }
                  }
                />
                <div className="px-4 pb-5">
                  <div className="-mt-9 mb-3 inline-block rounded-full p-1 bg-[#1C2029]">
                    <Avatar
                      src={avatarUrl}
                      name={displayName || username || 'User'}
                      size="lg"
                      frame={avatarFrame}
                      status={status}
                      showStatus
                      ringColor="border-[#1C2029]"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`font-[var(--font-display)] text-lg font-bold truncate ${getNameColorClass(nameColor)}`}
                      >
                        {displayName || 'Your Name'}
                      </span>
                      <FlareBadge plan={me.plan} />
                      {profileBadge && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[10px] font-bold text-[#FDE68A]">
                          <Award className="w-2.5 h-2.5" />
                          {profileBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#8B93A7] font-mono">
                      @{username || 'username'}#{me.tag}
                      {pronouns ? ` · ${pronouns}` : ''}
                    </div>
                  </div>
                  {customStatus && (
                    <div className="mt-3 pt-3 border-t border-white/[0.06] text-xs text-[#CBD2DF]">
                      {customStatus}
                    </div>
                  )}
                  <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-1">
                    <div className="text-xs font-semibold text-[#8B93A7]">About me</div>
                    <p className="text-xs leading-relaxed text-[#CBD2DF]">
                      {bio || 'Add a short bio so friends know who you are.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="submit"
                disabled={saving || uploading}
                className="w-full h-11 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-white font-semibold text-sm transition-colors whitespace-nowrap"
              >
                {saving
                  ? 'Saving…'
                  : isOnboarding
                    ? 'Enter Strike'
                    : 'Save changes'}
              </button>
              {!isOnboarding && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full h-10 rounded-lg border border-white/[0.1] hover:bg-white/[0.05] text-sm font-medium text-[#CBD2DF] flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign out</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
