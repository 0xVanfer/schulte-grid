import { useMemo } from 'react';
import type { VariantCategory, VariantSelection } from '../core/types';
import type { SetupState, OutputMode } from '../state/setup';
import { DIFFICULTY_TIERS, cellCount, getTier, gridKey } from '../config/tiers';
import {
  CATEGORY_ORDER,
  MAX_BATCH,
  MIN_BATCH,
  ORIENTATIONS,
  VARIANT_CATALOG,
  allowedValues,
  formatGrid,
  sequenceLengthFor,
} from '../config/variants';
import { setupGrid } from '../state/setup';
import { useT } from '../i18n';
import { Choice, Field, Section } from './ui';

/**
 * The selection flow (spec §3.1): tier → variants → quantity → output.
 *
 * Every control is rendered from the tier's declared options, so a tier that
 * forbids colour interference simply never offers it — there is no per-variant
 * branching in this component.
 */

const OUTPUT_MODES: OutputMode[] = ['screen', 'print', 'both'];

export function SetupPanel({
  setup,
  onChange,
  onTierChange,
  onGenerate,
  canPlay,
  canPrint,
}: {
  setup: SetupState;
  onChange: (next: SetupState) => void;
  /** Tier switches go through `applyTier` so legal choices survive the change. */
  onTierChange: (tierId: string) => void;
  onGenerate: () => void;
  canPlay: boolean;
  canPrint: boolean;
}) {
  const { t } = useT();
  const tier = getTier(setup.tierId);
  const grid = setupGrid(setup);
  const targets = sequenceLengthFor(tier, grid, setup.variants.density);

  // Every variant category holds plain strings, so a single widening cast here
  // is enough to keep `setVariant` generic across categories.
  const setVariant = (category: VariantCategory, value: string) => {
    onChange({
      ...setup,
      variants: { ...setup.variants, [category]: value } as VariantSelection,
    });
  };

  const setGrid = (rows: number, cols: number) => {
    onChange({ ...setup, gridRows: rows, gridCols: cols });
  };

  const variantOptions = useMemo(() => {
    const map = new Map<VariantCategory, string[]>();
    for (const cat of CATEGORY_ORDER) {
      map.set(cat, [...allowedValues(tier, cat)] as string[]);
    }
    return map;
  }, [tier]);

  return (
    <div className="setup">
      <Section step={1} title={t('setup.step_tier')} hint={t('setup.step_tier_hint')}>
        <div className="tier-grid" role="radiogroup" aria-label={t('setup.step_tier')}>
          {[...DIFFICULTY_TIERS]
            .sort((a, b) => a.sortIndex - b.sortIndex)
            .map((option) => {
              const selected = option.id === tier.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`tier-card${selected ? ' is-selected' : ''}`}
                  onClick={() => onTierChange(option.id)}
                >
                  <span className="tier-card__name">{t(`tier.${option.id}`)}</span>
                  <span className="tier-card__desc muted">{t(`tier.${option.id}_desc`)}</span>
                  <span className="tier-card__meta muted">
                    {option.gridOptions.map((g) => formatGrid(g)).join(' · ')}
                  </span>
                </button>
              );
            })}
        </div>
      </Section>

      <Section step={2} title={t('setup.step_variants')} hint={t('setup.step_variants_hint')}>
        <div className="variant-grid">
          {CATEGORY_ORDER.map((category) => {
            const def = VARIANT_CATALOG.find((c) => c.category === category);
            const values = variantOptions.get(category) ?? [];
            if (!def || values.length === 0) return null;

            return (
              <div className="variant-row" key={category}>
                <h3 className="variant-row__title">{t(`variant.${category}`)}</h3>
                <Choice
                  name={t(`variant.${category}`)}
                  value={setup.variants[category]}
                  options={values.map((value) => ({
                    value,
                    label: t(`variant.${category}_${value}`),
                  }))}
                  onChange={(value) => setVariant(category, value)}
                />
              </div>
            );
          })}
        </div>
      </Section>

      <Section title={t('setup.step_grid')} hint={t('setup.step_grid_hint')}>
        <Choice
          name={t('setup.step_grid')}
          value={gridKey(grid)}
          options={tier.gridOptions.map((option) => ({
            value: gridKey(option),
            label: formatGrid(option),
          }))}
          onChange={(value) => {
            const [rows, cols] = value.split('x').map(Number);
            if (rows && cols) setGrid(rows, cols);
          }}
          columns={Math.min(tier.gridOptions.length, 6)}
        />
        <p className="muted setup__targets">
          {t('setup.targets', { cells: cellCount(grid), targets })}
        </p>
      </Section>

      <Section step={3} title={t('setup.step_batch')} hint={t('setup.batch_hint', { max: MAX_BATCH })}>
        <div className="stepper">
          <input
            id="batch-count"
            type="range"
            aria-label={t('setup.step_batch')}
            min={MIN_BATCH}
            max={MAX_BATCH}
            step={1}
            value={setup.count}
            onChange={(e) => onChange({ ...setup, count: Number(e.target.value) })}
          />
          <output className="stepper__value" htmlFor="batch-count">
            {setup.count}
          </output>
        </div>

        <Field
          label={`${t('setup.seed_label')} (${t('common.optional').toLowerCase()})`}
          hint={t('setup.seed_hint')}
          htmlFor="seed-input"
        >
          <div className="seed-row">
            <input
              id="seed-input"
              type="text"
              value={setup.seed}
              placeholder={t('setup.seed_placeholder')}
              onChange={(e) => onChange({ ...setup, seed: e.target.value })}
            />
            {setup.seed ? (
              <button type="button" className="btn btn--ghost" onClick={() => onChange({ ...setup, seed: '' })}>
                {t('setup.seed_clear')}
              </button>
            ) : null}
          </div>
        </Field>
      </Section>

      <Section step={4} title={t('setup.step_output')}>
        <Choice
          name={t('setup.step_output')}
          value={setup.mode}
          options={OUTPUT_MODES.map((mode) => ({
            value: mode,
            label: t(`mode.${mode}`),
            hint: t(`mode.${mode}_hint`),
          }))}
          onChange={(mode) => onChange({ ...setup, mode: mode as OutputMode })}
        />

        {setup.mode !== 'screen' ? (
          <div className="sub-block">
            <h3 className="variant-row__title">{t('orientation.label')}</h3>
            <Choice
              name={t('orientation.label')}
              value={setup.orientation}
              options={ORIENTATIONS.map((orientation) => ({
                value: orientation,
                label: t(`orientation.${orientation}`),
                hint: t(`orientation.${orientation}_hint`),
              }))}
              onChange={(orientation) => onChange({ ...setup, orientation })}
              columns={2}
            />
          </div>
        ) : null}

        {setup.mode !== 'print' ? (
          <div className="sub-block">
            <h3 className="variant-row__title">{t('play.hint_mode')} / {t('play.feedback_mode')}</h3>
            <div className="sub-block__row">
              <Choice
                name={t('play.hint_mode')}
                value={setup.hint}
                options={(['off', 'subtle', 'explicit'] as const).map((hint) => ({
                  value: hint,
                  label: t(`play.hint_${hint}`),
                }))}
                onChange={(hint) => onChange({ ...setup, hint })}
              />
              <Choice
                name={t('play.feedback_mode')}
                value={setup.feedback}
                options={(['off', 'gentle', 'strict'] as const).map((feedback) => ({
                  value: feedback,
                  label: t(`play.feedback_${feedback}`),
                }))}
                onChange={(feedback) => onChange({ ...setup, feedback })}
              />
            </div>
          </div>
        ) : null}
      </Section>

      <div className="setup__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={onGenerate}
          disabled={!canPlay && !canPrint}
        >
          {t('setup.generate')}
        </button>
        <span className="muted">
          {t('setup.summary', {
            count: setup.count,
            tier: t(`tier.${tier.id}`),
            grid: formatGrid(grid),
            targets,
          })}
        </span>
      </div>
    </div>
  );
}
