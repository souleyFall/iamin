import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('aperçu des liens partagés', () => {
  it.each(['index.html', 'demo/site/index.html'])(
    '%s a un titre et une image qui existe',
    (page) => {
      const html = readFileSync(page, 'utf8');
      expect(html).toContain('property="og:title"');
      const image = /property="og:image" content="https:\/\/iamin\.fr\/([^"]+)"/.exec(html)?.[1];
      expect(existsSync(`public/${image}`)).toBe(true);
    },
  );
});
