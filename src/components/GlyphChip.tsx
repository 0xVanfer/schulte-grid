import type { GlyphSpec } from '../core/types';
import { symbolPath, ringHolePath } from '../render/glyphs';

/**
 * A single board value rendered at UI size.
 *
 * The board itself can be filled with letters, numbers or vector shapes, so
 * anything that has to *name* the next target — the "Next" readout, the "you
 * tapped X" message — must be able to draw a shape too, not just text.
 */
export function GlyphChip({
  label,
  glyph,
  ink,
  size = 28,
}: {
  label: string | null;
  glyph: GlyphSpec | null;
  ink: string;
  size?: number;
}) {
  if (glyph) {
    const d = glyph.shape === 'ring'
      ? `${symbolPath(glyph.shape, 1, glyph.fill)} ${ringHolePath(1)}`
      : symbolPath(glyph.shape, 1, glyph.fill);
    const evenOdd = glyph.fill === 'leftHalf' || glyph.shape === 'ring';
    return (
      <svg
        className="glyph-chip"
        width={size}
        height={size}
        viewBox="-1.35 -1.35 2.7 2.7"
        role="img"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d={d}
          transform={glyph.rotation ? `rotate(${glyph.rotation})` : undefined}
          fill={glyph.fill === 'outline' ? 'none' : ink}
          stroke={glyph.fill === 'outline' ? ink : 'none'}
          strokeWidth={0.16}
          fillRule={evenOdd ? 'evenodd' : 'nonzero'}
        />
      </svg>
    );
  }

  return (
    <span className="glyph-chip glyph-chip--text" style={{ color: ink }}>
      {label ?? ''}
    </span>
  );
}
