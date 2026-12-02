import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface CreditEntry {
  name: string;
  category: string;
  author: string;
  sourceUrl: string;
  license: string;
  notes?: string;
}

interface CreditsFile {
  schema: number;
  assets: CreditEntry[];
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const creditsPath = resolve(rootDir, 'credits.json');
const outputPath = resolve(rootDir, 'CREDITS.md');

export function renderCreditsMarkdown(data: CreditsFile): string {
  const lines: string[] = [
    '# Credits & Third-Party Attributions',
    '',
    '> Auto-generated from [`credits.json`](./credits.json) via `pnpm credits:gen`. Do not edit manually.',
    '',
    'Systopia uses only free, permissively licensed open-source dependencies, fonts, and assets.',
    '',
    '| Asset | Category | Author | License | Source | Notes |',
    '|---|---|---|---|---|---|',
  ];

  for (const item of data.assets) {
    lines.push(
      `| ${item.name} | ${item.category} | ${item.author} | \`${item.license}\` | [Link](${item.sourceUrl}) | ${item.notes ?? ''} |`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const raw = readFileSync(creditsPath, 'utf8');
  const parsed = JSON.parse(raw) as CreditsFile;
  writeFileSync(outputPath, renderCreditsMarkdown(parsed), 'utf8');
  console.log(`Generated ${outputPath} with ${parsed.assets.length} entries.`);
}
