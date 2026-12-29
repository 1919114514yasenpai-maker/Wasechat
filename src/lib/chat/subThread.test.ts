import {
  formatSubThreadMessage,
  groupSubThreadReplies,
  parseSubThreadMessage,
  stripSubThreadPrefix,
} from './subThread';

describe('subThread helpers', () => {
  test('encodes, parses, and strips sub-thread prefix cleanly', () => {
    const encoded = formatSubThreadMessage('msg_100_abc', 'スレッド返信です');
    expect(parseSubThreadMessage(encoded)).toEqual({
      rootId: 'msg_100_abc',
      bodyText: 'スレッド返信です',
    });
    expect(stripSubThreadPrefix(encoded)).toBe('スレッド返信です');
    expect(stripSubThreadPrefix('通常テキスト')).toBe('通常テキスト');
  });

  test('rejects invalid root ids and clamps body within 1000 chars', () => {
    expect(() => formatSubThreadMessage('bad id!', 'hi')).toThrow();
    const longEncoded = formatSubThreadMessage('msg_1', 'x'.repeat(1200));
    expect(longEncoded.length).toBe(1000);
    expect(parseSubThreadMessage('[[th:invalid]]\nhi')).toBeNull();
  });

  test('groups and sorts replies chronologically by root message id', () => {
    const messages = [
      { id: 'msg_root', time: 100, t: '親メッセージ' },
      { id: 'msg_r2', time: 300, t: formatSubThreadMessage('msg_root', '2番目') },
      { id: 'msg_r1', time: 200, t: formatSubThreadMessage('msg_root', '1番目') },
      { id: 'msg_self', time: 250, t: formatSubThreadMessage('msg_self', '自己参照は無視') },
    ];
    const grouped = groupSubThreadReplies(messages, (m) => m.t);
    expect(grouped.get('msg_root')?.map((m) => m.id)).toEqual(['msg_r1', 'msg_r2']);
    expect(grouped.get('msg_self')).toBeUndefined();
  });
});
