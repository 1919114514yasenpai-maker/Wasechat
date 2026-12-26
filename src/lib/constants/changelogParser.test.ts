import fs from 'fs';
import path from 'path';
import { parseChangelogMarkdown } from './changelogParser';
import { APP_VERSION_BETA } from './appVersion';

describe('parseChangelogMarkdown', () => {
  test('parses the repository CHANGELOG.md including the current beta version', () => {
    const changelogPath = path.resolve(process.cwd(), 'CHANGELOG.md');
    const raw = fs.readFileSync(changelogPath, 'utf-8');
    const sections = parseChangelogMarkdown(raw);

    expect(sections.length).toBeGreaterThanOrEqual(3);
    expect(sections[0].version).toContain(APP_VERSION_BETA);
    expect(sections[0].items.length).toBeGreaterThanOrEqual(2);
    expect(sections[0].items[0].lead).toBeTruthy();
    expect(sections[0].items[0].text).toBeTruthy();
  });

  test('handles empty input, plain bullets, and inline code spans safely', () => {
    expect(parseChangelogMarkdown('')).toEqual([]);

    const sample = [
      '# Changelog',
      '',
      '## v1.0.3.12 (Beta) - 2026-12-25',
      '- **Rule update**: Removed `webrtc_calls` rule cleanly',
      '- Plain **entry** with `code`',
      '',
      '## Empty Section',
    ].join('\n');

    const parsed = parseChangelogMarkdown(sample);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].version).toBe('v1.0.3.12 (Beta)');
    expect(parsed[0].date).toBe('2026-12-25');
    expect(parsed[0].items).toEqual([
      { lead: 'Rule update', text: 'Removed webrtc_calls rule cleanly' },
      { text: 'Plain entry with code' },
    ]);
  });
});
