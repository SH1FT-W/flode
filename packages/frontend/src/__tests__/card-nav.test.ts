import { describe, expect, it } from 'vitest';
import { cardTowards } from '../card-nav';

/** Two triggers above each other, then a card with two branches beside it. */
const cards = [
  { id: 'top', position: { x: 0, y: 0 } },
  { id: 'bottom', position: { x: 0, y: 140 } },
  { id: 'block', position: { x: 360, y: 60 } },
  { id: 'yes', position: { x: 720, y: 0 } },
  { id: 'no', position: { x: 720, y: 140 } },
];

describe('cardTowards', () => {
  it('leads along the flow and back', () => {
    expect(cardTowards(cards, 'top', 'ArrowRight')).toBe('block');
    expect(cardTowards(cards, 'block', 'ArrowRight')).toBe('yes');
    expect(cardTowards(cards, 'no', 'ArrowLeft')).toBe('block');
  });

  it('goes up and down within a column, never over to the next one', () => {
    expect(cardTowards(cards, 'top', 'ArrowDown')).toBe('bottom');
    expect(cardTowards(cards, 'no', 'ArrowUp')).toBe('yes');
    expect(cardTowards(cards, 'bottom', 'ArrowDown')).toBeUndefined();
  });

  it('takes cards a few pixels off for one column', () => {
    const moved = cards.map((card) =>
      card.id === 'bottom' ? { ...card, position: { x: 20, y: 140 } } : card
    );
    expect(cardTowards(moved, 'top', 'ArrowRight')).toBe('block');
  });

  it('is quiet at the edge, for other keys and unknown cards', () => {
    expect(cardTowards(cards, 'yes', 'ArrowRight')).toBeUndefined();
    expect(cardTowards(cards, 'top', 'Tab')).toBeUndefined();
    expect(cardTowards(cards, 'gone', 'ArrowRight')).toBeUndefined();
  });
});
