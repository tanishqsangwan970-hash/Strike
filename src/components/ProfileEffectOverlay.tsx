interface ProfileEffectOverlayProps {
  effect?: string;
}

const SPARKS = [
  { left: '12%', delay: '0s', size: 4, color: '#FDE68A' },
  { left: '26%', delay: '0.8s', size: 5, color: '#FB923C' },
  { left: '41%', delay: '0.3s', size: 3, color: '#FBBF24' },
  { left: '58%', delay: '1.2s', size: 5, color: '#EF5338' },
  { left: '72%', delay: '0.5s', size: 4, color: '#FDE68A' },
  { left: '84%', delay: '1.5s', size: 4, color: '#FB923C' },
  { left: '92%', delay: '0.9s', size: 3, color: '#F59E0B' },
];

const RAINDROPS = [
  { left: '8%', delay: '0s', h: 28 },
  { left: '22%', delay: '0.4s', h: 34 },
  { left: '38%', delay: '0.8s', h: 24 },
  { left: '54%', delay: '0.2s', h: 38 },
  { left: '68%', delay: '1.0s', h: 26 },
  { left: '81%', delay: '0.6s', h: 32 },
  { left: '93%', delay: '1.2s', h: 24 },
];

const PETALS = [
  { left: '10%', delay: '0s', color: '#F9A8D4' },
  { left: '28%', delay: '1.2s', color: '#FBCFE8' },
  { left: '48%', delay: '0.6s', color: '#F472B6' },
  { left: '67%', delay: '1.8s', color: '#FBCFE8' },
  { left: '82%', delay: '0.9s', color: '#F9A8D4' },
];

const CONFETTI = [
  { left: '9%', delay: '0s', color: '#FACC15' },
  { left: '24%', delay: '0.7s', color: '#EC4899' },
  { left: '39%', delay: '1.4s', color: '#38BDF8' },
  { left: '55%', delay: '0.3s', color: '#4ADE80' },
  { left: '70%', delay: '1.1s', color: '#A855F7' },
  { left: '85%', delay: '0.5s', color: '#FB923C' },
];

export function ProfileEffectOverlay({ effect }: ProfileEffectOverlayProps) {
  if (!effect || effect === 'none') return null;

  if (effect === 'aurora') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 strike-fx-aurora overflow-hidden"
      />
    );
  }

  if (effect === 'pulse') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 strike-fx-pulse overflow-hidden"
      />
    );
  }

  if (effect === 'sparks') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {SPARKS.map((s, i) => (
          <span
            key={i}
            className="absolute bottom-0 rounded-full strike-fx-spark"
            style={{
              left: s.left,
              width: s.size,
              height: s.size,
              backgroundColor: s.color,
              boxShadow: `0 0 8px ${s.color}`,
              animationDelay: s.delay,
            }}
          />
        ))}
      </div>
    );
  }

  if (effect === 'rain') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {RAINDROPS.map((r, i) => (
          <span
            key={i}
            className="absolute top-0 w-[2px] rounded-full bg-gradient-to-b from-transparent via-[#22D3EE] to-white/90 strike-fx-rain"
            style={{
              left: r.left,
              height: r.h,
              animationDelay: r.delay,
            }}
          />
        ))}
      </div>
    );
  }

  if (effect === 'sakura') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {PETALS.map((p, i) => (
          <span
            key={i}
            className="absolute top-0 w-2.5 h-2 rounded-full strike-fx-petal"
            style={{
              left: p.left,
              backgroundColor: p.color,
              boxShadow: '0 0 6px rgba(244,114,182,0.5)',
              animationDelay: p.delay,
            }}
          />
        ))}
      </div>
    );
  }

  if (effect === 'confetti') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {CONFETTI.map((c, i) => (
          <span
            key={i}
            className="absolute top-0 w-2 h-1.5 rounded-[2px] strike-fx-petal"
            style={{
              left: c.left,
              backgroundColor: c.color,
              animationDelay: c.delay,
            }}
          />
        ))}
      </div>
    );
  }

  if (effect === 'cyber') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(34,211,238,0.22) 0px, rgba(34,211,238,0.22) 1px, transparent 1px, transparent 6px)',
          }}
        />
        <div className="absolute inset-x-0 h-8 strike-fx-scan" />
      </div>
    );
  }

  return null;
}
