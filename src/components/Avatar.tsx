import { useState } from 'react';
import { Flame } from 'lucide-react';
import {
  AVATAR_FRAMES,
  FlarePlan,
  PLAN_LABELS,
  PresenceStatus,
  STATUS_COLORS,
  STATUS_LABELS,
  STRIKE_LOGO_URL,
} from '../types';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: PresenceStatus;
  showStatus?: boolean;
  frame?: string;
  ringColor?: string;
  className?: string;
}

const SIZE_MAP = {
  xs: { box: 'w-6 h-6 text-[10px]', dot: 'w-2 h-2 border-[1.5px] -bottom-0.5 -right-0.5' },
  sm: { box: 'w-8 h-8 text-xs', dot: 'w-2.5 h-2.5 border-2 -bottom-0.5 -right-0.5' },
  md: { box: 'w-10 h-10 text-sm', dot: 'w-3 h-3 border-2 -bottom-0.5 -right-0.5' },
  lg: { box: 'w-16 h-16 text-xl', dot: 'w-4 h-4 border-[3px] bottom-0 right-0' },
  xl: { box: 'w-20 h-20 text-2xl', dot: 'w-5 h-5 border-[3px] bottom-0 right-0' },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function Avatar({
  src,
  name,
  size = 'md',
  status,
  showStatus = false,
  frame = 'none',
  ringColor = 'border-[#181B23]',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const spec = SIZE_MAP[size];
  const hasImage = Boolean(src) && !failed;
  const frameSpec = AVATAR_FRAMES.find((f) => f.id === frame);
  const hasFrame = frame !== 'none' && frameSpec && frameSpec.ringClass;

  const inner = (
    <div
      className={`${spec.box} rounded-full overflow-hidden flex items-center justify-center font-semibold bg-[#252A36] text-[#E8ECF2] select-none`}
    >
      {hasImage ? (
        <img
          src={src}
          alt={`${name} avatar`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {hasFrame ? (
        <div className={`rounded-full ${frameSpec.ringClass}`}>{inner}</div>
      ) : (
        inner
      )}
      {showStatus && status && (
        <span
          title={STATUS_LABELS[status]}
          aria-label={STATUS_LABELS[status]}
          className={`absolute rounded-full ${spec.dot} ${ringColor} ${STATUS_COLORS[status]}`}
        />
      )}
    </div>
  );
}

export function StrikeMark({ className = 'w-6 h-6' }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${className} rounded-[24%] bg-[#EF5338] text-white font-[var(--font-display)] font-bold flex items-center justify-center select-none`}
      >
        S
      </div>
    );
  }

  return (
    <div className={`${className} rounded-[24%] overflow-hidden bg-white shrink-0 select-none`}>
      <img
        src={STRIKE_LOGO_URL}
        alt="Strike logo"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover scale-[1.04]"
      />
    </div>
  );
}

export function FlareBadge({ plan, size = 'sm' }: { plan?: FlarePlan; size?: 'xs' | 'sm' }) {
  if (!plan || plan === 'free') return null;
  const color = plan === 'flare' ? 'text-[#FF7A2F]' : 'text-[#F59E0B]';
  const dim = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';
  return (
    <span
      title={PLAN_LABELS[plan]}
      aria-label={PLAN_LABELS[plan]}
      className={`inline-flex items-center shrink-0 ${color}`}
    >
      <Flame className={dim} fill="currentColor" />
    </span>
  );
}
