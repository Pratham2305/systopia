import { describe, expect, it } from 'vitest';
import { renderCreditsMarkdown } from './gen-credits';

describe('gen-credits', () => {
  it('renders a markdown table with license and source URLs', () => {
    const md = renderCreditsMarkdown({
      schema: 1,
      assets: [
        {
          name: 'Test Font',
          category: 'font',
          author: 'Author',
          sourceUrl: 'https://example.com/font',
          license: 'OFL-1.1',
          notes: 'Body font',
        },
      ],
    });

    expect(md).toContain('# Credits & Third-Party Attributions');
    expect(md).toContain(
      '| Test Font | font | Author | `OFL-1.1` | [Link](https://example.com/font) | Body font |',
    );
  });
});
