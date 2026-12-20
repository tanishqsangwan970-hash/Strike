import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Crown,
  ExternalLink,
  Gift,
  Menu,
  Pause,
  Play,
  Plus,
  Send,
  ShoppingBag,
  Sparkles,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  AuthUser,
  AVATAR_FRAMES,
  BANNER_GRADIENTS,
  getNameColorClass,
  Giveaway,
  NAME_COLORS,
  PublicUser,
  Quest,
  QuestProgress,
  Server,
  ShopItem,
  ShopItemCategory,
} from '../types';
import { Avatar } from './Avatar';

export type SparksTab = 'shop' | 'quests' | 'giveaways' | 'owner';

interface SparksHubViewProps {
  me: AuthUser;
  users: Record<string, PublicUser>;
  servers: Server[];
  shopItems: ShopItem[];
  quests: Quest[];
  questProgress: QuestProgress[];
  giveaways: Giveaway[];
  activeTab: SparksTab;
  onChangeTab: (tab: SparksTab) => void;
  onToggleMobileNav: () => void;
  onUserUpdated: (me: AuthUser, user: PublicUser) => void;
  onShopItemsUpdated: (items: ShopItem[]) => void;
  onQuestsUpdated: (quests: Quest[]) => void;
  onQuestProgressUpdated: (progress: QuestProgress) => void;
  onGiveawayUpdated: (giveaway: Giveaway) => void;
  onGiveawaysReplaced: (giveaways: Giveaway[]) => void;
  onPublicUserUpdated: (user: PublicUser) => void;
}

const SHOP_CATEGORIES: Array<{ id: 'all' | ShopItemCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'frame', label: 'Rings' },
  { id: 'name_color', label: 'Name colors' },
  { id: 'banner', label: 'Banners' },
  { id: 'badge', label: 'Badges' },
];

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SparksHubView({
  me,
  users,
  servers,
  shopItems,
  quests,
  questProgress,
  giveaways,
  activeTab,
  onChangeTab,
  onToggleMobileNav,
  onUserUpdated,
  onShopItemsUpdated,
  onQuestsUpdated,
  onQuestProgressUpdated,
  onGiveawayUpdated,
  onGiveawaysReplaced,
  onPublicUserUpdated,
}: SparksHubViewProps) {
  const isOwner = Boolean(me.isOwner);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [shopCategory, setShopCategory] = useState<'all' | ShopItemCategory>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Owner: Create Quest form
  const [qTitle, setQTitle] = useState('');
  const [qGame, setQGame] = useState('');
  const [qDesc, setQDesc] = useState('');
  const [qDuration, setQDuration] = useState('15');
  const [qReward, setQReward] = useState('250');
  const [qUrl, setQUrl] = useState('');

  // Owner: Create Giveaway form
  const [gTitle, setGTitle] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [gReward, setGReward] = useState('500');
  const [gWinners, setGWinners] = useState('1');
  const [gDuration, setGDuration] = useState('60');
  const [gServerId, setGServerId] = useState('');
  const [gChannelId, setGChannelId] = useState('');

  // Owner: Create Shop Item form
  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sCategory, setSCategory] = useState<ShopItemCategory>('badge');
  const [sRewardValue, setSRewardValue] = useState('');
  const [sCost, setSCost] = useState('350');

  // Owner: Grant Sparks form
  const [grantUserId, setGrantUserId] = useState('');
  const [grantQuery, setGrantQuery] = useState('');
  const [grantAmount, setGrantAmount] = useState('500');

  // Live 1s timer for Quests & Giveaways
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Redirect non-owner away from owner tab
  useEffect(() => {
    if (activeTab === 'owner' && !isOwner) {
      onChangeTab('shop');
    }
  }, [activeTab, isOwner, onChangeTab]);

  // Reset rewardValue default when changing shop item category
  useEffect(() => {
    if (sCategory === 'frame') setSRewardValue('ember');
    else if (sCategory === 'name_color') setSRewardValue('gold');
    else if (sCategory === 'banner') setSRewardValue(BANNER_GRADIENTS[1]?.value || 'none');
    else setSRewardValue('');
  }, [sCategory]);

  // Keep selected channel aligned with selected server for giveaway announcements
  const selectedGiveawayServer = useMemo(
    () => servers.find((s) => s.id === gServerId) || null,
    [servers, gServerId],
  );
  const selectedServerTextChannels = useMemo(
    () => (selectedGiveawayServer ? selectedGiveawayServer.channels.filter((c) => c.type === 'text') : []),
    [selectedGiveawayServer],
  );

  useEffect(() => {
    if (!gServerId) {
      setGChannelId('');
      return;
    }
    if (!selectedServerTextChannels.some((c) => c.id === gChannelId)) {
      setGChannelId(selectedServerTextChannels[0]?.id || '');
    }
  }, [gServerId, selectedServerTextChannels, gChannelId]);

  const progressMap = useMemo(() => {
    const map = new Map<string, QuestProgress>();
    for (const p of questProgress) map.set(p.questId, p);
    return map;
  }, [questProgress]);

  const ownedSet = useMemo(() => new Set(me.ownedItemIds || []), [me.ownedItemIds]);

  const filteredShopItems = useMemo(
    () => (shopCategory === 'all' ? shopItems : shopItems.filter((item) => item.category === shopCategory)),
    [shopItems, shopCategory],
  );

  const memberOptions = useMemo(
    () =>
      Object.values(users).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users],
  );

  function notify(kind: 'ok' | 'err', text: string) {
    setFeedback({ kind, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }

  function isItemEquipped(item: ShopItem): boolean {
    if (item.category === 'frame') return me.avatarFrame === item.rewardValue;
    if (item.category === 'name_color') return me.nameColor === item.rewardValue;
    if (item.category === 'banner') return me.bannerGradient === item.rewardValue;
    if (item.category === 'badge') return (me.profileBadge || '') === item.rewardValue;
    return false;
  }

  async function handleBuyItem(item: ShopItem) {
    setBusyId(item.id);
    try {
      const res = await api.buyShopItem(item.id);
      onUserUpdated(res.me, res.user);
      notify('ok', `Unlocked and equipped ${item.name}!`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Purchase failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleEquipItem(item: ShopItem) {
    setBusyId(item.id);
    try {
      const patch =
        item.category === 'frame'
          ? { avatarFrame: item.rewardValue }
          : item.category === 'name_color'
            ? { nameColor: item.rewardValue }
            : item.category === 'banner'
              ? { bannerGradient: item.rewardValue }
              : { profileBadge: isItemEquipped(item) ? '' : item.rewardValue };
      const res = await api.updateProfile(patch);
      onUserUpdated(res.me, res.user);
      notify(
        'ok',
        item.category === 'badge' && isItemEquipped(item)
          ? `Removed ${item.rewardValue} badge.`
          : `Equipped ${item.name}.`,
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not equip item.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteShopItem(itemId: string) {
    setBusyId(itemId);
    try {
      const res = await api.deleteShopItem(itemId);
      onShopItemsUpdated(res.shopItems);
      notify('ok', 'Shop item removed.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not delete item.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleStartQuest(quest: Quest) {
    setBusyId(quest.id);
    try {
      const res = await api.startQuest(quest.id);
      onQuestProgressUpdated(res.progress);
      notify('ok', `Quest started! Timer running for ${quest.durationMinutes}m.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not start quest.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleClaimQuest(quest: Quest) {
    setBusyId(quest.id);
    try {
      const res = await api.claimQuest(quest.id);
      onUserUpdated(res.me, res.user);
      onQuestProgressUpdated(res.progress);
      notify('ok', `Claimed +${res.earned} Sparks from "${quest.title}"!`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Quest is not ready to claim yet.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleQuestActive(quest: Quest) {
    setBusyId(quest.id);
    try {
      const res = await api.updateQuest(quest.id, { active: !quest.active });
      onQuestsUpdated(res.quests);
      notify('ok', quest.active ? 'Quest paused.' : 'Quest activated.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not update quest.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteQuest(questId: string) {
    setBusyId(questId);
    try {
      const res = await api.deleteQuest(questId);
      onQuestsUpdated(res.quests);
      notify('ok', 'Quest deleted.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not delete quest.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleEnterGiveaway(giveaway: Giveaway) {
    setBusyId(giveaway.id);
    try {
      const res = await api.enterGiveaway(giveaway.id);
      onGiveawayUpdated(res.giveaway);
      notify('ok', `You entered "${giveaway.title}". Good luck!`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not enter giveaway.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDrawGiveaway(giveaway: Giveaway) {
    setBusyId(giveaway.id);
    try {
      const res = await api.drawGiveaway(giveaway.id);
      onGiveawaysReplaced(res.giveaways);
      notify('ok', `Winners drawn for "${giveaway.title}"!`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not draw winners.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteGiveaway(giveawayId: string) {
    setBusyId(giveawayId);
    try {
      const res = await api.deleteGiveaway(giveawayId);
      onGiveawaysReplaced(res.giveaways);
      notify('ok', 'Giveaway deleted.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not delete giveaway.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateQuest(e: React.FormEvent) {
    e.preventDefault();
    setBusyId('owner-quest');
    try {
      const res = await api.createQuest({
        title: qTitle.trim(),
        gameName: qGame.trim(),
        description: qDesc.trim(),
        durationMinutes: Number(qDuration),
        rewardSparks: Number(qReward),
        actionUrl: qUrl.trim() || undefined,
      });
      onQuestsUpdated(res.quests);
      setQTitle('');
      setQGame('');
      setQDesc('');
      setQUrl('');
      notify('ok', `Quest "${res.quest.title}" is now live!`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not create quest.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateGiveaway(e: React.FormEvent) {
    e.preventDefault();
    setBusyId('owner-giveaway');
    try {
      const res = await api.createGiveaway({
        title: gTitle.trim(),
        description: gDesc.trim(),
        rewardSparks: Number(gReward),
        winnerCount: Number(gWinners),
        durationMinutes: Number(gDuration),
        serverId: gServerId || undefined,
        channelId: gChannelId || undefined,
      });
      onGiveawaysReplaced(res.giveaways);
      setGTitle('');
      setGDesc('');
      notify('ok', `Giveaway "${res.giveaway.title}" started!`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not start giveaway.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateShopItem(e: React.FormEvent) {
    e.preventDefault();
    setBusyId('owner-shop');
    try {
      const res = await api.createShopItem({
        name: sName.trim(),
        description: sDesc.trim(),
        category: sCategory,
        rewardValue: sRewardValue.trim(),
        cost: Number(sCost),
      });
      onShopItemsUpdated(res.shopItems);
      setSName('');
      setSDesc('');
      if (sCategory === 'badge') setSRewardValue('');
      notify('ok', `Added "${res.item.name}" to the Spark Shop.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not add shop item.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleGrantSparks(e: React.FormEvent) {
    e.preventDefault();
    setBusyId('owner-grant');
    try {
      const res = await api.grantSparks({
        userId: grantUserId || undefined,
        query: grantUserId ? undefined : grantQuery.trim(),
        amount: Number(grantAmount),
      });
      onPublicUserUpdated(res.user);
      if (res.user.id === me.id) {
        onUserUpdated({ ...me, sparks: res.sparks }, res.user);
      }
      setGrantQuery('');
      notify('ok', `Updated ${res.user.displayName}'s balance to ${res.sparks.toLocaleString()} Sparks.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not update Sparks.');
    } finally {
      setBusyId(null);
    }
  }

  const tabs: Array<{ id: SparksTab; label: string; icon: React.ReactNode }> = [
    { id: 'shop', label: 'Spark Shop', icon: <ShoppingBag className="w-4 h-4" /> },
    { id: 'quests', label: 'Quests', icon: <Target className="w-4 h-4" /> },
    { id: 'giveaways', label: 'Giveaways', icon: <Gift className="w-4 h-4" /> },
  ];
  if (isOwner) {
    tabs.push({ id: 'owner', label: 'Owner Panel', icon: <Crown className="w-4 h-4 text-[#F59E0B]" /> });
  }

  const sparksDisplay = isOwner ? '∞ Unlimited' : `${(me.sparks || 0).toLocaleString()} Sparks`;

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#1C2029] text-[#E8ECF2]">
      {/* Top Bar */}
      <header className="h-12 px-4 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0 bg-[#1C2029]">
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label="Open navigation"
            className="md:hidden w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06] shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1.5 mr-2 shrink-0">
            <Sparkles className="w-4 h-4 text-[#F59E0B]" />
            <span className="font-[var(--font-display)] text-sm font-bold text-white">Sparks</span>
          </div>
          <div className="h-4 w-px bg-white/[0.1] shrink-0 hidden sm:block" />
          <div className="flex items-center gap-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white/[0.1] text-white'
                      : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-[#111318] border border-[#F59E0B]/30 shrink-0">
          {isOwner ? (
            <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
          )}
          <span className="text-xs font-semibold text-[#FDE68A] tabular-nums whitespace-nowrap">
            {sparksDisplay}
          </span>
        </div>
      </header>

      {/* Main Scroll Area */}
      <div className="flex-1 overflow-y-auto strike-scroll p-5 md:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {feedback && (
            <div
              role="status"
              className={`px-4 py-2.5 rounded-lg border text-sm font-medium ${
                feedback.kind === 'ok'
                  ? 'bg-[#16A34A]/15 border-[#16A34A]/40 text-[#86EFAC]'
                  : 'bg-[#DC2626]/15 border-[#DC2626]/40 text-[#FCA5A5]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* SHOP TAB */}
          {activeTab === 'shop' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
                <div className="space-y-1">
                  <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">
                    Spark Shop
                  </h1>
                  <p className="text-sm text-[#8B93A7]">
                    Spend Sparks earned from Quests and Giveaways to customize your Strike profile.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SHOP_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setShopCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        shopCategory === cat.id
                          ? 'bg-[#EF5338] text-white'
                          : 'bg-[#161920] text-[#8B93A7] hover:text-white border border-white/[0.06]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredShopItems.length === 0 ? (
                <div className="rounded-xl bg-[#161920] border border-white/[0.06] p-10 text-center space-y-2">
                  <ShoppingBag className="w-8 h-8 text-[#5B6478] mx-auto" />
                  <p className="text-sm text-[#8B93A7]">No items in this category yet.</p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredShopItems.map((item) => {
                    const owned = isOwner || ownedSet.has(item.id);
                    const equipped = isItemEquipped(item);
                    const canAfford = isOwner || (me.sparks || 0) >= item.cost;
                    const busy = busyId === item.id;

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl bg-[#161920] border border-white/[0.06] overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          {/* Live Item Preview */}
                          <div className="h-28 bg-[#111318] border-b border-white/[0.05] flex items-center justify-center p-4 relative">
                            {item.category === 'frame' && (
                              <Avatar
                                src={me.avatarUrl}
                                name={me.displayName}
                                size="lg"
                                frame={item.rewardValue}
                                ringColor="border-[#111318]"
                              />
                            )}
                            {item.category === 'name_color' && (
                              <span
                                className={`font-[var(--font-display)] text-2xl font-bold truncate max-w-full ${getNameColorClass(
                                  item.rewardValue,
                                )}`}
                              >
                                {me.displayName}
                              </span>
                            )}
                            {item.category === 'banner' && (
                              <div
                                className="w-full h-16 rounded-lg border border-white/10"
                                style={{ backgroundImage: item.rewardValue }}
                              />
                            )}
                            {item.category === 'badge' && (
                              <div className="flex items-center gap-2">
                                <span className="font-[var(--font-display)] text-lg font-bold text-white">
                                  {me.displayName}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-xs font-bold text-[#FDE68A]">
                                  <Award className="w-3 h-3" />
                                  {item.rewardValue}
                                </span>
                              </div>
                            )}

                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteShopItem(item.id)}
                                disabled={busy}
                                title="Delete shop item"
                                aria-label={`Delete ${item.name}`}
                                className="absolute top-2.5 right-2.5 w-7 h-7 rounded-md bg-black/40 hover:bg-[#DC2626] text-[#8B93A7] hover:text-white flex items-center justify-center transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="p-4 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-white truncate">{item.name}</h3>
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FDE68A] tabular-nums shrink-0">
                                <Sparkles className="w-3 h-3 text-[#F59E0B]" />
                                {isOwner ? 'Free' : item.cost.toLocaleString()}
                              </span>
                            </div>
                            <p className="text-xs text-[#8B93A7] leading-relaxed">{item.description}</p>
                          </div>
                        </div>

                        <div className="px-4 pb-4">
                          {owned ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleEquipItem(item)}
                              className={`w-full h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                                equipped
                                  ? 'bg-[#16A34A]/20 border border-[#16A34A]/40 text-[#86EFAC]'
                                  : 'bg-white/[0.08] hover:bg-white/[0.14] text-white'
                              }`}
                            >
                              {equipped ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{item.category === 'badge' ? 'Equipped (click to remove)' : 'Equipped'}</span>
                                </>
                              ) : (
                                <span>Equip now</span>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy || !canAfford}
                              onClick={() => void handleBuyItem(item)}
                              className={`w-full h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                                canAfford
                                  ? 'bg-[#EF5338] hover:bg-[#DC482E] text-white'
                                  : 'bg-[#111318] border border-white/[0.06] text-[#5B6478] cursor-not-allowed'
                              }`}
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>
                                {busy
                                  ? 'Unlocking…'
                                  : canAfford
                                    ? `Buy for ${item.cost.toLocaleString()} Sparks`
                                    : `Need ${(item.cost - (me.sparks || 0)).toLocaleString()} more`}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* QUESTS TAB */}
          {activeTab === 'quests' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
                <div className="space-y-1">
                  <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Quests</h1>
                  <p className="text-sm text-[#8B93A7]">
                    Pick an active game quest, complete the timer, and claim your Sparks reward.
                  </p>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => onChangeTab('owner')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Quest</span>
                  </button>
                )}
              </div>

              {quests.length === 0 ? (
                <div className="rounded-xl bg-[#161920] border border-white/[0.06] p-12 text-center space-y-3">
                  <Target className="w-9 h-9 text-[#5B6478] mx-auto" />
                  <h3 className="font-[var(--font-display)] text-base font-bold text-white">
                    No active quests yet
                  </h3>
                  <p className="text-sm text-[#8B93A7] max-w-md mx-auto">
                    {isOwner
                      ? 'Create your first game quest so members can play and earn Sparks.'
                      : 'Check back soon! New quests posted by the Strike owner will appear here.'}
                  </p>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => onChangeTab('owner')}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create first Quest</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {quests.map((quest) => {
                    const prog = progressMap.get(quest.id);
                    const totalMs = quest.durationMinutes * 60 * 1000;
                    const elapsedMs = prog ? Math.max(0, nowMs - Date.parse(prog.startedAt)) : 0;
                    const remainingMs = prog ? Math.max(0, totalMs - elapsedMs) : totalMs;
                    const pct = prog ? Math.min(100, (elapsedMs / totalMs) * 100) : 0;
                    const ready = Boolean(prog && !prog.claimedAt && remainingMs === 0);
                    const claimed = Boolean(prog?.claimedAt);
                    const busy = busyId === quest.id;

                    return (
                      <div
                        key={quest.id}
                        className="rounded-xl bg-[#161920] border border-white/[0.06] p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[#F59E0B]">{quest.gameName}</span>
                                {!quest.active && (
                                  <span className="text-[11px] font-medium text-[#94A3B8]">· Paused</span>
                                )}
                              </div>
                              <h3 className="font-[var(--font-display)] text-lg font-bold text-white mt-0.5">
                                {quest.title}
                              </h3>
                            </div>
                            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-xs font-bold text-[#FDE68A] tabular-nums shrink-0">
                              <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
                              +{quest.rewardSparks.toLocaleString()}
                            </div>
                          </div>

                          <p className="text-xs text-[#CBD2DF] leading-relaxed">{quest.description}</p>

                          <div className="flex items-center gap-4 text-xs text-[#8B93A7]">
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <Clock className="w-3.5 h-3.5" />
                              Play for {quest.durationMinutes} min
                            </span>
                            {quest.actionUrl && (
                              <a
                                href={quest.actionUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#EF5338] hover:underline"
                              >
                                <span>Open game</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>

                          {prog && !claimed && (
                            <div className="space-y-1.5 pt-1">
                              <div className="flex items-center justify-between text-xs tabular-nums">
                                <span className={ready ? 'text-[#86EFAC] font-semibold' : 'text-[#CBD2DF]'}>
                                  {ready ? 'Quest complete — ready to claim!' : 'Quest in progress'}
                                </span>
                                <span className="font-mono text-[#8B93A7]">
                                  {ready ? '00:00' : formatDuration(remainingMs)}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-[#111318] overflow-hidden">
                                <div
                                  className={`h-full transition-all duration-500 ${
                                    ready ? 'bg-[#16A34A]' : 'bg-[#F59E0B]'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {claimed ? (
                            <div className="flex-1 h-9 rounded-lg bg-[#16A34A]/15 border border-[#16A34A]/35 text-[#86EFAC] text-xs font-semibold flex items-center justify-center gap-1.5">
                              <Check className="w-3.5 h-3.5" />
                              <span>Claimed +{quest.rewardSparks.toLocaleString()} Sparks</span>
                            </div>
                          ) : ready ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleClaimQuest(quest)}
                              className="flex-1 h-9 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#111318] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Claim {quest.rewardSparks.toLocaleString()} Sparks</span>
                            </button>
                          ) : prog ? (
                            <button
                              type="button"
                              disabled
                              className="flex-1 h-9 rounded-lg bg-[#111318] border border-white/[0.06] text-[#8B93A7] text-xs font-semibold flex items-center justify-center gap-1.5 tabular-nums cursor-not-allowed"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>{formatDuration(remainingMs)} left</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy || !quest.active}
                              onClick={() => void handleStartQuest(quest)}
                              className="flex-1 h-9 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>Start Quest</span>
                            </button>
                          )}

                          {isOwner && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleQuestActive(quest)}
                                title={quest.active ? 'Pause quest' : 'Resume quest'}
                                aria-label={quest.active ? 'Pause quest' : 'Resume quest'}
                                className="w-9 h-9 rounded-lg bg-[#111318] hover:bg-white/[0.08] border border-white/[0.08] text-[#CBD2DF] flex items-center justify-center"
                              >
                                {quest.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteQuest(quest.id)}
                                title="Delete quest"
                                aria-label="Delete quest"
                                className="w-9 h-9 rounded-lg bg-[#111318] hover:bg-[#DC2626] border border-white/[0.08] text-[#8B93A7] hover:text-white flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* GIVEAWAYS TAB */}
          {activeTab === 'giveaways' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
                <div className="space-y-1">
                  <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">Giveaways</h1>
                  <p className="text-sm text-[#8B93A7]">
                    Enter official Strike Spark giveaways for a fair random chance to win big.
                  </p>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => onChangeTab('owner')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Start Giveaway</span>
                  </button>
                )}
              </div>

              {giveaways.length === 0 ? (
                <div className="rounded-xl bg-[#161920] border border-white/[0.06] p-12 text-center space-y-3">
                  <Gift className="w-9 h-9 text-[#5B6478] mx-auto" />
                  <h3 className="font-[var(--font-display)] text-base font-bold text-white">
                    No giveaways running right now
                  </h3>
                  <p className="text-sm text-[#8B93A7] max-w-md mx-auto">
                    {isOwner
                      ? 'Start a Spark giveaway anytime — you can even announce it in your Strike official server.'
                      : 'Keep an eye on announcements in Strike official for the next Spark giveaway.'}
                  </p>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => onChangeTab('owner')}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-xs font-semibold text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Start first Giveaway</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {giveaways.map((g) => {
                    const endsMs = Date.parse(g.endsAt);
                    const remainingMs = Math.max(0, endsMs - nowMs);
                    const ended = g.status === 'ended' || remainingMs === 0;
                    const entered = g.entrantIds.includes(me.id);
                    const busy = busyId === g.id;
                    const winners = g.winnerIds
                      .map((wid) => users[wid])
                      .filter((u): u is PublicUser => Boolean(u));

                    return (
                      <div
                        key={g.id}
                        className="rounded-xl bg-[#161920] border border-white/[0.06] p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span
                                className={`text-xs font-semibold ${
                                  ended ? 'text-[#8B93A7]' : 'text-[#4ADE80]'
                                }`}
                              >
                                {ended ? 'Ended' : 'Live giveaway'}
                              </span>
                              <h3 className="font-[var(--font-display)] text-lg font-bold text-white mt-0.5">
                                {g.title}
                              </h3>
                            </div>
                            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-xs font-bold text-[#FDE68A] tabular-nums shrink-0">
                              <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
                              {g.rewardSparks.toLocaleString()}
                            </div>
                          </div>

                          <p className="text-xs text-[#CBD2DF] leading-relaxed">{g.description}</p>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#8B93A7] tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5" />
                              {g.entrantIds.length} {g.entrantIds.length === 1 ? 'entry' : 'entries'}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
                              {g.winnerCount} {g.winnerCount === 1 ? 'winner' : 'winners'}
                            </span>
                            {!ended && (
                              <span className="inline-flex items-center gap-1.5 font-mono text-[#CBD2DF]">
                                <Clock className="w-3.5 h-3.5" />
                                {formatDuration(remainingMs)}
                              </span>
                            )}
                          </div>

                          {ended && (
                            <div className="pt-2 border-t border-white/[0.06] space-y-2">
                              <div className="text-xs font-semibold text-[#8B93A7]">
                                {winners.length > 0 ? 'Winners' : 'Result'}
                              </div>
                              {winners.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                  {winners.map((w) => (
                                    <div
                                      key={w.id}
                                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#111318] border border-[#F59E0B]/25 text-xs font-medium text-white"
                                    >
                                      <Avatar src={w.avatarUrl} name={w.displayName} size="xs" />
                                      <span>{w.displayName}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-[#6B7488]">No entries received.</p>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {!ended ? (
                            <button
                              type="button"
                              disabled={busy || entered}
                              onClick={() => void handleEnterGiveaway(g)}
                              className={`flex-1 h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                                entered
                                  ? 'bg-[#16A34A]/15 border border-[#16A34A]/40 text-[#86EFAC] cursor-default'
                                  : 'bg-[#EF5338] hover:bg-[#DC482E] text-white'
                              }`}
                            >
                              {entered ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Entered</span>
                                </>
                              ) : (
                                <>
                                  <Gift className="w-3.5 h-3.5" />
                                  <span>Enter Giveaway</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <div className="flex-1 h-9 rounded-lg bg-[#111318] border border-white/[0.06] text-[#6B7488] text-xs font-medium flex items-center justify-center">
                              Giveaway closed
                            </div>
                          )}

                          {isOwner && !ended && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDrawGiveaway(g)}
                              className="h-9 px-3 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#111318] text-xs font-bold whitespace-nowrap"
                            >
                              Draw now
                            </button>
                          )}

                          {isOwner && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteGiveaway(g.id)}
                              title="Delete giveaway"
                              aria-label="Delete giveaway"
                              className="w-9 h-9 rounded-lg bg-[#111318] hover:bg-[#DC2626] border border-white/[0.08] text-[#8B93A7] hover:text-white flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* OWNER PANEL TAB */}
          {activeTab === 'owner' && isOwner && (
            <div className="space-y-6">
              <div className="border-b border-white/[0.06] pb-5 space-y-1">
                <div className="flex items-center gap-2">
                  <Crown className="w-5 h-5 text-[#F59E0B]" />
                  <h1 className="font-[var(--font-display)] text-2xl font-bold text-white">
                    Owner Panel
                  </h1>
                </div>
                <p className="text-sm text-[#8B93A7]">
                  You have unlimited Sparks and full owner permissions across Quests, Giveaways, Shop items, and member balances.
                </p>
              </div>

              <div className="grid lg:grid-cols-2 gap-5">
                {/* Create Quest */}
                <form
                  onSubmit={(e) => void handleCreateQuest(e)}
                  className="rounded-xl bg-[#161920] border border-white/[0.06] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-[#EF5338]" />
                    <h2 className="text-base font-bold text-white">Create a Quest</h2>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Quest title</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        placeholder="Play 15 minutes"
                        value={qTitle}
                        onChange={(e) => setQTitle(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Game name</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={40}
                        placeholder="Minecraft / BGMI / Valorant"
                        value={qGame}
                        onChange={(e) => setQGame(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Duration (minutes)</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={240}
                        value={qDuration}
                        onChange={(e) => setQDuration(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Spark reward</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={100000}
                        value={qReward}
                        onChange={(e) => setQReward(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">Game link (optional)</label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={qUrl}
                      onChange={(e) => setQUrl(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">Description</label>
                    <textarea
                      rows={2}
                      maxLength={240}
                      placeholder="Optional instructions for players."
                      value={qDesc}
                      onChange={(e) => setQDesc(e.target.value)}
                      className="w-full p-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] resize-none focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyId === 'owner-quest'}
                    className="w-full h-10 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{busyId === 'owner-quest' ? 'Publishing…' : 'Publish Quest'}</span>
                  </button>
                </form>

                {/* Start Giveaway */}
                <form
                  onSubmit={(e) => void handleCreateGiveaway(e)}
                  className="rounded-xl bg-[#161920] border border-white/[0.06] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <Gift className="w-4 h-4 text-[#F59E0B]" />
                    <h2 className="text-base font-bold text-white">Start a Giveaway</h2>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">Giveaway title</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      placeholder="Weekend 500 Sparks Drop"
                      value={gTitle}
                      onChange={(e) => setGTitle(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Sparks prize</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={1000000}
                        value={gReward}
                        onChange={(e) => setGReward(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Winners</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={20}
                        value={gWinners}
                        onChange={(e) => setGWinners(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Duration (min)</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={43200}
                        value={gDuration}
                        onChange={(e) => setGDuration(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Announce in server</label>
                      <select
                        value={gServerId}
                        onChange={(e) => setGServerId(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                      >
                        <option value="">No announcement</option>
                        {servers.map((srv) => (
                          <option key={srv.id} value={srv.id}>
                            {srv.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Text channel</label>
                      <select
                        value={gChannelId}
                        disabled={!gServerId || selectedServerTextChannels.length === 0}
                        onChange={(e) => setGChannelId(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white disabled:opacity-50 focus:border-[#EF5338] focus:outline-none"
                      >
                        {selectedServerTextChannels.length === 0 ? (
                          <option value="">—</option>
                        ) : (
                          selectedServerTextChannels.map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              #{ch.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">Details</label>
                    <textarea
                      rows={2}
                      maxLength={240}
                      placeholder="Optional note shown on the giveaway card."
                      value={gDesc}
                      onChange={(e) => setGDesc(e.target.value)}
                      className="w-full p-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] resize-none focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyId === 'owner-giveaway'}
                    className="w-full h-10 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-xs font-bold text-[#111318] flex items-center justify-center gap-1.5"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    <span>{busyId === 'owner-giveaway' ? 'Starting…' : 'Start Giveaway'}</span>
                  </button>
                </form>

                {/* Add Shop Item */}
                <form
                  onSubmit={(e) => void handleCreateShopItem(e)}
                  className="rounded-xl bg-[#161920] border border-white/[0.06] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-[#EF5338]" />
                    <h2 className="text-base font-bold text-white">Add Spark Shop Item</h2>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Item name</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={40}
                        placeholder="OG Legend Badge"
                        value={sName}
                        onChange={(e) => setSName(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Cost (Sparks)</label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={1000000}
                        value={sCost}
                        onChange={(e) => setSCost(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Category</label>
                      <select
                        value={sCategory}
                        onChange={(e) => setSCategory(e.target.value as ShopItemCategory)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                      >
                        <option value="badge">Profile Badge</option>
                        <option value="frame">Avatar Ring</option>
                        <option value="name_color">Name Color</option>
                        <option value="banner">Gradient Banner</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">
                        {sCategory === 'badge' ? 'Badge text' : 'Style'}
                      </label>
                      {sCategory === 'badge' && (
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={20}
                          placeholder="OG / Legend"
                          value={sRewardValue}
                          onChange={(e) => setSRewardValue(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                        />
                      )}
                      {sCategory === 'frame' && (
                        <select
                          value={sRewardValue}
                          onChange={(e) => setSRewardValue(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                        >
                          {AVATAR_FRAMES.filter((f) => f.id !== 'none').map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {sCategory === 'name_color' && (
                        <select
                          value={sRewardValue}
                          onChange={(e) => setSRewardValue(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                        >
                          {NAME_COLORS.filter((c) => c.id !== 'default').map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {sCategory === 'banner' && (
                        <select
                          value={sRewardValue}
                          onChange={(e) => setSRewardValue(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                        >
                          {BANNER_GRADIENTS.filter((g) => g.id !== 'none').map((g) => (
                            <option key={g.id} value={g.value}>
                              {g.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">Description</label>
                    <input
                      type="text"
                      maxLength={160}
                      placeholder="Short note shown on the shop card."
                      value={sDesc}
                      onChange={(e) => setSDesc(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyId === 'owner-shop'}
                    className="w-full h-10 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{busyId === 'owner-shop' ? 'Adding…' : 'Add to Spark Shop'}</span>
                  </button>
                </form>

                {/* Grant Sparks */}
                <form
                  onSubmit={(e) => void handleGrantSparks(e)}
                  className="rounded-xl bg-[#161920] border border-white/[0.06] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <Send className="w-4 h-4 text-[#F59E0B]" />
                    <h2 className="text-base font-bold text-white">Send Sparks to Member</h2>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">Choose member</label>
                    <select
                      value={grantUserId}
                      onChange={(e) => setGrantUserId(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                    >
                      <option value="">Type username or email below…</option>
                      {memberOptions.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} (@{u.username}#{u.tag})
                        </option>
                      ))}
                    </select>
                  </div>

                  {!grantUserId && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#CBD2DF]">Username#tag or email</label>
                      <input
                        type="text"
                        required={!grantUserId}
                        placeholder="alex#1234 or friend@email.com"
                        value={grantQuery}
                        onChange={(e) => setGrantQuery(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#CBD2DF]">
                      Sparks amount (use negative to deduct)
                    </label>
                    <input
                      type="number"
                      required
                      min={-1000000}
                      max={1000000}
                      value={grantAmount}
                      onChange={(e) => setGrantAmount(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white tabular-nums focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyId === 'owner-grant'}
                    className="w-full h-10 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{busyId === 'owner-grant' ? 'Sending…' : 'Update Member Sparks'}</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
