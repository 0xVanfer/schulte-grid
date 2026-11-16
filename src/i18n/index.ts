import { useSyncExternalStore } from 'react';
import type { MessageKey } from './locales/en';
import {
  AVAILABLE_LOCALES as REGISTRY_LOCALES,
  DEFAULT_LOCALE as REGISTRY_DEFAULT,
  LOCALE_META,
  RESOURCES,
} from './registry';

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
 * object and register it in `registry.ts`. Nothing else changes.
 */

export const DEFAULT_LOCALE = REGISTRY_DEFAULT;

/** Preference key, so a chosen language survives a reload. */
const LOCALE_KEY = 'schulte-grid:locale';

/**
 * Pick a locale from the browser's own preference list.
 *
 * A regional variant falls back to its base language (`zh-CN` → `zh`): a
 * reader who asks for simplified Chinese is served simplified Chinese, and a
 * reader who asks for something we do not ship gets the reference locale.
 */
function detectLocale(): string {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  const wanted = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const raw of wanted) {
    if (!raw) continue;
    const tag = raw.toLowerCase();
    if (RESOURCES[tag]) return tag;
    const base = tag.split('-')[0];
    if (RESOURCES[base]) return base;
  }
  return DEFAULT_LOCALE;
}

function storedLocale(): string {
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY);
    if (saved && RESOURCES[saved]) return saved;
  } catch {
    /* storage unavailable; fall through to detection */
  }
  return detectLocale();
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
function applyLocale(locale: string): void {
  const next = RESOURCES[locale] ? locale : DEFAULT_LOCALE;
  document.documentElement.lang = next;
  document.documentElement.dir = textDirection(next);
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

export const AVAILABLE_LOCALES: readonly string[] = REGISTRY_LOCALES;

export interface LocaleOption {
  code: string;
  /** Name written in the language itself — never translated. */
  label: string;
  dir: 'ltr' | 'rtl';
}

/** Every shipped locale, in the order the picker should list them. */
export function availableLocales(): LocaleOption[] {
  return AVAILABLE_LOCALES.map((code) => ({
    code,
    label: LOCALE_META[code]?.label ?? code,
    dir: LOCALE_META[code]?.dir ?? 'ltr',
  }));
}

export type { MessageKey };

export interface TranslateParams {
  count?: number;
  [key: string]: string | number | undefined;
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

function interpolate(
  template: string,
  params: TranslateParams | undefined,
  locale: string,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const v = params[name];
    if (v === undefined) return match;
    // Numbers go through `Intl` too, so a locale that groups or reorders digits
    // gets its own convention rather than a bare `String(number)`.
    return typeof v === 'number' ? formatNumber(v, locale) : String(v);
  });
}

/**
 * Plural category for a count, per CLDR.
 *
 * `Intl.PluralRules` is the only honest answer: English needs `one`/`other`,
 * Chinese needs `other` for every number, and Arabic has six categories. A
 * hardcoded `count === 1` would silently pick the wrong form in both of the
 * non-English cases.
 */
const pluralRulesCache = new Map<string, Intl.PluralRules>();

function pluralCategory(locale: string, count: number): string {
  try {
    let rules = pluralRulesCache.get(locale);
    if (!rules) {
      rules = new Intl.PluralRules(locale);
      pluralRulesCache.set(locale, rules);
    }
    return rules.select(count);
  } catch {
    return count === 1 ? 'one' : 'other';
  }
}

/**
 * Translate `key` for the active locale.
 *
 * Pluralisation follows the i18next convention: when `count` is supplied,
 * `<key>_<category>` is preferred over `<key>_other`, which is preferred over
 * `<key>`. `#` inside the template is replaced by the formatted count.
 */
export function translate(key: MessageKey | string, params?: TranslateParams): string {
  const locale = currentLocale;

  let template: string | undefined;
  if (params && typeof params.count === 'number') {
    template =
      lookup(locale, `${key}_${pluralCategory(locale, params.count)}`) ??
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

  return interpolate(withCount, params, locale);
}

/** Bound translator plus formatters for the active locale. */
export function useI18n() {
  const locale = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    locale,
    dir: textDirection(locale),
    t: (key: MessageKey | string, params?: TranslateParams) => translate(key, params),
    formatNumber: (v: number) => formatNumber(v, locale),
  };
}

/** Short alias used across the UI. */
export const useT = useI18n;
