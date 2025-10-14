/// <reference types="@testing-library/jest-dom" />

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from './App';

const STORAGE_KEY = 'snake-roster-v1';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('App roster interactions', () => {
  it('toggles cells, updates analytics, and persists to storage', () => {
    const { unmount } = render(<App />);
    const cell = screen.getByLabelText('Player 1 period 1');
    expect(cell).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cell);
    expect(cell).toHaveAttribute('aria-pressed', 'true');

    const stored = window.localStorage.getItem(STORAGE_KEY);
    expect(stored).not.toBeNull();

    expect(screen.getByText(/Power 3/)).toBeInTheDocument();

    unmount();
    render(<App />);
    const hydratedCell = screen.getByLabelText('Player 1 period 1');
    expect(hydratedCell).toHaveAttribute('aria-pressed', 'true');
  });

  it('displays rule violations when exceeding max consecutive limit', async () => {
    render(<App />);
    const maxConsecutiveInput = screen.getByLabelText('Max Consecutive (All)');
    fireEvent.change(maxConsecutiveInput, { target: { value: '1' } });

    const firstCell = screen.getByLabelText('Player 1 period 1');
    const secondCell = screen.getByLabelText('Player 1 period 2');
    fireEvent.click(firstCell);
    fireEvent.click(secondCell);

    const violation = await screen.findByText(/^Player 1 plays 2 in a row/i);
    expect(violation).toBeInTheDocument();
  });

  it('supports arrow-key navigation and delete to clear', () => {
    render(<App />);
    const firstCell = screen.getByLabelText('Player 1 period 1');
    firstCell.focus();
    fireEvent.click(firstCell);
    expect(firstCell).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(firstCell, { key: 'ArrowRight' });
    const secondCell = screen.getByLabelText('Player 1 period 2');
    expect(secondCell).toHaveFocus();

    fireEvent.keyDown(secondCell, { key: 'ArrowDown' });
    const nextRowCell = screen.getByLabelText('Player 2 period 2');
    expect(nextRowCell).toHaveFocus();

    firstCell.focus();
    fireEvent.keyDown(firstCell, { key: 'Delete' });
    expect(firstCell).toHaveAttribute('aria-pressed', 'false');
  });

  it('applies assignment presets and updates the board', async () => {
    render(<App />);
    const presetSelect = screen.getByLabelText('Rule preset');
    fireEvent.change(presetSelect, { target: { value: 'random-assign' } });

    const activeCells = await screen.findAllByRole('button', { pressed: true });
    expect(activeCells.length).toBeGreaterThan(0);
    expect(screen.getAllByText('Preset applied: Random assignment').length).toBeGreaterThan(0);
  });
});
