import type { KeyboardEvent, ReactNode } from 'react';

/** Small presentational helpers shared by the setup and play screens. */

/**
 * Arrow-key navigation for a radio group.
 *
 * `role="radio"` promises the native radio behaviour: the arrow keys move
 * between the options and select as they go. These groups are built from
 * buttons, so that behaviour has to be implemented here — without it a
 * keyboard user has to tab through every option instead of arrowing across
 * them, which is not what the role promises.
 */
export function radioGroupKeyDown(event: KeyboardEvent<HTMLElement>): void {
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  ).filter((button) => !button.disabled);
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;

  let next = index;
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      next = (index + 1) % buttons.length;
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
      next = (index - 1 + buttons.length) % buttons.length;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = buttons.length - 1;
      break;
    default:
      return;
  }
  event.preventDefault();
  buttons[next]?.focus();
  buttons[next]?.click();
}

/**
 * A numbered group of related controls.
 *
 * Deliberately compact: the setup screen has to fit on one screen on a wide
 * display, so a group is a heading plus a body — no extra card chrome, no
 * duplicated hint line.
 */
export function Group({
  step,
  title,
  children,
}: {
  step?: number;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="group">
      <h2 className="group__title">
        {step ? <span className="group__step">{step}</span> : null}
        {title}
      </h2>
      <div className="group__body">{children}</div>
    </section>
  );
}

/**
 * Segmented single-choice control.
 *
 * The options share the width of the row they sit in, so a group of two, three
 * or four choices lines up with its neighbours, and the whole group stays one
 * line tall. That is what keeps the setup panel inside a single screen.
 */
export function Choice<T extends string | number>({
  name,
  value,
  options,
  onChange,
  disabled,
  columns,
}: {
  name: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (next: T) => void;
  disabled?: boolean;
  columns?: number;
}) {
  return (
    <div
      className="choice"
      role="radiogroup"
      aria-label={name}
      onKeyDown={radioGroupKeyDown}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((opt) => {
        const checked = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={`choice__option${checked ? ' is-selected' : ''}`}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
          >
            <span className="choice__label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A labelled row: a fixed-width label on the left, control filling the rest. */
export function ChoiceRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="choice-row">
      <span className="choice-row__label">{label}</span>
      <div className="choice-row__control">{children}</div>
    </div>
  );
}
