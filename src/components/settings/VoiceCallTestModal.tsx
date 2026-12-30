import React from 'react';
import Icon from '../common/Icon';
import { useI18n } from '../../lib/i18n/useI18n';
import { NetworkSpeedTestTab } from './NetworkSpeedTestTab';
import { WebRtcVoiceTestTab } from './WebRtcVoiceTestTab';

export type ConnectionTestTab = 'network' | 'webrtc';

export interface VoiceCallTestModalProps {
  theme: string;
  styles: any;
  customCardStyle?: React.CSSProperties;
  initialTab?: ConnectionTestTab;
  onCopyText: (text: string, label: string) => void;
  onClose: () => void;
}

export const VoiceCallTestModal: React.FC<VoiceCallTestModalProps> = ({
  theme,
  styles,
  customCardStyle,
  initialTab = 'network',
  onCopyText,
  onClose,
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = React.useState<ConnectionTestTab>(initialTab);

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[275] p-4 animate-fadeIn">
      <div
        className={`w-full max-w-xl rounded-3xl p-5 sm:p-6 shadow-2xl border flex flex-col max-h-[90dvh] ${styles.bgCard} ${styles.borderMain}`}
        style={customCardStyle}
      >
        <div className={`flex items-center justify-between gap-2 pb-3 mb-3 border-b shrink-0 ${styles.borderMain}`}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
              <Icon name={activeTab === 'network' ? 'Wifi' : 'PhoneCall'} size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base truncate">{t('rtcTest.title')}</h3>
              <p className="text-[10.5px] font-bold text-slate-400 truncate">{t('rtcTest.subtitle')}</p>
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
          className={`grid grid-cols-2 gap-1.5 p-1 rounded-2xl mb-3 shrink-0 border ${styles.borderMain} ${
            theme === 'dark' ? 'bg-slate-800/70' : 'bg-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('network')}
            className={`py-2 px-2 rounded-xl text-[11.5px] font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeTab === 'network'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300'
            }`}
          >
            <Icon name="Wifi" size={14} />
            <span>{t('netTest.tabNetwork')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('webrtc')}
            className={`py-2 px-2 rounded-xl text-[11.5px] font-black flex items-center justify-center gap-1.5 border-0 cursor-pointer transition ${
              activeTab === 'webrtc'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-transparent text-slate-500 dark:text-slate-300'
            }`}
          >
            <Icon name="PhoneCall" size={14} />
            <span>{t('netTest.tabWebrtc')}</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3">
          {activeTab === 'network' ? (
            <NetworkSpeedTestTab theme={theme} styles={styles} onCopyText={onCopyText} />
          ) : (
            <WebRtcVoiceTestTab theme={theme} styles={styles} onCopyText={onCopyText} />
          )}
        </div>
      </div>
    </div>
  );
};

export default VoiceCallTestModal;
