/**
 * A single board value rendered at UI size.
 *
 * The board holds numbers or letters, so the chip is always text — it exists to
 * put the "next target" and the "you tapped X" value on screen at the same
 * weight and size as the value on the board itself.
 *
 * It deliberately takes **no colour of its own**: the chip inherits whatever
 * colour the surrounding text has. Painting it in the target cell's
 * interference colour would be a free hint — the child could match the colour
 * in the header against the board and skip the search altogether.
 */
export function ValueChip({
  label,
  size = 28,
}: {
  label: string | null;
  size?: number;
}) {
  return (
    <span className="value-chip" style={{ fontSize: `${Math.round(size * 0.62)}px` }}>
      {label ?? ''}
    </span>
  );
}
