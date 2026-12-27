jest.mock('../../firebase/firebase', () => ({
  prepareFirestoreForNavigation: jest.fn(async () => {}),
}));

import {
  beginChannelNavigation,
  isChannelNavigationInProgress,
  isTeardownOrNavigationAbortError,
  prepareForChannelNavigation,
  resetChannelNavigationForTest,
  subscribeChannelNavigation,
  switchAppChannel,
} from './channelSwitch';

describe('channelSwitch navigation teardown', () => {
  afterEach(() => {
    resetChannelNavigationForTest();
  });

  test('cancels writes, closes IDB handles before and after Firestore termination, and awaits timeout', async () => {
    const order: string[] = [];
    const seenTimeouts: Array<number | undefined> = [];

    await prepareForChannelNavigation({
      cancelPendingWrites: () => {
        order.push('cancel');
      },
      closeIdbHandles: () => {
        order.push('closeIdb');
      },
      terminateFirestore: async (timeoutMs?: number) => {
        seenTimeouts.push(timeoutMs);
        order.push('terminateFirestore');
      },
      timeoutMs: 250,
    });

    expect(order).toEqual([
      'cancel',
      'closeIdb',
      'terminateFirestore',
      'closeIdb',
    ]);
    expect(seenTimeouts).toEqual([250]);
    expect(isChannelNavigationInProgress()).toBe(true);
  });

  test('notifies subscribers and detects Firestore termination/navigation abort errors', () => {
    const states: boolean[] = [];
    const unsub = subscribeChannelNavigation((active) => states.push(active));

    expect(isChannelNavigationInProgress()).toBe(false);
    expect(
      isTeardownOrNavigationAbortError(new Error('FirebaseError: The client has already been terminated.'))
    ).toBe(true);
    expect(isTeardownOrNavigationAbortError(new Error('Unexpected syntax error'))).toBe(false);

    beginChannelNavigation(0);
    expect(isChannelNavigationInProgress()).toBe(true);
    expect(isTeardownOrNavigationAbortError(new Error('Any error during navigation'))).toBe(true);
    expect(states).toEqual([true]);

    resetChannelNavigationForTest();
    expect(isChannelNavigationInProgress()).toBe(false);
    expect(states).toEqual([true, false]);
    unsub();
  });

  test('continues cleanup and navigation even when teardown hooks throw', async () => {
    const navigateReplace = jest.fn();
    let closeCalls = 0;

    await switchAppChannel('/beta.html', {
      cancelPendingWrites: () => {
        throw new Error('cancel failed');
      },
      closeIdbHandles: () => {
        closeCalls += 1;
        throw new Error('close failed');
      },
      terminateFirestore: async () => {
        throw new Error('terminate failed');
      },
      navigateReplace,
    });

    expect(closeCalls).toBe(2);
    expect(navigateReplace).toHaveBeenCalledTimes(1);
    expect(navigateReplace).toHaveBeenCalledWith('/beta.html');
  });

  test('rejects unexpected paths without running teardown or navigating', async () => {
    const navigateReplace = jest.fn();
    const cancelPendingWrites = jest.fn();
    const terminateFirestore = jest.fn(async () => {});

    await switchAppChannel('https://evil.example.com' as unknown as '/', {
      cancelPendingWrites,
      terminateFirestore,
      navigateReplace,
    });

    expect(cancelPendingWrites).not.toHaveBeenCalled();
    expect(terminateFirestore).not.toHaveBeenCalled();
    expect(navigateReplace).not.toHaveBeenCalled();
  });

  test('switches back to LTS root path cleanly after teardown', async () => {
    const events: string[] = [];
    await switchAppChannel('/', {
      cancelPendingWrites: () => events.push('cancel'),
      closeIdbHandles: () => events.push('close'),
      terminateFirestore: async () => {
        events.push('terminate');
      },
      navigateReplace: (target) => events.push(`nav:${target}`),
    });

    expect(events).toEqual(['cancel', 'close', 'terminate', 'close', 'nav:/']);
  });
});
