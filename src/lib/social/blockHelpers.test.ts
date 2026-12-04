import {
  extractDmPeerFromRoomId,
  getBlockedUserIds,
  isUserBlocked,
  normalizeBlockedUsersMap,
} from './blockHelpers';

describe('blockHelpers', () => {
  test('normalizes mixed timestamps and objects and rejects invalid IDs', () => {
    const normalized = normalizeBlockedUsersMap({
      alice: 1700000000000,
      bob: { blockedAt: 1700000005000, reason: '  スパム  ' },
      'invalid id!': 1234,
    });
    expect(normalized).toEqual({
      alice: { blockedAt: 1700000000000 },
      bob: { blockedAt: 1700000005000, reason: 'スパム' },
    });
    expect(getBlockedUserIds(normalized)).toEqual(['bob', 'alice']);
  });

  test('isUserBlocked ignores self and anonymous', () => {
    const map = normalizeBlockedUsersMap({
      alice: 1700000000000,
      me_user: 1700000000000,
    });
    expect(isUserBlocked(map, 'alice', 'me_user')).toBe(true);
    expect(isUserBlocked(map, '@alice', 'me_user')).toBe(true);
    expect(isUserBlocked(map, 'me_user', 'me_user')).toBe(false);
    expect(isUserBlocked(map, 'anon', 'me_user')).toBe(false);
    expect(isUserBlocked(map, 'charlie', 'me_user')).toBe(false);
  });

  test('extractDmPeerFromRoomId handles underscores in IDs safely', () => {
    expect(extractDmPeerFromRoomId('dm_alice_bob', 'alice')).toBe('bob');
    expect(extractDmPeerFromRoomId('dm_alice_1_bob_2', 'alice_1')).toBe('bob_2');
    expect(extractDmPeerFromRoomId('dm_alice_1_bob_2', 'bob_2')).toBe('alice_1');
    expect(extractDmPeerFromRoomId('pri_room_1', 'alice')).toBeNull();
  });
});
