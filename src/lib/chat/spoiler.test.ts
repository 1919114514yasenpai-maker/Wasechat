import {
  SPOILER_IMAGE_MARKER,
  encodeSpoilerImageText,
  formatSpoilerPreview,
  hasSpoilerText,
  parseSpoilerImageText,
  splitSpoilerSegments,
  wrapSelectionWithSpoiler,
} from './spoiler';

describe('spoiler helpers', () => {
  test('splits single and multiple ||spoiler|| spans', () => {
    expect(splitSpoilerSegments('結末は||犯人は執事||でした！')).toEqual([
      { text: '結末は', spoiler: false },
      { text: '犯人は執事', spoiler: true },
      { text: 'でした！', spoiler: false },
    ]);

    expect(splitSpoilerSegments('||A|| と ||B\nC||')).toEqual([
      { text: 'A', spoiler: true },
      { text: ' と ', spoiler: false },
      { text: 'B\nC', spoiler: true },
    ]);
  });

  test('ignores unmatched, empty, or whitespace-only markers', () => {
    expect(splitSpoilerSegments('||未閉じのまま')).toEqual([
      { text: '||未閉じのまま', spoiler: false },
    ]);
    expect(splitSpoilerSegments('空||||テスト')).toEqual([
      { text: '空||||テスト', spoiler: false },
    ]);
    expect(splitSpoilerSegments('空白||   ||テスト')).toEqual([
      { text: '空白||   ||テスト', spoiler: false },
    ]);
    expect(hasSpoilerText('通常テキスト')).toBe(false);
    expect(hasSpoilerText('||   ||')).toBe(false);
    expect(hasSpoilerText('||ネタバレ||')).toBe(true);
  });

  test('wraps selected range with spoiler delimiters', () => {
    expect(wrapSelectionWithSpoiler('これは秘密です', 3, 5)).toEqual({
      nextText: 'これは||秘密||です',
      nextStart: 5,
      nextEnd: 7,
    });
    expect(wrapSelectionWithSpoiler('前', 1, 1)).toEqual({
      nextText: '前||||',
      nextStart: 3,
      nextEnd: 3,
    });
  });

  test('encodes and parses spoiler image marker cleanly', () => {
    expect(encodeSpoilerImageText('', true)).toBe(SPOILER_IMAGE_MARKER);
    expect(encodeSpoilerImageText('感想です', true)).toBe(`${SPOILER_IMAGE_MARKER}\n感想です`);
    expect(encodeSpoilerImageText(`${SPOILER_IMAGE_MARKER}\n二重防止`, true)).toBe(
      `${SPOILER_IMAGE_MARKER}\n二重防止`
    );
    expect(encodeSpoilerImageText('普通', false)).toBe('普通');

    expect(parseSpoilerImageText(SPOILER_IMAGE_MARKER)).toEqual({
      isSpoilerImage: true,
      bodyText: '',
    });
    expect(parseSpoilerImageText(`${SPOILER_IMAGE_MARKER}\n本文`)).toEqual({
      isSpoilerImage: true,
      bodyText: '本文',
    });
    expect(parseSpoilerImageText(`${SPOILER_IMAGE_MARKER}\r\n本文`)).toEqual({
      isSpoilerImage: true,
      bodyText: '本文',
    });
    expect(parseSpoilerImageText('通常メッセージ')).toEqual({
      isSpoilerImage: false,
      bodyText: '通常メッセージ',
    });
  });

  test('formats spoiler preview without leaking spoiler body', () => {
    expect(formatSpoilerPreview(`${SPOILER_IMAGE_MARKER}\n結論は||これ||`)).toBe('結論は[ネタバレ]');
  });
});
