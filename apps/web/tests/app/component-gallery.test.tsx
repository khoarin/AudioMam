import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { TooltipProvider } from '@components/ui/tooltip';
import { ComponentGallery } from '@app/ComponentGallery';
import { Button } from '@components/ui/button';
import { Card } from '@components/ui/card';
import { renderWithTheme } from '../test-utils';

const CATEGORIES = [
  'Buttons',
  'Inputs',
  'Panels',
  'Lists',
  'Dialogs',
  'Notifications',
  'Tabs',
  'Menus',
  'Tooltips',
];

describe('ComponentGallery (US3b)', () => {
  it('shows every committed category in both themes', () => {
    renderWithTheme(
      <TooltipProvider>
        <ComponentGallery />
      </TooltipProvider>,
    );
    // One light sub-tree and one dark sub-tree.
    expect(screen.getByTestId('gallery-light')).toBeInTheDocument();
    expect(screen.getByTestId('gallery-dark')).toBeInTheDocument();
    // Each category region appears once per theme → at least twice.
    for (const name of CATEGORIES) {
      expect(screen.getAllByRole('region', { name }).length).toBeGreaterThanOrEqual(2);
    }
  });

  // C1 (FR-009/SC-009): the same shared component renders identically in two different parent layouts.
  it('renders a shared component identically regardless of parent layout', () => {
    const { container } = renderWithTheme(
      <>
        <div className="flex">
          <Button data-testid="a">Save</Button>
        </div>
        <section className="grid">
          <Card>
            <Button data-testid="b">Save</Button>
          </Card>
        </section>
      </>,
    );
    const a = container.querySelector('[data-testid="a"]')!;
    const b = container.querySelector('[data-testid="b"]')!;
    expect(a.className).toBe(b.className);
  });
});
