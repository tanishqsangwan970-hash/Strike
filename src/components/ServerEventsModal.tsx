import React, { useState } from 'react';
import {
  Calendar,
  Check,
  ExternalLink,
  Hash,
  MapPin,
  Plus,
  Star,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  AuthUser,
  EventLocationType,
  PublicUser,
  Server,
  ServerEvent,
} from '../types';
import { Avatar } from './Avatar';

interface ServerEventsModalProps {
  server: Server;
  me: AuthUser;
  users: Record<string, PublicUser>;
  events: ServerEvent[];
  canManageServer: boolean;
  initialMode?: 'list' | 'create';
  onClose: () => void;
  onEventUpdated: (event: ServerEvent) => void;
  onEventDeleted: (eventId: string) => void;
  onJoinChannel?: (channelId: string, type: 'text' | 'voice') => void;
}

const COVER_SWATCHES = ['#EF5338', '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getEventStatus(ev: ServerEvent): { label: string; className: string } {
  const now = Date.now();
  const start = new Date(ev.startsAt).getTime();
  const end = ev.endsAt ? new Date(ev.endsAt).getTime() : start + 2 * 60 * 60 * 1000;
  if (now >= start && now <= end) {
    return { label: 'LIVE NOW', className: 'bg-[#10B981]/20 text-[#6EE7B7] border-[#10B981]/35' };
  }
  if (now > end) {
    return { label: 'ENDED', className: 'bg-white/[0.08] text-[#8B93A7] border-white/[0.1]' };
  }
  return { label: 'UPCOMING', className: 'bg-[#EF5338]/20 text-[#FFB4A3] border-[#EF5338]/35' };
}

export function ServerEventsModal({
  server,
  me,
  users,
  events,
  canManageServer,
  initialMode = 'list',
  onClose,
  onEventUpdated,
  onEventDeleted,
  onJoinChannel,
}: ServerEventsModalProps) {
  const [mode, setMode] = useState<'list' | 'create'>(initialMode);
  const voiceChannels = server.channels.filter((c) => c.type === 'voice');
  const textChannels = server.channels.filter((c) => c.type === 'text');

  const defaultStart = new Date(Date.now() + 60 * 60 * 1000);
  defaultStart.setMinutes(0, 0, 0);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [locationType, setLocationType] = useState<EventLocationType>(
    voiceChannels.length > 0 ? 'voice' : textChannels.length > 0 ? 'text' : 'external',
  );
  const [channelId, setChannelId] = useState(voiceChannels[0]?.id || textChannels[0]?.id || '');
  const [externalLocation, setExternalLocation] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalDatetimeValue(defaultStart));
  const [endsAt, setEndsAt] = useState('');
  const [coverColor, setCoverColor] = useState(COVER_SWATCHES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.createServerEvent(server.id, {
        title: title.trim(),
        description: description.trim(),
        locationType,
        channelId: locationType !== 'external' ? channelId : undefined,
        externalLocation: locationType === 'external' ? externalLocation.trim() : undefined,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
        coverColor,
      });
      onEventUpdated(res.event);
      setTitle('');
      setDescription('');
      setExternalLocation('');
      setEndsAt('');
      setMode('list');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create event.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleInterested(eventId: string) {
    try {
      const res = await api.toggleEventInterested(server.id, eventId);
      onEventUpdated(res.event);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update RSVP.');
    }
  }

  async function handleDelete(eventId: string) {
    try {
      await api.deleteServerEvent(server.id, eventId);
      onEventDeleted(eventId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete event.');
    }
  }

  const sortedEvents = [...events].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Server Events"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-[#181B23] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Calendar className="w-5 h-5 text-[#EF5338] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-[var(--font-display)] text-lg font-bold text-white truncate">
                {mode === 'create' ? 'Create Event' : `${server.name} Events`}
              </h2>
              <p className="text-xs text-[#8B93A7]">
                {mode === 'create'
                  ? 'Schedule a hangout, tournament, stream, or meetup for your server.'
                  : `${sortedEvents.length} scheduled event${sortedEvents.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {mode === 'list' ? (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('create');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Event</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('list');
                }}
                className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white"
              >
                Back to Events
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close events"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto strike-scroll p-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          {mode === 'create' ? (
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#CBD2DF]">Event Topic</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Friday Night Roblox Tournament"
                  className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#CBD2DF]">Location Type</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['voice', 'Voice Channel', Volume2],
                      ['text', 'Text Channel', Hash],
                      ['external', 'Somewhere Else', MapPin],
                    ] as const
                  ).map(([type, label, Icon]) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setLocationType(type);
                        if (type === 'voice') setChannelId(voiceChannels[0]?.id || '');
                        if (type === 'text') setChannelId(textChannels[0]?.id || '');
                      }}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-medium flex flex-col items-center gap-1.5 transition-colors ${
                        locationType === type
                          ? 'bg-[#EF5338]/15 border-[#EF5338]/60 text-white'
                          : 'bg-[#12141A] border-white/[0.08] text-[#8B93A7] hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {locationType === 'voice' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DF]">Voice Channel</span>
                  <select
                    required
                    value={channelId}
                    onChange={(e) => setChannelId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                  >
                    {voiceChannels.length === 0 && <option value="">No voice channels available</option>}
                    {voiceChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        🔊 {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {locationType === 'text' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DF]">Text Channel</span>
                  <select
                    required
                    value={channelId}
                    onChange={(e) => setChannelId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                  >
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        # {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {locationType === 'external' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DF]">Location or URL</span>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={externalLocation}
                    onChange={(e) => setExternalLocation(e.target.value)}
                    placeholder="e.g. https://twitch.tv/... or Private Server Link"
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
                  />
                </label>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DF]">Start Date & Time</span>
                  <input
                    type="datetime-local"
                    required
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DF]">End Time (optional)</span>
                  <input
                    type="datetime-local"
                    value={endsAt}
                    onChange={(e) => setEndsAt(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white focus:border-[#EF5338] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#CBD2DF]">Description</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell everyone what to expect, rules, or prizes…"
                  className="w-full p-3 rounded-lg bg-[#111318] border border-white/[0.08] text-sm text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none resize-none"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#CBD2DF]">Banner Accent Color</span>
                <div className="flex flex-wrap gap-2">
                  {COVER_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCoverColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-8 h-8 rounded-lg border-2 ${
                        coverColor === c ? 'border-white scale-105' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white"
                >
                  {busy ? 'Creating…' : 'Create Event'}
                </button>
              </div>
            </form>
          ) : sortedEvents.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto text-[#8B93A7]">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-white">No events scheduled yet</div>
              <p className="text-xs text-[#8B93A7] max-w-sm mx-auto">
                Plan a game night, voice hangout, watch party, or announcement so members can RSVP.
              </p>
              <button
                type="button"
                onClick={() => setMode('create')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create the first event</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedEvents.map((ev) => {
                const status = getEventStatus(ev);
                const host = users[ev.createdBy];
                const isInterested = ev.interestedUserIds.includes(me.id);
                const canDelete = ev.createdBy === me.id || canManageServer;
                const channel =
                  ev.locationType !== 'external' && ev.channelId
                    ? server.channels.find((c) => c.id === ev.channelId)
                    : undefined;
                const isExternalUrl =
                  ev.locationType === 'external' &&
                  ev.externalLocation &&
                  /^https?:\/\//i.test(ev.externalLocation);

                return (
                  <div
                    key={ev.id}
                    className="rounded-2xl bg-[#12141A] border border-white/[0.08] overflow-hidden"
                  >
                    <div className="h-2 w-full" style={{ backgroundColor: ev.coverColor || '#EF5338' }} />
                    <div className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold tracking-wider ${status.className}`}
                            >
                              {status.label}
                            </span>
                            <span className="text-xs font-mono text-[#CBD2DF]">
                              {new Date(ev.startsAt).toLocaleString([], {
                                weekday: 'short',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-white leading-snug">{ev.title}</h3>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(ev.id)}
                            aria-label="Delete event"
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7488] hover:text-[#F87171] hover:bg-[#DC2626]/15 shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {ev.description && (
                        <p className="text-xs text-[#A3ABC0] whitespace-pre-wrap leading-relaxed">
                          {ev.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                        <div className="flex items-center gap-3 flex-wrap text-xs text-[#8B93A7]">
                          {channel ? (
                            <button
                              type="button"
                              onClick={() => {
                                onJoinChannel?.(channel.id, channel.type);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1.5 text-[#CBD2DF] hover:text-white"
                            >
                              {channel.type === 'voice' ? (
                                <Volume2 className="w-3.5 h-3.5 text-[#10B981]" />
                              ) : (
                                <Hash className="w-3.5 h-3.5 text-[#EF5338]" />
                              )}
                              <span>{channel.name}</span>
                            </button>
                          ) : isExternalUrl ? (
                            <a
                              href={ev.externalLocation}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span className="truncate max-w-[200px]">{ev.externalLocation}</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#CBD2DF]">
                              <MapPin className="w-3.5 h-3.5 text-[#F59E0B]" />
                              <span>{ev.externalLocation || 'Server Event'}</span>
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5" />
                            <span>{ev.interestedUserIds.length} interested</span>
                          </span>

                          {host && (
                            <span className="inline-flex items-center gap-1.5">
                              <Avatar src={host.avatarUrl} name={host.displayName} size="xs" />
                              <span>by {host.displayName}</span>
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggleInterested(ev.id)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                            isInterested
                              ? 'bg-[#10B981]/20 text-[#6EE7B7] border border-[#10B981]/40'
                              : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
                          }`}
                        >
                          {isInterested ? <Check className="w-3.5 h-3.5" /> : <Star className="w-3.5 h-3.5" />}
                          <span>{isInterested ? 'Interested' : "I'm Interested"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
