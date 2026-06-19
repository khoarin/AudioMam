import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import { EditorApp } from '@features/editor/EditorApp';

// SC-001: with the editor as the home, all named regions are present and laid out coherently.
describe('Editor layout — named regions', () => {
  it('renders the editor header with the desktop menu bar', () => {
    renderWithProviders(<EditorApp />);
    expect(screen.getByRole('menubar', { name: /editor menu bar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /account menu/i })).toBeInTheDocument();
  });

  it('renders the toolbar / transport bar', () => {
    renderWithProviders(<EditorApp />);
    expect(screen.getByRole('toolbar', { name: /transport/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record' })).toBeInTheDocument();
  });

  it('renders the timeline ruler and a track-lane area with mock tracks, headers and clips', () => {
    renderWithProviders(<EditorApp />);
    expect(screen.getByRole('img', { name: /timeline ruler/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /^timeline$/i })).toBeInTheDocument();
    expect(screen.getByText('Narration')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /clip intro/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /arm track narration/i })).toBeInTheDocument();
  });

  it('renders the waveform-canvas region in a "no audio loaded" state', () => {
    renderWithProviders(<EditorApp />);
    expect(screen.getByRole('region', { name: /waveform/i })).toBeInTheDocument();
    expect(screen.getByText(/no audio loaded/i)).toBeInTheDocument();
  });

  it('renders level meters at rest', () => {
    renderWithProviders(<EditorApp />);
    expect(screen.getByRole('region', { name: /level meters/i })).toBeInTheDocument();
    expect(screen.getAllByRole('meter').length).toBeGreaterThan(0);
  });
});
