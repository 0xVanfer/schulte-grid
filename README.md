# Schulte Grid Studio

A Schulte grid training generator for children. A parent picks a **difficulty
tier** and a set of **variations**, chooses how many boards to make, and then
plays them on screen, prints them as A4 PDFs, or both.

Everything runs in the browser. No account, no backend, nothing to install.

```bash
npm install
npm run dev          # http://localhost:5173
```

---

## What it does

- **Five difficulty tiers**, each declaring its own grid sizes and which
  variations are allowed. The user never has to pick grid dimensions unless they
  want to override the tier.
- **Six composable variation categories**: content (numbers / letters / shapes),
  find order (forward / reverse / alternating), colour distraction, size
  distraction, board shape (square grid / circle / honeycomb / scattered), and
  cell density (every cell numbered / fewer numbers).
- **Batches of 1–24 boards**, fully randomised on every generation.
- **On-screen challenge mode** with timing, progress, mistakes, and three levels
  of hint and wrong-tap feedback. Results and personal bests are kept locally.
- **Print-ready PDF export**, A4 portrait (one board per page) or A4 landscape
  (four per page, folding once to A5).
- **Full keyboard support** — the board is one tab stop with arrow-key movement.
- **i18n scaffolding** from day one. English ships; adding a locale is one file.

---

## Quick reference

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Typecheck + production bundle into `dist/` |
| `npm run check` | Typecheck + engine verification + build |
| `npm run verify` | 119 engine/config/geometry checks (fast, no browser) |
| `npm run verify:pdf -- --serve --port 4399` | 69 checks that export real PDFs in a real browser and inspect the bytes |
| `npm run check:all` | Everything, end to end |

`dist/` is a static folder — serve it from any static host.

---

## The configuration layer

This is the part that is meant to be edited. **All difficulty tuning lives in
`src/config/`.** `src/core/` never contains a hardcoded tier, grid or
difficulty value; it only consumes the data those files declare.

```
src/config/tiers.ts      ← difficulty tiers: sizes, defaults, and what each tier allows
src/config/variants.ts   ← variant categories, per-tier option lists, constraint resolution
src/config/tokens.ts     ← symbol vocabulary, interference palette, intensity tables
```

### Difficulty tiers

A tier is one entry in `DIFFICULTY_TIERS`:

```ts
{
  id: 'advanced',
  sortIndex: 3,
  defaultGrid: { rows: 6, cols: 6 },
  gridOptions: squares([6, 7]),
  reducedFillRatio: 0.7,          // share of cells still numbered in 'reduced' density
  constraints: {
    contents:   ALL_CONTENTS,    // numbers, letters, symbols
    orders:     ALL_ORDERS,      // forward, reverse, alternating
    colorLevels: ALL_INTERFERENCE,
    sizeLevels:  ALL_INTERFERENCE,
    layouts:    ALL_LAYOUTS,     // + rectangular, circular, hexagonal, scattered
    densities:  BOTH_DENSITIES,
    allowNonSquare: false,       // rows !== cols
  },
}
```

**To add a tier**: append an entry. Nothing else changes — the tier cards, the
variant controls, the density maths and the generator all read from the
declaration.

**To retune one**: edit its entry. The UI will immediately stop offering what
that tier forbids.

### Why `constraints` exists

`constraints` does double duty, and that is deliberate:

1. **The UI** renders only the options a tier allows, so a child is never shown
   a choice that cannot work.
2. **`normalizeSelection`** enforces the same rules before a board is built, so a
   stale selection (restored from `localStorage`, or carried over from a
   different tier) can never produce an invalid board.

Switching tiers keeps everything the new tier still allows. What it forbids
degrades to the *nearest still-legal value* rather than resetting to the
weakest — going from Advanced to Beginner turns "heavy colour" into "light
colour", not into "none".

### Variant categories

Categories are declared in `VARIANT_CATALOG`. The settings screen renders itself
from that list, so a new category needs a catalogue entry, a `VariantSelection`
field, and a normalisation rule — not a new hand-written control.

### Symbols are vectors, not text

The PDF maps text to the standard Helvetica font, whose repertoire is WinAnsi.
Greek letters, emoji and geometric shapes would silently vanish on paper. So the
`symbols` content type draws **procedurally generated vector paths**
(`src/render/glyphs.ts`) that render identically on screen and at any print
resolution. A full 9 × 9 board stays entirely vector.

---

## Print layout

### A4 portrait
One board per page, centred both ways, with a ~15 mm margin. The board keeps its
aspect ratio and fills as much of the printable area as it can.

### A4 landscape — the A5 fold
Four boards per page in a 2 × 2 block. The page is 297 × 210 mm; folding once
down the vertical centre line gives two 148.5 × 210 mm halves, which are exactly
A5 portrait.

That is why it is 2 × 2 and not, say, 4 across: after folding, **each column
becomes one A5 face**, so each face carries two boards — centred horizontally,
and centred as a pair vertically. This is asserted in the test suite, not just
intended.

The on-screen print preview draws its pages with the same `placementFor()`
function the exporter uses, so what a parent previews is what the PDF contains.

### "Grid only"
Pages contain the grid and nothing else: no titles, no instructions, no page
numbers, no branding, no decorative elements. `npm run verify:pdf` extracts
every string drawn into a real exported PDF and asserts that each one is a cell
value.

---

## Determinism and seeds

Every visual decision on a board — positions, which cell gets which value, which
cells are recoloured, which are resized — is drawn from one seeded generator
(`src/core/rng.ts`). Same seed in, same board out, on every machine.

- **Seed empty** → a fresh random batch every time, which is what most people
  want for daily practice.
- **Seed set** → level *i* of the batch uses `<seed>#<i>`, so the whole batch is
  reproducible. Re-pressing Generate with a seed returns the identical boards,
  which is what you want when handing the same set to a class.

The preview updates live as you change settings, so the boards on screen always
describe the current selection — there is no way to configure one thing and
download another.

---

## Architecture

```
src/
  config/        Data. Tiers, variants, tokens. The only place tuning happens.
  core/          Pure logic. RNG, layout geometry, board generation, keyboard nav.
  render/        One render model (prepareBoard) shared by screen and print,
                 plus procedural glyph paths and the SVG markup builder.
  pdf/           Page geometry (pure) and the jsPDF/svg2pdf glue.
  i18n/          Locale resources and a small runtime.
  state/         Setup state and localStorage-backed results.
  components/    React UI.
```

The important structural decision: `prepareBoard(board)` produces one model, and
both the interactive React board and the print exporter render from it. A board
cannot drift between what a child solves and what comes out of the printer.

Layouts return cell geometry normalised into a 0..1 box. Each consumer scales
that box to its own destination — a phone screen, an A4 page, or one quadrant of
a folded A5 sheet — so one layout implementation drives all three.

---

## Adding a language

1. Copy `src/i18n/locales/en.ts` to `src/i18n/locales/<code>.ts`.
2. Translate the values. Keep the keys.
3. Register it in `src/i18n/index.ts`: add to `RESOURCES` and `LOCALE_META`.

The shape of the English file is the contract, and `MessageKey` is derived from
it, so a missing key is a type error rather than a runtime surprise. Numbers,
dates and text direction go through `Intl`, so RTL locales work when added. No
component changes.

Plurals follow the i18next convention: define `<key>_one` and `<key>_other`,
pass `count`, and `#` is replaced with the formatted number.

---

## Accessibility

- The board is a single tab stop. Arrow keys move between cells **spatially**,
  so the same code drives a square grid, a honeycomb and a scattered layout;
  Enter or Space selects.
- Cells expose `role="gridcell"` with a label naming the value and its position;
  found cells are announced as already found.
- Found cells fade rather than disappear, so the child keeps spatial context.
- Hints are configurable: off, a nudge after a pause, or an always-visible ring.

---

## Performance

The PDF stack (jsPDF, html2canvas, dompurify) is ~470 kB and is **lazy-loaded**
on the first export, so it is never paid for by someone who only plays on
screen. Initial bundle is ~268 kB (~85 kB gzipped).

Generating a full 24-board batch takes a few milliseconds; the export path
renders boards one at a time so a large batch cannot stall the UI.

---

## Non-goals

No accounts, cloud sync, social features, multiplayer, analytics dashboards or
native apps. Results live in `localStorage` and nowhere else.

---

## Reference material

Behaviour and layout ideas were informed by the open-source Schulte tools listed
in the project brief (Schulte-Grid-Pro, freefocusgames, adra2n/Schulte-Grid,
Schulte-Grid-Excel-xlsx, jwenjian/schulte-grid and others). No code was copied.
