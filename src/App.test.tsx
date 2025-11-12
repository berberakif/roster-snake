/// <reference types="@testing-library/jest-dom" />

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
  it('toggles cells and persists to storage', () => {
    const { unmount } = render(<App />);
    const cell = screen.getByLabelText('Player 1 period 1');
    const initialState = cell.getAttribute('aria-pressed');

    fireEvent.click(cell);
    const toggledState = cell.getAttribute('aria-pressed');
    expect(toggledState).not.toBe(initialState);
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    unmount();
    render(<App />);
    const hydratedCell = screen.getByLabelText('Player 1 period 1');
    expect(hydratedCell).toHaveAttribute('aria-pressed', toggledState ?? 'false');
  });

  it('supports arrow-key navigation and delete to clear', () => {
    render(<App />);
    const firstCell = screen.getByLabelText('Player 1 period 1');
    firstCell.focus();
    if (firstCell.getAttribute('aria-pressed') !== 'true') {
      fireEvent.click(firstCell);
    }
    expect(firstCell).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(firstCell, { key: 'ArrowRight' });
    expect(screen.getByLabelText('Player 1 period 2')).toHaveFocus();

    fireEvent.keyDown(screen.getByLabelText('Player 1 period 2'), { key: 'ArrowDown' });
    expect(screen.getByLabelText('Player 2 period 2')).toHaveFocus();

    fireEvent.keyDown(firstCell, { key: 'Delete' });
    expect(firstCell).toHaveAttribute('aria-pressed', 'false');
  });

  it('limits injured selections to two players', () => {
    render(<App />);
    const injuryGroup = screen.getByRole('group', { name: /Injured players/i });
    const injuryButtons = within(injuryGroup).getAllByRole('button');

    fireEvent.click(injuryButtons[0]);
    fireEvent.click(injuryButtons[1]);
    fireEvent.click(injuryButtons[2]);

    expect(injuryButtons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(injuryButtons[1]).toHaveAttribute('aria-pressed', 'true');
    expect(injuryButtons[2]).toHaveAttribute('aria-pressed', 'false');
  });

  it('supports undoing the last change', () => {
    render(<App />);
    const cell = screen.getByLabelText('Player 1 period 1');
    const originalState = cell.getAttribute('aria-pressed') ?? 'false';
    fireEvent.click(cell);
    expect(cell).not.toHaveAttribute('aria-pressed', originalState);

    const undoButton = screen.getByRole('button', { name: /Undo/i });
    expect(undoButton).not.toBeDisabled();
    fireEvent.click(undoButton);
    expect(cell).toHaveAttribute('aria-pressed', originalState);
  });

  it('builds a random rotation from the settings panel', async () => {
    render(<App />);
    const randomButton = screen.getByRole('button', { name: /Random rotation/i });
    fireEvent.click(randomButton);

    const status = await screen.findByText(/Created a fresh random rotation/i);
    expect(status).toBeInTheDocument();

    const activeCells = await screen.findAllByRole('button', { pressed: true });
    expect(activeCells.length).toBeGreaterThan(0);
  });
});
