import React from 'react';
import Icon from './Icon';

export interface DevPerfOverlayProps {
  room: string;
  onOpenPanel: () => void;
}

interface PerformanceMemoryInfo {
  usedJSHeapSize: number;
  jsHeapSizeLimit: number;
}

export const DevPerfOverlay: React.FC<DevPerfOverlayProps> = ({ room, onOpenPanel }) => {
  const [fps, setFps] = React.useState<number>(60);
  const [heapMb, setHeapMb] = React.useState<number | null>(null);

  React.useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 1000) {
        setFps(Math.min(240, Math.round((frames * 1000) / elapsed)));
        frames = 0;
        lastTime = now;
        const perfMem = (performance as Performance & { memory?: PerformanceMemoryInfo }).memory;
        if (perfMem && typeof perfMem.usedJSHeapSize === 'number') {
          setHeapMb(Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const shortRoom = String(room || 'timeline').slice(0, 18);

  return (
    <button
      type="button"
      onClick={onOpenPanel}
      title="開発者ツールを開く"
      aria-label="開発者ツールを開く"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-2.5 sm:bottom-4 sm:left-4 z-[140] px-2.5 py-1 rounded-full bg-slate-900/90 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40 shadow-lg backdrop-blur-sm text-[10px] font-mono font-bold flex items-center gap-1.5 cursor-pointer transition"
    >
      <Icon name="Activity" size={11} className="text-emerald-400" />
      <span className="text-white/90">{fps} FPS</span>
      {heapMb !== null && (
        <span className="text-cyan-300 border-l border-white/15 pl-1.5">{heapMb} MB</span>
      )}
      <span className="text-slate-300 border-l border-white/15 pl-1.5 max-w-[110px] truncate">
        {shortRoom}
      </span>
    </button>
  );
};

export default DevPerfOverlay;
