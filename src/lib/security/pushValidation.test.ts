import {
  extractRegisteredEndpointsFromUserDoc,
  isSafePushEndpoint,
  isTargetMutedForRoom,
  sanitizePushRoomId,
  sanitizePushUrl,
  userDocMatchesUid
} from './pushValidation';

describe('pushValidation security helpers', () => {
  describe('sanitizePushUrl', () => {
    it('allows safe same-origin root, room, and inviteRoom paths', () => {
      expect(sanitizePushUrl('/')).toBe('/');
      expect(sanitizePushUrl('/?room=public')).toBe('/?room=public');
      expect(sanitizePushUrl('/?room=dm_alice_bob')).toBe('/?room=dm_alice_bob');
      expect(sanitizePushUrl('/?inviteRoom=pri_team-1')).toBe('/?inviteRoom=pri_team-1');
      expect(sanitizePushUrl('')).toBe('/');
      expect(sanitizePushUrl(null)).toBe('/');
      expect(sanitizePushUrl(undefined)).toBe('/');
    });

    it('rejects external URLs, protocol-relative URLs, fragments, javascript URIs, backslashes, and CRLF', () => {
      expect(sanitizePushUrl('https://evil.example.com/phish')).toBeNull();
      expect(sanitizePushUrl('http://evil.example.com')).toBeNull();
      expect(sanitizePushUrl('//evil.example.com/phish')).toBeNull();
      expect(sanitizePushUrl('/\\evil.example.com')).toBeNull();
      expect(sanitizePushUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizePushUrl('/?room=public\r\nX-Injected: 1')).toBeNull();
      expect(sanitizePushUrl('/?room=public&next=https://evil.com')).toBeNull();
      expect(sanitizePushUrl('/?room=dm_alice_bob#extra')).toBeNull();
      expect(sanitizePushUrl(12345)).toBeNull();
    });
  });

  describe('sanitizePushRoomId', () => {
    it('accepts valid room IDs, defaults empty to "", and rejects dangerous strings', () => {
      expect(sanitizePushRoomId('public')).toBe('public');
      expect(sanitizePushRoomId('dm_alice_bob')).toBe('dm_alice_bob');
      expect(sanitizePushRoomId('pri_1700000000000-abc')).toBe('pri_1700000000000-abc');
      expect(sanitizePushRoomId('')).toBe('');
      expect(sanitizePushRoomId(null)).toBe('');
      expect(sanitizePushRoomId('../admin')).toBeNull();
      expect(sanitizePushRoomId('room&url=https://evil.com')).toBeNull();
      expect(sanitizePushRoomId(42)).toBeNull();
    });
  });

  describe('isSafePushEndpoint', () => {
    it('requires https allowlisted push vendor endpoints and blocks SSRF/local hosts', () => {
      expect(isSafePushEndpoint('https://fcm.googleapis.com/fcm/send/abc123')).toBe(true);
      expect(isSafePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz')).toBe(true);
      expect(isSafePushEndpoint('https://web.push.apple.com/sub/xyz')).toBe(true);
      expect(isSafePushEndpoint('https://wns2-bl2p.notify.windows.com/?token=123')).toBe(true);
      expect(isSafePushEndpoint('http://fcm.googleapis.com/fcm/send/abc123')).toBe(false);
      expect(isSafePushEndpoint('https://evil.example.com/push/abc')).toBe(false);
      expect(isSafePushEndpoint('https://localhost/push')).toBe(false);
      expect(isSafePushEndpoint('https://127.0.0.1/push')).toBe(false);
      expect(isSafePushEndpoint('https://169.254.169.254/latest/meta-data')).toBe(false);
      expect(isSafePushEndpoint('https://10.0.0.5/push')).toBe(false);
    });
  });

  describe('userDocMatchesUid', () => {
    it('matches authUid or authUids entries strictly', () => {
      expect(userDocMatchesUid({ authUid: 'uid_1' }, 'uid_1')).toBe(true);
      expect(userDocMatchesUid({ authUid: 'uid_2', authUids: ['uid_2', 'uid_1'] }, 'uid_1')).toBe(true);
      expect(userDocMatchesUid({ authUid: 'uid_2', authUids: ['uid_2'] }, 'uid_1')).toBe(false);
      expect(userDocMatchesUid(null, 'uid_1')).toBe(false);
    });
  });

  describe('extractRegisteredEndpointsFromUserDoc', () => {
    it('extracts endpoints from top-level endpoint and devices[] entries', () => {
      expect(
        Array.from(
          extractRegisteredEndpointsFromUserDoc({
            pushSubscription: {
              endpoint: 'https://fcm.googleapis.com/fcm/send/a',
              devices: [
                { endpoint: 'https://web.push.apple.com/sub/b' },
                { endpoint: 'https://fcm.googleapis.com/fcm/send/a' }
              ]
            }
          })
        )
      ).toEqual([
        'https://fcm.googleapis.com/fcm/send/a',
        'https://web.push.apple.com/sub/b'
      ]);

      expect(extractRegisteredEndpointsFromUserDoc({}).size).toBe(0);
    });
  });

  describe('isTargetMutedForRoom', () => {
    it('detects boolean and active future timestamp room mutes', () => {
      expect(isTargetMutedForRoom({ mutedRooms: { dm_alice_bob: true } }, 'dm_alice_bob')).toBe(true);
      expect(isTargetMutedForRoom({ mutedRooms: { dm_alice_bob: Date.now() + 60_000 } }, 'dm_alice_bob')).toBe(true);
      expect(isTargetMutedForRoom({ mutedRooms: { dm_alice_bob: Date.now() - 60_000 } }, 'dm_alice_bob')).toBe(false);
      expect(isTargetMutedForRoom({ mutedRooms: { dm_alice_bob: false } }, 'dm_alice_bob')).toBe(false);
      expect(isTargetMutedForRoom({ mutedRooms: { pri_1: true } }, 'public')).toBe(false);
      expect(isTargetMutedForRoom({}, 'dm_alice_bob')).toBe(false);
    });
  });
});
