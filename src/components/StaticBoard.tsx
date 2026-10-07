import { useMemo } from 'react';
import type { LevelBoard } from '../core/types';
import { boardMarkup } from '../render/board';

/**
 * A non-interactive board.
 *
 * Used for thumbnails and for the print preview, where the exact output of
 * `boardMarkup` — the same string the PDF exporter consumes — is the point.
 * All content is generated locally (labels come from the generator's own token
 * pool and are escaped by `boardMarkup`), so there is no untrusted input here.
 */
export function StaticBoard({
  board,
  className,
  title,
}: {
  board: LevelBoard;
  className?: string;
  title?: string;
}) {
  const markup = useMemo(() => boardMarkup(board, { title }), [board, title]);
  return (
    <div
      className={`static-board${className ? ` ${className}` : ''}`}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
