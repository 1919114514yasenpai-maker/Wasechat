import {
  formatReadTime,
  getMessageReadEntries,
  getMessagesNeedingReadReceipt,
  hasUserReadMessage,
} from './readReceiptHelpers';

describe('readReceiptHelpers', () => {
  test('merges map readBy entries, excludes sender, and sorts newest first', () => {
    const msg = {
      id: 'msg_1',
      u: 'alice',
      roomId: 'pri_room1',
      time: 1000,
      readBy: {
        alice: 1500,
        bob: 2000,
        charlie: 3500,
      },
    };
    expect(hasUserReadMessage(msg, 'bob')).toBe(true);
    expect(hasUserReadMessage(msg, 'dave')).toBe(false);
    expect(getMessageReadEntries(msg)).toEqual([
      { userId: 'charlie', readAt: 3500 },
      { userId: 'bob', readAt: 2000 },
    ]);
  });

  test('supports legacy array readBy and merges dbUsers.lastReadTimes fallback', () => {
    const msg = {
      id: 'msg_2',
      u: 'alice',
      roomId: 'dm_alice_bob',
      time: 5000,
      readBy: ['bob'],
    };
    const dbUsers = {
      charlie: { lastReadTimes: { dm_alice_bob: 6000 } },
      dave: { lastReadTimes: { dm_alice_bob: 4000 } },
    };
    expect(hasUserReadMessage(msg, 'bob')).toBe(true);
    expect(getMessageReadEntries(msg, { dbUsers })).toEqual([
      { userId: 'charlie', readAt: 6000 },
      { userId: 'bob', readAt: null },
    ]);
  });

  test('selects unread messages in active room up to maxBatch without duplicates', () => {
    const msgs = [
      { id: 'msg_1', u: 'bob', roomId: 'pri_1', time: 100 },
      { id: 'msg_2', u: 'alice', roomId: 'pri_1', time: 200 },
      { id: 'msg_3', u: 'charlie', roomId: 'pri_1', time: 300, readBy: { alice: 350 } },
      { id: 'msg_4', u: 'bob', roomId: 'other_room', time: 400 },
      { id: 'msg_5', u: 'bob', roomId: 'pri_1', time: 500 },
    ];
    const marked = new Set<string>(['msg_1']);
    const pending = getMessagesNeedingReadReceipt(msgs, 'pri_1', 'alice', marked, 10);
    expect(pending.map((m) => m.id)).toEqual(['msg_5']);
  });

  test('formats same-day and older read timestamps concisely', () => {
    const now = new Date(2026, 11, 19, 15, 30).getTime();
    const today = new Date(2026, 11, 19, 9, 5).getTime();
    const earlier = new Date(2026, 11, 18, 22, 15).getTime();
    expect(formatReadTime(today, now)).toBe('09:05');
    expect(formatReadTime(earlier, now)).toBe('12/18 22:15');
    expect(formatReadTime(null, now)).toBe('');
  });
});
