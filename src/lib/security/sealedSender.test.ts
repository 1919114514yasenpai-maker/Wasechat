import type { StoredE2eeKeyPair } from './e2ee';
import {
  isSealedEnvelope,
  roundTimestampToBucket,
  sealSenderEnvelope,
  unsealSenderEnvelope,
} from './sealedSender';

function toB64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function makeKeyPair(userId: string): Promise<StoredE2eeKeyPair> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const [pubRaw, pubJwk, privJwk] = await Promise.all([
    crypto.subtle.exportKey('raw', kp.publicKey),
    crypto.subtle.exportKey('jwk', kp.publicKey),
    crypto.subtle.exportKey('jwk', kp.privateKey),
  ]);
  return {
    v: 1,
    userId,
    pubB64: toB64Url(new Uint8Array(pubRaw)),
    pubJwk,
    privJwk,
    createdAt: Date.now(),
  };
}

describe('sealedSender cryptography', () => {
  test('seals sender identity and authenticates inner payload', async () => {
    const alice = await makeKeyPair('alice');
    const bob = await makeKeyPair('bob');
    const mallory = await makeKeyPair('mallory');

    const envelope = await sealSenderEnvelope({
      senderId: 'alice',
      recipientId: 'bob',
      dmRoomId: 'dm_alice_bob',
      msgId: 'msg_sealed_1',
      time: 1700000123456,
      text: 'secret sealed hello',
      img: null,
      isSticker: true,
      viewOnce: true,
      senderKeyPair: alice,
      recipientPubB64: bob.pubB64,
    });

    expect(isSealedEnvelope(envelope)).toBe(true);
    // Outer envelope must not leak sender ID, room ID, or plaintext
    expect(envelope).not.toContain('alice');
    expect(envelope).not.toContain('bob');
    expect(envelope).not.toContain('dm_alice_bob');
    expect(envelope).not.toContain('secret sealed hello');

    // Wrong recipient cannot unseal
    const malloryTry = await unsealSenderEnvelope({
      envelope,
      myUserId: 'mallory',
      recipientKeyPairs: [mallory],
    });
    expect(malloryTry).toBeNull();

    // Legitimate recipient unseals and verifies sender identity
    const opened = await unsealSenderEnvelope({
      envelope,
      myUserId: 'bob',
      recipientKeyPairs: [bob],
      getKnownSenderPubKeys: (sid) => (sid === 'alice' ? [alice.pubB64] : []),
    });
    expect(opened).not.toBeNull();
    expect(opened?.senderId).toBe('alice');
    expect(opened?.dmRoomId).toBe('dm_alice_bob');
    expect(opened?.msgId).toBe('msg_sealed_1');
    expect(opened?.text).toBe('secret sealed hello');
    expect(opened?.isSticker).toBe(true);
    expect(opened?.viewOnce).toBe(true);

    // Rejects mismatched known sender public key (spoofing protection)
    const spoofCheck = await unsealSenderEnvelope({
      envelope,
      myUserId: 'bob',
      recipientKeyPairs: [bob],
      getKnownSenderPubKeys: () => [mallory.pubB64],
    });
    expect(spoofCheck).toBeNull();

    // Timestamp bucketing strips fine-grained ms precision
    const b1 = roundTimestampToBucket(1700000123456, 300000);
    const b2 = roundTimestampToBucket(1700000199999, 300000);
    expect(b1).toBe(b2);
  });

  test('rejects tampered envelopes', async () => {
    const alice = await makeKeyPair('alice');
    const bob = await makeKeyPair('bob');
    const envelope = await sealSenderEnvelope({
      senderId: 'alice',
      recipientId: 'bob',
      dmRoomId: 'dm_alice_bob',
      msgId: 'msg_sealed_2',
      time: 1700000000000,
      text: 'integrity check',
      senderKeyPair: alice,
      recipientPubB64: bob.pubB64,
    });
    const lastChar = envelope.slice(-1) === 'A' ? 'B' : 'A';
    const tampered = envelope.slice(0, -1) + lastChar;
    const res = await unsealSenderEnvelope({
      envelope: tampered,
      myUserId: 'bob',
      recipientKeyPairs: [bob],
    });
    expect(res).toBeNull();
  });
});
