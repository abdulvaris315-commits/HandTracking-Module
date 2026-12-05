import { useState } from 'react';
import { CheckCircle2, Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-300">
        <CheckCircle2 className="h-4 w-4" />
        <span>Installed in Standalone App Mode</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="ios-spring inline-flex h-9 items-center gap-2 rounded-xl bg-sky-400 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS || variant === 'card') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="ios-spring inline-flex h-9 items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-400/15 px-3.5 text-xs font-semibold text-sky-200 hover:bg-sky-400/25 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isIOS ? 'Install on iOS' : 'How to Install App'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
            <div className="glass-surface w-full max-w-md rounded-2xl p-6">
              <h3 className="text-base font-bold text-slate-50">
                {isIOS ? 'Install Kinetix on iPhone / iPad' : 'Install Kinetix as Desktop App'}
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                {isIOS
                  ? '1. Tap the Share button in the Safari toolbar. 2. Scroll down and select "Add to Home Screen" to launch Kinetix as a standalone app.'
                  : 'In Chrome or Edge, click the Install icon in the right side of the address bar (or open Browser Menu → Save and share → Install Kinetix). For OS-wide PC game & mouse control, download the Desktop Bridge below.'}
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="ios-spring mt-5 h-9 w-full rounded-xl bg-slate-100 text-xs font-semibold text-slate-950 hover:bg-white"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-slate-950/90 px-3.5 py-2 font-mono text-xs text-amber-200 shadow-xl backdrop-blur-md">
      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
      <span>Offline Mode — Cached app active</span>
    </div>
  );
}
