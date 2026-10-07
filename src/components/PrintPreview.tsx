import { useMemo } from 'react';
import type { LevelBoard } from '../core/types';
import type { Orientation } from '../config/variants';
import { LEVELS_PER_PAGE } from '../config/variants';
import { boardAspect, boardMarkup } from '../render/board';
import { pageCount, pageGeometry, placementFor } from '../pdf/geometry';
import { useT } from '../i18n';

/**
 * Print preview.
 *
 * Draws the pages using `placements()` and `pageGeometry()` — the very functions
 * the PDF exporter uses — so what a parent sees here is a true scale model of
 * the file they will download, including the 2 × 2 landscape arrangement that
 * becomes two centred boards per A5 half after one fold.
 */

const PREVIEW_WIDTH_PX = 520;

export function PrintPreview({
  boards,
  orientation,
}: {
  boards: LevelBoard[];
  orientation: Orientation;
}) {
  const { t } = useT();
  const page = pageGeometry(orientation);
  const scale = PREVIEW_WIDTH_PX / page.width;
  const pages = useMemo(
    () => pageCount(boards.length, orientation),
    [boards.length, orientation],
  );

  if (boards.length === 0) {
    return (
      <div className="print-preview is-empty">
        <p className="muted">{t('setup.empty')}</p>
      </div>
    );
  }

  return (
    <div className="print-preview">
      <p className="print-preview__note muted">{t('preview.print_note')}</p>
      {Array.from({ length: pages }, (_, pageIndex) => {
        const slice = boards.slice(
          pageIndex * LEVELS_PER_PAGE[orientation],
          (pageIndex + 1) * LEVELS_PER_PAGE[orientation],
        );
        return (
          <figure className="print-page" key={pageIndex}>
            <div
              className="print-page__paper"
              style={{
                width: `${page.width * scale}px`,
                height: `${page.height * scale}px`,
              }}
            >
              {slice.map((board, i) => {
                const spot = placementFor(orientation, boardAspect(board), i);
                if (!spot) return null;
                return (
                  <div
                    key={board.id}
                    className="print-page__board"
                    style={{
                      left: `${spot.x * scale}px`,
                      top: `${spot.y * scale}px`,
                      width: `${spot.width * scale}px`,
                      height: `${spot.height * scale}px`,
                    }}
                    // eslint-disable-next-line react/no-danger
                    dangerouslySetInnerHTML={{ __html: boardMarkup(board) }}
                  />
                );
              })}
            </div>
            <figcaption className="muted">
              {t('preview.page', { current: pageIndex + 1, totalCount: pages })}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
