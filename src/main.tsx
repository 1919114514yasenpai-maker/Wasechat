import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error || 'Unknown error');
    return { hasError: true, errorMessage: msg.slice(0, 240) };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    console.error('[Wasechat] Uncaught UI error:', error, errorInfo?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetCachesAndReload = async () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith('wase_') && k !== 'wase_login_user' && !k.startsWith('wase_e2ee_')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {}
    try {
      if ('caches' in window) {
        const cacheKeys = await window.caches.keys();
        await Promise.all(cacheKeys.map((k) => window.caches.delete(k)));
      }
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-xl space-y-4 text-center">
            <div className="text-3xl">🛠️</div>
            <h2 className="text-lg font-bold text-white">画面の表示中に問題が発生しました</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              一時的な読み込みエラーの可能性があります。再読み込みをお試しください。改善しない場合はローカルキャッシュの初期化を行ってください。
            </p>
            {this.state.errorMessage && (
              <div className="text-[11px] text-slate-400 bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 break-words">
                {this.state.errorMessage}
              </div>
            )}
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm border-0 cursor-pointer"
              >
                再読み込み
              </button>
              <button
                type="button"
                onClick={() => void this.handleResetCachesAndReload()}
                className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border-0 cursor-pointer"
              >
                キャッシュをリセットして再起動
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const reasonMsg = String((event.reason && (event.reason.message || event.reason)) || '');
    if (
      reasonMsg.includes('WebSocket') ||
      reasonMsg.includes('AbortError') ||
      reasonMsg.includes('The user aborted a request')
    ) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
