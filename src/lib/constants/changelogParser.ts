export interface ChangelogItem {
  lead?: string;
  text: string;
}

export interface ChangelogSection {
  heading: string;
  version: string;
  date?: string;
  items: ChangelogItem[];
}

function stripInlineCode(value: string): string {
  return value.replace(/`([^`]+)`/g, '$1').trim();
}

export function parseChangelogMarkdown(markdown: string): ChangelogSection[] {
  if (!markdown || typeof markdown !== 'string') return [];

  const lines = markdown.split(/\r?\n/);
  const sections: ChangelogSection[] = [];
  let current: ChangelogSection | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('## ')) {
      const heading = line.slice(3).trim();
      if (!heading) continue;
      const versionMatch = heading.match(/^(v?\d+\.\d+\.\d+(?:\.\d+)?(?:\s*\([^)]+\))?)\s*(?:-\s*(.+))?$/i);
      const version = versionMatch ? versionMatch[1].trim() : heading;
      const date = versionMatch && versionMatch[2] ? versionMatch[2].trim() : undefined;
      current = {
        heading,
        version,
        ...(date ? { date } : {}),
        items: [],
      };
      sections.push(current);
      continue;
    }

    if (current && (line.startsWith('- ') || line.startsWith('* '))) {
      const content = line.slice(2).trim();
      if (!content) continue;
      const boldLeadMatch = content.match(/^\*\*(.+?)\*\*\s*[:：]\s*(.+)$/);
      if (boldLeadMatch) {
        current.items.push({
          lead: stripInlineCode(boldLeadMatch[1]),
          text: stripInlineCode(boldLeadMatch[2]),
        });
      } else {
        current.items.push({
          text: stripInlineCode(content.replace(/\*\*(.+?)\*\*/g, '$1')),
        });
      }
    }
  }

  return sections.filter((s) => s.items.length > 0);
}
