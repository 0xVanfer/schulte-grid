import type { ReactNode } from 'react';

/** Small presentational helpers shared by the setup and play screens. */

export function Section({
  step,
  title,
  hint,
  children,
}: {
  step?: number;
  title: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <header className="section__head">
        <h2 className="section__title">
          {step ? <span className="section__step">{step}</span> : null}
          {title}
        </h2>
        {hint ? <p className="section__hint muted">{hint}</p> : null}
      </header>
      {children}
    </section>
  );
}

/** Segmented single-choice control used for every variant category. */
export function Choice<T extends string>({
  name,
  value,
  options,
  onChange,
  disabled,
  columns,
}: {
  name: string;
  value: T;
  options: readonly { value: T; label: ReactNode; hint?: ReactNode }[];
  onChange: (next: T) => void;
  disabled?: boolean;
  columns?: number;
}) {
  return (
    <div
      className="choice"
      role="radiogroup"
      aria-label={name}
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
            className={`choice__option${checked ? ' is-selected' : ''}`}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
          >
            <span className="choice__label">{opt.label}</span>
            {opt.hint ? <span className="choice__hint muted">{opt.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <p className="field__hint muted">{hint}</p> : null}
    </div>
  );
}
