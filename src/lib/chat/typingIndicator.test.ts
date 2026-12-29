import {
  TYPING_TTL_MS,
  filterActiveTypers,
  formatTypingIndicatorText,
  sanitizeTypingRoomId,
} from './typingIndicator';

describe('typingIndicator', () => {
  test('sanitizeTypingRoomId replaces forbidden RTDB characters', () => {
    expect(sanitizeTypingRoomId('room.a/b#c$d[e]')).toBe('room_a_b_c_d_e_');
    expect(sanitizeTypingRoomId('')).toBe('general');
  });

  test('filterActiveTypers excludes self, blocked users, and expired entries', () => {
    const now = 1_700_000_000_000;
    const map = {
      u1: { userId: 'alice', name: 'Alice', updatedAt: now - 1000 },
      u2: { userId: 'me', name: 'Me', updatedAt: now - 500 },
      u3: { userId: 'blocked', name: 'Blocked', updatedAt: now - 500 },
      u4: { userId: 'stale', name: 'Stale', updatedAt: now - TYPING_TTL_MS - 1 },
      u5: { userId: 'bob', name: 'Bob', updatedAt: now - 2000 },
    };
    const active = filterActiveTypers(map, 'me', now, ['blocked']);
    expect(active.map((t) => t.userId)).toEqual(['alice', 'bob']);
  });

  test('formatTypingIndicatorText handles 1, 2, and 3+ typers in Japanese', () => {
    const dbUsers = { alice: { name: 'アリス' }, bob: { name: 'ボブ' } };
    expect(formatTypingIndicatorText([], dbUsers)).toBe('');
    expect(formatTypingIndicatorText([{ userId: 'alice', updatedAt: 1 }], dbUsers)).toBe(
      'アリスが入力中…'
    );
    expect(
      formatTypingIndicatorText(
        [
          { userId: 'alice', updatedAt: 2 },
          { userId: 'bob', updatedAt: 1 },
        ],
        dbUsers
      )
    ).toBe('アリス、ボブが入力中…');
    expect(
      formatTypingIndicatorText(
        [
          { userId: 'alice', updatedAt: 3 },
          { userId: 'bob', updatedAt: 2 },
          { userId: 'carol', name: 'キャロル', updatedAt: 1 },
        ],
        dbUsers
      )
    ).toBe('アリスほか2人が入力中…');
  });
});
