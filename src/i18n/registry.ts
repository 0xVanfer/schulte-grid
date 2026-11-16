import { en, type Messages } from './locales/en';
import { zh } from './locales/zh';

/**
 * The shipped locale registry — the single source of truth for "which
 * languages exist".
 *
 * It lives apart from the runtime in `index.ts` so it can be imported by the
 * verification script without dragging in the browser-only parts (document,
 * localStorage, `import.meta.env`). Adding a language is a two-line change
 * here plus one resource file.
 */

/** Locale used when the browser asks for something we do not ship. */
export const DEFAULT_LOCALE = 'en';

/** Every locale, keyed by BCP 47 code. */
export const RESOURCES: Record<string, Messages> = {
  en,
  zh,
};

export interface LocaleMeta {
  /** Name written in the language itself — never translated. */
  label: string;
  dir: 'ltr' | 'rtl';
}

export const LOCALE_META: Record<string, LocaleMeta> = {
  en: { label: 'English', dir: 'ltr' },
  zh: { label: '中文', dir: 'ltr' },
  // Future examples — uncomment and provide the resource file to enable:
  // ar: { label: 'العربية', dir: 'rtl' },
  // he: { label: 'עברית', dir: 'rtl' },
};

/** Locale codes in the order the picker lists them. */
export const AVAILABLE_LOCALES: readonly string[] = Object.keys(RESOURCES);
