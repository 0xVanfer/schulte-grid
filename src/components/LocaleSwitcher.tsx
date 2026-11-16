import { useCallback, useEffect, useRef, useState } from 'react';
import { availableLocales, setLocale, useT } from '../i18n';

/**
 * Language picker.
 *
 * Collapsed, it is a single icon button: the header has no room for a second
 * text control, and a globe reads as "language" in every locale — which
 * matters here, because the label under it would otherwise be the one piece of
 * text that cannot be translated.
 *
 * Clicking opens a dropdown listing every shipped locale in its own language.
 *
 * Why not a native `<select>`: the OS dropdown cannot be styled to match the
 * app, cannot show which language is active beyond a highlighted row, and
 * behaves differently on every platform. Building the menu here keeps one
 * visual language and one keyboard model across the whole product — arrows
 * move, Home/End jump, Escape closes and hands focus back, Enter selects.
 */
export function LocaleSwitcher() {
  const { locale, t } = useT();
  const locales = availableLocales();

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const activeIndex = Math.max(
    0,
    locales.findIndex((option) => option.code === locale),
  );

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // A pointer press anywhere else dismisses the menu.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  // Put focus on the active language as the menu opens, so the arrow keys have
  // a starting point and screen readers announce the current selection.
  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  const focusItem = useCallback((index: number) => {
    const items = itemRefs.current;
    if (items.length === 0) return;
    // Wrap around, so Up from the first entry lands on the last.
    items[(index + items.length) % items.length]?.focus();
  }, []);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = itemRefs.current.indexOf(event.target as HTMLButtonElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusItem(current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(current - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(itemRefs.current.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        close(true);
        break;
      case 'Tab':
        // Let focus move on naturally, but do not leave an open menu behind.
        setOpen(false);
        break;
      default:
        break;
    }
  };

  const choose = (code: string) => {
    setLocale(code);
    close(true);
  };

  // One language is not a choice; the control would be noise.
  if (locales.length < 2) return null;

  const label = t('common.language_current', { language: localeLabelFor(locales, locale) });

  return (
    <div className="locale-switcher" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="locale-switcher__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <GlobeIcon />
      </button>

      {open ? (
        <div
          className="locale-switcher__menu"
          role="menu"
          aria-label={t('common.language')}
          onKeyDown={handleMenuKeyDown}
        >
          {locales.map((option, index) => {
            const selected = option.code === locale;
            return (
              <button
                key={option.code}
                ref={(node) => {
                  itemRefs.current[index] = node;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                lang={option.code}
                dir={option.dir}
                className={`locale-switcher__item${selected ? ' is-active' : ''}`}
                onClick={() => choose(option.code)}
              >
                <span className="locale-switcher__check" aria-hidden="true">
                  {selected ? '✓' : ''}
                </span>
                <span className="locale-switcher__name">{option.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** Name of the active locale, in that locale's own language. */
function localeLabelFor(
  locales: ReturnType<typeof availableLocales>,
  locale: string,
): string {
  return locales.find((option) => option.code === locale)?.label ?? locale;
}

/** A globe, drawn rather than typed — emoji render differently per platform. */
function GlobeIcon() {
  return (
    <svg
      className="locale-switcher__icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <ellipse cx="12" cy="12" rx="4.1" ry="9" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3.3 9.2h17.4M3.3 14.8h17.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}
