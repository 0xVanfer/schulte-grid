# Schulte Grid Studio

A Schulte grid training generator for children. A parent picks a **difficulty
tier** and a set of **variations**, and the boards appear live beside the
settings — ready to play on screen or to print as A4 PDFs.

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
- **Interference that stands on its own** — colour and size interference are
  independent: turning one off leaves the other working.
- **Six composable variation categories**: content (numbers / letters), find
  order (forward / reverse / alternating), colour distraction, size distraction,
  board shape (square grid / circle / honeycomb), and cell density (every cell
  numbered / fewer numbers). Five apply to both modes; the find order belongs
  to screen practice alone.
- **Two clear modes.** *On screen* is one board, played against the clock.
  *Print PDF* is a batch of 1–24 boards. Each mode asks only what it needs —
  the batch size, the page layout and the solve order exist for one or the
  other, never both at once.
- **No hints.** The board never points at the next cell, and the "next target"
  read-out never wears that cell's interference colour — matching the colour
  in the header against the board would be a free hint. A wrong tap is marked
  in red and stays marked until the right number is picked, so the child simply
  tries again.
- **Print-ready PDF export**, A4 portrait or landscape, with 1, 2 or 4 boards
  per sheet — the count is the parent's choice, independent of the orientation.
- **Full keyboard support** — the board is one tab stop with arrow-key movement.
- **Bilingual out of the box** — English and 简体中文, switchable from the globe
  in the header. Adding a locale is one file plus one registry entry.
- **Results record what was played** — the tier, the grid and the variations
  that differed from the default (colour, size, board shape, density, solve
  order), so two similar-looking results can be told apart.

---

## Quick reference

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Typecheck + production bundle into `dist/` |
| `npm run check` | Typecheck + engine verification + build |
| `npm run verify` | 194 engine/config/geometry/i18n checks (fast, no browser) |
| `npm run verify:pdf -- --serve --port 4399` | 93 checks that export real PDFs in a real browser and inspect the bytes |
| `npm run verify:layout -- --serve --port 4401` | 287 checks that open the app at 28 screen sizes and assert the layout never jumps |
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
src/config/tokens.ts     ← number/letter vocabulary, interference palette, intensity tables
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
    contents:   ALL_CONTENTS,    // numbers, letters
    orders:     ALL_ORDERS,      // forward, reverse, alternating
    colorLevels: ALL_INTERFERENCE,
    sizeLevels:  ALL_INTERFERENCE,
    layouts:    ALL_LAYOUTS,     // + rectangular, circular, hexagonal
    densities:  BOTH_DENSITIES,
    allowNonSquare: false,       // rows !== cols
  },
}
```

**To add a tier**: append an entry. Nothing else changes — the tier chips, the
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

### Only numbers and letters

The PDF maps text to the standard Helvetica font, whose repertoire is WinAnsi.
Greek letters, emoji and geometric shapes would silently vanish on paper, and a
child would need a legend to read them anyway. So the content vocabulary is
plain ASCII: numbers, and letters that continue A..Z, AA, AB … past 26.

### The solve order belongs to screen practice

A printed sheet has nobody standing at it to be told a different order, so a
printed board is always solved in ascending order — `variantsForMode` enforces
that, and the order control only appears in screen practice.

On screen the order is the order you hunt the values in:

| Order | You look for |
|---|---|
| `1 → n` | 1, 2, 3 … |
| `n → 1` | n, n−1, n−2 … |
| Low–high | 1, n, 2, n−1 … |

The **step** is the position in that hunt and the **value** is what the cell
shows; they are deliberately separate. Tying the label to the step — as an
earlier version did — would leave every mode hunting 1, 2, 3 … and only shuffle
the board differently, which is why the order modes now have a test that reads
the order back off the board itself.

---

## Print layout

Two independent choices:

- **How many grids share a sheet** — 1, 2 or 4. This is the parent's choice.
- **Which way the sheet goes into the printer** — A4 portrait or A4 landscape.

The orientation says nothing about how many boards fit. The same count fits
both shapes, and — because the margin around each board is symmetric — a board
comes out **exactly the same size** whichever way the paper goes in. That is
asserted in the test suite, not just intended.

### How the sheet is divided

| Per sheet | Portrait | Landscape |
|---|---|---|
| 1 | one board, centred, ~15 mm margin | one board, centred, ~15 mm margin |
| 2 | stacked, split along the long axis | side by side, split along the long axis |
| 4 | 2 × 2 block | 2 × 2 block |

Two boards split the sheet along its **longer** axis, so they are as large as
the sheet allows in either orientation.

### Four per sheet — the A5 fold
Four boards per page in a 2 × 2 block. The landscape page is 297 × 210 mm;
folding once down the vertical centre line gives two 148.5 × 210 mm halves,
which are exactly A5 portrait.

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

## Layout stability

The play screen is built to fit on one screen: the board takes whatever height
is left over after the stats and the buttons. That kind of layout can go wrong
in a subtle way — if a scrollbar's appearance narrows the content, and the
content's height depends on its width, the page starts jumping: a scrollbar
appears, the board shrinks, the scrollbar disappears, the board grows back,
for ever.

Three things prevent it here:

1. **The board is sized by height, not by width.** The leftover vertical space
   is handed to the board, so nothing about the board's size can depend on how
   wide the column happens to be.
2. **Every scroll region reserves its scrollbar's space** (`scrollbar-gutter:
   stable`), so a scrollbar appearing never changes the layout width.
3. **The read-out bar has a fixed column count**, so it cannot reflow into a
   taller row when the width changes.

`npm run verify:layout` opens the app in a real Chromium at seven screen sizes
plus a sweep of window heights — the band where the content just fits, and
just does not, is only a few pixels tall, and it is exactly where the loop
lived — and asserts that the board is the same size on every frame and that
nothing can feed back into the scroll state.

---

## Determinism and seeds

Every visual decision on a board — positions, which cell gets which value, which
cells are recoloured, which are resized — is drawn from one seeded generator
(`src/core/rng.ts`). Same seed in, same board out, on every machine.

- **Seed empty** → a fresh random board every time, which is what most people
  want for daily practice.
- **Seed set** → level *i* of the batch uses `<seed>#<i>`, so the whole batch is
  reproducible, which is what you want when handing the same set to a class.

Three buttons ask for "another one", and they mean different things:

- **Restart** (while playing) → the same board again, with the clock and the
  mistake count reset. The child is trying that board once more.
- **New board** (after finishing, or on the setup screen in screen mode) → a
  different board, shuffled from scratch and started over. It overrides that
  board's seed; the rest of the batch and the seed field are left alone.
- **New batch** (on the setup screen in print mode) → a different set of
  boards. This one replaces the whole batch, so the seed that pinned it is
  cleared rather than left describing boards that are not on screen.

The preview updates live as you change settings, so the boards on screen always
describe the current selection — there is no way to configure one thing and
download another. There is no "generate" step to forget: the configuration *is*
the result.

---

## Architecture

```
src/
  config/        Data. Tiers, variants, tokens. The only place tuning happens.
  core/          Pure logic. RNG, layout geometry, board generation, keyboard nav.
  render/        One render model (prepareBoard) shared by screen and print,
                 plus the SVG markup builder.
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
3. Register it in `src/i18n/registry.ts`: add to `RESOURCES` and `LOCALE_META`.

The shape of the English file is the contract, and `MessageKey` is derived from
it, so a missing key is a type error rather than a runtime surprise. Numbers
and text direction go through `Intl`, so RTL locales work when added. No
component changes.

Plurals follow the i18next convention: define `<key>_one` and `<key>_other`,
pass `count`, and `#` is replaced with the formatted number. Which form is used
is decided by `Intl.PluralRules`, so a language without a plural distinction
(such as Chinese) simply never selects `_one`.

`npm run verify` enforces the contract: every locale must carry exactly the
reference key set, placeholders must match, and every key the UI asks for must
resolve — so a typo cannot ship as a raw key on screen.

---

## Accessibility

- The board is a single tab stop. Arrow keys move between cells **spatially**,
  so the same code drives a square grid, a honeycomb and a circular layout;
  Enter or Space selects.
- Cells expose `role="gridcell"` with a label naming the value and its position;
  found cells are announced as already found.
- Found cells fade rather than disappear, so the child keeps spatial context.
- There are **no hints**: the board never marks the next target, because doing
  the child's searching for them is the whole exercise. A wrong cell is marked
  in red and stays marked until the right number is picked.
- Every radio group (tier, variations, orientation, boards per page) behaves
  like a native one: arrow keys move between the options and select as they go.

---

## Performance

The PDF stack (jsPDF, html2canvas, dompurify) is ~470 kB and is **lazy-loaded**
on the first export, so it is never paid for by someone who only plays on
screen. Initial bundle is ~271 kB (~86 kB gzipped).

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
