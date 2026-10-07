import { useSyncExternalStore } from 'react';
import { en, type MessageKey, type Messages } from './locales/en';

/**
 * Minimal i18n runtime.
 *
 * Design constraints (spec §6):
 *  - no user-facing string is written in the UI layer — all of them come from here;
 *  - adding a locale must not require touching a component;
 *  - dates, numbers and text direction are resolved through `Intl`, so the
 *    scaffolding is correct for RTL locales even before any are shipped.
 *
 * To add a locale: drop `locales/<code>.ts` exporting a `Messages`-shaped
 * object, add an entry to `RESOURCES` and `LOCALE_META`. Nothing else changes.
 */

export const DEFAULT_LOCALE = 'en';

const RESOURCES: Record<string, Messages> = {
  en,
};

/** Preference key, so a chosen language survives a reload. */
const LOCALE_KEY = 'schulte-grid:locale';

interface LocaleMeta {
  /** Name written in the language itself. */
  label: string;
  dir: 'ltr' | 'rtl';
}

const LOCALE_META: Record<string, LocaleMeta> = {
  en: { label: 'English', dir: 'ltr' },
  // Future examples — uncomment and provide the resource file to enable:
  // zh: { label: '中文', dir: 'ltr' },
  // ar: { label: 'العربية', dir: 'rtl' },
  // he: { label: 'עברית', dir: 'rtl' },
};

function storedLocale(): string {
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY);
    return saved && RESOURCES[saved] ? saved : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

let currentLocale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): string {
  return currentLocale;
}

/** Adopt a locale, persist it, and apply document language/direction. */
export function applyLocale(locale: string): void {
  const next = RESOURCES[locale] ? locale : DEFAULT_LOCALE;
  if (document.documentElement.lang !== next) {
    document.documentElement.lang = next;
    document.documentElement.dir = textDirection(next);
  }
  try {
    window.localStorage.setItem(LOCALE_KEY, next);
  } catch {
    /* storage unavailable; the choice just will not persist */
  }
  if (next === currentLocale) return;
  currentLocale = next;
  emit();
}

export function setLocale(locale: string): void {
  applyLocale(locale);
}

/** Initialise from the stored preference. Called once at startup. */
export function initLocale(): void {
  currentLocale = storedLocale();
  applyLocale(currentLocale);
}

export const AVAILABLE_LOCALES: readonly string[] = Object.keys(RESOURCES);

export type { MessageKey };

export interface TranslateParams {
  count?: number;
  [key: string]: string | number | undefined;
}

export function getLocale(): string {
  return currentLocale;
}

export function localeLabel(locale: string): string {
  return LOCALE_META[locale]?.label ?? locale;
}

export function textDirection(locale: string = currentLocale): 'ltr' | 'rtl' {
  return LOCALE_META[locale]?.dir ?? 'ltr';
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function formatNumber(value: number, locale = currentLocale): string {
  try {
    return new Intl.NumberFormat(locale).format(value);
  } catch {
    return String(value);
  }
}

export function formatDateTime(iso: string, locale = currentLocale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  } catch {
    return d.toISOString();
  }
}

/** mm:ss.d — fixed width so the timer does not reflow while running. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const tenths = Math.floor((total % 1000) / 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

/* ------------------------------------------------------------------ */
/* Translation                                                         */
/* ------------------------------------------------------------------ */

function lookup(locale: string, key: string): string | undefined {
  const dict = RESOURCES[locale] as Record<string, string> | undefined;
  return dict?.[key];
}

function interpolate(template: string, params: TranslateParams | undefined): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const v = params[name];
    return v === undefined ? match : String(v);
  });
}

/**
 * Translate `key` for the active locale.
 *
 * Pluralisation follows the i18next convention: when `count` is supplied,
 * `<key>_one` is preferred over `<key>_other`, which is preferred over `<key>`.
 * `#` inside the template is replaced by the formatted count.
 */
export function translate(key: MessageKey | string, params?: TranslateParams): string {
  const locale = currentLocale;

  let template: string | undefined;
  if (params && typeof params.count === 'number') {
    const suffix = params.count === 1 ? 'one' : 'other';
    template =
      lookup(locale, `${key}_${suffix}`) ??
      lookup(locale, `${key}_other`) ??
      lookup(locale, key);
  } else {
    template = lookup(locale, key);
  }

  if (template === undefined) {
    // Loud in dev so a missing string never ships unnoticed, quiet in production.
    if (import.meta.env.DEV) {
      console.warn(`[i18n] missing message: ${key}`);
    }
    return key;
  }

  const withCount = params && typeof params.count === 'number'
    ? template.replace(/#/g, formatNumber(params.count, locale))
    : template;

  return interpolate(withCount, params);
}

/** Bound translator plus formatters for the active locale. */
export function useI18n() {
  const locale = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    locale,
    dir: textDirection(locale),
    t: (key: MessageKey | string, params?: TranslateParams) => translate(key, params),
    formatNumber: (v: number) => formatNumber(v, locale),
    formatDateTime: (iso: string) => formatDateTime(iso, locale),
  };
}

/** Short alias used across the UI. */
export const useT = useI18n;
