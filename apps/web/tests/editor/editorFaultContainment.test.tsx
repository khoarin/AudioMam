import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditorErrorBoundary } from '@features/editor/EditorErrorBoundary';

function Exploding(): never {
  throw new Error('decode blew up');
}

// React logs caught render errors to console.error — silence it for this expected-throw test.
let spy: ReturnType<typeof vi.spyOn>;
afterEach(() => spy?.mockRestore());

describe('EditorErrorBoundary (FR-018 fault containment)', () => {
  it('contains a child fault and keeps the surrounding shell mounted', () => {
    spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    renderWithProviders(
      <div>
        <div data-testid="shell-sibling">browse / import / search still here</div>
        <EditorErrorBoundary>
          <Exploding />
        </EditorErrorBoundary>
      </div>,
    );

    // Fault is caught → localized fallback shown inside the boundary.
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/the editor hit a problem/i)).toBeInTheDocument();
    // The rest of the shell is untouched.
    expect(screen.getByTestId('shell-sibling')).toBeInTheDocument();
  });

  it('renders children normally when nothing throws', () => {
    renderWithProviders(
      <EditorErrorBoundary>
        <div data-testid="ok">editor content</div>
      </EditorErrorBoundary>,
    );
    expect(screen.getByTestId('ok')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
