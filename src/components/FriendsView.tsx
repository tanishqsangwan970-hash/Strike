import React, { useState } from 'react';
import { Check, Menu, MessageSquare, Phone, Search, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { Friendship, PresenceStatus, PublicUser, STATUS_LABELS } from '../types';
import { Avatar } from './Avatar';

interface FriendsViewProps {
  myUserId: string;
  users: Record<string, PublicUser>;
  friendships: Friendship[];
  presence: Record<string, PresenceStatus>;
  onOpenDm: (userId: string) => void;
  onCallUser?: (user: PublicUser, video: boolean) => void;
  onFriendshipChanged: (friendship: Friendship, extraUsers?: Record<string, PublicUser>) => void;
  onFriendshipRemoved: (friendshipId: string) => void;
  onToggleMobileNav?: () => void;
}

export function FriendsView({
  myUserId,
  users,
  friendships,
  presence,
  onOpenDm,
  onCallUser,
  onFriendshipChanged,
  onFriendshipRemoved,
  onToggleMobileNav,
}: FriendsViewProps) {
  const [tab, setTab] = useState<'online' | 'all' | 'pending' | 'add'>('online');
  const [search, setSearch] = useState('');
  const [addInput, setAddInput] = useState('');
  const [addError, setAddError] = useState('');
  const [addSuccess, setAddSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [directoryResults, setDirectoryResults] = useState<PublicUser[] | null>(null);

  const acceptedFriends = friendships
    .filter((f) => f.status === 'accepted')
    .map((f) => {
      const otherId = f.requesterId === myUserId ? f.recipientId : f.requesterId;
      return { friendship: f, user: users[otherId] };
    })
    .filter((entry): entry is { friendship: Friendship; user: PublicUser } => Boolean(entry.user));

  const onlineFriends = acceptedFriends.filter((entry) => {
    const st = presence[entry.user.id] || 'offline';
    return st !== 'offline' && st !== 'invisible';
  });

  const pendingList = friendships
    .filter((f) => f.status === 'pending')
    .map((f) => {
      const incoming = f.recipientId === myUserId;
      const otherId = incoming ? f.requesterId : f.recipientId;
      return { friendship: f, user: users[otherId], incoming };
    })
    .filter((entry): entry is { friendship: Friendship; user: PublicUser; incoming: boolean } => Boolean(entry.user));

  const visibleFriends = (tab === 'online' ? onlineFriends : acceptedFriends).filter((entry) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      entry.user.displayName.toLowerCase().includes(q) ||
      entry.user.username.toLowerCase().includes(q)
    );
  });

  async function handleAddFriend(e: React.FormEvent, explicitQuery?: string) {
    e.preventDefault();
    setAddError('');
    setAddSuccess('');
    const q = (explicitQuery ?? addInput).trim();
    if (!q) return;
    setSubmitting(true);
    try {
      const res = await api.sendFriendRequest(q);
      onFriendshipChanged(res.friendship, { [res.targetUser.id]: res.targetUser });
      setAddSuccess(
        res.friendship.status === 'accepted'
          ? `You are now friends with ${res.targetUser.displayName}.`
          : `Friend request sent to ${res.targetUser.displayName} (@${res.targetUser.username}#${res.targetUser.tag}).`,
      );
      if (!explicitQuery) setAddInput('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSearchDirectory() {
    try {
      const res = await api.searchDirectory(addInput);
      setDirectoryResults(res.users);
    } catch {
      setDirectoryResults([]);
    }
  }

  async function handleRespond(friendshipId: string, action: 'accept' | 'decline' | 'remove') {
    const res = await api.respondFriend(friendshipId, action);
    if (action === 'accept' && res.friendship) {
      onFriendshipChanged(res.friendship);
    } else {
      onFriendshipRemoved(friendshipId);
    }
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#1C2029]">
      {/* Header */}
      <div className="h-12 px-3 sm:px-5 border-b border-white/[0.06] flex items-center gap-3 sm:gap-5 shrink-0 overflow-x-auto strike-scroll">
        {onToggleMobileNav && (
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label="Open navigation"
            className="md:hidden w-8 h-8 rounded-md flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.06] shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="flex items-center gap-2 text-white font-semibold text-sm whitespace-nowrap shrink-0">
          <Users className="w-4 h-4 text-[#8B93A7]" />
          <span>Friends</span>
        </div>
        <div className="h-5 w-px bg-white/[0.1] shrink-0" />
        <div className="flex items-center gap-1">
          {(['online', 'all', 'pending'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                tab === item ? 'bg-white/[0.1] text-white' : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {item === 'pending' && pendingList.length > 0
                ? `Pending (${pendingList.length})`
                : item}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setTab('add');
              setAddError('');
              setAddSuccess('');
            }}
            className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ml-1 ${
              tab === 'add' ? 'bg-[#EF5338]/20 text-[#EF5338]' : 'bg-[#EF5338] hover:bg-[#DC482E] text-white'
            }`}
          >
            Add friend
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto strike-scroll p-4 sm:p-6">
        {tab === 'add' ? (
          <div className="max-w-xl space-y-6">
            <div className="space-y-1.5">
              <h2 className="font-[var(--font-display)] text-xl font-bold text-white">Add a friend</h2>
              <p className="text-sm text-[#8B93A7]">
                Search by Strike username (for example <span className="font-mono text-[#CBD2DF]">alex#4821</span>)
                or email address.
              </p>
            </div>

            <form onSubmit={(e) => void handleAddFriend(e)} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={addInput}
                onChange={(e) => setAddInput(e.target.value)}
                placeholder="username#1234 or friend@email.com"
                className="flex-1 h-11 px-4 rounded-lg bg-[#111318] border border-white/[0.1] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || !addInput.trim()}
                className="h-11 px-5 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap shrink-0"
              >
                {submitting ? 'Sending…' : 'Send request'}
              </button>
            </form>

            {addError && <p className="text-sm text-[#F87171]">{addError}</p>}
            {addSuccess && <p className="text-sm text-[#4ADE80]">{addSuccess}</p>}

            <div className="pt-4 border-t border-white/[0.06] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#CBD2DF]">Browse Strike members</h3>
                <button
                  type="button"
                  onClick={() => void handleSearchDirectory()}
                  className="text-xs font-medium text-[#EF5338] hover:underline whitespace-nowrap"
                >
                  Load members
                </button>
              </div>
              {directoryResults !== null && (
                directoryResults.length === 0 ? (
                  <p className="text-sm text-[#8B93A7]">
                    No other members have joined yet. Open Strike in another browser tab or share
                    an invite link with a friend to connect.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.05] rounded-xl bg-[#181B23] border border-white/[0.06]">
                    {directoryResults.map((u) => (
                      <div key={u.id} className="flex items-center justify-between px-4 py-3 gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={u.avatarUrl} name={u.displayName} size="sm" status={presence[u.id] || 'offline'} showStatus ringColor="border-[#181B23]" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">{u.displayName}</div>
                            <div className="text-xs font-mono text-[#8B93A7] truncate">
                              @{u.username}#{u.tag}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void handleAddFriend(e, `${u.username}#${u.tag}`)}
                          className="px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-[#EF5338] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        ) : tab === 'pending' ? (
          <div className="max-w-2xl space-y-4">
            <div className="text-xs font-medium text-[#8B93A7] tabular-nums">
              Pending — {pendingList.length}
            </div>
            {pendingList.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm text-[#8B93A7]">No pending friend requests right now.</p>
                <button
                  type="button"
                  onClick={() => setTab('add')}
                  className="text-sm font-medium text-[#EF5338] hover:underline"
                >
                  Add a friend
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                {pendingList.map(({ friendship, user, incoming }) => (
                  <div key={friendship.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={user.avatarUrl} name={user.displayName} size="md" status={presence[user.id] || 'offline'} showStatus ringColor="border-[#1C2029]" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{user.displayName}</div>
                        <div className="text-xs text-[#8B93A7]">
                          {incoming ? 'Incoming friend request' : 'Outgoing friend request'} · @{user.username}#{user.tag}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {incoming && (
                        <button
                          type="button"
                          onClick={() => void handleRespond(friendship.id, 'accept')}
                          aria-label={`Accept ${user.displayName}`}
                          className="w-9 h-9 rounded-full bg-[#16A34A]/20 hover:bg-[#16A34A] text-[#4ADE80] hover:text-white flex items-center justify-center transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRespond(friendship.id, 'decline')}
                        aria-label={`Dismiss ${user.displayName}`}
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#DC2626] text-[#8B93A7] hover:text-white flex items-center justify-center transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-2xl space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7488] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search friends"
                className="w-full h-9 pl-10 pr-4 rounded-lg bg-[#111318] border border-white/[0.06] text-sm text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
            </div>

            <div className="text-xs font-medium text-[#8B93A7] tabular-nums">
              {tab === 'online' ? 'Online' : 'All friends'} — {visibleFriends.length}
            </div>

            {visibleFriends.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <p className="text-sm text-[#8B93A7]">
                  {tab === 'online'
                    ? 'No friends are online right now.'
                    : 'Your friends list is quiet. Invite a friend by handle or email.'}
                </p>
                <button
                  type="button"
                  onClick={() => setTab('add')}
                  className="px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] text-sm font-semibold text-white whitespace-nowrap"
                >
                  Add a friend
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                {visibleFriends.map(({ friendship, user }) => {
                  const st = presence[user.id] || 'offline';
                  return (
                    <div
                      key={friendship.id}
                      className="py-3 px-2 -mx-2 rounded-lg hover:bg-white/[0.03] flex items-center justify-between gap-4 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDm(user.id)}
                        className="flex items-center gap-3 min-w-0 text-left flex-1"
                      >
                        <Avatar
                          src={user.avatarUrl}
                          name={user.displayName}
                          size="md"
                          status={st}
                          showStatus
                          ringColor="border-[#1C2029]"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {user.displayName}
                            <span className="ml-1.5 text-xs font-mono font-normal text-[#6B7488]">
                              @{user.username}#{user.tag}
                            </span>
                          </div>
                          <div className="text-xs text-[#8B93A7] truncate">
                            {user.customStatus || STATUS_LABELS[st]}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {onCallUser && (
                          <button
                            type="button"
                            onClick={() => onCallUser(user, false)}
                            title={`Call ${user.displayName}`}
                            aria-label={`Call ${user.displayName}`}
                            className="w-9 h-9 rounded-full bg-[#111318] hover:bg-[#16A34A]/25 text-[#CBD2DF] hover:text-[#4ADE80] flex items-center justify-center transition-colors"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDm(user.id)}
                          aria-label={`Message ${user.displayName}`}
                          className="w-9 h-9 rounded-full bg-[#111318] hover:bg-white/[0.1] text-[#CBD2DF] hover:text-white flex items-center justify-center transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(friendship.id, 'remove')}
                          aria-label={`Remove ${user.displayName}`}
                          className="w-9 h-9 rounded-full bg-[#111318] hover:bg-[#DC2626]/25 text-[#8B93A7] hover:text-[#F87171] flex items-center justify-center transition-colors"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
