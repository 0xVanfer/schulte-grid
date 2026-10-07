import { AVAILABLE_LOCALES, localeLabel, setLocale, useT } from '../i18n';

/**
 * Language picker.
 *
 * English is the only shipped locale, so this renders nothing today. It exists
 * so the i18n scaffolding is genuinely wired rather than merely declared:
 * registering a second locale in `i18n/index.ts` makes the control appear with
 * no change here, and every string it would swap already comes from the resource
 * files.
 */
export function LocaleSwitcher() {
  const { locale, t } = useT();

  if (AVAILABLE_LOCALES.length < 2) return null;

  return (
    <label className="locale-switcher">
      <span className="sr-only">{t('common.language')}</span>
      <select
        value={locale}
        onChange={(e) => setLocale(e.target.value)}
        aria-label={t('common.language')}
      >
        {AVAILABLE_LOCALES.map((code) => (
          <option key={code} value={code}>
            {localeLabel(code)}
          </option>
        ))}
      </select>
    </label>
  );
}
