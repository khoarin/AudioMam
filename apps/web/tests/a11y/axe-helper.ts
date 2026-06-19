import { axe } from 'vitest-axe';
import { expect } from 'vitest';

/**
 * Run axe against a rendered container and assert zero accessibility violations.
 *
 * NOTE: in jsdom, axe's `color-contrast` rule cannot run (no layout/computed paint), so it is
 * disabled here — contrast (SC-004) is verified against real rendering by the Playwright `@axe-core`
 * audit in both themes (see apps/web/e2e). This helper catches roles, labels, names, and ARIA misuse.
 */
export async function expectNoA11yViolations(container: Element): Promise<void> {
  const results = await axe(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  const violations = results.violations ?? [];
  const summary = violations
    .map((v) => `• ${v.id} (${v.impact ?? 'n/a'}): ${v.help} — ${v.nodes.length} node(s)`)
    .join('\n');
  expect(violations, `Accessibility violations:\n${summary}`).toHaveLength(0);
}
