import {
  CALL_STALE_RINGING_MS,
  buildIceServers,
  buildMediaConstraints,
  classifyCallQuality,
  extractAllKnownUserUids,
  extractPreferredPeerUid,
  formatCallDuration,
  generateCallId,
  generateSignalId,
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

  test('buildMediaConstraints enables voice DSP and HD video with audio fallback', () => {
    const audio = buildMediaConstraints('audio');
    expect(audio.video).toBe(false);
    expect((audio.audio as MediaTrackConstraints).echoCancellation).toBe(true);
    expect((audio.audio as MediaTrackConstraints).noiseSuppression).toBe(true);

    const video = buildMediaConstraints('video', 'environment');
    expect(typeof video.video).toBe('object');
    expect((video.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' });
    expect((video.video as MediaTrackConstraints).width).toEqual({ ideal: 1280, max: 1920 });

    const fallback = buildMediaConstraints('video', 'user', true);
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

  test('preferHighQualityOpusInSdp boosts Opus bitrate and enables FEC/DTX', () => {
    const rawSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10',
      '',
    ].join('\r\n');
    const tuned = preferHighQualityOpusInSdp(rawSdp);
    expect(tuned).toContain('maxaveragebitrate=64000');
    expect(tuned).toContain('useinbandfec=1');
    expect(tuned).toContain('usedtx=1');

    const noFmtp = [
      'v=0',
      'a=rtpmap:111 opus/48000/2',
      '',
    ].join('\r\n');
    expect(preferHighQualityOpusInSdp(noFmtp)).toContain('a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=64000');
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
});
