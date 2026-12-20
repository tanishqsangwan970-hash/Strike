import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Hash,
  Plus,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  BuiltInBotDef,
  Server,
  ServerBot,
  ServerWebhook,
} from '../types';

interface ServerIntegrationsPanelProps {
  server: Server;
  canEdit: boolean;
  mode: 'integrations' | 'directory';
}

const BOT_COLORS = ['#EF5338', '#10B981', '#6366F1', '#F59E0B', '#3B82F6', '#EC4899'];

export function ServerIntegrationsPanel({
  server,
  canEdit,
  mode,
}: ServerIntegrationsPanelProps) {
  const [webhooks, setWebhooks] = useState<ServerWebhook[]>([]);
  const [bots, setBots] = useState<ServerBot[]>([]);
  const [botDirectory, setBotDirectory] = useState<BuiltInBotDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const textChannels = server.channels.filter((c) => c.type === 'text');

  // Create webhook form
  const [whName, setWhName] = useState('');
  const [whChannelId, setWhChannelId] = useState(textChannels[0]?.id || '');
  const [whAvatarUrl, setWhAvatarUrl] = useState('');

  // Create custom bot form
  const [botName, setBotName] = useState('');
  const [botDesc, setBotDesc] = useState('');
  const [botPrefix, setBotPrefix] = useState('!');
  const [botColor, setBotColor] = useState(BOT_COLORS[0]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    void api
      .getServerIntegrations(server.id)
      .then((res) => {
        if (cancelled) return;
        setWebhooks(res.webhooks);
        setBots(res.bots);
        setBotDirectory(res.botDirectory);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load integrations.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [server.id]);

  function flash(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? '' : c)), 3200);
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!whName.trim() || !whChannelId) return;
    setBusyId('create-wh');
    setError('');
    try {
      const res = await api.createWebhook(server.id, {
        name: whName.trim(),
        channelId: whChannelId,
        avatarUrl: whAvatarUrl.trim() || undefined,
      });
      setWebhooks((prev) => [res.webhook, ...prev]);
      setWhName('');
      setWhAvatarUrl('');
      flash(`Webhook "${res.webhook.name}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create webhook.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteWebhook(id: string) {
    setBusyId(id);
    setError('');
    try {
      await api.deleteWebhook(server.id, id);
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
      flash('Webhook deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete webhook.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestWebhook(wh: ServerWebhook) {
    setBusyId(`test-${wh.id}`);
    setError('');
    try {
      const res = await api.testWebhook(server.id, wh.id);
      setWebhooks((prev) => prev.map((w) => (w.id === wh.id ? res.webhook : w)));
      flash(`Sent a test message from "${wh.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test webhook.');
    } finally {
      setBusyId(null);
    }
  }

  function copyText(id: string, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  }

  async function handleAddDirectoryBot(dirId: string) {
    setBusyId(`dir-${dirId}`);
    setError('');
    try {
      const res = await api.addDirectoryBot(server.id, dirId);
      setBots((prev) => (prev.some((b) => b.id === res.bot.id) ? prev : [...prev, res.bot]));
      flash(`${res.bot.name} added to ${server.name}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add bot.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateCustomBot(e: React.FormEvent) {
    e.preventDefault();
    if (!botName.trim()) return;
    setBusyId('custom-bot');
    setError('');
    try {
      const res = await api.createCustomBot(server.id, {
        name: botName.trim(),
        description: botDesc.trim(),
        prefix: botPrefix.trim() || '!',
        avatarColor: botColor,
      });
      setBots((prev) => [...prev, res.bot]);
      setBotName('');
      setBotDesc('');
      flash(`Custom bot "${res.bot.name}" added! Try ${res.bot.prefix}ping in chat.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create bot.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleBot(bot: ServerBot) {
    setBusyId(`toggle-${bot.id}`);
    setError('');
    try {
      const res = await api.updateBot(server.id, bot.id, { enabled: !bot.enabled });
      setBots((prev) => prev.map((b) => (b.id === bot.id ? res.bot : b)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update bot.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteBot(botId: string) {
    setBusyId(`del-bot-${botId}`);
    setError('');
    try {
      await api.deleteBot(server.id, botId);
      setBots((prev) => prev.filter((b) => b.id !== botId));
      flash('Bot removed from server.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove bot.');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <div className="text-xs text-[#8B93A7] py-6">Loading integrations…</div>;
  }

  if (mode === 'directory') {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="font-[var(--font-display)] text-xl font-bold text-white">App Directory</h3>
          <p className="text-xs text-[#8B93A7] mt-1">
            Add built-in Strike bots to your server. Once added, anyone can trigger their commands directly in chat.
          </p>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}
        {notice && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 text-xs text-[#6EE7B7]">
            {notice}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          {botDirectory.map((def) => {
            const installed = bots.find((b) => b.directoryBotId === def.id);
            return (
              <div
                key={def.id}
                className="rounded-2xl bg-[#12141A] border border-white/[0.08] p-4 flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 shadow"
                    style={{ backgroundColor: def.avatarColor }}
                  >
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-white">{def.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#5865F2]/25 text-[9px] font-bold uppercase tracking-wider text-[#A5B4FC]">
                        BOT
                      </span>
                      <span className="text-[10px] text-[#6B7488] ml-auto">{def.category}</span>
                    </div>
                    <p className="text-xs text-[#8B93A7] mt-1 leading-relaxed">{def.description}</p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#181B23] border border-white/[0.05] p-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7488]">
                    Commands
                  </div>
                  {def.commands.map((c) => (
                    <div key={c.cmd} className="flex items-center justify-between gap-2 text-[11px]">
                      <code className="font-mono text-[#FFB4A3]">{c.cmd}</code>
                      <span className="text-[#8B93A7] truncate text-right">{c.desc}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-auto pt-1 flex items-center justify-end gap-2">
                  {installed ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6EE7B7] mr-auto">
                        <Check className="w-3.5 h-3.5" />
                        <span>Added</span>
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={busyId === `del-bot-${installed.id}`}
                          onClick={() => void handleDeleteBot(installed.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#DC2626]/15 hover:bg-[#DC2626]/25 text-xs font-medium text-[#FCA5A5]"
                        >
                          Remove
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!canEdit || busyId === `dir-${def.id}`}
                      onClick={() => void handleAddDirectoryBot(def.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] disabled:opacity-50 text-xs font-semibold text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{busyId === `dir-${def.id}` ? 'Adding…' : 'Add to Server'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h3 className="font-[var(--font-display)] text-xl font-bold text-white">Integrations</h3>
        <p className="text-xs text-[#8B93A7] mt-1">
          Manage incoming webhooks and active bots connected to {server.name}.
        </p>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}
      {notice && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 text-xs text-[#6EE7B7]">
          {notice}
        </div>
      )}

      {/* Webhooks Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Webhook className="w-4 h-4 text-[#3B82F6]" />
          <h4 className="text-sm font-bold text-white">Webhooks ({webhooks.length})</h4>
        </div>

        {canEdit && (
          <form
            onSubmit={(e) => void handleCreateWebhook(e)}
            className="rounded-2xl bg-[#12141A] border border-white/[0.08] p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-white">Create New Webhook</div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                maxLength={48}
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="Webhook name (e.g. GitHub Updates)"
                className="h-9 px-3 rounded-lg bg-[#181B23] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
              />
              <select
                value={whChannelId}
                onChange={(e) => setWhChannelId(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[#181B23] border border-white/[0.08] text-xs text-white focus:border-[#EF5338] focus:outline-none"
              >
                {textChannels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    #{ch.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={whAvatarUrl}
                onChange={(e) => setWhAvatarUrl(e.target.value)}
                placeholder="Optional avatar image URL (https://...)"
                className="flex-1 h-9 px-3 rounded-lg bg-[#181B23] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyId === 'create-wh' || !textChannels.length}
                className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{busyId === 'create-wh' ? 'Creating…' : 'Create Webhook'}</span>
              </button>
            </div>
          </form>
        )}

        {webhooks.length === 0 ? (
          <p className="text-xs text-[#6B7488]">No webhooks created yet.</p>
        ) : (
          <div className="space-y-3">
            {webhooks.map((wh) => {
              const ch = server.channels.find((c) => c.id === wh.channelId);
              const curlCmd = wh.url
                ? `curl -X POST "${wh.url}" -H "Content-Type: application/json" -d '{"content":"Hello from webhook!"}'`
                : '';
              return (
                <div
                  key={wh.id}
                  className="rounded-2xl bg-[#12141A] border border-white/[0.08] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {wh.avatarUrl ? (
                        <img
                          src={wh.avatarUrl}
                          alt={wh.name}
                          className="w-9 h-9 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-[#3B82F6]/20 text-[#60A5FA] flex items-center justify-center shrink-0">
                          <Webhook className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-white truncate">{wh.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-[#3B82F6]/20 text-[9px] font-bold uppercase text-[#93C5FD]">
                            WEBHOOK
                          </span>
                        </div>
                        <div className="text-[11px] text-[#8B93A7] flex items-center gap-1 mt-0.5">
                          <Hash className="w-3 h-3" />
                          <span>{ch?.name || 'deleted-channel'}</span>
                        </div>
                      </div>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === `test-${wh.id}`}
                          onClick={() => void handleTestWebhook(wh)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-medium text-white"
                        >
                          <Send className="w-3 h-3" />
                          <span>Test</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === wh.id}
                          onClick={() => void handleDeleteWebhook(wh.id)}
                          aria-label="Delete webhook"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-[#F87171] hover:bg-[#DC2626]/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {canEdit && wh.url && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <code className="flex-1 truncate text-[11px] font-mono px-2.5 py-1.5 rounded-lg bg-[#181B23] text-[#CBD2DF] border border-white/[0.06]">
                          {wh.url}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(`url-${wh.id}`, wh.url!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-medium text-white shrink-0"
                        >
                          {copiedId === `url-${wh.id}` ? (
                            <Check className="w-3 h-3 text-[#4ADE80]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === `url-${wh.id}` ? 'Copied' : 'Copy URL'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(`curl-${wh.id}`, curlCmd)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-medium text-[#CBD2DF] shrink-0"
                        >
                          {copiedId === `curl-${wh.id}` ? 'Copied!' : 'cURL'}
                        </button>
                      </div>
                      <p className="text-[10px] text-[#6B7488]">
                        Keep this URL private — anyone with it can post JSON <code className="font-mono">{`{"content":"..."}`}</code> into #{ch?.name}.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bots Section */}
      <section className="space-y-4 pt-4 border-t border-white/[0.06]">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#EF5338]" />
          <h4 className="text-sm font-bold text-white">Active Bots ({bots.length})</h4>
        </div>

        {canEdit && (
          <form
            onSubmit={(e) => void handleCreateCustomBot(e)}
            className="rounded-2xl bg-[#12141A] border border-white/[0.08] p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-white">Create Custom Bot</div>
            <div className="grid sm:grid-cols-[1fr_100px] gap-3">
              <input
                type="text"
                required
                maxLength={32}
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                placeholder="Bot name (e.g. SquadBot)"
                className="h-9 px-3 rounded-lg bg-[#181B23] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
              />
              <input
                type="text"
                maxLength={3}
                value={botPrefix}
                onChange={(e) => setBotPrefix(e.target.value)}
                placeholder="Prefix !"
                className="h-9 px-3 rounded-lg bg-[#181B23] border border-white/[0.08] text-xs font-mono text-white focus:border-[#EF5338] focus:outline-none"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
              <input
                type="text"
                maxLength={140}
                value={botDesc}
                onChange={(e) => setBotDesc(e.target.value)}
                placeholder="Short description of what your bot does"
                className="flex-1 h-9 px-3 rounded-lg bg-[#181B23] border border-white/[0.08] text-xs text-white placeholder:text-[#6B7488] focus:border-[#EF5338] focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                {BOT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBotColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full border-2 ${
                      botColor === c ? 'border-white scale-110' : 'border-transparent'
                    }`}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={busyId === 'custom-bot'}
                className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-lg bg-[#EF5338] hover:bg-[#F2674E] text-xs font-semibold text-white shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Bot</span>
              </button>
            </div>
          </form>
        )}

        {bots.length === 0 ? (
          <p className="text-xs text-[#6B7488]">
            No bots added yet. Create a custom bot above or browse the App Directory to install StrikeBot, WelcomeBot, GameBot, or AlertBot.
          </p>
        ) : (
          <div className="space-y-2.5">
            {bots.map((bot) => (
              <div
                key={bot.id}
                className="rounded-xl bg-[#12141A] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: bot.avatarColor }}
                  >
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-white truncate">{bot.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#5865F2]/25 text-[9px] font-bold uppercase text-[#A5B4FC]">
                        BOT
                      </span>
                      <span className="text-[11px] font-mono text-[#6B7488]">
                        prefix: {bot.prefix}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8B93A7] truncate">
                      {bot.description || 'Responds to ping and help commands.'}
                    </p>
                  </div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleBot(bot)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                        bot.enabled
                          ? 'bg-[#10B981]/20 text-[#6EE7B7]'
                          : 'bg-white/[0.08] text-[#8B93A7]'
                      }`}
                    >
                      {bot.enabled ? 'Enabled' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteBot(bot.id)}
                      aria-label="Remove bot"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-[#F87171] hover:bg-[#DC2626]/15"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
