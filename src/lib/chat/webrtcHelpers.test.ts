import {
  CALL_STALE_RINGING_MS,
  buildIceServers,
  buildMediaConstraints,
  buildRtcConfig,
  buildScreenShareConstraints,
  classifyCallQuality,
  extractAllKnownUserUids,
  extractPreferredPeerUid,
  formatCallDuration,
  generateCallId,
  generateSignalId,
  getCallEncodingBudget,
  getSenderEncodingTuning,
  isCallTerminalStatus,
  isCallableRoomId,
  isIncomingCallFresh,
  normalizeCallRecord,
  preferHighQualityOpusInSdp,
  shouldCreateOfferDeterministically,
  withSignalingTimeout,
} from './webrtcHelpers';

describe('webrtcHelpers', () => {
  test('buildIceServers returns default STUN servers and appends valid TURN servers', () => {
    const defaultServers = buildIceServers();
    expect(defaultServers.length).toBeGreaterThanOrEqual(2);

    const withTurn = buildIceServers({
      turnUrls: 'turn:turn.example.com:3478, turns:turn.example.com:5349, https://invalid.example.com',
      turnUsername: 'alice',
      turnCredential: 'secret',
    });
    expect(withTurn.length).toBe(defaultServers.length + 1);
    const turn = withTurn[withTurn.length - 1];
    expect(turn.urls).toEqual(['turn:turn.example.com:3478', 'turns:turn.example.com:5349']);
    expect(turn.username).toBe('alice');
    expect(turn.credential).toBe('secret');
  });

  test('buildMediaConstraints adapts audio/video quality cleanly for low-data and performance modes', () => {
    const audioPerf = buildMediaConstraints('audio', 'user', false, false);
    expect(audioPerf.video).toBe(false);
    expect((audioPerf.audio as MediaTrackConstraints).echoCancellation).toBe(true);
    expect((audioPerf.audio as MediaTrackConstraints).noiseSuppression).toBe(true);
    expect((audioPerf.audio as MediaTrackConstraints).sampleRate).toBe(48_000);

    const videoPerf = buildMediaConstraints('video', 'environment', false, false);
    expect(typeof videoPerf.video).toBe('object');
    expect((videoPerf.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' });
    expect((videoPerf.video as MediaTrackConstraints).width).toEqual({ ideal: 1920, max: 1920 });
    expect((videoPerf.video as MediaTrackConstraints).frameRate).toEqual({ ideal: 30, max: 60 });

    const videoLow = buildMediaConstraints('video', 'user', false, true);
    expect((videoLow.audio as MediaTrackConstraints).sampleRate).toBe(24_000);
    expect((videoLow.video as MediaTrackConstraints).width).toEqual({ ideal: 426, max: 640 });
    expect((videoLow.video as MediaTrackConstraints).frameRate).toEqual({ ideal: 12, max: 15 });

    const fallback = buildMediaConstraints('video', 'user', true, false);
    expect(fallback.video).toBe(false);
  });

  test('generateCallId and generateSignalId produce valid RTDB/signaling IDs', () => {
    const callId = generateCallId();
    const offId = generateSignalId('off');
    const iceId = generateSignalId('ice');
    expect(callId).toMatch(/^call_[a-zA-Z0-9_\-]+$/);
    expect(offId).toMatch(/^sig_off_[a-zA-Z0-9_\-]+$/);
    expect(iceId).toMatch(/^sig_ice_[a-zA-Z0-9_\-]+$/);
    expect(callId).not.toBe(generateCallId());
  });

  test('formatCallDuration formats mm:ss and hh:mm:ss cleanly', () => {
    expect(formatCallDuration(-1000)).toBe('00:00');
    expect(formatCallDuration(9000)).toBe('00:09');
    expect(formatCallDuration(125_000)).toBe('02:05');
    expect(formatCallDuration(3_723_000)).toBe('1:02:03');
  });

  test('isIncomingCallFresh filters stale or non-ringing calls', () => {
    const now = 1_000_000;
    expect(isIncomingCallFresh({ status: 'ringing', scope: 'dm', createdAt: now - 5_000, updatedAt: now - 5_000 }, now)).toBe(true);
    expect(isIncomingCallFresh({ status: 'ringing', scope: 'dm', createdAt: now - CALL_STALE_RINGING_MS - 1, updatedAt: now - CALL_STALE_RINGING_MS - 1 }, now)).toBe(false);
    expect(isIncomingCallFresh({ status: 'ended', scope: 'dm', createdAt: now - 1_000, updatedAt: now - 1_000 }, now)).toBe(false);
    expect(isCallTerminalStatus('missed')).toBe(true);
    expect(isCallTerminalStatus('ringing')).toBe(false);
  });

  test('classifyCallQuality categorizes RTT and packet loss', () => {
    expect(classifyCallQuality({}).level).toBe('unknown');
    expect(classifyCallQuality({ rttMs: 42, packetLossPct: 0.2 }).level).toBe('excellent');
    expect(classifyCallQuality({ rttMs: 130, packetLossPct: 1.5 }).level).toBe('good');
    expect(classifyCallQuality({ rttMs: 260, packetLossPct: 4.0 }).level).toBe('fair');
    expect(classifyCallQuality({ rttMs: 480, packetLossPct: 12.3 }).level).toBe('poor');
  });

  test('preferHighQualityOpusInSdp tunes Opus for performance when off and 16kbps DTX when lowDataMode is on', () => {
    const rawSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10;useinbandfec=1',
      '',
    ].join('\r\n');
    const tunedPerf = preferHighQualityOpusInSdp(rawSdp, false);
    expect(tunedPerf).toContain('maxaveragebitrate=96000');
    expect(tunedPerf).toContain('useinbandfec=1');
    expect(tunedPerf).toContain('usedtx=0');
    expect(tunedPerf).toContain('minptime=10');

    const tunedLowData = preferHighQualityOpusInSdp(rawSdp, true);
    expect(tunedLowData).toContain('maxaveragebitrate=16000');
    expect(tunedLowData).toContain('useinbandfec=1');
    expect(tunedLowData).toContain('usedtx=1');
    expect(tunedLowData).toContain('minptime=20');

    const noFmtp = [
      'v=0',
      'a=rtpmap:111 opus/48000/2',
      '',
    ].join('\r\n');
    expect(preferHighQualityOpusInSdp(noFmtp, false)).toContain(
      'a=fmtp:111 minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=96000'
    );
    expect(preferHighQualityOpusInSdp(noFmtp, true)).toContain(
      'a=fmtp:111 minptime=20;useinbandfec=1;usedtx=1;maxaveragebitrate=16000'
    );
  });

  test('shouldCreateOfferDeterministically avoids glare and room/uid helpers work', () => {
    expect(shouldCreateOfferDeterministically('aaa', 'bbb')).toBe(true);
    expect(shouldCreateOfferDeterministically('bbb', 'aaa')).toBe(false);
    expect(isCallableRoomId('dm_a_b')).toBe(true);
    expect(isCallableRoomId('pri_room1')).toBe(true);
    expect(isCallableRoomId('private_rooms')).toBe(false);
    expect(isCallableRoomId('public')).toBe(false);
    expect(extractPreferredPeerUid({ authUid: 'uid1', authUids: ['uid2'] })).toBe('uid1');
    expect(extractAllKnownUserUids({ authUid: 'uid1', authUids: ['uid1', 'uid2'] })).toEqual(['uid1', 'uid2']);
  });

  test('withSignalingTimeout resolves quick promises and rejects hanging ones', async () => {
    await expect(withSignalingTimeout(Promise.resolve('ok'), 200, 'fast')).resolves.toBe('ok');
    await expect(withSignalingTimeout(new Promise(() => {}), 25, 'hang')).rejects.toThrow(/timed out/i);
  });

  test('normalizeCallRecord handles RTDB participants map', () => {
    const rtdbNormalized = normalizeCallRecord('call_rtdb_1', {
      roomId: 'dm_alice_bob',
      mode: 'video',
      scope: 'dm',
      callerId: 'alice',
      callerUid: 'u1',
      calleeId: 'bob',
      calleeUid: 'u2',
      participants: { u1: true, u2: true },
      status: 'ringing',
      createdAt: 1000,
    });
    expect(rtdbNormalized?.participantUids).toEqual(['u1', 'u2']);
    expect(rtdbNormalized?.mode).toBe('video');
  });

  test('lowDataMode vs performance budgets tune ICE pool, screen share, and RTCRtpSender parameters', () => {
    const lowBudget = getCallEncodingBudget(true);
    const perfBudget = getCallEncodingBudget(false);
    expect(lowBudget.profile).toBe('low_data');
    expect(perfBudget.profile).toBe('performance');
    expect(lowBudget.audioMaxBitrateBps).toBe(16_000);
    expect(perfBudget.audioMaxBitrateBps).toBe(96_000);
    expect(lowBudget.videoMaxBitrateBps).toBe(150_000);
    expect(perfBudget.videoMaxBitrateBps).toBe(2_500_000);
    expect(lowBudget.signalingTimeoutMs).toBeGreaterThan(perfBudget.signalingTimeoutMs);

    expect(buildRtcConfig({}, true).iceCandidatePoolSize).toBe(1);
    expect(buildRtcConfig({}, false).iceCandidatePoolSize).toBe(6);

    const lowScreen = buildScreenShareConstraints(true).video as MediaTrackConstraints;
    const perfScreen = buildScreenShareConstraints(false).video as MediaTrackConstraints;
    expect(lowScreen.frameRate).toEqual({ ideal: 8, max: 12 });
    expect(perfScreen.frameRate).toEqual({ ideal: 30, max: 60 });

    const lowCamSender = getSenderEncodingTuning('video', true, false);
    const perfCamSender = getSenderEncodingTuning('video', false, false);
    expect(lowCamSender.maxBitrate).toBe(150_000);
    expect(lowCamSender.scaleResolutionDownBy).toBe(1.5);
    expect(lowCamSender.degradationPreference).toBe('maintain-framerate');
    expect(perfCamSender.maxBitrate).toBe(2_500_000);
    expect(perfCamSender.scaleResolutionDownBy).toBe(1.0);
  });
});
