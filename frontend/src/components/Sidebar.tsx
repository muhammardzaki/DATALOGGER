import React, { useEffect, useRef, useCallback } from 'react';
import { LayoutGrid, Network, DownloadCloud, Sliders, Radio, Cpu, Zap, X } from 'lucide-react';

export type NavTab = 'dashboard' | 'power' | 'nodes' | 'export' | 'config';

interface SidebarProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  onlineNodesCount?: number;
  totalNodesCount?: number;
  pzemOnline?: boolean;
  pzemPowerW?: number;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: <LayoutGrid className="w-4 h-4" aria-hidden="true" /> },
  { id: 'power', label: 'Power Monitor', shortLabel: 'Power', icon: <Zap className="w-4 h-4" aria-hidden="true" /> },
  { id: 'nodes', label: 'Node Management', shortLabel: 'Nodes', icon: <Network className="w-4 h-4" aria-hidden="true" /> },
  { id: 'export', label: 'Export Data', shortLabel: 'Export', icon: <DownloadCloud className="w-4 h-4" aria-hidden="true" /> },
  { id: 'config', label: 'Cloud Config', shortLabel: 'Config', icon: <Sliders className="w-4 h-4" aria-hidden="true" /> },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  onlineNodesCount = 16,
  totalNodesCount = 16,
  pzemOnline = false,
  pzemPowerW = 0,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const hasEnteredRef = useRef(false);
  const onCloseRef = useRef(onCloseMobile);
  onCloseRef.current = onCloseMobile;

  const closeDrawer = useCallback(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !dialog.open) {
      onCloseRef.current?.();
      return;
    }
    if (!scroller || !hasEnteredRef.current) {
      dialog.close();
      onCloseRef.current?.();
      return;
    }
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
  }, []);

  // Observe drawer sheet visibility inside the modal dialog to sync open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 320);

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio >= visibleThreshold) {
          hasEnteredRef.current = true;
        } else if (hasEnteredRef.current && dialog.open) {
          hasEnteredRef.current = false;
          dialog.close();
          onCloseRef.current?.();
        }
      },
      { root: dialog, threshold: [visibleThreshold, 1] }
    );
    observer.observe(sheet);

    const handleScrollBackdropFallback = () => {
      if (sheet.offsetWidth > 0) {
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
        dialog.style.setProperty('--drawer-backdrop', String(ratio));
      }
    };
    const supportsScrollTimeline =
      typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()');
    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', handleScrollBackdropFallback, { passive: true });
    }

    const handleNativeClose = () => {
      hasEnteredRef.current = false;
      onCloseRef.current?.();
    };
    dialog.addEventListener('close', handleNativeClose);

    return () => {
      observer.disconnect();
      if (!supportsScrollTimeline) {
        scroller.removeEventListener('scroll', handleScrollBackdropFallback);
      }
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, []);

  // Open/close the native top-layer <dialog> drawer when isMobileOpen changes
  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !scroller) return;

    let cancelled = false;

    const openDrawer = async () => {
      hasEnteredRef.current = false;
      if (!dialog.open) {
        dialog.showModal();
      }

      const supportsInitialTarget =
        typeof CSS !== 'undefined' && CSS.supports('scroll-initial-target', 'nearest');

      if (!supportsInitialTarget) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' as ScrollBehavior });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      }

      if (!cancelled && dialog.open) {
        scroller.scrollTo({ left: 0, behavior: 'auto' });
      }
    };

    if (isMobileOpen) {
      openDrawer();
    } else if (dialog.open) {
      closeDrawer();
    }

    return () => {
      cancelled = true;
    };
  }, [isMobileOpen, closeDrawer]);

  const renderNavItems = (isDrawer: boolean) => (
    <nav className="flex flex-col gap-1 p-2" aria-label={isDrawer ? 'Menu drawer' : 'Navigasi utama'}>
      {NAV_ITEMS.map((item) => {
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => {
              setActiveTab(item.id);
              if (isDrawer) closeDrawer();
            }}
            className={`touch-target flex items-center gap-3 px-3 py-2 text-left rounded text-xs font-medium transition-all ${
              isActive
                ? 'bg-primary-container text-white font-semibold shadow-sm'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            <span className={isActive ? 'text-white' : 'text-on-surface-variant'}>
              {item.icon}
            </span>
            <span className="font-sans text-xs tracking-tight">{item.label}</span>
            {item.id === 'nodes' && (
              <span
                className={`ml-auto font-mono text-[10px] px-1.5 py-0.2 rounded ${
                  isActive ? 'bg-white/20 text-white' : 'bg-surface-container/60 text-on-surface-variant'
                }`}
              >
                {onlineNodesCount}/{totalNodesCount}
              </span>
            )}
            {item.id === 'power' && (
              <span
                className={`ml-auto font-mono text-[10px] px-1.5 py-0.2 rounded ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : pzemOnline
                    ? 'bg-amber-100 text-amber-800 font-semibold'
                    : 'bg-surface-container/60 text-on-surface-variant'
                }`}
              >
                {pzemOnline ? `${pzemPowerW.toFixed(0)}W` : 'PZEM'}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderChassisFooter = () => (
    <div className="p-3 border-t border-outline-variant/30 bg-surface-container-lowest">
      <div className="flex flex-col gap-1.5 p-2.5 bg-surface-container-low/70 rounded border border-outline-variant/25 font-mono text-[10px]">
        <div className="flex items-center justify-between text-on-surface-variant">
          <span className="flex items-center gap-1 uppercase">
            <Radio className="w-3 h-3 text-primary" aria-hidden="true" /> BUS LATENCY
          </span>
          <span className="text-tertiary font-bold">1.42 ms</span>
        </div>

        <div className="flex items-center justify-between text-on-surface-variant">
          <span className="uppercase">PROTOCOL</span>
          <span className="text-on-surface font-semibold">EspNow Mesh</span>
        </div>

        <div className="flex items-center justify-between text-on-surface-variant">
          <span className="uppercase">SENSORS</span>
          <span className="text-on-surface font-semibold">12x VEML • 4x SEN</span>
        </div>

        <div className="h-px bg-outline-variant/30 my-0.5"></div>

        <div className="flex items-center justify-between text-on-surface-variant">
          <span className="flex items-center gap-1 uppercase">
            <Cpu className="w-3 h-3 text-secondary" aria-hidden="true" /> EDGE HOST
          </span>
          <span className="text-on-surface font-semibold">RPi 4 (32GB)</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-surface-container-lowest z-50 flex-col justify-between border-r border-outline-variant/30 select-none">
        <div className="flex flex-col">
          {/* Brand Header */}
          <div className="h-14 px-4 flex items-center justify-between border-b border-outline-variant/30 bg-surface-container-lowest">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 bg-primary-container rounded-none"></div>
              <span className="font-mono text-xs tracking-wider font-bold text-on-surface uppercase">
                LUX-METER
              </span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-tertiary bg-tertiary-fixed/30 px-1.5 py-0.5 rounded font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary radar-beacon"></span>
              ONLINE
            </span>
          </div>

          {/* Section Title */}
          <div className="px-4 py-2 bg-surface-container-low/50 border-b border-outline-variant/20">
            <div className="font-mono text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold">
              INSTRUMENTATION CORE
            </div>
          </div>

          {/* Navigation Menu */}
          {renderNavItems(false)}
        </div>

        {/* Hardware / Chassis Status Footer */}
        {renderChassisFooter()}
      </aside>

      {/* Mobile Swipeable Top-Layer Navigation Drawer (< 1024px) */}
      <dialog
        id="mobile-nav-drawer"
        ref={dialogRef}
        aria-label="Menu navigasi"
        className="mobile-drawer lg:hidden"
        onClick={(e) => {
          if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
            closeDrawer();
          }
        }}
        onCancel={(e) => {
          if (e.cancelable) {
            e.preventDefault();
            closeDrawer();
          }
        }}
      >
        <div ref={scrollerRef} className="mobile-drawer-scroller">
          <nav
            ref={sheetRef}
            aria-label="Navigasi mobile drawer"
            className="mobile-drawer-sheet bg-surface-container-lowest border-r border-outline-variant/30 shadow-2xl select-none"
          >
            <div className="flex flex-col">
              <div className="h-14 px-3 flex items-center justify-between border-b border-outline-variant/30 bg-surface-container-lowest">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 bg-primary-container rounded-none"></div>
                  <span className="font-mono text-xs tracking-wider font-bold text-on-surface uppercase">
                    LUX-METER
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-tertiary bg-tertiary-fixed/30 px-1.5 py-0.5 rounded font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary radar-beacon"></span>
                    ONLINE
                  </span>
                </div>

                <button
                  type="button"
                  autoFocus
                  onClick={closeDrawer}
                  aria-label="Tutup menu navigasi"
                  className="touch-target inline-flex items-center justify-center rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="px-4 py-2 bg-surface-container-low/50 border-b border-outline-variant/20">
                <div className="font-mono text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold">
                  INSTRUMENTATION CORE
                </div>
              </div>

              {renderNavItems(true)}
            </div>

            {renderChassisFooter()}
          </nav>
        </div>
      </dialog>
    </>
  );
};

export const MobileBottomNav: React.FC<
  Pick<SidebarProps, 'activeTab' | 'setActiveTab' | 'pzemOnline' | 'pzemPowerW'>
> = ({ activeTab, setActiveTab, pzemOnline = false, pzemPowerW = 0 }) => {
  return (
    <nav
      aria-label="Navigasi utama mobile"
      className="mobile-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant/30 shadow-[0_-2px_10px_rgba(11,28,48,0.06)] select-none"
    >
      <div className="grid grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
              className={`touch-target relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-mono transition-colors ${
                isActive
                  ? 'text-primary font-bold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-3 right-3 h-0.5 bg-primary rounded-b-full"
                />
              )}
              <span className="relative">
                {item.icon}
                {item.id === 'power' && pzemOnline && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-amber-500"
                  />
                )}
              </span>
              <span className="truncate max-w-full leading-tight">
                {item.id === 'power' && pzemOnline ? `${pzemPowerW.toFixed(0)}W` : item.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
