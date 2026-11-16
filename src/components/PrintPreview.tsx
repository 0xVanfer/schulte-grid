import { useEffect, useMemo, useRef, useState } from 'react';
import type { LevelBoard } from '../core/types';
import type { Orientation } from '../config/variants';
import { boardAspect, boardMarkup } from '../render/board';
import { pageCount, pageGeometry, placementFor, type BoardsPerPage } from '../pdf/geometry';
import { useT } from '../i18n';

/**
 * Print preview.
 *
 * Draws the pages using `placements()` and `pageGeometry()` — the very functions
 * the PDF exporter uses — so what a parent sees here is a true scale model of
 * the file they will download, including the 2 × 2 landscape arrangement that
 * becomes two centred boards per A5 half after one fold.
 *
 * The page scale follows the space the panel offers, so the preview fills
 * whatever the layout gives it instead of forcing the document to scroll
 * sideways.
 */

/** Never wider than this — beyond it the page is bigger than the screen. */
const PREVIEW_MAX_WIDTH = 520;
/** Below this the preview stops being readable. */
const PREVIEW_MIN_WIDTH = 240;
/** Tallest a previewed page may get before it is scaled down. */
const PREVIEW_MAX_HEIGHT = 760;
const PREVIEW_MIN_HEIGHT = 200;
/**
 * Space the preview panel keeps for the header, the button bar and the history
 * below it, so a previewed page still fits the screen.
 */
const PREVIEW_CHROME = 330;
/** Room left for the page stack's scrollbar, so the page never overflows it. */
const SCROLLBAR_ROOM = 16;

export function PrintPreview({
  boards,
  orientation,
  perPage,
}: {
  boards: LevelBoard[];
  orientation: Orientation;
  perPage: BoardsPerPage;
}) {
  const { t } = useT();
  const page = pageGeometry(orientation);
  const pages = useMemo(
    () => pageCount(boards.length, perPage),
    [boards.length, perPage],
  );

  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({
    width: PREVIEW_MAX_WIDTH,
    height: PREVIEW_MAX_HEIGHT,
  });

  /**
   * Track the space the panel offers.
   *
   * The width is measured from the panel, **not** from the scrolling page
   * stack: a scrollbar appearing inside the stack would narrow it, the page
   * would shrink, the stack would get shorter — and the scrollbar would
   * disappear again, for ever. Measuring outside the scroller makes that
   * impossible.
   *
   * The height comes from the viewport, which never moves on its own.
   */
  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const measure = () => {
      const available = node.clientWidth - SCROLLBAR_ROOM;
      if (available <= 0) return;
      setBox({
        width: Math.max(PREVIEW_MIN_WIDTH, Math.min(PREVIEW_MAX_WIDTH, available)),
        height: Math.max(
          PREVIEW_MIN_HEIGHT,
          Math.min(PREVIEW_MAX_HEIGHT, window.innerHeight - PREVIEW_CHROME),
        ),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const scale = Math.min(box.width / page.width, box.height / page.height);

  if (boards.length === 0) {
    return (
      <div className="print-preview is-empty">
        <p className="muted">{t('setup.empty')}</p>
      </div>
    );
  }

  return (
    <div className="print-preview" ref={frameRef}>
      <p className="print-preview__note muted">{t('preview.print_note')}</p>
      <div className="print-preview__pages" style={{ maxHeight: `${box.height}px` }}>
        {Array.from({ length: pages }, (_, pageIndex) => {
          const slice = boards.slice(
            pageIndex * perPage,
            (pageIndex + 1) * perPage,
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
                  const spot = placementFor(orientation, boardAspect(board), i, perPage);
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
    </div>
  );
}
