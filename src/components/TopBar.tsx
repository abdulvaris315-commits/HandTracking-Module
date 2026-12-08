import { Camera, CameraOff, Loader2 } from 'lucide-react';

export type AppTab = 'tracker' | 'test' | 'mapper' | 'profiles';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  cameraState: 'off' | 'starting' | 'active' | 'error';
  onToggleCamera: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'tracker', label: 'Vision Tracker' },
  { id: 'test', label: 'Test' },
  { id: 'mapper', label: 'Controls & Games' },
  { id: 'profiles', label: 'Install & Python' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  cameraState,
  onToggleCamera,
}: TopBarProps) {
  const isRunning = cameraState === 'active';
  const isLoading = cameraState === 'starting';

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07090f]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('tracker');
          }}
          className="text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
        >
          Kinetix
        </a>

        {/* Zone 2: Clean Single-Line Navigation */}
        <nav aria-label="Primary" className="flex items-center gap-6 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded ${
                  active
                    ? 'text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Camera Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleCamera}
            disabled={isLoading}
            className={`ios-spring inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              isRunning
                ? 'border border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
            } disabled:opacity-60`}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : isRunning ? (
              <CameraOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isLoading ? 'Loading Model' : isRunning ? 'Stop Camera' : 'Start Camera'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
