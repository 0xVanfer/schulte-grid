/**
 * English resource file — the reference locale.
 *
 * Every user-facing string in the app lives here. The shape of this object is
 * the contract: adding a locale means adding a sibling file with the same keys,
 * not touching any component.
 *
 * Conventions
 *  - Keys are dot-namespaced by screen (`setup.*`, `play.*`, `history.*`).
 *  - `{name}` interpolates a parameter.
 *  - For anything countable, define `_one` / `_other` variants and pass `count`;
 *    `#` inside the value is replaced with the formatted number.
 *  - Never compose a sentence in a component. Punctuation that belongs to the
 *    language (full-width brackets, spaces around a slash) lives in the
 *    resource file, so each locale can use its own conventions.
 *  - Language *names* are the one exception: they are written in their own
 *    language by `LOCALE_META`, never translated.
 */

export const en = {
  'app.title': 'Schulte Grid Studio',
  'app.tagline': 'Randomised training boards for children — on screen or on paper.',

  'common.language': 'Language',
  'common.language_current': 'Language: {language}',
  'common.of': 'of',

  'mode.screen': 'On screen',
  'mode.print': 'Print PDF',
  'mode.screen_hint': 'Play the board in the browser and time the run.',
  'mode.print_hint': 'Download print-ready pages with no titles or extra content.',

  'setup.heading_screen': 'Set up a board',
  'setup.heading_print': 'Build a batch',
  'setup.step_tier': 'Choose a difficulty tier',
  'setup.step_variants': 'Pick the variations',
  'setup.step_variants_hint': 'Combine freely — the tier keeps the combination playable.',
  'setup.step_grid': 'Grid size',
  'setup.step_output': 'What to make',
  'setup.batch_hint': 'Up to {max} boards in one batch.',
  'setup.tier_summary': '{description} · {cells} cells · {targets} targets',
  'setup.seed_label_optional': 'Seed (optional)',
  'setup.seed_hint': 'Leave empty for a new random batch every time. Set a seed to reproduce the exact same boards.',
  'setup.seed_placeholder': 'e.g. monday-morning',
  'setup.seed_clear': 'Clear seed',
  'setup.group_print': 'Print settings',
  'setup.group_screen': 'Screen practice',
  'setup.order_hint_forward': 'Find them from the smallest up: 1, 2, 3 …',
  'setup.order_hint_reverse': 'Find them from the largest down: n, n−1, n−2 …',
  'setup.order_hint_alternating': 'Smallest, then largest, then the next smallest: 1, n, 2, n−1 …',
  'setup.count': 'How many boards',
  'setup.per_page': 'Boards per page',
  'setup.per_page_option_one': '{count} board',
  'setup.per_page_option_other': '{count} boards',
  'setup.per_page_hint': 'How many grids share one sheet. Four per sheet folds once into two A5 halves.',
  'setup.start': 'Start the board',
  'setup.new_board': 'New board',
  'setup.new_batch': 'New batch',
  'setup.empty': 'Boards appear here as you change the settings.',
  'setup.summary_one': '{count} board · {tier} · {grid} · {targets} targets',
  'setup.summary_other': '{count} boards · {tier} · {grid} · {targets} targets',

  'tier.starter': 'Starter',
  'tier.starter_desc': 'Tiny grids, plain numbers, no distractions.',
  'tier.beginner': 'Beginner',
  'tier.beginner_desc': 'Small grids with the option to shrink the number pool.',
  'tier.intermediate': 'Intermediate',
  'tier.intermediate_desc': 'Classic 5×5 with letters and a little colour.',
  'tier.advanced': 'Advanced',
  'tier.advanced_desc': 'Large grids with strong colour and size interference.',
  'tier.expert': 'Expert',
  'tier.expert_desc': 'Dense grids, non-square shapes and everything at once.',

  'variant.content': 'Content',
  'variant.content_numbers': 'Numbers',
  'variant.content_letters': 'Letters',
  'variant.order': 'Find order',
  'variant.order_forward': '1 → n',
  'variant.order_reverse': 'n → 1',
  'variant.order_alternating': 'Low–high',
  'variant.color': 'Colour distraction',
  'variant.color_none': 'None',
  'variant.color_mild': 'Light',
  'variant.color_strong': 'Heavy',
  'variant.size': 'Size distraction',
  'variant.size_none': 'None',
  'variant.size_mild': 'Light',
  'variant.size_strong': 'Heavy',
  'variant.layout': 'Board shape',
  'variant.layout_rectangular': 'Square grid',
  'variant.layout_circular': 'Circle',
  'variant.layout_hexagonal': 'Honeycomb',
  'variant.density': 'Cell density',
  'variant.density_full': 'Every cell numbered',
  'variant.density_reduced': 'Fewer numbers',

  'orientation.label': 'Page layout',
  'orientation.portrait': 'A4 portrait',
  'orientation.portrait_hint': 'The sheet is taller than it is wide.',
  'orientation.landscape': 'A4 landscape',
  'orientation.landscape_hint': 'The sheet is wider than it is tall.',

  'preview.heading': 'Preview',
  'preview.board': 'Board {index}',
  'preview.page': 'Page {current} of {totalCount}',
  'preview.print_note': 'Pages contain the grid only — no titles, no page numbers.',

  'pdf.download': 'Download PDF',
  'pdf.preparing': 'Preparing PDF…',
  'pdf.filename': 'schulte-grid-{tier}-{grid}.pdf',
  'pdf.error': 'The PDF could not be created. Please try again.',

  'play.heading': 'Find them in order',
  'play.next': 'Next',
  'play.time': 'Time',
  'play.progress': 'Progress',
  'play.mistakes': 'Mistakes',
  'play.start_hint': 'Tap the first cell to start the clock.',
  'play.restart': 'Restart board',
  'play.exit': 'Back to setup',
  'play.keyboard_help': 'Tip: use the arrow keys to move between cells and Enter to select.',
  'play.wrong_before': 'That one is ',
  'play.wrong_after': '. Keep looking.',

  'result.heading': 'Board complete',
  'result.time': 'Time',
  'result.mistakes': 'Mistakes',
  'result.pace': 'Average',
  'result.pace_value': '{value}s per target',
  'result.best': 'Best for this tier',
  'result.record': 'New personal best',
  'result.new_board': 'New board',
  'result.next': 'Next board',
  'result.done': 'All boards in this batch are done.',

  'history.heading': 'Recent results',
  'history.empty': 'No results recorded yet.',
  'history.clear': 'Clear history',
  'history.clear_confirm': 'Delete all results',
  'history.clear_cancel': 'Cancel',
  'history.entry': '{tier} · {grid} · {time}',
  'history.target_one': 'target',
  'history.target_other': 'targets',

  'a11y.cell': 'Value {value}, position {position} of {total}',
  'a11y.cell_blank': 'Empty cell {position} of {total}',
  'a11y.cell_found': 'Value {value}, already found',
  'a11y.grid_label': 'Schulte board, {grid} grid',
} as const;

/** Every key the app may ask for. Adding a key here widens every locale. */
export type MessageKey = keyof typeof en;

/**
 * The contract a locale file must satisfy: exactly the reference keys, each
 * holding a string. `zh.ts` is declared as `Messages`, so a missing or
 * misspelled key fails the type check instead of silently falling back to
 * English at runtime.
 */
export type Messages = Record<MessageKey, string>;
