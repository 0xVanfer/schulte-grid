import { jsPDF } from 'jspdf';
import 'svg2pdf.js';
import type { LevelBoard } from '../core/types';
import { boardAspect, boardMarkup } from '../render/board';
import { LEVELS_PER_PAGE, type Orientation } from '../config/variants';
import { pageGeometry, placementFor } from './geometry';

/**
 * Print export (spec §3.4, §5).
 *
 * Rules this module enforces:
 *  - PDF output, generated entirely in the browser — nothing to install;
 *  - pages contain **only** the grid: no titles, instructions, branding, page
 *    numbers or decorative elements;
 *  - the grid is centred on the page;
 *  - A4 portrait fits one board per page;
 *  - A4 landscape fits a 2 × 2 block, which is exactly what produces two centred
 *    boards per A5 half once the sheet is folded once;
 *  - the same seed produces the same layout on every run.
 *
 * All page maths lives in `./geometry`, which the on-screen preview shares, so
 * the preview cannot drift from the real output.
 */

export {
  A4_LONG,
  A4_SHORT,
  PORTRAIT_MARGIN,
  QUADRANT_INSET,
  fitIntoSlot,
  pageCount,
  pageGeometry,
  placementFor,
  placements,
} from './geometry';
export type { Orientation, PageGeometry, Placement } from './geometry';

/** Off-screen host so each SVG has a layout box while jsPDF measures it. */
function stagingHost(): HTMLDivElement {
  const id = 'pdf-staging-host';
  let host = document.getElementById(id);
  if (!host) {
    host = document.createElement('div');
    host.id = id;
    host.setAttribute('aria-hidden', 'true');
    host.style.position = 'fixed';
    host.style.left = '-10000px';
    host.style.top = '0';
    host.style.width = '1px';
    host.style.height = '1px';
    host.style.overflow = 'hidden';
    host.style.pointerEvents = 'none';
    document.body.appendChild(host);
  }
  return host as HTMLDivElement;
}

function svgFromMarkup(markup: string, pxSize: number): SVGElement {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = markup;
  const svg = wrapper.firstElementChild as SVGElement | null;
  if (!svg) throw new Error('boardMarkup did not produce an <svg> element');
  // svg2pdf measures the element, so give it a concrete box.
  svg.setAttribute('width', String(pxSize));
  svg.setAttribute('height', String(pxSize));
  return svg;
}

export interface ExportOptions {
  boards: LevelBoard[];
  orientation: Orientation;
  filename: string;
  /** Called after each board so the UI can show progress on large batches. */
  onProgress?: (done: number, total: number) => void;
}

/** Render the batch to PDF and trigger a download. */
export async function exportBoardsPdf(options: ExportOptions): Promise<void> {
  const { boards, orientation, filename, onProgress } = options;
  if (boards.length === 0) throw new Error('Nothing to export');

  const page = pageGeometry(orientation);
  const doc = new jsPDF({
    unit: 'pt',
    format: [page.width, page.height],
    orientation,
    compress: true,
    putOnlyUsedFonts: true,
  });

  const perPage = LEVELS_PER_PAGE[orientation];
  const host = stagingHost();

  try {
    for (let i = 0; i < boards.length; i++) {
      const board = boards[i] as LevelBoard;
      if (i > 0 && i % perPage === 0) {
        doc.addPage([page.width, page.height], orientation);
      }

      // Re-fit per board: a batch can mix layouts with different aspects.
      const spot = placementFor(orientation, boardAspect(board), i % perPage);

      const svg = svgFromMarkup(boardMarkup(board), 1000);
      host.appendChild(svg);
      try {
        await doc.svg(svg, {
          x: spot.x,
          y: spot.y,
          width: spot.width,
          height: spot.height,
          loadExternalStyleSheets: false,
          loadImages: false,
        });
      } finally {
        svg.remove();
      }
      onProgress?.(i + 1, boards.length);
    }

    doc.save(filename);
  } finally {
    // Only tear the host down when nothing else is using it.
    if (host.childElementCount === 0) host.remove();
  }
}
