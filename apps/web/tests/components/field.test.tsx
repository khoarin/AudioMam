import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Field } from '@components/Field';
import { renderWithTheme } from '../test-utils';
import { expectNoA11yViolations } from '../a11y/axe-helper';

describe('Field', () => {
  it('associates a help hint with the input', () => {
    renderWithTheme(<Field label="Name" help="Your display name" />);
    const input = screen.getByLabelText('Name');
    const help = screen.getByText('Your display name');
    expect(input).toHaveAttribute('aria-describedby', help.id);
  });

  it('shows an error using the status token and announces it', () => {
    renderWithTheme(<Field label="Name" error="Name is required" />);
    const input = screen.getByLabelText('Name');
    const error = screen.getByRole('alert');
    expect(error).toHaveTextContent('Name is required');
    expect(error).toHaveClass('text-destructive');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', error.id);
  });

  it('has no accessibility violations', async () => {
    const { container } = renderWithTheme(<Field label="Name" help="hint" />);
    await expectNoA11yViolations(container);
  });
});
