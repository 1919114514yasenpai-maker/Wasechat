import {
  buildSafetyQrPayload,
  evaluatePeerKeyTrust,
  normalizeSafetyDigits,
  parseSafetyQrPayload,
  verifySafetyQrMatch,
} from './safetyVerification';

describe('safetyVerification helpers', () => {
  test('builds and parses valid safety QR payload', () => {
    const payload = buildSafetyQrPayload('dm_alice_bob', '1234 5678 9012');
    expect(payload).toBe('wasechat-safety:v1|dm_alice_bob|123456789012');
    expect(parseSafetyQrPayload(payload)).toEqual({
      roomId: 'dm_alice_bob',
      safetyNumber: '1234 5678 9012',
    });
    expect(normalizeSafetyDigits('12-34 5678 9012')).toBe('123456789012');
  });

  test('verifies matching, mismatched, and invalid QR payloads', () => {
    const valid = buildSafetyQrPayload('dm_alice_bob', '1122 3344 5566');
    expect(verifySafetyQrMatch(valid, 'dm_alice_bob', '1122 3344 5566')).toEqual({
      ok: true,
      reason: 'match',
      scannedNumber: '1122 3344 5566',
    });
    expect(verifySafetyQrMatch(valid, 'dm_alice_charlie', '1122 3344 5566').reason).toBe('room_mismatch');
    expect(verifySafetyQrMatch(valid, 'dm_alice_bob', '9999 0000 1111').reason).toBe('number_mismatch');
    expect(verifySafetyQrMatch('https://example.com', 'dm_alice_bob', '1122 3344 5566').reason).toBe('invalid');
  });

  test('evaluates peer key trust and detects changes', () => {
    expect(
      evaluatePeerKeyTrust({
        currentPeerPubKey: '',
        observedPubKeys: [],
        verification: null,
      }).status
    ).toBe('none');

    expect(
      evaluatePeerKeyTrust({
        currentPeerPubKey: 'PUB_A',
        observedPubKeys: ['PUB_A'],
        verification: null,
      }).status
    ).toBe('unverified');

    expect(
      evaluatePeerKeyTrust({
        currentPeerPubKey: 'PUB_A',
        observedPubKeys: ['PUB_A'],
        verification: {
          peerId: 'bob',
          roomId: 'dm_alice_bob',
          peerPubKey: 'PUB_A',
          safetyNumber: '1234 5678 9012',
          verifiedAt: 1000,
        },
      }).status
    ).toBe('verified');

    const changedFromVerified = evaluatePeerKeyTrust({
      currentPeerPubKey: 'PUB_B',
      observedPubKeys: ['PUB_B', 'PUB_A'],
      verification: {
        peerId: 'bob',
        roomId: 'dm_alice_bob',
        peerPubKey: 'PUB_A',
        safetyNumber: '1234 5678 9012',
        verifiedAt: 1000,
      },
    });
    expect(changedFromVerified.status).toBe('key_changed');
    expect(changedFromVerified.keyChangedFromVerified).toBe(true);

    const changedFromObserved = evaluatePeerKeyTrust({
      currentPeerPubKey: 'PUB_B',
      observedPubKeys: ['PUB_A'],
      verification: null,
    });
    expect(changedFromObserved.status).toBe('key_changed');
    expect(changedFromObserved.keyChangedFromObserved).toBe(true);
  });
});
