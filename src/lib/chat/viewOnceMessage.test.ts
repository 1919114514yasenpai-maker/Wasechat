import {
  canUserOpenViewOnce,
  getViewOnceOpenedUsers,
  hasUserOpenedViewOnce,
  isViewOnceConsumedForUser,
  isViewOnceMessage,
  VIEW_ONCE_CONSUMED_MARKER,
} from './viewOnceMessage';

describe('viewOnceMessage helpers', () => {
  test('identifies view-once messages and tracks per-user consumption', () => {
    const msg = {
      id: 'msg_1',
      u: 'alice',
      roomId: 'dm_alice_bob',
      t: 'secret note',
      viewOnce: true,
      viewOnceOpenedBy: {},
    };

    expect(isViewOnceMessage(msg)).toBe(true);
    expect(isViewOnceMessage({ id: 'msg_2', u: 'alice', t: 'normal' })).toBe(false);

    // Sender cannot open their own view-once message as recipient
    expect(canUserOpenViewOnce(msg, 'alice')).toBe(false);
    // Recipient can open once
    expect(canUserOpenViewOnce(msg, 'bob')).toBe(true);
    expect(isViewOnceConsumedForUser(msg, 'bob')).toBe(false);

    const openedByBob = { ...msg, viewOnceOpenedBy: { bob: 1700000000000 } };
    expect(hasUserOpenedViewOnce(openedByBob, 'bob')).toBe(true);
    expect(canUserOpenViewOnce(openedByBob, 'bob')).toBe(false);
    expect(isViewOnceConsumedForUser(openedByBob, 'bob')).toBe(true);
    expect(getViewOnceOpenedUsers(openedByBob)).toEqual(['bob']);

    // Multi-user room allows another user to still open once if not globally consumed
    expect(canUserOpenViewOnce(openedByBob, 'carol')).toBe(true);

    // Global consumed marker blocks everyone
    const consumedMsg = {
      ...openedByBob,
      t: VIEW_ONCE_CONSUMED_MARKER,
      viewOnceConsumed: true,
    };
    expect(canUserOpenViewOnce(consumedMsg, 'carol')).toBe(false);
    expect(isViewOnceConsumedForUser(consumedMsg, 'carol')).toBe(true);
  });
});
