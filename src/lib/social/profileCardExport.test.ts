import {
  buildProfileCardFilename,
  buildProfileCardShareUrl,
  buildProfileCardSvg,
  collectUserProfileCardData,
  normalizeProfileCardData,
} from './profileCardExport';

describe('profileCardExport', () => {
  test('collectUserProfileCardData aggregates badges, economy stats, and blog counts', () => {
    const user = {
      id: 'alice',
      name: 'Alice',
      statusMsg: 'Hello Wasechat',
      isOfficial: true,
      isOfficialVerified: true,
      coins: 1250,
      unlockedFrames: { f1: true, f2: true },
      unlockedStickers: { s1: true },
      unlockedThemes: { t1: true },
    };
    const blogs = [
      { id: 'b1', u: 'alice', cheerTotal: 80 },
      { id: 'b2', u: 'bob', isCollaborative: true, collaborators: ['alice'], cheerTotal: 40 },
      { id: 'b3', u: 'charlie', cheerTotal: 999 },
    ];
    const tweets = [
      { id: 'tw1', u: 'alice', cheerTotal: 25 },
      { id: 'tw2', u: 'alice', isAnonymous: true, cheerTotal: 500 },
      { id: 'tw3', u: 'bob', cheerTotal: 10 },
    ];

    const data = collectUserProfileCardData({
      user,
      blogs,
      tweets,
      followersCount: 18,
      followingCount: 9,
      adminUsers: ['alice'],
      theme: 'dusk',
    });

    expect(data.id).toBe('alice');
    expect(data.blogCount).toBe(2);
    expect(data.tweetCount).toBe(1);
    expect(data.coins).toBe(1250);
    expect(data.ownedItemsCount).toBe(4);
    expect(data.cheerTotal).toBe(145);
    expect(data.badges).toEqual(expect.arrayContaining(['公式認証', '管理者', 'ブロガー', 'サポーター']));
    expect(data.theme).toBe('dusk');
  });

  test('buildProfileCardSvg escapes XML/XSS safely and renders key metrics', () => {
    const svg = buildProfileCardSvg({
      id: 'evil_user',
      displayName: '<script>alert(1)</script>',
      statusMsg: 'A & B "quoted"',
      badges: ['<img src=x>'],
      coins: 300,
      blogCount: 5,
      cheerTotal: 90,
      followersCount: 12,
      theme: 'paper',
    });

    expect(svg).toContain('width="1200" height="630"');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(svg).toContain('A &amp; B &quot;quoted&quot;');
    expect(svg).toContain('300');
    expect(svg).toContain('5');
  });

  test('buildProfileCardShareUrl and buildProfileCardFilename produce clean URLs and names', () => {
    const norm = normalizeProfileCardData({ id: 'Alice_01', coins: -5, blogCount: 3 });
    expect(norm.coins).toBe(0);
    expect(norm.blogCount).toBe(3);

    const url = buildProfileCardShareUrl(
      { id: 'alice', displayName: 'Alice', coins: 500, blogCount: 4, theme: 'indigo' },
      'https://wasechat.example'
    );
    expect(url.startsWith('https://wasechat.example/share/profile?')).toBe(true);
    expect(url).toContain('id=alice');
    expect(url).toContain('blogs=4');
    expect(url).toContain('coins=500');

    expect(buildProfileCardFilename({ id: 'Alice!@#' }, 'png')).toBe('wasechat-profile-alice---.png');
  });
});
