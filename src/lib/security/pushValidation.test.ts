import {
  buildAuthoritativePushContent,
  extractPushMentionTargets,
  extractPushSubscriptionObjectsFromUserDoc,
  extractRegisteredEndpointsFromUserDoc,
  isSafePushEndpoint,
  isTargetMutedForRoom,
  isVerifiedDmPushPair,
  mergePublicAndPrivateUserDoc,
  removeExpiredEndpointsFromPushSubscriptionData,
  sanitizePushRoomId,
  sanitizePushUrl,
  userDocMatchesUid
} from './pushValidation';
import { encryptE2eeText } from './e2ee';
import { decryptPushCipherTextWithKeys, formatDecryptedPushPreview } from './pushDecryptKeyring';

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

  describe('extractPushSubscriptionObjectsFromUserDoc & pruning', () => {
    it('filters unsafe push endpoints and prunes expired subscriptions cleanly', () => {
      const subs = extractPushSubscriptionObjectsFromUserDoc({
        pushSubscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/valid1',
          keys: { p256dh: 'pk1', auth: 'ak1' },
          devices: [
            {
              endpoint: 'https://evil.example.com/steal',
              keys: { p256dh: 'pk_bad', auth: 'ak_bad' }
            },
            {
              endpoint: 'https://web.push.apple.com/sub/valid2',
              keys: { p256dh: 'pk2', auth: 'ak2' },
              deviceId: 'dev_2'
            }
          ]
        }
      });
      expect(subs).toHaveLength(2);
      expect(subs.map((s) => s.endpoint)).toEqual([
        'https://fcm.googleapis.com/fcm/send/valid1',
        'https://web.push.apple.com/sub/valid2'
      ]);

      const pruned = removeExpiredEndpointsFromPushSubscriptionData(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/valid1',
          keys: { p256dh: 'pk1', auth: 'ak1' },
          devices: [
            {
              endpoint: 'https://fcm.googleapis.com/fcm/send/valid1',
              keys: { p256dh: 'pk1', auth: 'ak1' }
            },
            {
              endpoint: 'https://web.push.apple.com/sub/valid2',
              keys: { p256dh: 'pk2', auth: 'ak2' },
              deviceId: 'dev_2'
            }
          ]
        },
        new Set(['https://fcm.googleapis.com/fcm/send/valid1'])
      );
      expect(pruned?.endpoint).toBe('https://web.push.apple.com/sub/valid2');
      expect(pruned?.devices).toHaveLength(1);
    });
  });

  describe('mergePublicAndPrivateUserDoc', () => {
    it('overlays private fields without keeping nested e2eePub* keys inside pushSubscription', () => {
      const merged = mergePublicAndPrivateUserDoc(
        { id: 'alice', e2eePubKey: 'pub_top', coins: 10 },
        {
          id: 'alice',
          email: 'alice@example.com',
          mutedRooms: { dm_alice_bob: true },
          pushSubscription: {
            endpoint: 'https://fcm.googleapis.com/fcm/send/x',
            keys: { p256dh: 'k', auth: 'a' },
            e2eePubKey: 'stale_nested'
          }
        }
      );
      expect(merged?.email).toBe('alice@example.com');
      expect(merged?.e2eePubKey).toBe('pub_top');
      expect(merged?.mutedRooms?.dm_alice_bob).toBe(true);
      expect(merged?.pushSubscription?.e2eePubKey).toBeUndefined();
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

  describe('extractPushMentionTargets', () => {
    it('extracts valid @mentions from plaintext and ignores encrypted messages', () => {
      expect(Array.from(extractPushMentionTargets('hi @bob and @carol_1!'))).toEqual(['bob', 'carol_1']);
      expect(extractPushMentionTargets('e2ee:v1:@bob').size).toBe(0);
      expect(extractPushMentionTargets('').size).toBe(0);
    });
  });

  describe('isVerifiedDmPushPair', () => {
    it('rejects colliding underscore room IDs unless both participants and auth UIDs match', () => {
      expect(
        isVerifiedDmPushPair({
          roomId: 'dm_a_b_c',
          senderId: 'a_b',
          targetId: 'c',
          msgDoc: { participants: ['a_b', 'c'], participantUids: ['uid_ab', 'uid_c'] },
          senderDoc: { authUid: 'uid_ab' },
          targetDoc: { authUid: 'uid_c' }
        })
      ).toBe(true);

      expect(
        isVerifiedDmPushPair({
          roomId: 'dm_a_b_c',
          senderId: 'a',
          targetId: 'b_c',
          msgDoc: { participants: ['a_b', 'c'], participantUids: ['uid_ab', 'uid_c'] },
          senderDoc: { authUid: 'uid_a' },
          targetDoc: { authUid: 'uid_bc' }
        })
      ).toBe(false);
    });
  });

  describe('buildAuthoritativePushContent', () => {
    it('derives notification content server-side and hides encrypted/confidential payloads', () => {
      const pubMention = buildAuthoritativePushContent({
        roomId: 'public',
        senderId: 'alice',
        messageId: 'msg_1',
        msgDoc: { t: '@bob hello world', isAnonymous: false }
      });
      expect(pubMention.title).toContain('@alice');
      expect(pubMention.body).toBe('@bob hello world');
      expect(pubMention.url).toBe('/?room=public');

      const dmEnc = buildAuthoritativePushContent({
        roomId: 'dm_alice_bob',
        senderId: 'alice',
        messageId: 'msg_2',
        msgDoc: { t: 'e2ee:v1:secretciphertext', isAnonymous: false }
      });
      expect(dmEnc.body).not.toContain('secretciphertext');
      expect(dmEnc.body).toContain('ダイレクトメッセージ');
      expect(dmEnc.tag).toBe('msg_msg_2');
      expect(dmEnc.cipherText).toBe('e2ee:v1:secretciphertext');
      expect(dmEnc.isEncrypted).toBe(true);
      expect(dmEnc.isPrivateRoom).toBe(false);

      const anonPri = buildAuthoritativePushContent({
        roomId: 'pri_room1',
        senderId: 'alice',
        messageId: 'msg_3',
        msgDoc: { t: 'e2ee:v1:cipher', isAnonymous: true },
        roomName: '秘密部屋'
      });
      expect(anonPri.title).toContain('秘密部屋');
      expect(anonPri.body).toContain('匿名');
      expect(anonPri.body).not.toContain('alice');
      expect(anonPri.cipherText).toBe('e2ee:v1:cipher');
      expect(anonPri.isPrivateRoom).toBe(true);
      expect(anonPri.senderLabel).toBe('匿名');
    });

    it('decrypts DM and private room push cipherText strictly with the matching room key', async () => {
      const roomKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const wrongKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const cipher = await encryptE2eeText(roomKey, 'おつかれさま！明日10時でOK', 'dm_alice_bob');

      const decrypted = await decryptPushCipherTextWithKeys('dm_alice_bob', cipher, [wrongKey, roomKey]);
      expect(decrypted).toBe('おつかれさま！明日10時でOK');
      expect(formatDecryptedPushPreview(decrypted || '')).toBe('おつかれさま！明日10時でOK');

      const wrongRoom = await decryptPushCipherTextWithKeys('dm_alice_carol', cipher, [roomKey]);
      expect(wrongRoom).toBeNull();
    });
  });
});
