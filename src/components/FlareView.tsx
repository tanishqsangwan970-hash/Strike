import { Flame, Menu } from 'lucide-react';
import { AuthUser, PolicyPageId, PublicUser, Server } from '../types';
import { StrikeMark } from './Avatar';

interface FlareViewProps {
  me: AuthUser;
  servers: Server[];
  onUserUpdated: (me: AuthUser, user: PublicUser) => void;
  onServerUpdated: (server: Server) => void;
  onOpenPolicy?: (page: PolicyPageId) => void;
  onToggleMobileNav?: () => void;
}

export function FlareView({ onOpenPolicy, onToggleMobileNav }: FlareViewProps) {
  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#1C2029]">
      {/* Header */}
      <header className="h-12 px-3 sm:px-5 border-b border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 text-white font-semibold text-sm">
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
          <Flame className="w-4 h-4 text-[#FF7A2F]" fill="currentColor" />
          <span>Flare</span>
        </div>
      </header>

      {/* Clean Coming Soon State */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm space-y-4 flex flex-col items-center">
          <StrikeMark className="w-14 h-14" />
          <div className="space-y-2">
            <h1 className="font-[var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Coming soon
            </h1>
            <p className="text-sm text-[#9AA3B5] leading-relaxed">
              Strike Flare memberships and payment options are not live yet. Check back soon.
            </p>
          </div>

          {onOpenPolicy && (
            <button
              type="button"
              onClick={() => onOpenPolicy('pricing')}
              className="mt-2 h-9 px-4 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-[#E8ECF2] transition-colors"
            >
              View pricing details
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
