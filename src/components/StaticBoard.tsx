import { useMemo } from 'react';
import type { LevelBoard } from '../core/types';
import { boardMarkup } from '../render/board';

/**
 * A non-interactive board.
 *
 * Used for the thumbnail in the board list and for the board preview on the
 * setup screen, where the exact output of `boardMarkup` — the same string the
 * PDF exporter consumes — is the point. All content is generated locally (labels
 * come from the generator's own token pool and are escaped by `boardMarkup`),
 * so there is no untrusted input here.
 */
export function StaticBoard({ board }: { board: LevelBoard }) {
  const markup = useMemo(() => boardMarkup(board), [board]);
  return (
    <div
      className="static-board"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
