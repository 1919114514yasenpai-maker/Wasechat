import {
  buildBlogExcerpt,
  buildBlogMarkdown,
  buildBlogMarkdownFilename,
  buildBlogOgpImageUrl,
  buildBlogOgpShareUrl,
  buildBlogOgpSvg,
  escapeXml,
} from './blogExportAndOgp';

describe('blogExportAndOgp', () => {
  test('generates Markdown with YAML frontmatter including author and co-authors', () => {
    const md = buildBlogMarkdown(
      {
        id: 'blog_abc',
        title: '共同開発のコツ: "設計"',
        u: 'alice',
        isCollaborative: true,
        collaborators: ['bob', 'carol', 'alice'],
        listName: '開発ノート',
        challengeTag: 'weekly_dev',
        time: Date.UTC(2026, 11, 27, 12, 0, 0),
        content: '本文の1行目\n\n## 見出し\n内容です。',
      },
      { shareUrl: 'https://example.com/share/blog?id=blog_abc' }
    );
    expect(md).toContain('title: "共同開発のコツ: \\"設計\\""');
    expect(md).toContain('author: "@alice"');
    expect(md).toContain('  - "@bob"');
    expect(md).toContain('  - "@carol"');
    expect(md).toContain('category: "開発ノート"');
    expect(md).toContain('  - "weekly_dev"');
    expect(md).toContain('url: "https://example.com/share/blog?id=blog_abc"');
    expect(md).toContain('# 共同開発のコツ: "設計"');
    expect(md).toContain('本文の1行目');
  });

  test('builds sanitized markdown and png filenames', () => {
    expect(buildBlogMarkdownFilename({ id: 'b1', title: 'Hello / World: Test?' }, 'md')).toBe(
      'b1-Hello-World-Test.md'
    );
    expect(buildBlogMarkdownFilename({ title: '記事タイトル' }, 'png')).toBe('記事タイトル.png');
  });

  test('escapes untrusted text in dynamic SVG OGP output', () => {
    const svg = buildBlogOgpSvg({
      title: '<script>alert("xss")</script> & テスト',
      u: 'alice<bad>',
      isCollaborative: true,
      collaborators: ['bob'],
      listName: 'Tech',
      theme: 'paper',
    });
    expect(svg).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).toContain('共著: @bob');
    expect(svg).toContain('#f4f2ec');
    expect(escapeXml(`<a>"b"&'c'</a>`)).toBe('&lt;a&gt;&quot;b&quot;&amp;&#39;c&#39;&lt;/a&gt;');
  });

  test('builds valid share and image URLs with query parameters', () => {
    const imgUrl = buildBlogOgpImageUrl(
      { id: 'blog1', title: '新機能', u: 'alice', isCollaborative: true, collaborators: ['bob'] },
      'https://wasechat.example/'
    );
    const shareUrl = buildBlogOgpShareUrl(
      { id: 'blog1', title: '新機能', u: 'alice', isCollaborative: true, collaborators: ['bob'] },
      'https://wasechat.example'
    );
    expect(imgUrl.startsWith('https://wasechat.example/api/ogp/blog?')).toBe(true);
    expect(shareUrl.startsWith('https://wasechat.example/share/blog?')).toBe(true);
    const parsed = new URL(imgUrl);
    expect(parsed.searchParams.get('title')).toBe('新機能');
    expect(parsed.searchParams.get('author')).toBe('alice');
    expect(parsed.searchParams.get('coauthors')).toBe('bob');
  });

  test('strips markdown syntax when building excerpts', () => {
    expect(buildBlogExcerpt('# 見出し\n**太字**と[リンク](https://example.com)と`code`', 40)).toBe(
      '見出し 太字とリンクとcode'
    );
  });
});
