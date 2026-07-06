import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * US3 / FR-006 / §VIII / contract C4. The dock theme maps Dockview's `--dv-*` variables to the app's
 * semantic design tokens — never raw hex or forked CSS — so the dock follows the app's light/dark theme
 * (the tokens switch on `[data-theme]`). Live theme-toggle paint is verified in Playwright.
 */
const css = readFileSync(resolve(process.cwd(), 'src/styles/dockview-theme.css'), 'utf8');

describe('dock theme maps --dv-* to semantic tokens (FR-006/§VIII)', () => {
  it('assigns colour-bearing --dv-* variables from var() tokens', () => {
    const assignments = css.match(/--dv-[\w-]+:\s*[^;]+;/g) ?? [];
    expect(assignments.length).toBeGreaterThan(0);
    const colourLike = assignments.filter((line) =>
      /(color|background|border|shadow|outline)/i.test(line),
    );
    expect(colourLike.length).toBeGreaterThan(0);
    for (const line of colourLike) {
      expect(line).toMatch(/var\(--/);
    }
  });

  it('never hard-codes a hex colour (no raw palette / forked CSS)', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
