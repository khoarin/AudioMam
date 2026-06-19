import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The design-token contract (specs/003-ui-foundation-theme/contracts/design-tokens.md):
// every token below MUST be defined for BOTH light (:root) and dark ([data-theme='dark']).
// AA contrast (SC-004/SC-011) is verified against real rendering by the Playwright @axe-core audit
// in both themes (jsdom cannot compute color contrast); this suite verifies token *presence* and
// that new color tokens are exposed to Tailwind via the `@theme inline` block.

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

function block(selector: string): string {
  // Grab the first `<selector> { ... }` body (tokens use single-quoted attribute selectors).
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`Could not find CSS block for selector: ${selector}`);
  return match[1];
}

const light = block(':root');
const dark = block("[data-theme='dark']");

const ACCENT = ['--primary', '--primary-foreground', '--ring'];
const STATUS = [
  '--destructive',
  '--destructive-foreground',
  '--success',
  '--success-foreground',
  '--warning',
  '--warning-foreground',
  '--info',
  '--info-foreground',
];
const EDITOR = [
  '--editor-surface-1',
  '--editor-surface-2',
  '--editor-surface-3',
  '--track',
  '--clip',
  '--clip-selected',
  '--marker',
  '--automation',
  '--state-arm',
  '--state-solo',
  '--state-mute',
  '--state-record',
  '--waveform',
  '--meter-low',
  '--meter-mid',
  '--meter-high',
  '--playhead',
];

describe('design tokens', () => {
  describe.each([
    ['light (:root)', light],
    ['dark ([data-theme=dark])', dark],
  ])('%s', (_name, body) => {
    it.each(ACCENT)('defines accent token %s', (token) => {
      expect(body).toContain(`${token}:`);
    });
    it.each(STATUS)('defines status token %s', (token) => {
      expect(body).toContain(`${token}:`);
    });
    it.each(EDITOR)('defines editor-ready token %s', (token) => {
      expect(body).toContain(`${token}:`);
    });
  });

  it('exposes the new status colors to Tailwind via @theme inline', () => {
    for (const t of ['--color-success', '--color-warning', '--color-info']) {
      expect(css).toContain(`${t}:`);
    }
  });

  it('exposes the editor-ready tokens to Tailwind via @theme inline (Sprint 3A consumes them)', () => {
    // The editor shell composes from these utilities (bg-editor-surface-1, bg-track, bg-clip[-selected],
    // bg-meter-low/mid/high, …); each must be mapped under @theme inline so Tailwind generates them.
    const editorColorTokens = [
      '--color-editor-surface-1',
      '--color-editor-surface-2',
      '--color-editor-surface-3',
      '--color-track',
      '--color-clip',
      '--color-clip-selected',
      '--color-state-arm',
      '--color-state-solo',
      '--color-state-mute',
      '--color-state-record',
      '--color-waveform',
      '--color-meter-low',
      '--color-meter-mid',
      '--color-meter-high',
      '--color-playhead',
    ];
    for (const t of editorColorTokens) {
      expect(css).toContain(`${t}:`);
    }
  });

  it('keeps the blue accent chromatic (primary has non-zero oklch chroma in light)', () => {
    // oklch(L C H) — the accent must carry hue/chroma, not be a neutral grayscale value (C=0).
    const primary = light.match(/--primary:\s*oklch\(([^)]+)\)/);
    expect(primary, 'expected --primary to use oklch()').toBeTruthy();
    const chroma = Number(primary![1].trim().split(/\s+/)[1]);
    expect(chroma).toBeGreaterThan(0);
  });
});
