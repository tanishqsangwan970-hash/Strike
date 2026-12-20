import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Smile,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { MessageAttachment } from '../types';

export type MediaPickerTab = 'emoji' | 'gif' | 'meme';

interface MediaResult {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  source: string;
}

interface EmojiEntry {
  char: string;
  name: string;
}

const EMOJI_CATEGORIES: Array<{ id: string; label: string; icon: string; items: EmojiEntry[] }> = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: '😀',
    items: [
      { char: '😀', name: 'grin smile happy' },
      { char: '😃', name: 'smiley happy' },
      { char: '😄', name: 'smile joy' },
      { char: '😁', name: 'beam grin' },
      { char: '😆', name: 'laugh haha xd' },
      { char: '😅', name: 'sweat laugh nervous' },
      { char: '🤣', name: 'rofl lol laugh' },
      { char: '😂', name: 'joy lol tears laugh' },
      { char: '🙂', name: 'smile slight' },
      { char: '🙃', name: 'upside down silly' },
      { char: '😉', name: 'wink' },
      { char: '😊', name: 'blush happy warm' },
      { char: '😇', name: 'angel halo' },
      { char: '🥰', name: 'love hearts smiling' },
      { char: '😍', name: 'heart eyes love' },
      { char: '🤩', name: 'star eyes wow' },
      { char: '😘', name: 'kiss love' },
      { char: '😋', name: 'yum tasty' },
      { char: '😛', name: 'tongue silly' },
      { char: '😜', name: 'wink tongue crazy' },
      { char: '🤪', name: 'zany goofy' },
      { char: '😎', name: 'cool sunglasses swag' },
      { char: '🤓', name: 'nerd glasses smart' },
      { char: '🧐', name: 'monocle inspect' },
      { char: '😏', name: 'smirk smug' },
      { char: '😒', name: 'unamused meh' },
      { char: '🙄', name: 'eyeroll bruh' },
      { char: '😬', name: 'grimace awkward yikes' },
      { char: '🤔', name: 'think hmm' },
      { char: '🤫', name: 'shush quiet secret' },
      { char: '🤭', name: 'giggle oops' },
      { char: '😴', name: 'sleep zzz tired' },
      { char: '🤯', name: 'mind blown shocked boom' },
      { char: '😱', name: 'scream omg shock' },
      { char: '😳', name: 'flushed shocked' },
      { char: '🥺', name: 'pleading cute pls' },
      { char: '😢', name: 'cry sad tear' },
      { char: '😭', name: 'sob cry sad loud' },
      { char: '😤', name: 'huff angry triumph' },
      { char: '😡', name: 'angry mad rage' },
      { char: '🤬', name: 'rage swear angry' },
      { char: '🤡', name: 'clown lol meme' },
      { char: '💀', name: 'skull dead lol rip' },
      { char: '👻', name: 'ghost spooky' },
      { char: '🤖', name: 'robot bot ai' },
      { char: '😈', name: 'devil grin mischievous' },
      { char: '🥳', name: 'party celebrate birthday' },
      { char: '🫠', name: 'melting awkward' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👍',
    items: [
      { char: '👍', name: 'thumbs up like gg yes' },
      { char: '👎', name: 'thumbs down dislike no' },
      { char: '👏', name: 'clap applause bravo' },
      { char: '🙌', name: 'raised hands celebrate' },
      { char: '🤝', name: 'handshake deal gg' },
      { char: '🙏', name: 'pray please thanks' },
      { char: '✌️', name: 'peace victory gg' },
      { char: '🤞', name: 'crossed fingers luck' },
      { char: '🤟', name: 'love rock' },
      { char: '🤘', name: 'rock metal' },
      { char: '👌', name: 'ok nice perfect' },
      { char: '🤌', name: 'pinched chef kiss' },
      { char: '👋', name: 'wave hi hello bye' },
      { char: '🫡', name: 'salute respect f' },
      { char: '💪', name: 'muscle strong flex' },
      { char: '🫶', name: 'heart hands love' },
      { char: '👀', name: 'eyes look sus' },
      { char: '🤷', name: 'shrug idk' },
      { char: '🤦', name: 'facepalm bruh' },
      { char: '🙋', name: 'raise hand me' },
      { char: '☝️', name: 'point up um actually' },
      { char: '👇', name: 'point down below' },
      { char: '👈', name: 'point left' },
      { char: '👉', name: 'point right' },
    ],
  },
  {
    id: 'hearts',
    label: 'Hearts',
    icon: '❤️',
    items: [
      { char: '❤️', name: 'red heart love' },
      { char: '🧡', name: 'orange heart strike' },
      { char: '💛', name: 'yellow heart' },
      { char: '💚', name: 'green heart' },
      { char: '💙', name: 'blue heart' },
      { char: '💜', name: 'purple heart' },
      { char: '🖤', name: 'black heart' },
      { char: '🤍', name: 'white heart' },
      { char: '💔', name: 'broken heart sad' },
      { char: '❤️‍🔥', name: 'fire heart passion' },
      { char: '💖', name: 'sparkle heart' },
      { char: '💯', name: '100 hundred real' },
      { char: '💢', name: 'anger symbol' },
      { char: '💥', name: 'boom explosion' },
      { char: '💫', name: 'dizzy star' },
      { char: '💦', name: 'sweat drops' },
    ],
  },
  {
    id: 'gaming',
    label: 'Gaming',
    icon: '🎮',
    items: [
      { char: '🎮', name: 'controller game gaming' },
      { char: '🕹️', name: 'joystick arcade' },
      { char: '🏆', name: 'trophy win champion' },
      { char: '🥇', name: 'gold medal first' },
      { char: '🥈', name: 'silver medal second' },
      { char: '🥉', name: 'bronze medal third' },
      { char: '👑', name: 'crown king queen owner' },
      { char: '⚔️', name: 'swords battle pvp' },
      { char: '🛡️', name: 'shield defense tank' },
      { char: '🎯', name: 'target aim bullseye' },
      { char: '🎲', name: 'dice roll rng' },
      { char: '🃏', name: 'joker card' },
      { char: '🎧', name: 'headphones voice music' },
      { char: '🎤', name: 'mic microphone' },
      { char: '🚀', name: 'rocket boost launch' },
      { char: '⚡', name: 'lightning bolt strike fast' },
      { char: '🔥', name: 'fire lit hot' },
      { char: '💎', name: 'diamond gem rare' },
      { char: '💰', name: 'money bag cash' },
      { char: '🎉', name: 'party popper confetti' },
      { char: '🎊', name: 'confetti celebrate' },
      { char: '💣', name: 'bomb' },
      { char: '🧩', name: 'puzzle piece' },
      { char: '🏁', name: 'finish flag race' },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols',
    icon: '✨',
    items: [
      { char: '✨', name: 'sparkles magic shiny' },
      { char: '⭐', name: 'star favorite' },
      { char: '🌟', name: 'glowing star' },
      { char: '✅', name: 'check yes done' },
      { char: '❌', name: 'cross no wrong' },
      { char: '⚠️', name: 'warning alert' },
      { char: '📌', name: 'pin important' },
      { char: '📢', name: 'announce megaphone' },
      { char: '🔔', name: 'bell notify' },
      { char: '🔒', name: 'lock private' },
      { char: '🔓', name: 'unlock' },
      { char: '💡', name: 'idea lightbulb' },
      { char: '🎵', name: 'music note' },
      { char: '🎶', name: 'music notes' },
      { char: '💬', name: 'chat speech bubble' },
      { char: '📺', name: 'tv screen stream' },
      { char: '📸', name: 'camera flash' },
      { char: '・', name: 'dot separator middle' },
      { char: '│', name: 'bar separator pipe' },
      { char: '✦', name: 'star symbol diamond' },
      { char: '「', name: 'bracket left' },
      { char: '」', name: 'bracket right' },
      { char: '╭', name: 'corner top left' },
      { char: '╰', name: 'corner bottom left' },
    ],
  },
  {
    id: 'animals',
    label: 'Animals',
    icon: '🐱',
    items: [
      { char: '🐱', name: 'cat kitty' },
      { char: '🐶', name: 'dog puppy' },
      { char: '🦊', name: 'fox' },
      { char: '🐼', name: 'panda' },
      { char: '🦁', name: 'lion' },
      { char: '🐸', name: 'frog meme' },
      { char: '🐵', name: 'monkey' },
      { char: '🐧', name: 'penguin' },
      { char: '🦆', name: 'duck' },
      { char: '🦅', name: 'eagle' },
      { char: '🐉', name: 'dragon' },
      { char: '🦄', name: 'unicorn' },
      { char: '🐝', name: 'bee' },
      { char: '🦋', name: 'butterfly' },
      { char: '🐺', name: 'wolf' },
      { char: '🦈', name: 'shark' },
    ],
  },
  {
    id: 'food',
    label: 'Food',
    icon: '🍕',
    items: [
      { char: '🍕', name: 'pizza' },
      { char: '🍔', name: 'burger' },
      { char: '🍟', name: 'fries' },
      { char: '🌮', name: 'taco' },
      { char: '🍣', name: 'sushi' },
      { char: '🍜', name: 'ramen noodles' },
      { char: '🍩', name: 'donut' },
      { char: '🍰', name: 'cake birthday' },
      { char: '🍿', name: 'popcorn movie' },
      { char: '☕', name: 'coffee tea' },
      { char: '🧋', name: 'boba bubble tea' },
      { char: '🥤', name: 'drink soda' },
    ],
  },
];

const GIF_CHIPS = [
  { label: 'Trending', q: '' },
  { label: 'Laugh', q: 'laugh' },
  { label: 'GG', q: 'gg' },
  { label: 'Dance', q: 'dance' },
  { label: 'Clap', q: 'clap' },
  { label: 'Shocked', q: 'shocked' },
  { label: 'Cry', q: 'cry' },
  { label: 'Wave', q: 'wave' },
  { label: 'Cat', q: 'cat' },
  { label: 'Facepalm', q: 'facepalm' },
  { label: 'Shrug', q: 'shrug' },
  { label: 'Bonk', q: 'bonk' },
];

const RECENT_KEY = 'strike.recentEmojis.v1';

function loadRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 24) : [];
  } catch {
    return [];
  }
}

function saveRecentEmoji(char: string): string[] {
  const next = [char, ...loadRecentEmojis().filter((c) => c !== char)].slice(0, 24);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

interface ChatMediaPickerProps {
  initialTab: MediaPickerTab;
  onSelectEmoji: (emoji: string) => void;
  onSendMedia: (attachment: MessageAttachment, caption?: string) => Promise<void>;
  onClose: () => void;
}

export function ChatMediaPicker({
  initialTab,
  onSelectEmoji,
  onSendMedia,
  onClose,
}: ChatMediaPickerProps) {
  const [tab, setTab] = useState<MediaPickerTab>(initialTab);
  const [emojiSearch, setEmojiSearch] = useState('');
  const [emojiCat, setEmojiCat] = useState<string>('smileys');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => loadRecentEmojis());

  const [gifQuery, setGifQuery] = useState('');
  const [gifItems, setGifItems] = useState<MediaResult[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifError, setGifError] = useState('');
  const [customUrlOpen, setCustomUrlOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState('');

  const [memeMode, setMemeMode] = useState<'fresh' | 'templates'>('fresh');
  const [memeQuery, setMemeQuery] = useState('');
  const [memeItems, setMemeItems] = useState<MediaResult[]>([]);
  const [memeLoading, setMemeLoading] = useState(false);
  const [memeError, setMemeError] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<MediaResult | null>(null);
  const [topText, setTopText] = useState('');
  const [bottomText, setBottomText] = useState('');
  const [sendingMedia, setSendingMedia] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  async function fetchGifs(q: string) {
    setGifLoading(true);
    setGifError('');
    try {
      const res = await api.getGifs(q);
      setGifItems(res.items || []);
    } catch (err) {
      setGifError(err instanceof Error ? err.message : 'Could not load GIFs.');
    } finally {
      setGifLoading(false);
    }
  }

  async function fetchMemes(q: string, mode: 'fresh' | 'templates') {
    setMemeLoading(true);
    setMemeError('');
    try {
      const res = await api.getMemes(q, mode);
      setMemeItems(res.items || []);
    } catch (err) {
      setMemeError(err instanceof Error ? err.message : 'Could not load memes.');
    } finally {
      setMemeLoading(false);
    }
  }

  useEffect(() => {
    if (tab === 'gif') {
      const timer = window.setTimeout(() => void fetchGifs(gifQuery), gifQuery ? 300 : 0);
      return () => window.clearTimeout(timer);
    }
  }, [tab, gifQuery]);

  useEffect(() => {
    if (tab === 'meme') {
      const timer = window.setTimeout(
        () => void fetchMemes(memeQuery, memeMode),
        memeQuery ? 250 : 0,
      );
      return () => window.clearTimeout(timer);
    }
  }, [tab, memeMode, memeQuery]);

  const filteredEmojis = useMemo(() => {
    const q = emojiSearch.trim().toLowerCase();
    if (q) {
      const all = EMOJI_CATEGORIES.flatMap((c) => c.items);
      return all.filter((e) => e.name.toLowerCase().includes(q) || e.char === q);
    }
    if (emojiCat === 'recent') {
      return recentEmojis.map((char) => ({ char, name: 'recent' }));
    }
    return EMOJI_CATEGORIES.find((c) => c.id === emojiCat)?.items || EMOJI_CATEGORIES[0].items;
  }, [emojiSearch, emojiCat, recentEmojis]);

  function handlePickEmoji(char: string) {
    setRecentEmojis(saveRecentEmoji(char));
    onSelectEmoji(char);
  }

  async function handleSendDirectMedia(item: MediaResult) {
    if (sendingMedia) return;
    setSendingMedia(true);
    try {
      await onSendMedia({
        url: item.url,
        name: item.title.slice(0, 80) || 'image',
        type: /\.gif(\?|$)/i.test(item.url) ? 'image/gif' : 'image/jpeg',
      });
      onClose();
    } finally {
      setSendingMedia(false);
    }
  }

  async function handleSendCustomUrl(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setGifError('Enter a valid http:// or https:// image or GIF URL.');
        return;
      }
    } catch {
      setGifError('Enter a valid image or GIF URL.');
      return;
    }
    setSendingMedia(true);
    setGifError('');
    try {
      await onSendMedia({
        url: trimmed,
        name: 'custom-gif',
        type: /\.gif(\?|$)/i.test(trimmed) ? 'image/gif' : 'image/png',
      });
      setCustomUrl('');
      onClose();
    } finally {
      setSendingMedia(false);
    }
  }

  async function handleSendCaptionedMeme() {
    if (!selectedTemplate || sendingMedia) return;
    setSendingMedia(true);
    setMemeError('');
    const top = topText.trim();
    const bottom = bottomText.trim();
    try {
      // If no custom text, send the template image directly
      if (!top && !bottom) {
        await onSendMedia({
          url: selectedTemplate.url,
          name: selectedTemplate.title.slice(0, 80),
          type: 'image/jpeg',
        });
        setSelectedTemplate(null);
        onClose();
        return;
      }

      // Render top/bottom Impact-style meme caption onto an offscreen canvas if CORS allows
      let uploaded: MessageAttachment | null = null;
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load failed'));
          img.src = selectedTemplate.url;
        });
        const maxW = 720;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const fontSize = Math.max(22, Math.round(w * 0.075));
          ctx.font = `900 ${fontSize}px Impact, "Arial Black", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.12));
          ctx.lineJoin = 'round';
          if (top) {
            ctx.textBaseline = 'top';
            ctx.strokeText(top.toUpperCase(), w / 2, 14, w - 24);
            ctx.fillText(top.toUpperCase(), w / 2, 14, w - 24);
          }
          if (bottom) {
            ctx.textBaseline = 'bottom';
            ctx.strokeText(bottom.toUpperCase(), w / 2, h - 14, w - 24);
            ctx.fillText(bottom.toUpperCase(), w / 2, h - 14, w - 24);
          }
          const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          uploaded = await api.uploadImage(dataUrl, `${selectedTemplate.title}.jpg`);
        }
      } catch {
        // Fallback: send template URL with caption text
      }

      if (uploaded) {
        await onSendMedia(uploaded);
      } else {
        const caption = [top, bottom].filter(Boolean).join(' / ');
        await onSendMedia(
          {
            url: selectedTemplate.url,
            name: selectedTemplate.title.slice(0, 80),
            type: 'image/jpeg',
          },
          caption,
        );
      }
      setSelectedTemplate(null);
      setTopText('');
      setBottomText('');
      onClose();
    } catch (err) {
      setMemeError(err instanceof Error ? err.message : 'Could not send meme.');
    } finally {
      setSendingMedia(false);
    }
  }

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Emoji, GIF, and Meme picker"
      className="fixed sm:absolute bottom-20 sm:bottom-full left-2 right-2 sm:left-auto sm:right-0 sm:mb-2 z-40 sm:w-[372px] max-h-[70dvh] sm:h-[430px] rounded-2xl bg-[#14171E] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Top Tabs */}
      <div className="flex items-center justify-between px-2.5 pt-2.5 pb-2 border-b border-white/[0.06] shrink-0">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'gif', label: 'GIF', icon: Sparkles },
              { id: 'meme', label: 'Memes', icon: ImageIcon },
              { id: 'emoji', label: 'Emoji', icon: Smile },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setSelectedTemplate(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#EF5338] text-white'
                    : 'text-[#8B93A7] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close picker"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8B93A7] hover:text-white hover:bg-white/[0.08]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* EMOJI TAB */}
      {tab === 'emoji' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 pb-2 shrink-0 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B7488] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={emojiSearch}
                onChange={(e) => setEmojiSearch(e.target.value)}
                placeholder="Search emojis (fire, gg, laugh, cat…)"
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#0D0F14] border border-white/[0.08] text-xs text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
            </div>
            {!emojiSearch && (
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 strike-scroll">
                {recentEmojis.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setEmojiCat('recent')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                      emojiCat === 'recent'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8B93A7] hover:bg-white/[0.06]'
                    }`}
                  >
                    Recent
                  </button>
                )}
                {EMOJI_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setEmojiCat(c.id)}
                    title={c.label}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap flex items-center gap-1 transition-colors ${
                      emojiCat === c.id
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8B93A7] hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>{c.icon}</span>
                    <span className="hidden sm:inline">{c.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto strike-scroll px-2.5 pb-3">
            {filteredEmojis.length === 0 ? (
              <p className="text-center text-xs text-[#6B7488] py-8">No matching emojis.</p>
            ) : (
              <div className="grid grid-cols-8 gap-1">
                {filteredEmojis.map((entry, idx) => (
                  <button
                    key={`${entry.char}-${idx}`}
                    type="button"
                    title={entry.name}
                    onClick={() => handlePickEmoji(entry.char)}
                    className="h-9 rounded-lg hover:bg-white/[0.1] active:scale-95 flex items-center justify-center text-xl transition-all"
                  >
                    {entry.char}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* GIF TAB */}
      {tab === 'gif' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 pb-2 shrink-0 space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#6B7488] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={gifQuery}
                  onChange={(e) => setGifQuery(e.target.value)}
                  placeholder="Search GIFs (laugh, dance, cat, gg…)"
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#0D0F14] border border-white/[0.08] text-xs text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setCustomUrlOpen((v) => !v)}
                title="Paste GIF URL"
                aria-label="Paste GIF URL"
                className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  customUrlOpen
                    ? 'border-[#EF5338] bg-[#EF5338]/15 text-[#FFB4A3]'
                    : 'border-white/[0.08] bg-[#0D0F14] text-[#8B93A7] hover:text-white'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {customUrlOpen && (
              <form onSubmit={(e) => void handleSendCustomUrl(e)} className="flex gap-1.5">
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://example.com/funny.gif"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#0D0F14] border border-white/[0.1] text-xs text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingMedia || !customUrl.trim()}
                  className="h-8 px-3 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white"
                >
                  Send
                </button>
              </form>
            )}

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 strike-scroll">
              {GIF_CHIPS.map((chip) => {
                const active = gifQuery.toLowerCase() === chip.q;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setGifQuery(chip.q)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#EF5338]/20 text-[#FFB4A3] border border-[#EF5338]/40'
                        : 'bg-white/[0.05] text-[#CBD2DF] border border-transparent hover:bg-white/[0.1]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto strike-scroll px-2.5 pb-3">
            {gifError && <p className="text-xs text-[#F87171] mb-2">{gifError}</p>}
            {gifLoading ? (
              <div className="h-40 flex items-center justify-center text-[#8B93A7] gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading GIFs…</span>
              </div>
            ) : gifItems.length === 0 ? (
              <div className="h-40 flex flex-col items-center justify-center text-center gap-2 px-4">
                <p className="text-xs text-[#8B93A7]">No GIFs found for that search.</p>
                <button
                  type="button"
                  onClick={() => setCustomUrlOpen(true)}
                  className="text-xs font-semibold text-[#EF5338] hover:underline"
                >
                  Paste a GIF URL instead
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {gifItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={sendingMedia}
                    onClick={() => void handleSendDirectMedia(item)}
                    className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-[#0D0F14] border border-white/[0.06] hover:border-[#EF5338]/70 transition-colors"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="text-[10px] font-medium text-white truncate text-left">
                        {item.title}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MEME TAB */}
      {tab === 'meme' && (
        <div className="flex-1 flex flex-col min-h-0">
          {selectedTemplate ? (
            <div className="flex-1 flex flex-col p-3 gap-2.5 overflow-y-auto strike-scroll">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white truncate">
                  {selectedTemplate.title}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTemplate(null)}
                  className="text-[11px] text-[#8B93A7] hover:text-white"
                >
                  Back
                </button>
              </div>
              <div className="relative rounded-xl overflow-hidden border border-white/[0.08] bg-[#0D0F14]">
                <img
                  src={selectedTemplate.url}
                  alt={selectedTemplate.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-48 object-contain"
                />
                {topText.trim() && (
                  <div className="pointer-events-none absolute top-2 inset-x-2 text-center font-black uppercase text-white text-sm leading-tight drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)]">
                    {topText}
                  </div>
                )}
                {bottomText.trim() && (
                  <div className="pointer-events-none absolute bottom-2 inset-x-2 text-center font-black uppercase text-white text-sm leading-tight drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)]">
                    {bottomText}
                  </div>
                )}
              </div>
              <input
                type="text"
                maxLength={80}
                value={topText}
                onChange={(e) => setTopText(e.target.value)}
                placeholder="Top caption (optional)"
                className="w-full h-8 px-2.5 rounded-lg bg-[#0D0F14] border border-white/[0.1] text-xs text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
              <input
                type="text"
                maxLength={80}
                value={bottomText}
                onChange={(e) => setBottomText(e.target.value)}
                placeholder="Bottom caption (optional)"
                className="w-full h-8 px-2.5 rounded-lg bg-[#0D0F14] border border-white/[0.1] text-xs text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
              />
              {memeError && <p className="text-xs text-[#F87171]">{memeError}</p>}
              <button
                type="button"
                disabled={sendingMedia}
                onClick={() => void handleSendCaptionedMeme()}
                className="w-full h-9 rounded-lg bg-[#EF5338] hover:bg-[#DC482E] disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
              >
                {sendingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Send Meme</span>
              </button>
            </div>
          ) : (
            <>
              <div className="p-2.5 pb-2 shrink-0 space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#6B7488] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={memeQuery}
                      onChange={(e) => setMemeQuery(e.target.value)}
                      placeholder={
                        memeMode === 'templates' ? 'Search meme templates…' : 'Filter fresh memes…'
                      }
                      className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#0D0F14] border border-white/[0.08] text-xs text-white placeholder:text-[#5B6478] focus:border-[#EF5338] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchMemes(memeQuery, memeMode)}
                    title="Refresh memes"
                    aria-label="Refresh memes"
                    className="h-8 w-8 rounded-lg border border-white/[0.08] bg-[#0D0F14] text-[#8B93A7] hover:text-white flex items-center justify-center shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${memeLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMemeMode('fresh')}
                    className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      memeMode === 'fresh'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8B93A7] hover:bg-white/[0.06]'
                    }`}
                  >
                    Fresh Memes
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemeMode('templates')}
                    className={`flex-1 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      memeMode === 'templates'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8B93A7] hover:bg-white/[0.06]'
                    }`}
                  >
                    Meme Maker Templates
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto strike-scroll px-2.5 pb-3">
                {memeError && <p className="text-xs text-[#F87171] mb-2">{memeError}</p>}
                {memeLoading ? (
                  <div className="h-40 flex items-center justify-center text-[#8B93A7] gap-2 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading memes…</span>
                  </div>
                ) : memeItems.length === 0 ? (
                  <p className="text-center text-xs text-[#6B7488] py-8">No memes found.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {memeItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={sendingMedia}
                        onClick={() =>
                          memeMode === 'templates'
                            ? setSelectedTemplate(item)
                            : void handleSendDirectMedia(item)
                        }
                        className="group relative aspect-square rounded-lg overflow-hidden bg-[#0D0F14] border border-white/[0.06] hover:border-[#EF5338]/70 transition-colors"
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/85 to-transparent">
                          <div className="text-[10px] font-medium text-white truncate text-left">
                            {item.title}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
