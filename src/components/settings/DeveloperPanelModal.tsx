import React from 'react';
import Icon from '../common/Icon';
import {
  clearDevEvents,
  clearSafeCacheKeys,
  formatByteSize,
  getDevEvents,
  inspectLocalStorageKeys,
  recordDevEvent,
  type DevEventEntry,
} from '../../lib/dev/developerMode';
import { confirmDialog } from '../../lib/ui/appDialog';
import { useI18n } from '../../lib/i18n/useI18n';
import { buildMcpClientConfigJson, getMcpEndpointUrl } from '../../lib/dev/mcpConfig';
import { fb } from '../../firebase/firebase';

export interface DeveloperPanelModalProps {
  theme: string;
  styles: any;
  customCardStyle?: React.CSSProperties;
  snapshot: Record<string, unknown>;
  onCopyText: (text: string, label: string) => void;
  onShowToast: (msg: string) => void;
  onOpenVoiceCallTest?: (tab?: 'network' | 'webrtc') => void;
  onClose: () => void;
}

export const DeveloperPanelModal: React.FC<DeveloperPanelModalProps> = ({
  theme,
  styles,
  customCardStyle,
  snapshot,
  onCopyText,
  onShowToast,
  onOpenVoiceCallTest,
  onClose,
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = React.useState<'info' | 'storage' | 'events' | 'mcp'>('info');
  const [storageTick, setStorageTick] = React.useState(0);
  const [eventsTick, setEventsTick] = React.useState(0);
  const [idbNames, setIdbNames] = React.useState<string[]>([]);
  const [mcpChecking, setMcpChecking] = React.useState(false);
  const [mcpCheckResult, setMcpCheckResult] = React.useState<{
    ok: boolean;
    serverName?: string;
    serverVersion?: string;
    protocolVersion?: string;
    tools?: Array<{ name: string; description: string }>;
    error?: string;
  } | null>(null);

  const mcpEndpointUrl = React.useMemo(() => getMcpEndpointUrl(), []);
  const mcpConfigJson = React.useMemo(() => buildMcpClientConfigJson(mcpEndpointUrl), [mcpEndpointUrl]);

  const storageReport = React.useMemo(() => {
    void storageTick;
    return inspectLocalStorageKeys();
  }, [storageTick]);

  const events: DevEventEntry[] = React.useMemo(() => {
    void eventsTick;
    return getDevEvents();
  }, [eventsTick]);

  React.useEffect(() => {
    if (activeTab !== 'storage') return;
    const idbFactory =
      typeof indexedDB !== 'undefined'
        ? (indexedDB as IDBFactory & { databases?: () => Promise<Array<{ name?: string }>> })
        : null;
    if (!idbFactory || typeof idbFactory.databases !== 'function') return;
    let cancelled = false;
    void idbFactory
      .databases()
      .then((list) => {
        if (!cancelled) {
          setIdbNames(
            list
              .map((db) => String(db?.name || '').trim())
              .filter(Boolean)
              .sort()
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTab, storageTick]);

  const snapshotJson = React.useMemo(() => JSON.stringify(snapshot, null, 2), [snapshot]);

  const handleClearCaches = async () => {
    const ok = await confirmDialog({
      title: 'キャッシュのみ削除しますか？',
      message: 'E2EE暗号鍵・ログインセッション・設定・言語は保護されます。',
      confirmLabel: '削除する',
      cancelLabel: 'キャンセル',
      danger: true,
    });
    if (!ok) return;
    const { removedKeys } = clearSafeCacheKeys();
    setStorageTick((n) => n + 1);
    recordDevEvent('dev', `Cleared ${removedKeys.length} cache keys`);
    setEventsTick((n) => n + 1);
    onShowToast(
      removedKeys.length > 0
        ? `キャッシュ ${removedKeys.length} 件を削除しました`
        : '削除対象のキャッシュはありませんでした'
    );
  };

  const handleTestMcpServer = async () => {
    setMcpChecking(true);
    setMcpCheckResult(null);
    try {
      let idToken: string | undefined;
      if (fb.auth.currentUser && !fb.auth.currentUser.isAnonymous) {
        idToken = await fb.auth.currentUser.getIdToken().catch(() => undefined);
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;

      const resp = await fetch(mcpEndpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify([
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
              protocolVersion: '2025-03-26',
              clientInfo: { name: 'wasechat-dev-panel', version: '1.0.0' },
              capabilities: {},
            },
          },
          { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        ]),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !Array.isArray(json)) {
        throw new Error(json?.error?.message || json?.error || `HTTP ${resp.status}`);
      }
      const initRes = json.find((r: any) => r?.id === 1)?.result;
      const toolsRes = json.find((r: any) => r?.id === 2)?.result;
      const tools = Array.isArray(toolsRes?.tools)
        ? toolsRes.tools.map((tool: any) => ({
            name: String(tool?.name || ''),
            description: String(tool?.description || ''),
          }))
        : [];
      setMcpCheckResult({
        ok: true,
        serverName: String(initRes?.serverInfo?.name || 'wasechat-mcp-server'),
        serverVersion: String(initRes?.serverInfo?.version || '1.0.0'),
        protocolVersion: String(initRes?.protocolVersion || '2025-03-26'),
        tools,
      });
      recordDevEvent('dev', `MCP handshake succeeded (${tools.length} tools)`);
    } catch (err: any) {
      const msg = String(err?.message || 'MCP 接続テストに失敗しました');
      setMcpCheckResult({ ok: false, error: msg });
      recordDevEvent('error', `MCP handshake failed: ${msg}`);
    } finally {
      setMcpChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[270] p-4 animate-fadeIn">
      <div
        className={`w-full max-w-2xl rounded-3xl p-5 sm:p-6 shadow-2xl border flex flex-col max-h-[88dvh] ${styles.bgCard} ${styles.borderMain}`}
        style={customCardStyle}
      >
        <div className={`flex items-center justify-between gap-2 pb-3 mb-3 border-b shrink-0 ${styles.borderMain}`}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <Icon name="Terminal" size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base truncate">{t('dev.panelTitle')}</h3>
              <p className="text-[10px] font-bold text-slate-400 truncate">
                {t('dev.panelSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
            aria-label={t('common.close')}
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div
          className={`grid grid-cols-4 gap-1.5 p-1 rounded-2xl mb-3 shrink-0 border ${styles.borderMain} ${
            theme === 'dark' ? 'bg-slate-800/70' : 'bg-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            className={`py-2 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeTab === 'info'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300'
            }`}
          >
            <Icon name="Code2" size={13} />
            <span>{t('dev.tabInfo')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('storage');
              setStorageTick((n) => n + 1);
            }}
            className={`py-2 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeTab === 'storage'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300'
            }`}
          >
            <Icon name="Database" size={13} />
            <span>{t('dev.tabStorage')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('events');
              setEventsTick((n) => n + 1);
            }}
            className={`py-2 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeTab === 'events'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300'
            }`}
          >
            <Icon name="Activity" size={13} />
            <span>{t('dev.tabEvents')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mcp')}
            className={`py-2 px-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeTab === 'mcp'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300'
            }`}
          >
            <Icon name="Plug" size={13} />
            <span>MCP</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3">
          {activeTab === 'info' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-slate-500 dark:text-slate-400">
                  診断スナップショット（秘密情報・トークンは除外済み）
                </span>
                <button
                  type="button"
                  onClick={() => onCopyText(snapshotJson, '診断スナップショット')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black border-0 cursor-pointer flex items-center gap-1 shrink-0 transition"
                >
                  <Icon name="Copy" size={12} />
                  <span>{t('dev.copySnapshot')}</span>
                </button>
              </div>
              {onOpenVoiceCallTest && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenVoiceCallTest('network')}
                    className={`py-2 px-3 rounded-xl border text-[11px] font-black cursor-pointer flex items-center justify-center gap-1.5 transition ${styles.bgInput} ${styles.borderMain}`}
                  >
                    <Icon name="Wifi" size={13} className="text-sky-500" />
                    <span>{t('netTest.launcherTitle')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenVoiceCallTest('webrtc')}
                    className={`py-2 px-3 rounded-xl border text-[11px] font-black cursor-pointer flex items-center justify-center gap-1.5 transition ${styles.bgInput} ${styles.borderMain}`}
                  >
                    <Icon name="PhoneCall" size={13} className="text-emerald-500" />
                    <span>{t('netTest.tabWebrtc')}</span>
                  </button>
                </div>
              )}
              <pre
                className={`p-3 rounded-2xl border text-[11px] font-mono leading-relaxed overflow-x-auto select-all ${
                  theme === 'dark'
                    ? 'bg-slate-950 border-slate-800 text-emerald-300'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                {snapshotJson}
              </pre>
            </>
          )}

          {activeTab === 'storage' && (
            <>
              <div
                className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${
                  theme === 'dark'
                    ? 'bg-slate-800/50 border-slate-700'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="text-[11px] font-bold space-y-0.5">
                  <div>
                    localStorage: <span className="font-mono font-black">{storageReport.entries.length}</span> 件 /{' '}
                    <span className="font-mono font-black">{formatByteSize(storageReport.totalBytes)}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    削除可能キャッシュ: {storageReport.clearableCount} 件（{formatByteSize(storageReport.clearableBytes)}）※キー名は値非表示
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStorageTick((n) => n + 1)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-black cursor-pointer flex items-center gap-1 ${styles.bgInput} ${styles.borderMain}`}
                  >
                    <Icon name="RefreshCw" size={12} />
                    更新
                  </button>
                  <button
                    type="button"
                    disabled={storageReport.clearableCount === 0}
                    onClick={() => void handleClearCaches()}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-[11px] font-black border-0 cursor-pointer flex items-center gap-1 transition"
                  >
                    <Icon name="Trash2" size={12} />
                    {t('dev.clearCache')}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                {storageReport.entries.map((entry) => (
                  <div
                    key={entry.key}
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                      theme === 'dark'
                        ? 'bg-slate-900/60 border-slate-800'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono font-bold truncate">{entry.key}</span>
                      {entry.isProtected && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[9px] font-black shrink-0">
                          保護
                        </span>
                      )}
                      {entry.isClearableCache && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[9px] font-black shrink-0">
                          キャッシュ
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                      {formatByteSize(entry.bytes)}
                    </span>
                  </div>
                ))}
                {storageReport.entries.length === 0 && (
                  <div className="text-center py-6 text-xs font-bold text-slate-400">
                    localStorage にデータはありません
                  </div>
                )}
              </div>

              {idbNames.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-black text-slate-500 dark:text-slate-400">
                    IndexedDB データベース
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {idbNames.map((name) => (
                      <span
                        key={name}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold ${styles.bgInput} ${styles.borderMain}`}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'events' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-slate-500 dark:text-slate-400">
                  メモリ内イベント履歴（最新50件・外部送信なし）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEventsTick((n) => n + 1)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-black cursor-pointer ${styles.bgInput} ${styles.borderMain}`}
                  >
                    更新
                  </button>
                  <button
                    type="button"
                    disabled={events.length === 0}
                    onClick={() => {
                      clearDevEvents();
                      setEventsTick((n) => n + 1);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-600 hover:bg-slate-700 disabled:opacity-40 text-white text-[11px] font-black border-0 cursor-pointer"
                  >
                    クリア
                  </button>
                </div>
              </div>

              {events.length === 0 ? (
                <div className="text-center py-8 text-xs font-bold text-slate-400">
                  記録されたイベントはまだありません
                </div>
              ) : (
                <div className="space-y-1.5">
                  {events.map((ev) => (
                    <div
                      key={ev.id}
                      className={`px-3 py-2 rounded-xl border text-[11px] font-mono flex items-start gap-2 ${
                        theme === 'dark'
                          ? 'bg-slate-900/60 border-slate-800'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                        {new Date(ev.at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase shrink-0 ${
                          ev.type === 'error'
                            ? 'bg-rose-500/20 text-rose-500'
                            : ev.type === 'room'
                              ? 'bg-sky-500/20 text-sky-500'
                              : ev.type === 'dev'
                                ? 'bg-emerald-500/20 text-emerald-500'
                                : 'bg-slate-500/20 text-slate-500'
                        }`}
                      >
                        {ev.type}
                      </span>
                      <span className="break-all flex-1">{ev.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'mcp' && (
            <div className="space-y-3">
              <div
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  theme === 'dark' ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-black">Wasechat MCP サーバー (Streamable HTTP)</div>
                    <div className="text-[10px] font-bold text-slate-400">
                      Worker 名: wasechat-mcp-server / 認証: Firebase ID Token または MCP_ACCESS_TOKEN
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={mcpChecking}
                    onClick={() => void handleTestMcpServer()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-black border-0 cursor-pointer flex items-center gap-1.5 shrink-0 transition"
                  >
                    <Icon name={mcpChecking ? 'Loader2' : 'Play'} size={12} className={mcpChecking ? 'animate-spin' : ''} />
                    <span>{mcpChecking ? '確認中...' : '接続テスト'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={mcpEndpointUrl}
                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono ${styles.bgInput} ${styles.borderMain}`}
                  />
                  <button
                    type="button"
                    onClick={() => onCopyText(mcpEndpointUrl, 'MCP エンドポイントURL')}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-black cursor-pointer shrink-0 ${styles.bgInput} ${styles.borderMain}`}
                  >
                    コピー
                  </button>
                </div>
              </div>

              {mcpCheckResult && (
                <div
                  className={`p-3 rounded-2xl border text-[11px] space-y-2 ${
                    mcpCheckResult.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {mcpCheckResult.ok ? (
                    <>
                      <div className="font-black flex items-center justify-between">
                        <span>
                          接続成功: {mcpCheckResult.serverName} v{mcpCheckResult.serverVersion}
                        </span>
                        <span className="font-mono text-[10px]">Protocol {mcpCheckResult.protocolVersion}</span>
                      </div>
                      {mcpCheckResult.tools && mcpCheckResult.tools.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {mcpCheckResult.tools.map((tool) => (
                            <div
                              key={tool.name}
                              className={`px-2.5 py-1.5 rounded-xl border text-[10px] ${
                                theme === 'dark'
                                  ? 'bg-slate-900/70 border-slate-800 text-slate-200'
                                  : 'bg-white border-slate-200 text-slate-800'
                              }`}
                            >
                              <div className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                                {tool.name}
                              </div>
                              <div className="text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                                {tool.description}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="font-bold">接続エラー: {mcpCheckResult.error}</div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-slate-500 dark:text-slate-400">
                    外部 AI クライアント用設定 (Claude Desktop / Cursor 等)
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopyText(mcpConfigJson, 'MCP クライアント設定 JSON')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black border-0 cursor-pointer flex items-center gap-1 shrink-0 transition"
                  >
                    <Icon name="Copy" size={12} />
                    <span>設定JSONをコピー</span>
                  </button>
                </div>
                <pre
                  className={`p-3 rounded-2xl border text-[11px] font-mono leading-relaxed overflow-x-auto select-all ${
                    theme === 'dark'
                      ? 'bg-slate-950 border-slate-800 text-emerald-300'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  {mcpConfigJson}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DeveloperPanelModal;
