import { useCallback, useEffect, useRef, useState } from 'react';
import { fb, rtdb, rtdbOps } from '../firebase/firebase';
import { getDocRef } from '../lib/firebase/refs';
import {
  CALL_MAX_PRIVATE_PEERS,
  CALL_RING_TIMEOUT_MS,
  CallMode,
  CallPeerPresence,
  CallQualityMetrics,
  WebRtcCallRecord,
  WebRtcSignalRecord,
  buildAudioTrackConstraints,
  buildMediaConstraints,
  buildRtcConfig,
  buildScreenShareConstraints,
  buildVideoTrackConstraints,
  classifyCallQuality,
  createRingtoneController,
  extractAllKnownUserUids,
  extractPreferredPeerUid,
  generateCallId,
  generateSignalId,
  getCallEncodingBudget,
  getSenderEncodingTuning,
  isCallTerminalStatus,
  isIncomingCallFresh,
  isValidIceCandidatePayload,
  isValidSdpPayload,
  normalizeCallRecord,
  preferHighQualityOpusInSdp,
  shouldCreateOfferDeterministically,
  withSignalingTimeout,
} from '../lib/chat/webrtcHelpers';
import { isUserBlocked, type BlockedUsersMap } from '../lib/social/blockHelpers';
import { translate } from '../lib/i18n';

export type CallPhase =
  | 'idle'
  | 'calling'
  | 'ringing_incoming'
  | 'connecting'
  | 'connected'
  | 'ended';

export interface RemotePeerMedia {
  uid: string;
  userId: string;
  stream: MediaStream;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing?: boolean;
  isSpeaking: boolean;
}

export interface UseWebRtcCallOptions {
  enabled: boolean;
  lowDataMode?: boolean;
  activeRoomId: string;
  loginUser: any;
  currentFbUid: string;
  hasActiveFirebaseOwnership: boolean;
  dbUsers: Record<string, any>;
  blockedUsers?: BlockedUsersMap;
  resolveDmPeerId: (roomId?: string, myId?: string) => string;
  showToast: (msg: string, targetRoomId?: string) => void;
}

export interface UseWebRtcCallResult {
  callPhase: CallPhase;
  activeCall: WebRtcCallRecord | null;
  incomingCall: WebRtcCallRecord | null;
  roomActiveCalls: Record<string, WebRtcCallRecord>;
  localStream: MediaStream | null;
  remotePeers: RemotePeerMedia[];
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  isScreenSharing: boolean;
  isSpeakerMuted: boolean;
  isMinimized: boolean;
  isLocalSpeaking: boolean;
  isPreparingMedia: boolean;
  facingMode: 'user' | 'environment';
  callDurationMs: number;
  quality: CallQualityMetrics;
  endReasonText: string;
  startDmCall: (roomId: string, mode: CallMode) => Promise<void>;
  startOrJoinPrivateRoomCall: (roomId: string, mode: CallMode) => Promise<void>;
  acceptIncomingCall: (modeOverride?: CallMode) => Promise<void>;
  rejectIncomingCall: () => Promise<void>;
  endCurrentCall: (reason?: 'ended' | 'missed') => Promise<void>;
  toggleMic: () => void;
  toggleCamera: () => Promise<void>;
  switchCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  toggleSpeakerMuted: () => void;
  toggleMinimized: () => void;
}

interface RtdbInboxEntry {
  id: string;
  roomId: string;
  callerId: string;
  callerUid: string;
  mode: CallMode;
  createdAt: number;
}

interface RtdbRoomCallPointer {
  callId: string;
  mode: CallMode;
  starterUid: string;
  allowedUids?: Record<string, boolean>;
  peerCount: number;
  updatedAt: number;
}

function getDefaultQuality(): CallQualityMetrics {
  return {
    level: 'unknown',
    label: translate('call.qualityMeasuring'),
    rttMs: null,
    packetLossPct: null,
    kbps: null,
  };
}

const PRIVATE_CALL_STALE_MS = 2 * 60 * 60 * 1000;
const PURGE_DELAY_MS = 350;

function toUidMap(uids: string[]): Record<string, true> {
  const map: Record<string, true> = {};
  uids.forEach((uid) => {
    const clean = typeof uid === 'string' ? uid.trim() : '';
    if (clean) map[clean] = true;
  });
  return map;
}

function attachSpeakingMonitor(
  stream: MediaStream,
  onSpeakingChange: (speaking: boolean) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx || stream.getAudioTracks().length === 0) return () => {};

  let ctx: AudioContext | null = null;
  let timer: number | null = null;
  let lastSpeaking = false;

  try {
    ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    timer = window.setInterval(() => {
      try {
        if (!ctx || ctx.state === 'closed' || ctx.state === 'suspended') return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          sum += data[i];
        }
        const speaking = sum / data.length > 16;
        if (speaking !== lastSpeaking) {
          lastSpeaking = speaking;
          onSpeakingChange(speaking);
        }
      } catch {}
    }, 180);
  } catch {
    return () => {};
  }

  return () => {
    if (timer !== null) window.clearInterval(timer);
    if (ctx) {
      try {
        void ctx.close();
      } catch {}
    }
  };
}

export function useWebRtcCall({
  enabled,
  lowDataMode = false,
  activeRoomId,
  loginUser,
  currentFbUid,
  hasActiveFirebaseOwnership,
  dbUsers,
  blockedUsers,
  resolveDmPeerId,
  showToast,
}: UseWebRtcCallOptions): UseWebRtcCallResult {
  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const [activeCall, setActiveCall] = useState<WebRtcCallRecord | null>(null);
  const [incomingCall, setIncomingCall] = useState<WebRtcCallRecord | null>(null);
  const [roomActiveCalls, setRoomActiveCalls] = useState<Record<string, WebRtcCallRecord>>({});
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemotePeerMedia[]>([]);
  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [isCameraEnabled, setIsCameraEnabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);
  const [isPreparingMedia, setIsPreparingMedia] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [callDurationMs, setCallDurationMs] = useState(0);
  const [quality, setQuality] = useState<CallQualityMetrics>(() => getDefaultQuality());
  const [endReasonText, setEndReasonText] = useState('');

  const activeCallRef = useRef<WebRtcCallRecord | null>(null);
  const callPhaseRef = useRef<CallPhase>('idle');
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackBackupRef = useRef<MediaStreamTrack | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const remoteSpeakingCleanupsRef = useRef<Map<string, () => void>>(new Map());
  const localSpeakingCleanupRef = useRef<(() => void) | null>(null);
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const processedSignalIdsRef = useRef<Set<string>>(new Set());
  const initiatedOffersRef = useRef<Set<string>>(new Set());
  const iceRestartTimersRef = useRef<Map<string, number>>(new Map());
  const prevBytesRef = useRef<{ ts: number; bytes: number }>({ ts: 0, bytes: 0 });
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const registeredDisconnectPathsRef = useRef<Set<string>>(new Set());
  const ringtoneRef = useRef(createRingtoneController());
  const activeCallDocUnsubRef = useRef<(() => void) | null>(null);
  const activeSignalsUnsubRef = useRef<(() => void) | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const statsIntervalRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<number | null>(null);
  const endBannerTimeoutRef = useRef<number | null>(null);
  const connectedAtRef = useRef<number>(0);
  const isCleaningUpRef = useRef(false);
  const isMicEnabledRef = useRef(true);
  const isCameraEnabledRef = useRef(false);
  const isScreenSharingRef = useRef(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const lowDataModeRef = useRef<boolean>(Boolean(lowDataMode));

  const callAttemptTokenRef = useRef<number>(0);
  const hasSeenRemoteCallDocRef = useRef<boolean>(false);

  useEffect(() => { activeCallRef.current = activeCall; }, [activeCall]);
  useEffect(() => { callPhaseRef.current = callPhase; }, [callPhase]);
  useEffect(() => { localStreamRef.current = localStream; }, [localStream]);
  useEffect(() => { isMicEnabledRef.current = isMicEnabled; }, [isMicEnabled]);
  useEffect(() => { isCameraEnabledRef.current = isCameraEnabled; }, [isCameraEnabled]);
  useEffect(() => { isScreenSharingRef.current = isScreenSharing; }, [isScreenSharing]);
  useEffect(() => { facingModeRef.current = facingMode; }, [facingMode]);
  useEffect(() => { lowDataModeRef.current = Boolean(lowDataMode); }, [lowDataMode]);

  const stopRingtone = useCallback(() => {
    ringtoneRef.current.stop();
  }, []);

  const registerDisconnectRemove = useCallback((path: string) => {
    registeredDisconnectPathsRef.current.add(path);
    void rtdbOps.onDisconnectRemove(path);
  }, []);

  const cancelDisconnectPath = useCallback((path: string) => {
    registeredDisconnectPathsRef.current.delete(path);
    void rtdbOps.cancelOnDisconnect(path);
  }, []);

  const cancelAllDisconnectHandlers = useCallback(() => {
    registeredDisconnectPathsRef.current.forEach((path) => {
      void rtdbOps.cancelOnDisconnect(path);
    });
    registeredDisconnectPathsRef.current.clear();
  }, []);

  const purgeRtdbInboxForUids = useCallback(async (callId: string, uids: string[]) => {
    if (!rtdb) return;
    await Promise.all(
      uids
        .filter(Boolean)
        .map((uid) => rtdbOps.remove(`webrtc/inbox/${uid}/${callId}`).catch(() => {}))
    );
  }, []);

  const purgeRtdbCallCompletely = useCallback(
    async (call: Pick<WebRtcCallRecord, 'id' | 'scope' | 'roomId' | 'participantUids'>) => {
      if (!rtdb) return;
      if (call.scope === 'dm') {
        await purgeRtdbInboxForUids(call.id, call.participantUids || []);
      } else if (call.roomId) {
        await rtdbOps.remove(`webrtc/room_calls/${call.roomId}`).catch(() => {});
      }
      await rtdbOps.remove(`webrtc/signals/${call.id}`).catch(() => {});
      await rtdbOps.remove(`webrtc/calls/${call.id}`).catch(() => {});
    },
    [purgeRtdbInboxForUids]
  );



  const syncRemotePeersState = useCallback((callOverride?: WebRtcCallRecord | null) => {
    const call = callOverride ?? activeCallRef.current;
    const peersMeta = call?.activePeers || {};
    const byUid = new Map<string, CallPeerPresence>();
    Object.values(peersMeta).forEach((entry) => {
      if (entry && typeof entry.uid === 'string') {
        byUid.set(entry.uid, entry);
      }
    });

    setRemotePeers((prev) => {
      const prevSpeaking = new Map<string, boolean>();
      prev.forEach((p) => prevSpeaking.set(p.uid, p.isSpeaking));

      const next: RemotePeerMedia[] = [];
      remoteStreamsRef.current.forEach((stream, uid) => {
        const meta = byUid.get(uid);
        const fallbackUserId =
          call?.scope === 'dm'
            ? call.callerUid === currentFbUid
              ? call.calleeId
              : call.callerId
            : uid;
        next.push({
          uid,
          userId: meta?.userId || fallbackUserId,
          stream,
          audioEnabled: meta ? meta.audioEnabled !== false : stream.getAudioTracks().some((t) => t.enabled),
          videoEnabled: meta ? Boolean(meta.videoEnabled) : stream.getVideoTracks().some((t) => t.enabled),
          screenSharing: Boolean(meta?.screenSharing),
          isSpeaking: prevSpeaking.get(uid) || false,
        });
      });
      return next;
    });
  }, [currentFbUid]);

  const closeSinglePeer = useCallback((peerUid: string) => {
    const restartTimer = iceRestartTimersRef.current.get(peerUid);
    if (restartTimer !== undefined) {
      window.clearTimeout(restartTimer);
      iceRestartTimersRef.current.delete(peerUid);
    }
    const speakCleanup = remoteSpeakingCleanupsRef.current.get(peerUid);
    if (speakCleanup) {
      speakCleanup();
      remoteSpeakingCleanupsRef.current.delete(peerUid);
    }
    const pc = peerConnectionsRef.current.get(peerUid);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.oniceconnectionstatechange = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {}
      peerConnectionsRef.current.delete(peerUid);
    }
    remoteStreamsRef.current.delete(peerUid);
    pendingCandidatesRef.current.delete(peerUid);
    initiatedOffersRef.current.delete(peerUid);
    syncRemotePeersState();
  }, [syncRemotePeersState]);

  const releaseAllResources = useCallback(() => {
    if (isCleaningUpRef.current) return;
    isCleaningUpRef.current = true;
    callAttemptTokenRef.current += 1;
    hasSeenRemoteCallDocRef.current = false;
    try {
      stopRingtone();
      cancelAllDisconnectHandlers();
      if (ringTimeoutRef.current !== null) {
        window.clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
      }
      if (statsIntervalRef.current !== null) {
        window.clearInterval(statsIntervalRef.current);
        statsIntervalRef.current = null;
      }
      if (durationIntervalRef.current !== null) {
        window.clearInterval(durationIntervalRef.current);
        durationIntervalRef.current = null;
      }
      if (activeCallDocUnsubRef.current) {
        activeCallDocUnsubRef.current();
        activeCallDocUnsubRef.current = null;
      }
      if (activeSignalsUnsubRef.current) {
        activeSignalsUnsubRef.current();
        activeSignalsUnsubRef.current = null;
      }
      if (localSpeakingCleanupRef.current) {
        localSpeakingCleanupRef.current();
        localSpeakingCleanupRef.current = null;
      }
      iceRestartTimersRef.current.forEach((t) => window.clearTimeout(t));
      iceRestartTimersRef.current.clear();
      remoteSpeakingCleanupsRef.current.forEach((fn) => fn());
      remoteSpeakingCleanupsRef.current.clear();
      peerConnectionsRef.current.forEach((pc) => {
        try {
          pc.onicecandidate = null;
          pc.ontrack = null;
          pc.oniceconnectionstatechange = null;
          pc.onconnectionstatechange = null;
          pc.close();
        } catch {}
      });
      peerConnectionsRef.current.clear();
      remoteStreamsRef.current.clear();
      pendingCandidatesRef.current.clear();
      processedSignalIdsRef.current.clear();
      initiatedOffersRef.current.clear();
      prevBytesRef.current = { ts: 0, bytes: 0 };

      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
        screenStreamRef.current = null;
      }
      if (cameraTrackBackupRef.current) {
        try { cameraTrackBackupRef.current.stop(); } catch {}
        cameraTrackBackupRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
        localStreamRef.current = null;
      }

      setLocalStream(null);
      setRemotePeers([]);
      setIsScreenSharing(false);
      setIsLocalSpeaking(false);
      setIsPreparingMedia(false);
      setIsMinimized(false);
      setQuality(getDefaultQuality());
      connectedAtRef.current = 0;
    } finally {
      isCleaningUpRef.current = false;
    }
  }, [cancelAllDisconnectHandlers, stopRingtone]);

  const showEndedBriefly = useCallback((label: string) => {
    if (endBannerTimeoutRef.current !== null) {
      window.clearTimeout(endBannerTimeoutRef.current);
      endBannerTimeoutRef.current = null;
    }
    setEndReasonText(label);
    setCallPhase('ended');
    endBannerTimeoutRef.current = window.setTimeout(() => {
      setCallPhase('idle');
      setActiveCall(null);
      setEndReasonText('');
      setCallDurationMs(0);
      endBannerTimeoutRef.current = null;
    }, 1800);
  }, []);

  const resetCallOverlayImmediately = useCallback(() => {
    if (endBannerTimeoutRef.current !== null) {
      window.clearTimeout(endBannerTimeoutRef.current);
      endBannerTimeoutRef.current = null;
    }
    setCallPhase('idle');
    setActiveCall(null);
    activeCallRef.current = null;
    setEndReasonText('');
    setCallDurationMs(0);
  }, []);

  const sendSignal = useCallback(
    async (
      callId: string,
      type: 'offer' | 'answer' | 'candidate',
      targetUid: string,
      payload: { sdp?: string; candidate?: string; sdpMid?: string | null; sdpMLineIndex?: number | null }
    ) => {
      if (!currentFbUid || !loginUser?.id || !targetUid) return;
      const prefix = type === 'offer' ? 'off' : type === 'answer' ? 'ans' : 'ice';
      const sigId = generateSignalId(prefix);
      const docData: WebRtcSignalRecord = {
        id: sigId,
        type,
        senderUid: currentFbUid,
        senderId: loginUser.id,
        targetUid,
        createdAt: Date.now(),
      };
      if (type === 'candidate') {
        if (!isValidIceCandidatePayload(payload.candidate)) return;
        docData.candidate = payload.candidate;
        docData.sdpMid = payload.sdpMid ?? null;
        docData.sdpMLineIndex =
          typeof payload.sdpMLineIndex === 'number' && payload.sdpMLineIndex >= 0 && payload.sdpMLineIndex <= 16
            ? Math.floor(payload.sdpMLineIndex)
            : null;
      } else {
        if (!isValidSdpPayload(payload.sdp)) return;
        docData.sdp = payload.sdp;
      }

      if (!rtdb) return;
      try {
        await withSignalingTimeout(
          rtdbOps.set(`webrtc/signals/${callId}/${targetUid}/${sigId}`, docData),
          getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
          'RTDB signal send'
        );
      } catch (err) {
        console.warn('WebRTC RTDB signal send warning:', err);
      }
    },
    [currentFbUid, loginUser?.id]
  );

  const updateMyPeerPresence = useCallback(
    async (partial: Partial<CallPeerPresence>) => {
      const call = activeCallRef.current;
      if (!call || !rtdb || !loginUser?.id || !currentFbUid) return;
      if (isCallTerminalStatus(call.status)) return;
      const prevMine = call.activePeers?.[loginUser.id];
      const nextMine: CallPeerPresence = {
        uid: currentFbUid,
        userId: loginUser.id,
        joinedAt: prevMine?.joinedAt || Date.now(),
        audioEnabled: partial.audioEnabled ?? isMicEnabledRef.current,
        videoEnabled: partial.videoEnabled ?? isCameraEnabledRef.current,
        screenSharing: partial.screenSharing ?? isScreenSharingRef.current,
      };
      try {
        await withSignalingTimeout(
          rtdbOps.update(`webrtc/calls/${call.id}`, {
            [`activePeers/${loginUser.id}`]: nextMine,
            updatedAt: Date.now(),
          }),
          getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
          'RTDB presence update'
        );
      } catch {}
    },
    [currentFbUid, loginUser?.id]
  );

  const acquireLocalMedia = useCallback(
    async (mode: CallMode, targetFacing: 'user' | 'environment' = 'user'): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        showToast(translate('call.errUnsupported'));
        return null;
      }
      const isLowData = lowDataModeRef.current;
      const applyTrackHints = (targetStream: MediaStream) => {
        targetStream.getAudioTracks().forEach((track) => {
          try {
            if ('contentHint' in track) track.contentHint = 'speech';
          } catch {}
        });
        targetStream.getVideoTracks().forEach((track) => {
          try {
            if ('contentHint' in track) track.contentHint = 'motion';
          } catch {}
        });
      };
      try {
        const stream = await navigator.mediaDevices.getUserMedia(
          buildMediaConstraints(mode, targetFacing, false, isLowData)
        );
        applyTrackHints(stream);
        setLocalStream(stream);
        localStreamRef.current = stream;
        const hasVideo = stream.getVideoTracks().length > 0;
        setIsMicEnabled(stream.getAudioTracks().some((t) => t.enabled));
        setIsCameraEnabled(hasVideo);
        isCameraEnabledRef.current = hasVideo;
        if (localSpeakingCleanupRef.current) localSpeakingCleanupRef.current();
        localSpeakingCleanupRef.current = attachSpeakingMonitor(stream, (speaking) => {
          setIsLocalSpeaking(speaking && isMicEnabledRef.current);
        });
        return stream;
      } catch (err: any) {
        if (mode === 'video') {
          try {
            const audioStream = await navigator.mediaDevices.getUserMedia(
              buildMediaConstraints('audio', targetFacing, true, isLowData)
            );
            applyTrackHints(audioStream);
            setLocalStream(audioStream);
            localStreamRef.current = audioStream;
            setIsMicEnabled(true);
            setIsCameraEnabled(false);
            isCameraEnabledRef.current = false;
            if (localSpeakingCleanupRef.current) localSpeakingCleanupRef.current();
            localSpeakingCleanupRef.current = attachSpeakingMonitor(audioStream, (speaking) => {
              setIsLocalSpeaking(speaking && isMicEnabledRef.current);
            });
            showToast(translate('call.errCameraFallback'));
            return audioStream;
          } catch {}
        }
        const msg =
          err?.name === 'NotAllowedError'
            ? translate('call.errDenied')
            : err?.name === 'NotFoundError'
              ? translate('call.errNotFound')
              : translate('call.errMediaFailed');
        showToast(msg);
        return null;
      }
    },
    [showToast]
  );

  const tuneSenderQuality = useCallback(async (pc: RTCPeerConnection) => {
    const isLowData = lowDataModeRef.current;
    const screenActive = isScreenSharingRef.current;
    try {
      const senders = pc.getSenders();
      for (const sender of senders) {
        if (!sender.track) continue;
        const kind = sender.track.kind === 'video' ? 'video' : sender.track.kind === 'audio' ? 'audio' : null;
        if (!kind) continue;
        const tuning = getSenderEncodingTuning(kind, isLowData, kind === 'video' && screenActive);
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        const enc = params.encodings[0] as any;
        enc.maxBitrate = tuning.maxBitrate;
        if (kind === 'video') {
          if (tuning.maxFramerate !== undefined) enc.maxFramerate = tuning.maxFramerate;
          if (tuning.scaleResolutionDownBy !== undefined) {
            enc.scaleResolutionDownBy = tuning.scaleResolutionDownBy;
          }
          if (tuning.degradationPreference) {
            (params as any).degradationPreference = tuning.degradationPreference;
          }
        }
        enc.priority = tuning.priority;
        enc.networkPriority = tuning.priority;

        try {
          await sender.setParameters(params);
        } catch {
          try {
            const fallbackParams = sender.getParameters();
            if (!fallbackParams.encodings || fallbackParams.encodings.length === 0) {
              fallbackParams.encodings = [{}];
            }
            fallbackParams.encodings[0].maxBitrate = tuning.maxBitrate;
            if (kind === 'video') {
              if (tuning.maxFramerate !== undefined) {
                fallbackParams.encodings[0].maxFramerate = tuning.maxFramerate;
              }
              if (tuning.scaleResolutionDownBy !== undefined) {
                fallbackParams.encodings[0].scaleResolutionDownBy = tuning.scaleResolutionDownBy;
              }
            }
            await sender.setParameters(fallbackParams).catch(() => {});
          } catch {}
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const isLowData = Boolean(lowDataMode);
    lowDataModeRef.current = isLowData;
    const stream = localStreamRef.current;
    if (stream) {
      const audioConstraints = buildAudioTrackConstraints(isLowData);
      stream.getAudioTracks().forEach((track) => {
        void track.applyConstraints(audioConstraints).catch(() => {});
      });
      if (isScreenSharingRef.current) {
        const screenConstraints = buildScreenShareConstraints(isLowData).video;
        if (screenConstraints && typeof screenConstraints === 'object') {
          stream.getVideoTracks().forEach((track) => {
            void track.applyConstraints(screenConstraints).catch(() => {});
          });
        }
      } else {
        const videoConstraints = buildVideoTrackConstraints(facingModeRef.current, isLowData, false);
        stream.getVideoTracks().forEach((track) => {
          void track.applyConstraints(videoConstraints).catch(() => {});
        });
      }
    }
    peerConnectionsRef.current.forEach((pc) => {
      void tuneSenderQuality(pc);
    });
  }, [lowDataMode, tuneSenderQuality]);

  const startDurationAndStatsLoops = useCallback(() => {
    if (!connectedAtRef.current) {
      connectedAtRef.current = Date.now();
    }
    if (durationIntervalRef.current === null) {
      durationIntervalRef.current = window.setInterval(() => {
        if (connectedAtRef.current > 0) {
          setCallDurationMs(Date.now() - connectedAtRef.current);
        }
      }, 1000);
    }
    if (statsIntervalRef.current === null) {
      const pollMs = getCallEncodingBudget(lowDataModeRef.current).statsIntervalMs;
      statsIntervalRef.current = window.setInterval(async () => {
        const firstPc = Array.from(peerConnectionsRef.current.values())[0];
        if (!firstPc) return;
        try {
          const stats = await firstPc.getStats();
          let rttMs: number | null = null;
          let packetsLost = 0;
          let packetsReceived = 0;
          let totalBytesReceived = 0;

          stats.forEach((report: any) => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated) {
              if (typeof report.currentRoundTripTime === 'number') {
                rttMs = report.currentRoundTripTime * 1000;
              }
            }
            if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.kind === 'video')) {
              if (typeof report.packetsLost === 'number') packetsLost += Math.max(0, report.packetsLost);
              if (typeof report.packetsReceived === 'number') packetsReceived += Math.max(0, report.packetsReceived);
              if (typeof report.bytesReceived === 'number') totalBytesReceived += Math.max(0, report.bytesReceived);
            }
          });

          const totalPackets = packetsReceived + packetsLost;
          const packetLossPct = totalPackets > 0 ? (packetsLost / totalPackets) * 100 : 0;

          const now = Date.now();
          let kbps: number | null = null;
          if (prevBytesRef.current.ts > 0 && now > prevBytesRef.current.ts) {
            const deltaBytes = Math.max(0, totalBytesReceived - prevBytesRef.current.bytes);
            const deltaSec = (now - prevBytesRef.current.ts) / 1000;
            kbps = (deltaBytes * 8) / 1000 / deltaSec;
          }
          prevBytesRef.current = { ts: now, bytes: totalBytesReceived };

          setQuality(classifyCallQuality({ rttMs, packetLossPct, kbps }));
        } catch {}
      }, pollMs);
    }
  }, []);

  const ensurePeerConnection = useCallback(
    (callId: string, remoteUid: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection(buildRtcConfig(undefined, lowDataModeRef.current));
      peerConnectionsRef.current.set(remoteUid, pc);

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        void sendSignal(callId, 'candidate', remoteUid, {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      };

      pc.ontrack = (event) => {
        const remoteStream =
          event.streams && event.streams[0]
            ? event.streams[0]
            : (() => {
                const current = remoteStreamsRef.current.get(remoteUid) || new MediaStream();
                if (!current.getTracks().some((t) => t.id === event.track.id)) {
                  current.addTrack(event.track);
                }
                return current;
              })();
        remoteStreamsRef.current.set(remoteUid, remoteStream);

        if (!remoteSpeakingCleanupsRef.current.has(remoteUid)) {
          const cleanup = attachSpeakingMonitor(remoteStream, (speaking) => {
            setRemotePeers((prev) =>
              prev.map((p) => (p.uid === remoteUid ? { ...p, isSpeaking: speaking } : p))
            );
          });
          remoteSpeakingCleanupsRef.current.set(remoteUid, cleanup);
        }
        syncRemotePeersState();
      };

      const handleStateChange = () => {
        const iceState = pc.iceConnectionState;
        const connState = pc.connectionState;
        if (iceState === 'connected' || iceState === 'completed' || connState === 'connected') {
          const existingTimer = iceRestartTimersRef.current.get(remoteUid);
          if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
            iceRestartTimersRef.current.delete(remoteUid);
          }
          stopRingtone();
          if (ringTimeoutRef.current !== null) {
            window.clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallPhase('connected');
          startDurationAndStatsLoops();
          void tuneSenderQuality(pc);
        } else if (iceState === 'disconnected' || iceState === 'failed') {
          if (!iceRestartTimersRef.current.has(remoteUid)) {
            const delay = iceState === 'failed' ? 500 : 4000;
            const timer = window.setTimeout(async () => {
              iceRestartTimersRef.current.delete(remoteUid);
              const active = activeCallRef.current;
              if (!active || active.id !== callId) return;
              const livePc = peerConnectionsRef.current.get(remoteUid);
              if (!livePc) return;
              if (
                livePc.iceConnectionState !== 'disconnected' &&
                livePc.iceConnectionState !== 'failed'
              ) {
                return;
              }
              if (shouldCreateOfferDeterministically(currentFbUid, remoteUid) || active.callerUid === currentFbUid) {
                try {
                  const restartOffer = await livePc.createOffer({ iceRestart: true });
                  const tunedSdp = preferHighQualityOpusInSdp(restartOffer.sdp || '', lowDataModeRef.current);
                  await livePc.setLocalDescription({ type: 'offer', sdp: tunedSdp });
                  await sendSignal(callId, 'offer', remoteUid, { sdp: tunedSdp });
                } catch {}
              }
            }, delay);
            iceRestartTimersRef.current.set(remoteUid, timer);
          }
        }
      };

      pc.oniceconnectionstatechange = handleStateChange;
      pc.onconnectionstatechange = handleStateChange;

      return pc;
    },
    [currentFbUid, sendSignal, startDurationAndStatsLoops, stopRingtone, syncRemotePeersState, tuneSenderQuality]
  );

  const createAndSendOffer = useCallback(
    async (callId: string, remoteUid: string) => {
      try {
        const pc = ensurePeerConnection(callId, remoteUid);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        const tunedSdp = preferHighQualityOpusInSdp(offer.sdp || '', lowDataModeRef.current);
        await pc.setLocalDescription({ type: 'offer', sdp: tunedSdp });
        await sendSignal(callId, 'offer', remoteUid, { sdp: tunedSdp });
      } catch (err) {
        console.warn('WebRTC createOffer failed:', err);
      }
    },
    [ensurePeerConnection, sendSignal]
  );

  const flushPendingCandidates = useCallback(async (remoteUid: string, pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current.get(remoteUid);
    if (!queue || queue.length === 0) return;
    pendingCandidatesRef.current.delete(remoteUid);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  }, []);

  const handleIncomingSignal = useCallback(
    async (callId: string, sig: WebRtcSignalRecord) => {
      if (!sig || !sig.id || processedSignalIdsRef.current.has(sig.id)) return;
      if (sig.senderUid === currentFbUid) return;
      if (sig.targetUid !== currentFbUid) return;
      processedSignalIdsRef.current.add(sig.id);

      const pc = ensurePeerConnection(callId, sig.senderUid);
      try {
        if (sig.type === 'offer' && sig.sdp) {
          if (pc.signalingState === 'have-local-offer') {
            if (!shouldCreateOfferDeterministically(currentFbUid, sig.senderUid)) {
              await pc.setLocalDescription({ type: 'rollback' });
            } else {
              return;
            }
          }
          await pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
          await flushPendingCandidates(sig.senderUid, pc);
          const answer = await pc.createAnswer();
          const tunedSdp = preferHighQualityOpusInSdp(answer.sdp || '', lowDataModeRef.current);
          await pc.setLocalDescription({ type: 'answer', sdp: tunedSdp });
          await sendSignal(callId, 'answer', sig.senderUid, { sdp: tunedSdp });
          void tuneSenderQuality(pc);
        } else if (sig.type === 'answer' && sig.sdp) {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
            await flushPendingCandidates(sig.senderUid, pc);
            void tuneSenderQuality(pc);
          }
        } else if (sig.type === 'candidate' && sig.candidate) {
          const candInit: RTCIceCandidateInit = {
            candidate: sig.candidate,
            sdpMid: sig.sdpMid ?? undefined,
            sdpMLineIndex: sig.sdpMLineIndex ?? undefined,
          };
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(candInit));
          } else {
            const list = pendingCandidatesRef.current.get(sig.senderUid) || [];
            list.push(candInit);
            pendingCandidatesRef.current.set(sig.senderUid, list);
          }
        }
      } catch (err) {
        console.warn('WebRTC RTDB signal handle warning:', err);
      } finally {
        if (rtdb) {
          void rtdbOps.remove(`webrtc/signals/${callId}/${currentFbUid}/${sig.id}`).catch(() => {});
        }
      }
    },
    [currentFbUid, ensurePeerConnection, flushPendingCandidates, sendSignal, tuneSenderQuality]
  );

  const processCallSnapshotData = useCallback(
    (callId: string, data: WebRtcCallRecord) => {
      hasSeenRemoteCallDocRef.current = true;
      setActiveCall(data);
      activeCallRef.current = data;

      if (isCallTerminalStatus(data.status)) {
        const reasonMap: Record<string, string> = {
          rejected: translate('call.reasonRejected'),
          missed: translate('call.reasonMissed'),
          busy: translate('call.reasonBusy'),
          ended: translate('call.reasonEnded'),
        };
        releaseAllResources();
        void purgeRtdbCallCompletely(data);
        showEndedBriefly(reasonMap[data.status] || translate('call.reasonEnded'));
        return;
      }

      syncRemotePeersState(data);

      if (data.scope === 'dm') {
        if (data.status === 'accepted') {
          const peerId = data.callerId === loginUser?.id ? data.calleeId : data.callerId;
          if (peerId && !data.activePeers?.[peerId]) {
            releaseAllResources();
            void purgeRtdbCallCompletely(data);
            showEndedBriefly(translate('call.reasonDisconnected'));
            return;
          }
          if (data.callerUid === currentFbUid) {
            stopRingtone();
            if (ringTimeoutRef.current !== null) {
              window.clearTimeout(ringTimeoutRef.current);
              ringTimeoutRef.current = null;
            }
            setCallPhase((prev) => (prev === 'connected' ? prev : 'connecting'));
            const targetUid = data.activePeers?.[data.calleeId]?.uid || data.calleeUid;
            if (targetUid && !initiatedOffersRef.current.has(targetUid)) {
              initiatedOffersRef.current.add(targetUid);
              void createAndSendOffer(callId, targetUid);
            }
          }
        }
      } else if (data.scope === 'private') {
        const allActiveEntries = Object.values(data.activePeers || {}).filter((p) => p && p.uid);
        if (allActiveEntries.length >= 2) {
          cancelDisconnectPath(`webrtc/room_calls/${data.roomId}`);
          cancelDisconnectPath(`webrtc/calls/${data.id}`);
          cancelDisconnectPath(`webrtc/signals/${data.id}`);
        } else if (allActiveEntries.length === 1 && allActiveEntries[0].uid === currentFbUid) {
          registerDisconnectRemove(`webrtc/room_calls/${data.roomId}`);
          registerDisconnectRemove(`webrtc/calls/${data.id}`);
          registerDisconnectRemove(`webrtc/signals/${data.id}`);
        }

        const activePeerEntries = allActiveEntries.filter((p) => p.uid !== currentFbUid);
        const activeUidSet = new Set(activePeerEntries.map((p) => p.uid));
        peerConnectionsRef.current.forEach((_pc, uid) => {
          if (!activeUidSet.has(uid)) {
            closeSinglePeer(uid);
          }
        });
        for (const peer of activePeerEntries) {
          if (!initiatedOffersRef.current.has(peer.uid) && shouldCreateOfferDeterministically(currentFbUid, peer.uid)) {
            initiatedOffersRef.current.add(peer.uid);
            void createAndSendOffer(callId, peer.uid);
          }
        }
        if (activePeerEntries.length === 0) {
          setCallPhase((prev) => (prev === 'idle' || prev === 'ended' ? prev : 'connecting'));
        }
      }
    },
    [
      cancelDisconnectPath,
      closeSinglePeer,
      createAndSendOffer,
      currentFbUid,
      loginUser?.id,
      purgeRtdbCallCompletely,
      registerDisconnectRemove,
      releaseAllResources,
      showEndedBriefly,
      stopRingtone,
      syncRemotePeersState,
    ]
  );

  const attachCallListeners = useCallback(
    (callId: string) => {
      if (activeCallDocUnsubRef.current) activeCallDocUnsubRef.current();
      if (activeSignalsUnsubRef.current) activeSignalsUnsubRef.current();
      if (!rtdb) return;

      hasSeenRemoteCallDocRef.current = false;

      activeCallDocUnsubRef.current = rtdbOps.onValue(
        `webrtc/calls/${callId}`,
        (snap: any) => {
          if (!snap.exists()) {
            if (!hasSeenRemoteCallDocRef.current) return;
            const prev = activeCallRef.current;
            releaseAllResources();
            if (prev?.scope === 'dm') {
              void purgeRtdbInboxForUids(prev.id, prev.participantUids || []);
            }
            showEndedBriefly(translate('call.reasonEnded'));
            return;
          }
          const data = normalizeCallRecord(callId, snap.val());
          if (!data) return;
          processCallSnapshotData(callId, data);
        },
        (err: any) => {
          console.warn('WebRTC RTDB call listener warning:', err);
        }
      );

      activeSignalsUnsubRef.current = rtdbOps.onChildAdded(
        `webrtc/signals/${callId}/${currentFbUid}`,
        (snap: any) => {
          const val = snap.val();
          if (!val || typeof val !== 'object') return;
          const sig = { id: snap.key || val.id, ...val } as WebRtcSignalRecord;
          void handleIncomingSignal(callId, sig);
        },
        (err: any) => {
          console.warn('WebRTC RTDB signal listener warning:', err);
        }
      );
    },
    [
      currentFbUid,
      handleIncomingSignal,
      processCallSnapshotData,
      purgeRtdbInboxForUids,
      releaseAllResources,
      showEndedBriefly,
    ]
  );

  const endCurrentCall = useCallback(
    async (reason: 'ended' | 'missed' = 'ended') => {
      const call = activeCallRef.current;
      const wasStillPreparing = !hasSeenRemoteCallDocRef.current && call?.callerUid === currentFbUid;

      releaseAllResources();
      if (!call) {
        resetCallOverlayImmediately();
        return;
      }

      if (wasStillPreparing) {
        void purgeRtdbCallCompletely(call);
        resetCallOverlayImmediately();
        return;
      }

      const now = Date.now();
      if (rtdb) {
        try {
          if (call.scope === 'dm') {
            await purgeRtdbInboxForUids(call.id, call.participantUids || []);
            await withSignalingTimeout(
              rtdbOps.update(`webrtc/calls/${call.id}`, {
                status: reason,
                endedAt: now,
                endedBy: loginUser?.id || '',
                updatedAt: now,
              }),
              getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
              'RTDB end call'
            ).catch(() => {});
            window.setTimeout(() => {
              void purgeRtdbCallCompletely(call);
            }, PURGE_DELAY_MS);
          } else {
            const nextPeers = { ...(call.activePeers || {}) };
            if (loginUser?.id) delete nextPeers[loginUser.id];
            const remaining = Object.keys(nextPeers).length;
            if (remaining === 0) {
              await purgeRtdbCallCompletely(call);
            } else {
              await rtdbOps.remove(`webrtc/calls/${call.id}/activePeers/${loginUser?.id || ''}`).catch(() => {});
              await rtdbOps.remove(`webrtc/signals/${call.id}/${currentFbUid}`).catch(() => {});
              await rtdbOps.update(`webrtc/room_calls/${call.roomId}`, {
                peerCount: remaining,
                updatedAt: now,
              }).catch(() => {});
              await rtdbOps.update(`webrtc/calls/${call.id}`, {
                updatedAt: now,
              }).catch(() => {});
            }
          }
        } catch {}
      }

      showEndedBriefly(reason === 'missed' ? translate('call.reasonMissed') : translate('call.reasonUserEnded'));
    },
    [
      currentFbUid,
      loginUser?.id,
      purgeRtdbCallCompletely,
      purgeRtdbInboxForUids,
      releaseAllResources,
      resetCallOverlayImmediately,
      showEndedBriefly,
    ]
  );

  const startDmCall = useCallback(
    async (roomId: string, mode: CallMode) => {
      if (!enabled || !loginUser?.id || !currentFbUid || !hasActiveFirebaseOwnership) {
        showToast(translate('call.errLoginRequired'));
        return;
      }
      if (!rtdb) {
        showToast(translate('call.errSignalingUnavailable'));
        return;
      }
      if (callPhaseRef.current !== 'idle') {
        showToast(translate('call.errAlreadyInCall'));
        return;
      }
      const peerId = resolveDmPeerId(roomId, loginUser.id);
      if (!peerId) {
        showToast(translate('call.errPeerUnknown'));
        return;
      }
      if (isUserBlocked(blockedUsers, peerId, loginUser.id)) {
        showToast(translate('call.errBlocked'));
        return;
      }

      const attemptToken = ++callAttemptTokenRef.current;
      const now = Date.now();
      const callId = generateCallId();
      const initialCall: WebRtcCallRecord = {
        id: callId,
        roomId,
        mode,
        scope: 'dm',
        callerId: loginUser.id,
        callerUid: currentFbUid,
        calleeId: peerId,
        calleeUid: '',
        participantUids: [currentFbUid],
        status: 'ringing',
        activePeers: {
          [loginUser.id]: {
            uid: currentFbUid,
            userId: loginUser.id,
            joinedAt: now,
            audioEnabled: true,
            videoEnabled: mode === 'video',
            screenSharing: false,
          },
        },
        createdAt: now,
        updatedAt: now,
      };

      // Immediately transition UI to the call screen so the user gets instant feedback
      setEndReasonText('');
      setActiveCall(initialCall);
      activeCallRef.current = initialCall;
      setCallPhase('calling');
      setFacingMode('user');
      setIsMinimized(false);
      setIsMicEnabled(true);
      setIsCameraEnabled(mode === 'video');
      setIsPreparingMedia(true);

      let peerDoc = dbUsers?.[peerId];
      if (!peerDoc) {
        try {
          const snap = await fb.getDoc(getDocRef('users', peerId));
          if (snap.exists()) peerDoc = snap.data();
        } catch {}
      }
      if (callAttemptTokenRef.current !== attemptToken) return;

      const peerUid = extractPreferredPeerUid(peerDoc);
      if (!peerUid) {
        releaseAllResources();
        resetCallOverlayImmediately();
        showToast(translate('call.errPeerNotReady'));
        return;
      }

      const stream = await acquireLocalMedia(mode, 'user');
      if (callAttemptTokenRef.current !== attemptToken) {
        if (stream) {
          stream.getTracks().forEach((t) => {
            try { t.stop(); } catch {}
          });
        }
        return;
      }
      setIsPreparingMedia(false);
      if (!stream) {
        releaseAllResources();
        resetCallOverlayImmediately();
        return;
      }

      const myAllUids = extractAllKnownUserUids(dbUsers?.[loginUser.id]);
      const peerAllUids = extractAllKnownUserUids(peerDoc);
      const participantUids = Array.from(
        new Set([currentFbUid, peerUid, ...myAllUids, ...peerAllUids].filter(Boolean))
      ).slice(0, 12);
      const calleeUids = Array.from(new Set([peerUid, ...peerAllUids].filter((u) => u && u !== currentFbUid)));

      const callCreatedAt = Date.now();
      const actualVideo = stream.getVideoTracks().length > 0;
      const resolvedMode: CallMode = actualVideo ? 'video' : 'audio';
      const activePeers: Record<string, CallPeerPresence> = {
        [loginUser.id]: {
          uid: currentFbUid,
          userId: loginUser.id,
          joinedAt: callCreatedAt,
          audioEnabled: true,
          videoEnabled: actualVideo,
          screenSharing: false,
        },
      };

      const rtdbCallPayload = {
        id: callId,
        roomId,
        mode: resolvedMode,
        scope: 'dm',
        callerId: loginUser.id,
        callerUid: currentFbUid,
        calleeId: peerId,
        calleeUid: peerUid,
        participants: toUidMap(participantUids),
        status: 'ringing',
        activePeers,
        createdAt: callCreatedAt,
        updatedAt: callCreatedAt,
      };

      const newCall: WebRtcCallRecord = {
        id: callId,
        roomId,
        mode: resolvedMode,
        scope: 'dm',
        callerId: loginUser.id,
        callerUid: currentFbUid,
        calleeId: peerId,
        calleeUid: peerUid,
        participantUids,
        status: 'ringing',
        activePeers,
        createdAt: callCreatedAt,
        updatedAt: callCreatedAt,
      };

      let rtdbOk = false;
      let lastErr: any = null;

      try {
        await withSignalingTimeout(
          rtdbOps.set(`webrtc/calls/${callId}`, rtdbCallPayload),
          getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
          'RTDB call create'
        );
        const inboxEntry: RtdbInboxEntry = {
          id: callId,
          roomId,
          callerId: loginUser.id,
          callerUid: currentFbUid,
          mode: resolvedMode,
          createdAt: callCreatedAt,
        };
        await Promise.all(
          calleeUids.map(async (uid) => {
            const path = `webrtc/inbox/${uid}/${callId}`;
            await withSignalingTimeout(rtdbOps.set(path, inboxEntry), getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs, 'RTDB inbox write');
            registerDisconnectRemove(path);
          })
        );
        registerDisconnectRemove(`webrtc/calls/${callId}`);
        registerDisconnectRemove(`webrtc/signals/${callId}`);
        rtdbOk = true;
      } catch (err) {
        lastErr = err;
        console.warn('WebRTC RTDB DM call create error:', err);
        void purgeRtdbCallCompletely(newCall);
      }

      if (callAttemptTokenRef.current !== attemptToken) {
        if (rtdbOk) {
          void purgeRtdbCallCompletely(newCall);
        }
        return;
      }

      if (!rtdbOk) {
        releaseAllResources();
        resetCallOverlayImmediately();
        showToast(
          translate('call.errStartFailed', {
            reason: lastErr?.message || translate('call.errPermissionFallback'),
          })
        );
        return;
      }

      setActiveCall(newCall);
      activeCallRef.current = newCall;
      ringtoneRef.current.start('outgoing');
      attachCallListeners(callId);

      ringTimeoutRef.current = window.setTimeout(() => {
        if (callPhaseRef.current === 'calling') {
          void endCurrentCall('missed');
        }
      }, CALL_RING_TIMEOUT_MS);
    },
    [
      acquireLocalMedia,
      attachCallListeners,
      blockedUsers,
      currentFbUid,
      dbUsers,
      enabled,
      endCurrentCall,
      hasActiveFirebaseOwnership,
      loginUser?.id,
      purgeRtdbCallCompletely,
      registerDisconnectRemove,
      releaseAllResources,
      resetCallOverlayImmediately,
      resolveDmPeerId,
      showToast,
    ]
  );

  const startOrJoinPrivateRoomCall = useCallback(
    async (roomId: string, mode: CallMode) => {
      if (!enabled || !loginUser?.id || !currentFbUid || !hasActiveFirebaseOwnership) {
        showToast(translate('call.errLoginRequired'));
        return;
      }
      if (!rtdb) {
        showToast(translate('call.errSignalingUnavailable'));
        return;
      }
      if (callPhaseRef.current !== 'idle') {
        showToast(translate('call.errAlreadyInCall'));
        return;
      }

      const existingCall = roomActiveCalls[roomId];
      if (existingCall && existingCall.status === 'active') {
        const peerCount = Object.keys(existingCall.activePeers || {}).length;
        if (peerCount >= CALL_MAX_PRIVATE_PEERS) {
          showToast(translate('call.errMaxPeers', { max: CALL_MAX_PRIVATE_PEERS }));
          return;
        }

        const attemptToken = ++callAttemptTokenRef.current;
        const now = Date.now();
        const myOptimisticPresence: CallPeerPresence = {
          uid: currentFbUid,
          userId: loginUser.id,
          joinedAt: now,
          audioEnabled: true,
          videoEnabled: mode === 'video',
          screenSharing: false,
        };
        const optimisticJoined = {
          ...existingCall,
          activePeers: {
            ...(existingCall.activePeers || {}),
            [loginUser.id]: myOptimisticPresence,
          },
        };

        setEndReasonText('');
        setActiveCall(optimisticJoined);
        activeCallRef.current = optimisticJoined;
        setCallPhase('connecting');
        setFacingMode('user');
        setIsMinimized(false);
        setIsMicEnabled(true);
        setIsCameraEnabled(mode === 'video');
        setIsPreparingMedia(true);

        const stream = await acquireLocalMedia(mode, 'user');
        if (callAttemptTokenRef.current !== attemptToken) {
          if (stream) {
            stream.getTracks().forEach((t) => {
              try { t.stop(); } catch {}
            });
          }
          return;
        }
        setIsPreparingMedia(false);
        if (!stream) {
          releaseAllResources();
          resetCallOverlayImmediately();
          return;
        }

        const actualVideo = stream.getVideoTracks().length > 0;
        const joinedAt = Date.now();
        const myPresence: CallPeerPresence = {
          uid: currentFbUid,
          userId: loginUser.id,
          joinedAt,
          audioEnabled: true,
          videoEnabled: actualVideo,
          screenSharing: false,
        };
        const nextPeers: Record<string, CallPeerPresence> = {
          ...(existingCall.activePeers || {}),
          [loginUser.id]: myPresence,
        };
        try {
          await withSignalingTimeout(
            rtdbOps.update(`webrtc/calls/${existingCall.id}`, {
              [`activePeers/${loginUser.id}`]: myPresence,
              updatedAt: joinedAt,
            }),
            getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
            'RTDB room join'
          );
          await withSignalingTimeout(
            rtdbOps.update(`webrtc/room_calls/${roomId}`, {
              peerCount: Object.keys(nextPeers).length,
              updatedAt: joinedAt,
            }),
            getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
            'RTDB room pointer update'
          );
          registerDisconnectRemove(`webrtc/calls/${existingCall.id}/activePeers/${loginUser.id}`);
          registerDisconnectRemove(`webrtc/signals/${existingCall.id}/${currentFbUid}`);

          if (callAttemptTokenRef.current !== attemptToken) return;
          const joinedRecord = { ...existingCall, activePeers: nextPeers, updatedAt: joinedAt };
          setActiveCall(joinedRecord);
          activeCallRef.current = joinedRecord;
          attachCallListeners(existingCall.id);
        } catch (err: any) {
          releaseAllResources();
          resetCallOverlayImmediately();
          showToast(
            translate('call.errJoinFailed', {
              reason: err?.message || translate('call.errPermissionFallback'),
            })
          );
        }
        return;
      }

      const attemptToken = ++callAttemptTokenRef.current;
      const initialNow = Date.now();
      const callId = generateCallId();
      const initialPresence: CallPeerPresence = {
        uid: currentFbUid,
        userId: loginUser.id,
        joinedAt: initialNow,
        audioEnabled: true,
        videoEnabled: mode === 'video',
        screenSharing: false,
      };
      const initialCall: WebRtcCallRecord = {
        id: callId,
        roomId,
        mode,
        scope: 'private',
        callerId: loginUser.id,
        callerUid: currentFbUid,
        calleeId: '',
        calleeUid: '',
        participantUids: [currentFbUid],
        status: 'active',
        activePeers: { [loginUser.id]: initialPresence },
        createdAt: initialNow,
        updatedAt: initialNow,
      };

      // Immediately open the call screen
      setEndReasonText('');
      setActiveCall(initialCall);
      activeCallRef.current = initialCall;
      setCallPhase('connecting');
      setFacingMode('user');
      setIsMinimized(false);
      setIsMicEnabled(true);
      setIsCameraEnabled(mode === 'video');
      setIsPreparingMedia(true);

      let roomMemberUids: string[] = [currentFbUid];
      try {
        const rSnap = await fb.getDoc(getDocRef('rooms', roomId));
        if (rSnap.exists()) {
          const rData = rSnap.data();
          if (Array.isArray(rData?.memberUids)) {
            roomMemberUids = Array.from(
              new Set([currentFbUid, ...rData.memberUids.filter((u: unknown) => typeof u === 'string' && u.trim())])
            ).slice(0, 200);
          }
        }
      } catch {}
      if (callAttemptTokenRef.current !== attemptToken) return;

      const stream = await acquireLocalMedia(mode, 'user');
      if (callAttemptTokenRef.current !== attemptToken) {
        if (stream) {
          stream.getTracks().forEach((t) => {
            try { t.stop(); } catch {}
          });
        }
        return;
      }
      setIsPreparingMedia(false);
      if (!stream) {
        releaseAllResources();
        resetCallOverlayImmediately();
        return;
      }

      const now = Date.now();
      const actualVideo = stream.getVideoTracks().length > 0;
      const resolvedMode: CallMode = actualVideo ? 'video' : 'audio';
      const uidMap = toUidMap(roomMemberUids);
      const myPresence: CallPeerPresence = {
        uid: currentFbUid,
        userId: loginUser.id,
        joinedAt: now,
        audioEnabled: true,
        videoEnabled: actualVideo,
        screenSharing: false,
      };
      const newCall: WebRtcCallRecord = {
        id: callId,
        roomId,
        mode: resolvedMode,
        scope: 'private',
        callerId: loginUser.id,
        callerUid: currentFbUid,
        calleeId: '',
        calleeUid: '',
        participantUids: roomMemberUids,
        status: 'active',
        activePeers: { [loginUser.id]: myPresence },
        createdAt: now,
        updatedAt: now,
      };

      let rtdbOk = false;
      let lastErr: any = null;

      try {
        await withSignalingTimeout(
          rtdbOps.set(`webrtc/calls/${callId}`, {
            id: callId,
            roomId,
            mode: resolvedMode,
            scope: 'private',
            callerId: loginUser.id,
            callerUid: currentFbUid,
            calleeId: '',
            calleeUid: '',
            participants: uidMap,
            status: 'active',
            activePeers: { [loginUser.id]: myPresence },
            createdAt: now,
            updatedAt: now,
          }),
          getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
          'RTDB private call create'
        );
        await withSignalingTimeout(
          rtdbOps.set(`webrtc/room_calls/${roomId}`, {
            callId,
            mode: resolvedMode,
            starterUid: currentFbUid,
            allowedUids: uidMap,
            peerCount: 1,
            updatedAt: now,
          }),
          getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
          'RTDB room pointer create'
        );
        registerDisconnectRemove(`webrtc/calls/${callId}/activePeers/${loginUser.id}`);
        registerDisconnectRemove(`webrtc/signals/${callId}/${currentFbUid}`);
        registerDisconnectRemove(`webrtc/room_calls/${roomId}`);
        registerDisconnectRemove(`webrtc/calls/${callId}`);
        registerDisconnectRemove(`webrtc/signals/${callId}`);
        rtdbOk = true;
      } catch (err) {
        lastErr = err;
        console.warn('WebRTC RTDB private call create error:', err);
        void purgeRtdbCallCompletely(newCall);
      }

      if (callAttemptTokenRef.current !== attemptToken) {
        if (rtdbOk) {
          void purgeRtdbCallCompletely(newCall);
        }
        return;
      }

      if (!rtdbOk) {
        releaseAllResources();
        resetCallOverlayImmediately();
        showToast(
          translate('call.errPrivateStartFailed', {
            reason: lastErr?.message || translate('call.errPermissionFallback'),
          })
        );
        return;
      }

      setActiveCall(newCall);
      activeCallRef.current = newCall;
      attachCallListeners(callId);
    },
    [
      acquireLocalMedia,
      attachCallListeners,
      currentFbUid,
      enabled,
      hasActiveFirebaseOwnership,
      loginUser?.id,
      purgeRtdbCallCompletely,
      registerDisconnectRemove,
      releaseAllResources,
      resetCallOverlayImmediately,
      roomActiveCalls,
      showToast,
    ]
  );

  const acceptIncomingCall = useCallback(
    async (modeOverride?: CallMode) => {
      const target = incomingCall;
      if (!target || !rtdb || !loginUser?.id || !currentFbUid) return;

      const attemptToken = ++callAttemptTokenRef.current;
      const requestedMode = modeOverride ?? target.mode;

      stopRingtone();
      setIncomingCall(null);
      setEndReasonText('');
      setActiveCall(target);
      activeCallRef.current = target;
      setCallPhase('connecting');
      setFacingMode('user');
      setIsMinimized(false);
      setIsMicEnabled(true);
      setIsCameraEnabled(requestedMode === 'video');
      setIsPreparingMedia(true);

      void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${target.id}`).catch(() => {});

      const stream = await acquireLocalMedia(requestedMode, 'user');
      if (callAttemptTokenRef.current !== attemptToken) {
        if (stream) {
          stream.getTracks().forEach((t) => {
            try { t.stop(); } catch {}
          });
        }
        return;
      }
      setIsPreparingMedia(false);

      if (!stream) {
        releaseAllResources();
        resetCallOverlayImmediately();
        try {
          await rtdbOps.update(`webrtc/calls/${target.id}`, {
            status: 'rejected',
            endedAt: Date.now(),
            endedBy: loginUser.id,
            updatedAt: Date.now(),
          });
          window.setTimeout(() => {
            void purgeRtdbCallCompletely(target);
          }, PURGE_DELAY_MS);
        } catch {}
        return;
      }

      const now = Date.now();
      const actualVideo = stream.getVideoTracks().length > 0;
      const myPresence: CallPeerPresence = {
        uid: currentFbUid,
        userId: loginUser.id,
        joinedAt: now,
        audioEnabled: true,
        videoEnabled: actualVideo,
        screenSharing: false,
      };
      const nextPeers = {
        ...(target.activePeers || {}),
        [loginUser.id]: myPresence,
      };

      try {
        await withSignalingTimeout(
          rtdbOps.update(`webrtc/calls/${target.id}`, {
            status: 'accepted',
            [`activePeers/${loginUser.id}`]: myPresence,
            answeredAt: now,
            updatedAt: now,
          }),
          getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
          'RTDB accept call'
        );
        registerDisconnectRemove(`webrtc/calls/${target.id}/activePeers/${loginUser.id}`);
        registerDisconnectRemove(`webrtc/signals/${target.id}/${currentFbUid}`);

        if (callAttemptTokenRef.current !== attemptToken) return;
        const acceptedCall = { ...target, status: 'accepted' as const, activePeers: nextPeers, answeredAt: now };
        setActiveCall(acceptedCall);
        activeCallRef.current = acceptedCall;
        attachCallListeners(target.id);
      } catch (err: any) {
        releaseAllResources();
        resetCallOverlayImmediately();
        showToast(
          translate('call.errAcceptFailed', {
            reason: err?.message || translate('call.errPermissionFallback'),
          })
        );
      }
    },
    [
      acquireLocalMedia,
      attachCallListeners,
      currentFbUid,
      incomingCall,
      loginUser?.id,
      purgeRtdbCallCompletely,
      registerDisconnectRemove,
      releaseAllResources,
      resetCallOverlayImmediately,
      showToast,
      stopRingtone,
    ]
  );

  const rejectIncomingCall = useCallback(async () => {
    const target = incomingCall;
    stopRingtone();
    setIncomingCall(null);
    if (!target || !rtdb) return;
    dismissedCallIdsRef.current.add(target.id);
    try {
      await rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${target.id}`).catch(() => {});
      await rtdbOps.update(`webrtc/calls/${target.id}`, {
        status: 'rejected',
        endedAt: Date.now(),
        endedBy: loginUser?.id || '',
        updatedAt: Date.now(),
      });
      window.setTimeout(() => {
        void purgeRtdbCallCompletely(target);
      }, PURGE_DELAY_MS);
    } catch {}
  }, [currentFbUid, incomingCall, loginUser?.id, purgeRtdbCallCompletely, stopRingtone]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isMicEnabledRef.current;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsMicEnabled(next);
    if (!next) setIsLocalSpeaking(false);
    void updateMyPeerPresence({ audioEnabled: next });
  }, [updateMyPeerPresence]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length > 0 && !isScreenSharingRef.current) {
      const next = !isCameraEnabledRef.current;
      videoTracks.forEach((t) => {
        t.enabled = next;
      });
      setIsCameraEnabled(next);
      void updateMyPeerPresence({ videoEnabled: next });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: buildVideoTrackConstraints(facingModeRef.current, lowDataModeRef.current, false),
        audio: false,
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      try {
        if ('contentHint' in newTrack) newTrack.contentHint = 'motion';
      } catch {}

      const oldTracks = stream.getVideoTracks();
      oldTracks.forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setIsCameraEnabled(true);
      setIsScreenSharing(false);
      isScreenSharingRef.current = false;

      peerConnectionsRef.current.forEach((pc, peerUid) => {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          void videoSender.replaceTrack(newTrack).then(() => tuneSenderQuality(pc));
        } else {
          pc.addTrack(newTrack, stream);
          void tuneSenderQuality(pc);
          const call = activeCallRef.current;
          if (call) {
            void createAndSendOffer(call.id, peerUid);
          }
        }
      });

      void updateMyPeerPresence({ videoEnabled: true, screenSharing: false });
    } catch {
      showToast(translate('call.errCamStart'));
    }
  }, [createAndSendOffer, showToast, tuneSenderQuality, updateMyPeerPresence]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream || isScreenSharingRef.current) return;
    const nextFacing = facingModeRef.current === 'user' ? 'environment' : 'user';
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: buildVideoTrackConstraints(nextFacing, lowDataModeRef.current, true),
        audio: false,
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      try {
        if ('contentHint' in newTrack) newTrack.contentHint = 'motion';
      } catch {}

      stream.getVideoTracks().forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextFacing);
      setIsCameraEnabled(true);

      peerConnectionsRef.current.forEach((pc) => {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          void videoSender.replaceTrack(newTrack).then(() => tuneSenderQuality(pc));
        }
      });
    } catch {
      showToast(translate('call.errCamSwitch'));
    }
  }, [showToast, tuneSenderQuality]);

  const stopScreenShareInternal = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      screenStreamRef.current = null;
    }
    const stream = localStreamRef.current;
    const backup = cameraTrackBackupRef.current;
    cameraTrackBackupRef.current = null;
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);

    if (stream) {
      stream.getVideoTracks().forEach((t) => stream.removeTrack(t));
      if (backup && backup.readyState === 'live') {
        stream.addTrack(backup);
        peerConnectionsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) {
            void sender.replaceTrack(backup).then(() => tuneSenderQuality(pc));
          }
        });
        setIsCameraEnabled(backup.enabled);
      } else {
        setIsCameraEnabled(false);
      }
      setLocalStream(new MediaStream(stream.getTracks()));
    }
    void updateMyPeerPresence({
      screenSharing: false,
      videoEnabled: Boolean(backup && backup.readyState === 'live' && backup.enabled),
    });
  }, [tuneSenderQuality, updateMyPeerPresence]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharingRef.current) {
      await stopScreenShareInternal();
      return;
    }
    if (typeof navigator === 'undefined' || !(navigator.mediaDevices as any)?.getDisplayMedia) {
      showToast(translate('call.errScreenUnsupported'));
      return;
    }
    const stream = localStreamRef.current;
    if (!stream) return;

    try {
      const displayStream: MediaStream = await (navigator.mediaDevices as any).getDisplayMedia(
        buildScreenShareConstraints(lowDataModeRef.current)
      );
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      try {
        if ('contentHint' in screenTrack) screenTrack.contentHint = 'detail';
      } catch {}

      screenStreamRef.current = displayStream;
      const currentCam = stream.getVideoTracks()[0] || null;
      if (currentCam) {
        cameraTrackBackupRef.current = currentCam;
        stream.removeTrack(currentCam);
      }
      stream.addTrack(screenTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      isScreenSharingRef.current = true;
      setIsScreenSharing(true);
      setIsCameraEnabled(true);

      screenTrack.onended = () => {
        void stopScreenShareInternal();
      };

      peerConnectionsRef.current.forEach((pc, peerUid) => {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          void videoSender.replaceTrack(screenTrack).then(() => tuneSenderQuality(pc));
        } else {
          pc.addTrack(screenTrack, stream);
          void tuneSenderQuality(pc);
          const call = activeCallRef.current;
          if (call) void createAndSendOffer(call.id, peerUid);
        }
      });

      void updateMyPeerPresence({ screenSharing: true, videoEnabled: true });
    } catch (err: any) {
      if (err?.name !== 'NotAllowedError') {
        showToast(translate('call.errScreenFailed'));
      }
    }
  }, [createAndSendOffer, showToast, stopScreenShareInternal, tuneSenderQuality, updateMyPeerPresence]);

  const toggleSpeakerMuted = useCallback(() => {
    setIsSpeakerMuted((prev) => !prev);
  }, []);

  const toggleMinimized = useCallback(() => {
    setIsMinimized((prev) => !prev);
  }, []);

  // RTDB incoming DM call listener
  useEffect(() => {
    if (!enabled || !rtdb || !currentFbUid || !loginUser?.id || !hasActiveFirebaseOwnership) {
      stopRingtone();
      setIncomingCall(null);
      return;
    }

    const unsub = rtdbOps.onValue(
      `webrtc/inbox/${currentFbUid}`,
      async (snap: any) => {
        const val = snap.val();
        if (!val || typeof val !== 'object') {
          if (callPhaseRef.current === 'idle') {
            setIncomingCall((prev) => {
              if (prev) {
                stopRingtone();
              }
              return null;
            });
          }
          return;
        }

        const now = Date.now();
        const entries = Object.entries(val) as Array<[string, RtdbInboxEntry]>;
        let latestFresh: RtdbInboxEntry | null = null;

        for (const [callId, entry] of entries) {
          if (!entry || typeof entry !== 'object') {
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${callId}`).catch(() => {});
            continue;
          }
          if (
            !isIncomingCallFresh(
              { status: 'ringing', scope: 'dm', createdAt: entry.createdAt, updatedAt: entry.createdAt },
              now
            ) ||
            dismissedCallIdsRef.current.has(callId)
          ) {
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${callId}`).catch(() => {});
            continue;
          }
          if (entry.callerUid === currentFbUid || entry.callerId === loginUser.id) {
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${callId}`).catch(() => {});
            continue;
          }
          if (isUserBlocked(blockedUsers, entry.callerId, loginUser.id)) {
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${callId}`).catch(() => {});
            continue;
          }

          if (callPhaseRef.current !== 'idle' && activeCallRef.current?.id !== callId) {
            dismissedCallIdsRef.current.add(callId);
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${callId}`).catch(() => {});
            void rtdbOps.update(`webrtc/calls/${callId}`, {
              status: 'busy',
              endedAt: now,
              endedBy: loginUser.id,
              updatedAt: now,
            }).catch(() => {});
            continue;
          }

          if (!latestFresh || entry.createdAt > latestFresh.createdAt) {
            latestFresh = { ...entry, id: callId };
          }
        }

        if (!latestFresh) {
          if (callPhaseRef.current === 'idle') {
            setIncomingCall((prev) => {
              if (prev) stopRingtone();
              return null;
            });
          }
          return;
        }

        try {
          const callSnap = await withSignalingTimeout(
            rtdbOps.get(`webrtc/calls/${latestFresh.id}`),
            getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
            'RTDB incoming call get'
          );
          if (!callSnap.exists()) {
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${latestFresh.id}`).catch(() => {});
            if (callPhaseRef.current === 'idle') {
              stopRingtone();
              setIncomingCall(null);
            }
            return;
          }
          const call = normalizeCallRecord(latestFresh.id, callSnap.val());
          if (!call || !isIncomingCallFresh(call, Date.now())) {
            void rtdbOps.remove(`webrtc/inbox/${currentFbUid}/${latestFresh.id}`).catch(() => {});
            if (call && isCallTerminalStatus(call.status)) {
              void purgeRtdbCallCompletely(call);
            }
            if (callPhaseRef.current === 'idle') {
              stopRingtone();
              setIncomingCall(null);
            }
            return;
          }

          if (callPhaseRef.current === 'idle') {
            setIncomingCall((prev) => {
              if (!prev || prev.id !== call.id) {
                ringtoneRef.current.start('incoming');
              }
              return call;
            });
          }
        } catch (err) {
          console.warn('WebRTC RTDB incoming call fetch warning:', err);
        }
      },
      (err: any) => {
        console.warn('WebRTC RTDB inbox listener warning:', err);
      }
    );

    return () => {
      unsub();
    };
  }, [
    blockedUsers,
    currentFbUid,
    enabled,
    hasActiveFirebaseOwnership,
    loginUser?.id,
    purgeRtdbCallCompletely,
    stopRingtone,
  ]);

  // RTDB private room active call listener
  useEffect(() => {
    if (
      !enabled ||
      !rtdb ||
      !currentFbUid ||
      !hasActiveFirebaseOwnership ||
      !activeRoomId ||
      !activeRoomId.startsWith('pri_') ||
      activeRoomId === 'private_rooms'
    ) {
      setRoomActiveCalls({});
      return;
    }

    const unsub = rtdbOps.onValue(
      `webrtc/room_calls/${activeRoomId}`,
      async (snap: any) => {
        if (!snap.exists()) {
          setRoomActiveCalls({});
          return;
        }
        const ptr = snap.val() as RtdbRoomCallPointer | null;
        const now = Date.now();
        if (!ptr || !ptr.callId || ptr.peerCount <= 0 || now - (ptr.updatedAt || 0) > PRIVATE_CALL_STALE_MS) {
          void rtdbOps.remove(`webrtc/room_calls/${activeRoomId}`).catch(() => {});
          if (ptr?.callId) {
            void rtdbOps.remove(`webrtc/signals/${ptr.callId}`).catch(() => {});
            void rtdbOps.remove(`webrtc/calls/${ptr.callId}`).catch(() => {});
          }
          setRoomActiveCalls({});
          return;
        }

        try {
          const callSnap = await withSignalingTimeout(
            rtdbOps.get(`webrtc/calls/${ptr.callId}`),
            getCallEncodingBudget(lowDataModeRef.current).signalingTimeoutMs,
            'RTDB room call get'
          );
          if (!callSnap.exists()) {
            void rtdbOps.remove(`webrtc/room_calls/${activeRoomId}`).catch(() => {});
            setRoomActiveCalls({});
            return;
          }
          const call = normalizeCallRecord(ptr.callId, callSnap.val());
          if (!call || call.status !== 'active' || Object.keys(call.activePeers || {}).length === 0) {
            void rtdbOps.remove(`webrtc/room_calls/${activeRoomId}`).catch(() => {});
            if (call) void purgeRtdbCallCompletely(call);
            setRoomActiveCalls({});
            return;
          }
          setRoomActiveCalls({ [activeRoomId]: call });
        } catch (err) {
          console.warn('WebRTC RTDB room call fetch warning:', err);
          setRoomActiveCalls({});
        }
      },
      (err: any) => {
        console.warn('WebRTC RTDB room call listener warning:', err);
        setRoomActiveCalls({});
      }
    );

    return () => {
      unsub();
    };
  }, [
    activeRoomId,
    currentFbUid,
    enabled,
    hasActiveFirebaseOwnership,
    purgeRtdbCallCompletely,
  ]);

  useEffect(() => {
    const handleUnload = () => {
      const call = activeCallRef.current;
      if (call && rtdb) {
        if (call.scope === 'dm') {
          void purgeRtdbCallCompletely(call);
        } else if (loginUser?.id) {
          const nextPeers = { ...(call.activePeers || {}) };
          delete nextPeers[loginUser.id];
          if (Object.keys(nextPeers).length === 0) {
            void purgeRtdbCallCompletely(call);
          } else {
            void rtdbOps.remove(`webrtc/calls/${call.id}/activePeers/${loginUser.id}`).catch(() => {});
            void rtdbOps.remove(`webrtc/signals/${call.id}/${currentFbUid}`).catch(() => {});
          }
        }
      }
      releaseAllResources();
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      if (endBannerTimeoutRef.current !== null) {
        window.clearTimeout(endBannerTimeoutRef.current);
      }
      releaseAllResources();
    };
  }, [currentFbUid, loginUser?.id, purgeRtdbCallCompletely, releaseAllResources]);

  return {
    callPhase: incomingCall && callPhase === 'idle' ? 'ringing_incoming' : callPhase,
    activeCall,
    incomingCall,
    roomActiveCalls,
    localStream,
    remotePeers,
    isMicEnabled,
    isCameraEnabled,
    isScreenSharing,
    isSpeakerMuted,
    isMinimized,
    isLocalSpeaking,
    isPreparingMedia,
    facingMode,
    callDurationMs,
    quality,
    endReasonText,
    startDmCall,
    startOrJoinPrivateRoomCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endCurrentCall,
    toggleMic,
    toggleCamera,
    switchCamera,
    toggleScreenShare,
    toggleSpeakerMuted,
    toggleMinimized,
  };
}
