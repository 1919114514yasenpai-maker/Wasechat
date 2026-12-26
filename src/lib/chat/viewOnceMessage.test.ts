import {
  canUserOpenViewOnce,
  getViewOnceOpenedUsers,
  hasUserOpenedViewOnce,
  isViewOnceConsumedForUser,
  isViewOnceMessage,
  isViewOnceSupportedRoom,
  VIEW_ONCE_CONSUMED_MARKER,
} from './viewOnceMessage';

describe('viewOnceMessage helpers', () => {
  test('supports DM rooms only and tracks consumption', () => {
    expect(isViewOnceSupportedRoom('dm_alice_bob')).toBe(true);
    expect(isViewOnceSupportedRoom('public')).toBe(false);
    expect(isViewOnceSupportedRoom('pri_group_1')).toBe(false);
    expect(isViewOnceSupportedRoom(null)).toBe(false);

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

    // Non-DM rooms cannot be opened as view-once messages
    expect(canUserOpenViewOnce({ ...msg, roomId: 'public' }, 'bob')).toBe(false);
    expect(canUserOpenViewOnce({ ...msg, roomId: 'pri_group_1' }, 'bob')).toBe(false);

    // Sender cannot open their own view-once message as recipient
    expect(canUserOpenViewOnce(msg, 'alice')).toBe(false);
    // Recipient can open once in DM
    expect(canUserOpenViewOnce(msg, 'bob')).toBe(true);
    expect(isViewOnceConsumedForUser(msg, 'bob')).toBe(false);

    const openedByBob = { ...msg, viewOnceOpenedBy: { bob: 1700000000000 } };
    expect(hasUserOpenedViewOnce(openedByBob, 'bob')).toBe(true);
    expect(canUserOpenViewOnce(openedByBob, 'bob')).toBe(false);
    expect(isViewOnceConsumedForUser(openedByBob, 'bob')).toBe(true);
    expect(getViewOnceOpenedUsers(openedByBob)).toEqual(['bob']);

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
