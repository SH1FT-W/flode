import type { Point } from './branch-view';
import { NODE_HEIGHT, NODE_WIDTH } from './flow-model';

/** The arrow keys, as the way they point on the canvas. */
const ARROWS: Record<string, { along: keyof Point; sign: 1 | -1 }> = {
  ArrowRight: { along: 'x', sign: 1 },
  ArrowLeft: { along: 'x', sign: -1 },
  ArrowDown: { along: 'y', sign: 1 },
  ArrowUp: { along: 'y', sign: -1 },
};

/** Closer than this it is the same column / row: cards of a stack moved by a few pixels. */
const MIN_AHEAD = { x: NODE_WIDTH / 2, y: NODE_HEIGHT / 2 };

/** A card off to the side counts as this much further away than one straight ahead. */
const SIDEWAYS = 2;

/**
 * The card an arrow key leads to from card `from`: the nearest one lying that
 * way, cards straight ahead first. `undefined` for any other key, or when
 * nothing lies that way.
 */
export function cardTowards(
  cards: readonly { id: string; position: Point }[],
  from: string,
  key: string
): string | undefined {
  const arrow = ARROWS[key];
  const start = cards.find((card) => card.id === from)?.position;
  if (!arrow || !start) return undefined;
  const across = arrow.along === 'x' ? 'y' : 'x';
  let nearest: { id: string; distance: number } | undefined;
  for (const { id, position } of cards) {
    const ahead = (position[arrow.along] - start[arrow.along]) * arrow.sign;
    const aside = Math.abs(position[across] - start[across]);
    // ↑↓ stay in the column.
    if (
      id === from ||
      ahead < MIN_AHEAD[arrow.along] ||
      (arrow.along === 'y' && aside > ahead * SIDEWAYS)
    )
      continue;
    const distance = ahead + aside * SIDEWAYS;
    if (!nearest || distance < nearest.distance) nearest = { id, distance };
  }
  return nearest?.id;
}
