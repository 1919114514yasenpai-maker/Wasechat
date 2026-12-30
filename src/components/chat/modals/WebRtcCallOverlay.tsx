import React, { useEffect, useRef } from 'react';
import Icon from '../../common/Icon';
import {
  CallMode,
  CallQualityMetrics,
  WebRtcCallRecord,
  formatCallDuration,
} from '../../../lib/chat/webrtcHelpers';
import type { CallPhase, RemotePeerMedia } from '../../../hooks/useWebRtcCall';
import { useI18n } from '../../../lib/i18n/useI18n';

export interface WebRtcCallOverlayProps {
  callPhase: CallPhase;
  activeCall: WebRtcCallRecord | null;
  incomingCall: WebRtcCallRecord | null;
  localStream: MediaStream | null;
  remotePeers: RemotePeerMedia[];
  myUserId: string;
  dbUsers: Record<string, any>;
  resolveRoomDisplayName: (roomId: string) => string;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  isScreenSharing: boolean;
  isSpeakerMuted: boolean;
  isMinimized: boolean;
  isLocalSpeaking: boolean;
  facingMode: 'user' | 'environment';
  callDurationMs: number;
  quality: CallQualityMetrics;
  endReasonText: string;
  isPreparingMedia?: boolean;
  lowDataMode?: boolean;
  onToggleLowDataMode?: () => void;
  onAcceptIncoming: (modeOverride?: CallMode) => void;
  onRejectIncoming: () => void;
  onEndCall: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleScreenShare: () => void;
  onToggleSpeakerMuted: () => void;
  onToggleMinimized: () => void;
}

const StreamVideo: React.FC<{
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
}> = ({ stream, muted = false, mirrored = false, className = '' }) => {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream || null;
    }
    if (stream) {
      void el.play().catch(() => {});
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirrored ? '-scale-x-100' : ''} ${className}`}
    />
  );
};

const RemoteAudioSink: React.FC<{ stream: MediaStream; muted: boolean }> = ({ stream, muted }) => {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = muted;
    void el.play().catch(() => {});
  }, [stream, muted]);
  return <audio ref={ref} autoPlay playsInline muted={muted} className="hidden" />;
};

function qualityToneClass(level: CallQualityMetrics['level']): string {
  if (level === 'excellent') return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30';
  if (level === 'good') return 'bg-sky-500/20 text-sky-300 border-sky-400/30';
  if (level === 'fair') return 'bg-amber-500/20 text-amber-300 border-amber-400/30';
  if (level === 'poor') return 'bg-rose-500/20 text-rose-300 border-rose-400/30';
  return 'bg-white/10 text-slate-300 border-white/15';
}

export const WebRtcCallOverlay: React.FC<WebRtcCallOverlayProps> = ({
  callPhase,
  activeCall,
  incomingCall,
  localStream,
  remotePeers,
  myUserId,
  dbUsers,
  resolveRoomDisplayName,
  renderAvatarBox,
  isMicEnabled,
  isCameraEnabled,
  isScreenSharing,
  isSpeakerMuted,
  isMinimized,
  isLocalSpeaking,
  facingMode,
  callDurationMs,
  quality,
  endReasonText,
  isPreparingMedia = false,
  lowDataMode = false,
  onToggleLowDataMode,
  onAcceptIncoming,
  onRejectIncoming,
  onEndCall,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
  onToggleSpeakerMuted,
  onToggleMinimized,
}) => {
  const { t } = useI18n();
  if (callPhase === 'idle' && !incomingCall) return null;

  const peerDisplayName = (uid: string) => {
    if (!uid) return t('call.peerFallback');
    return dbUsers?.[uid]?.name || `@${uid}`;
  };

  if (incomingCall && callPhase === 'ringing_incoming') {
    const isVideo = incomingCall.mode === 'video';
    return (
      <div className="fixed inset-0 z-[130] flex items-start sm:items-center justify-center p-4 pt-12 sm:pt-4 bg-slate-950/65 backdrop-blur-md animate-fadeIn">
        <div className="w-full max-w-sm rounded-3xl bg-slate-900/95 border border-white/15 shadow-2xl p-6 text-center text-white relative overflow-hidden">
          <div className="absolute inset-x-0 -top-24 h-48 bg-emerald-500/20 blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col items-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-black mb-5">
              <Icon name={isVideo ? 'Video' : 'PhoneIncoming'} size={13} />
              <span>{isVideo ? t('call.incomingVideo') : t('call.incomingAudio')}</span>
            </div>

            <div className="relative mb-4">
              <span className="absolute -inset-2 rounded-full bg-emerald-500/25 animate-ping" />
              <div className="relative rounded-full ring-4 ring-emerald-400/50">
                {renderAvatarBox(incomingCall.callerId, false, 'w-20 h-20 text-2xl font-black')}
              </div>
            </div>

            <h3 className="text-xl font-black tracking-tight truncate max-w-full">
              {peerDisplayName(incomingCall.callerId)}
            </h3>
            <p className="text-xs text-slate-400 font-bold mt-1">@{incomingCall.callerId}</p>
            <div className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 mt-2.5">
              <Icon name="Lock" size={11} className="text-emerald-400" />
              <span>{t('call.dtlsEncrypted')}</span>
            </div>

            <div className="flex items-center justify-center gap-5 mt-7 w-full">
              <button
                type="button"
                onClick={onRejectIncoming}
                className="flex flex-col items-center gap-1.5 bg-transparent border-0 cursor-pointer group"
              >
                <span className="w-14 h-14 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-lg shadow-rose-500/30 transition transform group-hover:scale-105">
                  <Icon name="PhoneOff" size={24} />
                </span>
                <span className="text-[11px] font-bold text-slate-300">{t('call.reject')}</span>
              </button>

              {isVideo && (
                <button
                  type="button"
                  onClick={() => onAcceptIncoming('audio')}
                  className="flex flex-col items-center gap-1.5 bg-transparent border-0 cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/30 transition transform group-hover:scale-105">
                    <Icon name="Phone" size={22} />
                  </span>
                  <span className="text-[11px] font-bold text-slate-300">{t('call.audioOnly')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onAcceptIncoming()}
                className="flex flex-col items-center gap-1.5 bg-transparent border-0 cursor-pointer group"
              >
                <span className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/35 transition transform group-hover:scale-105 animate-pulse">
                  <Icon name={isVideo ? 'Video' : 'Phone'} size={24} />
                </span>
                <span className="text-[11px] font-bold text-slate-300">{t('call.accept')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const audioSinks = remotePeers.map((peer) => (
    <RemoteAudioSink key={`aud_${peer.uid}`} stream={peer.stream} muted={isSpeakerMuted} />
  ));

  const titleLabel = activeCall
    ? activeCall.scope === 'dm'
      ? peerDisplayName(activeCall.callerId === myUserId ? activeCall.calleeId : activeCall.callerId)
      : resolveRoomDisplayName(activeCall.roomId) || t('call.privateRoomCall')
    : t('call.callFallback');

  const statusText =
    isPreparingMedia && (callPhase === 'calling' || callPhase === 'connecting')
      ? t('call.preparingMedia')
      : callPhase === 'calling'
        ? t('call.calling')
        : callPhase === 'connecting'
          ? t('call.connecting')
          : callPhase === 'connected'
            ? formatCallDuration(callDurationMs)
            : callPhase === 'ended'
              ? endReasonText || t('call.ended')
              : '';

  if (isMinimized && callPhase !== 'ended') {
    const primaryPeer = remotePeers[0];
    return (
      <>
        {audioSinks}
        <div className="fixed bottom-20 right-3 sm:bottom-5 sm:right-5 z-[120] w-[264px] rounded-2xl bg-slate-900/95 border border-white/15 shadow-2xl backdrop-blur-xl text-white overflow-hidden animate-fadeIn">
          <div className="flex items-center gap-2.5 p-2.5">
            <button
              type="button"
              onClick={onToggleMinimized}
              className="relative w-11 h-11 rounded-xl overflow-hidden bg-slate-800 border-0 p-0 cursor-pointer shrink-0 flex items-center justify-center"
              title={t('call.maximize')}
            >
              {primaryPeer && primaryPeer.videoEnabled ? (
                <StreamVideo stream={primaryPeer.stream} muted className="w-full h-full object-cover" />
              ) : (
                renderAvatarBox(
                  primaryPeer?.userId || (activeCall?.callerId === myUserId ? activeCall?.calleeId : activeCall?.callerId) || myUserId,
                  false,
                  'w-11 h-11 text-sm font-black'
                )
              )}
              {(primaryPeer?.isSpeaking || isLocalSpeaking) && (
                <span className="absolute inset-0 rounded-xl ring-2 ring-emerald-400 pointer-events-none" />
              )}
            </button>
            <div className="min-w-0 flex-1 cursor-pointer" onClick={onToggleMinimized}>
              <div className="text-xs font-black truncate">{titleLabel}</div>
              <div className="text-[11px] font-bold text-emerald-300 tabular-nums flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="truncate">{statusText}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleMic}
              className={`w-8 h-8 rounded-full border-0 cursor-pointer flex items-center justify-center transition ${
                isMicEnabled ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-rose-500 text-white'
              }`}
              title={isMicEnabled ? t('call.mute') : t('call.unmute')}
            >
              <Icon name={isMicEnabled ? 'Mic' : 'MicOff'} size={14} />
            </button>
            <button
              type="button"
              onClick={onToggleMinimized}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white border-0 cursor-pointer flex items-center justify-center transition"
              title={t('call.restoreScreen')}
            >
              <Icon name="Maximize2" size={13} />
            </button>
            <button
              type="button"
              onClick={onEndCall}
              className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-600 text-white border-0 cursor-pointer flex items-center justify-center transition"
              title={t('call.endCall')}
            >
              <Icon name="PhoneOff" size={14} />
            </button>
          </div>
        </div>
      </>
    );
  }

  const dmPeerId =
    activeCall?.scope === 'dm'
      ? activeCall.callerId === myUserId
        ? activeCall.calleeId
        : activeCall.callerId
      : '';

  const showGrid = activeCall?.scope === 'private' && remotePeers.length > 1;
  const localHasVideo = Boolean(localStream && localStream.getVideoTracks().length > 0 && isCameraEnabled);
  const mirrorSelf = facingMode === 'user' && !isScreenSharing;

  return (
    <div className="fixed inset-0 z-[125] bg-slate-950 text-white flex flex-col overflow-hidden animate-fadeIn select-none">
      {audioSinks}

      <div className="absolute inset-0 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 pointer-events-none" />

      <div className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3 sm:pt-4 pb-2 bg-gradient-to-b from-slate-950/90 via-slate-950/50 to-transparent">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-black truncate">{titleLabel}</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-black shrink-0">
              <Icon name="Lock" size={10} />
              <span>DTLS-SRTP</span>
            </span>
            <button
              type="button"
              onClick={onToggleLowDataMode}
              disabled={!onToggleLowDataMode}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black shrink-0 transition ${
                lowDataMode
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-sky-500/20 border-sky-400/40 text-sky-200 hover:bg-sky-500/30'
              } ${onToggleLowDataMode ? 'cursor-pointer' : 'cursor-default'}`}
              title={lowDataMode ? t('call.modeLowDataTitle') : t('call.modePerformanceTitle')}
            >
              <Icon name={lowDataMode ? 'Zap' : 'Activity'} size={10} />
              <span>{lowDataMode ? t('call.modeLowData') : t('call.modePerformance')}</span>
            </button>
          </div>
          <div className="flex items-center gap-2 mt-0.5 text-[11px] font-bold text-slate-300">
            <span className="tabular-nums">{statusText}</span>
            {callPhase === 'connected' && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black ${qualityToneClass(
                  quality.level
                )}`}
                title={
                  quality.rttMs !== null
                    ? t('call.qualityTooltip', {
                        rtt: quality.rttMs,
                        loss: quality.packetLossPct ?? 0,
                        kbps: quality.kbps !== null ? ` / ${quality.kbps}kbps` : '',
                      })
                    : t('call.qualityMeasuringTitle')
                }
              >
                <Icon name="Signal" size={10} />
                <span>{quality.label}</span>
                {quality.rttMs !== null && <span className="tabular-nums opacity-85">{quality.rttMs}ms</span>}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {callPhase !== 'ended' && (
            <button
              type="button"
              onClick={onToggleMinimized}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/10 cursor-pointer flex items-center justify-center transition"
              title={t('call.minimizeTitle')}
              aria-label={t('call.minimizeAria')}
            >
              <Icon name="Minimize2" size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="relative z-10 flex-1 flex items-center justify-center p-3 sm:p-5 overflow-hidden min-h-0">
        {remotePeers.length === 0 ? (
          <div className="flex flex-col items-center text-center max-w-sm px-4">
            <div className="relative mb-5">
              {(callPhase === 'calling' || callPhase === 'connecting') && (
                <span className="absolute -inset-3 rounded-full bg-purple-500/25 animate-ping" />
              )}
              <div
                className={`relative rounded-full ring-4 ${
                  isLocalSpeaking ? 'ring-emerald-400' : 'ring-white/15'
                } transition`}
              >
                {renderAvatarBox(dmPeerId || myUserId, false, 'w-28 h-28 text-3xl font-black')}
              </div>
            </div>
            <div className="text-xl font-black tracking-tight">{titleLabel}</div>
            <div className="text-xs font-bold text-slate-400 mt-1.5">{statusText}</div>
            {activeCall?.scope === 'private' && callPhase !== 'ended' && (
              <div className="text-[11px] font-bold text-purple-300 mt-2">
                {t('call.waitingPrivatePeers')}
              </div>
            )}
          </div>
        ) : showGrid ? (
          <div
            className={`grid gap-2.5 sm:gap-3.5 w-full h-full max-w-5xl ${
              remotePeers.length <= 2
                ? 'grid-cols-1 sm:grid-cols-2'
                : remotePeers.length <= 4
                  ? 'grid-cols-2'
                  : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {remotePeers.map((peer) => {
              const hasVid = peer.videoEnabled && peer.stream.getVideoTracks().length > 0;
              return (
                <div
                  key={peer.uid}
                  className={`relative rounded-2xl overflow-hidden bg-slate-900 border-2 flex items-center justify-center transition ${
                    peer.isSpeaking ? 'border-emerald-400 shadow-lg shadow-emerald-500/20' : 'border-white/10'
                  }`}
                >
                  {hasVid ? (
                    <StreamVideo
                      stream={peer.stream}
                      muted
                      className={`w-full h-full ${peer.screenSharing ? 'object-contain bg-black' : 'object-cover'}`}
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      {renderAvatarBox(peer.userId, false, 'w-16 h-16 sm:w-20 sm:h-20 text-xl font-black')}
                      <span className="text-xs font-bold text-slate-300">{peerDisplayName(peer.userId)}</span>
                    </div>
                  )}
                  <div className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] font-bold">
                    {!peer.audioEnabled && <Icon name="MicOff" size={11} className="text-rose-400" />}
                    <span className="truncate max-w-[140px]">{peerDisplayName(peer.userId)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          (() => {
            const peer = remotePeers[0];
            const hasVid = peer.videoEnabled && peer.stream.getVideoTracks().length > 0;
            return (
              <div className="relative w-full h-full flex items-center justify-center rounded-3xl overflow-hidden bg-slate-900/60 border border-white/10">
                {hasVid ? (
                  <StreamVideo
                    stream={peer.stream}
                    muted
                    className={`w-full h-full ${peer.screenSharing ? 'object-contain bg-black' : 'object-cover'}`}
                  />
                ) : (
                  <div className="flex flex-col items-center text-center">
                    <div
                      className={`rounded-full ring-4 transition duration-200 ${
                        peer.isSpeaking ? 'ring-emerald-400 scale-105 shadow-2xl shadow-emerald-500/30' : 'ring-white/15'
                      }`}
                    >
                      {renderAvatarBox(peer.userId, false, 'w-32 h-32 text-4xl font-black')}
                    </div>
                    <div className="text-xl font-black mt-5">{peerDisplayName(peer.userId)}</div>
                    <div className="text-xs font-bold text-slate-400 mt-1 flex items-center gap-1.5">
                      {!peer.audioEnabled ? (
                        <>
                          <Icon name="MicOff" size={13} className="text-rose-400" />
                          <span className="text-rose-300">{t('call.peerMuted')}</span>
                        </>
                      ) : peer.isSpeaking ? (
                        <span className="text-emerald-300">{t('call.peerSpeaking')}</span>
                      ) : (
                        <span>{t('call.peerAudioCall')}</span>
                      )}
                    </div>
                  </div>
                )}

                {hasVid && (
                  <div className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-xs font-bold">
                    {!peer.audioEnabled && <Icon name="MicOff" size={12} className="text-rose-400" />}
                    <span>{peerDisplayName(peer.userId)}</span>
                    {peer.screenSharing && (
                      <span className="text-[10px] font-black text-sky-300 ml-1">{t('call.screenSharingBadge')}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })()
        )}

        {callPhase !== 'ended' && (
          <div
            className={`absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 w-24 h-32 sm:w-36 sm:h-48 rounded-2xl overflow-hidden bg-slate-900 border-2 shadow-2xl transition ${
              isLocalSpeaking ? 'border-emerald-400' : 'border-white/20'
            }`}
          >
            {localHasVideo ? (
              <StreamVideo
                stream={localStream}
                muted
                mirrored={mirrorSelf}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800/90 gap-1.5">
                {renderAvatarBox(myUserId, false, 'w-11 h-11 sm:w-14 sm:h-14 text-base font-black')}
                <span className="text-[9px] font-bold text-slate-400">{t('call.cameraOff')}</span>
              </div>
            )}
            <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/60 text-[9px] font-black flex items-center gap-1">
              {!isMicEnabled && <Icon name="MicOff" size={9} className="text-rose-400" />}
              <span>{isScreenSharing ? t('call.sharingBadge') : t('call.youBadge')}</span>
            </div>
          </div>
        )}
      </div>

      {callPhase !== 'ended' && (
        <div className="relative z-20 pb-6 sm:pb-8 pt-3 px-3 flex items-center justify-center bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-transparent">
          <div className="inline-flex items-center gap-2 sm:gap-3 px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-full bg-slate-900/85 border border-white/15 backdrop-blur-xl shadow-2xl">
            <button
              type="button"
              onClick={onToggleMic}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border-0 cursor-pointer flex items-center justify-center transition ${
                isMicEnabled ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-rose-500 hover:bg-rose-600 text-white'
              }`}
              title={isMicEnabled ? t('call.micMute') : t('call.micUnmute')}
              aria-label={isMicEnabled ? t('call.micMute') : t('call.micUnmute')}
            >
              <Icon name={isMicEnabled ? 'Mic' : 'MicOff'} size={20} />
            </button>

            <button
              type="button"
              onClick={onToggleCamera}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border-0 cursor-pointer flex items-center justify-center transition ${
                isCameraEnabled && !isScreenSharing
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : 'bg-white/10 hover:bg-white/20 text-slate-300'
              }`}
              title={isCameraEnabled ? t('call.camOff') : t('call.camOn')}
              aria-label={isCameraEnabled ? t('call.camOff') : t('call.camOn')}
            >
              <Icon name={isCameraEnabled ? 'Video' : 'VideoOff'} size={20} />
            </button>

            {isCameraEnabled && !isScreenSharing && (
              <button
                type="button"
                onClick={onSwitchCamera}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/10 hover:bg-white/20 text-white border-0 cursor-pointer flex items-center justify-center transition"
                title={t('call.switchCamera')}
                aria-label={t('call.switchCameraAria')}
              >
                <Icon name="SwitchCamera" size={18} />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleScreenShare}
              className={`hidden sm:flex w-11 h-11 rounded-full border-0 cursor-pointer items-center justify-center transition ${
                isScreenSharing ? 'bg-sky-500 hover:bg-sky-600 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title={isScreenSharing ? t('call.stopScreenShare') : t('call.startScreenShare')}
              aria-label={isScreenSharing ? t('call.stopScreenShare') : t('call.startScreenShare')}
            >
              <Icon name={isScreenSharing ? 'MonitorOff' : 'Monitor'} size={18} />
            </button>

            <button
              type="button"
              onClick={onToggleSpeakerMuted}
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border-0 cursor-pointer flex items-center justify-center transition ${
                isSpeakerMuted ? 'bg-amber-500 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title={isSpeakerMuted ? t('call.speakerUnmute') : t('call.speakerMute')}
              aria-label={isSpeakerMuted ? t('call.speakerUnmute') : t('call.speakerMute')}
            >
              <Icon name={isSpeakerMuted ? 'VolumeX' : 'Volume2'} size={18} />
            </button>

            <button
              type="button"
              onClick={onEndCall}
              className="w-13 h-11 sm:w-14 sm:h-12 rounded-full bg-rose-500 hover:bg-rose-600 text-white border-0 cursor-pointer flex items-center justify-center shadow-lg shadow-rose-500/35 transition ml-1"
              title={t('call.endCall')}
              aria-label={t('call.endCall')}
            >
              <Icon name="PhoneOff" size={21} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(WebRtcCallOverlay);
