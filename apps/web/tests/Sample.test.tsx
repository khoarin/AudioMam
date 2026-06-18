import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Sample } from '../src/features/sample/Sample';
import { renderWithProviders } from './test-utils';

describe('Sample', () => {
  it('shows the result after running the sample operation', async () => {
    renderWithProviders(<Sample onSignOut={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run sample operation' }));

    expect(await screen.findByText(/pong/)).toBeInTheDocument();
  });
});
