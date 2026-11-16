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
import { BOARDS_PER_PAGE_OPTIONS } from '../pdf/geometry';
import { useT } from '../i18n';
import { Choice, ChoiceRow, Group, radioGroupKeyDown } from './ui';

/**
 * The selection flow (spec §3.1): tier → variations → output.
 *
 * Every control is rendered from the tier's declared options, so a tier that
 * forbids colour interference simply never offers it — there is no per-variant
 * branching in this component.
 *
 * This panel is pure configuration. It never produces anything itself: the
 * boards on the other side of the screen are derived from these settings live,
 * so there is no "generate" button — the parent's next move is to play or to
 * print the boards that are already there.
 *
 * The layout is built for a wide screen: each group is one heading plus one
 * row of controls, labels sit inline beside their control instead of on a
 * line of their own, and the explanation of a group is a single line under it.
 * The result is a panel that fits on one screen without scrolling.
 */

const OUTPUT_MODES: OutputMode[] = ['screen', 'print'];

export function SetupPanel({
  setup,
  onChange,
  onTierChange,
  canPrint,
}: {
  setup: SetupState;
  onChange: (next: SetupState) => void;
  /** Tier switches go through `applyTier` so legal choices survive the change. */
  onTierChange: (tierId: string) => void;
  /** True when the batch will be printed, so the count matters. */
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

  const sortedTiers = [...DIFFICULTY_TIERS].sort((a, b) => a.sortIndex - b.sortIndex);

  return (
    <div className="setup">
      <h2 className="setup__heading">
        {canPrint ? t('setup.heading_print') : t('setup.heading_screen')}
      </h2>

      <Group step={1} title={t('setup.step_tier')}>
        <div
          className="tier-row"
          role="radiogroup"
          aria-label={t('setup.step_tier')}
          onKeyDown={radioGroupKeyDown}
        >
          {sortedTiers.map((option) => {
            const selected = option.id === tier.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                className={`tier-chip${selected ? ' is-selected' : ''}`}
                onClick={() => onTierChange(option.id)}
              >
                {t(`tier.${option.id}`)}
              </button>
            );
          })}
        </div>

        <ChoiceRow label={t('setup.step_grid')}>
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
        </ChoiceRow>

        <p className="group__note muted">
          {t('setup.tier_summary', {
            description: t(`tier.${tier.id}_desc`),
            cells: cellCount(grid),
            targets,
          })}
        </p>
      </Group>

      <Group step={2} title={t('setup.step_variants')}>
        <div className="variant-list">
          {CATEGORY_ORDER.map((category) => {
            const def = VARIANT_CATALOG.find((c) => c.category === category);
            const values = variantOptions.get(category) ?? [];
            if (!def || values.length === 0) return null;

            // The solve order is not a shared variation — it belongs to screen
            // practice, and lives in that group's own block below.
            if (category === 'order') return null;

            return (
              <ChoiceRow key={category} label={t(`variant.${category}`)}>
                <Choice
                  name={t(`variant.${category}`)}
                  value={setup.variants[category]}
                  options={values.map((value) => ({
                    value,
                    label: t(`variant.${category}_${value}`),
                  }))}
                  onChange={(value) => setVariant(category, value)}
                />
              </ChoiceRow>
            );
          })}
        </div>
        <p className="group__note muted">{t('setup.step_variants_hint')}</p>
      </Group>

      <Group step={3} title={t('setup.step_output')}>
        <Choice
          name={t('setup.step_output')}
          value={setup.mode}
          options={OUTPUT_MODES.map((mode) => ({
            value: mode,
            label: t(`mode.${mode}`),
          }))}
          onChange={(mode) => onChange({ ...setup, mode: mode as OutputMode })}
        />
        <p className="group__note muted">{t(`mode.${setup.mode}_hint`)}</p>
      </Group>

      {canPrint ? (
        <Group title={t('setup.group_print')}>
          <ChoiceRow label={t('setup.count')}>
            <div className="stepper">
              <input
                id="batch-count"
                type="range"
                aria-label={t('setup.count')}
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
          </ChoiceRow>
          <p className="group__note muted">{t('setup.batch_hint', { max: MAX_BATCH })}</p>

          <ChoiceRow label={t('setup.per_page')}>
            <Choice
              name={t('setup.per_page')}
              value={setup.boardsPerPage}
              options={BOARDS_PER_PAGE_OPTIONS.map((perPage) => ({
                value: perPage,
                label: t('setup.per_page_option', { count: perPage }),
              }))}
              onChange={(perPage) => onChange({ ...setup, boardsPerPage: perPage })}
              columns={3}
            />
          </ChoiceRow>
          <p className="group__note muted">{t('setup.per_page_hint')}</p>

          <ChoiceRow label={t('orientation.label')}>
            <Choice
              name={t('orientation.label')}
              value={setup.orientation}
              options={ORIENTATIONS.map((orientation) => ({
                value: orientation,
                label: t(`orientation.${orientation}`),
              }))}
              onChange={(orientation) => onChange({ ...setup, orientation })}
              columns={2}
            />
          </ChoiceRow>
          <p className="group__note muted">{t(`orientation.${setup.orientation}_hint`)}</p>
        </Group>
      ) : (
        <Group title={t('setup.group_screen')}>
          <ChoiceRow label={t('variant.order')}>
            <Choice
              name={t('variant.order')}
              value={setup.variants.order}
              options={(variantOptions.get('order') ?? []).map((value) => ({
                value,
                label: t(`variant.order_${value}`),
              }))}
              onChange={(value) => setVariant('order', value)}
            />
          </ChoiceRow>
          <p className="group__note muted">{t(`setup.order_hint_${setup.variants.order}`)}</p>
        </Group>
      )}

      <div className="seed-row">
        <label className="seed-row__label" htmlFor="seed-input">
          {t('setup.seed_label_optional')}
        </label>
        <input
          id="seed-input"
          type="text"
          value={setup.seed}
          placeholder={t('setup.seed_placeholder')}
          title={t('setup.seed_hint')}
          onChange={(e) => onChange({ ...setup, seed: e.target.value })}
        />
        {setup.seed ? (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => onChange({ ...setup, seed: '' })}
          >
            {t('setup.seed_clear')}
          </button>
        ) : null}
      </div>

      <p className="setup__summary muted">
        {t('setup.summary', {
          count: canPrint ? setup.count : 1,
          tier: t(`tier.${tier.id}`),
          grid: formatGrid(grid),
          targets,
        })}
      </p>
    </div>
  );
}
