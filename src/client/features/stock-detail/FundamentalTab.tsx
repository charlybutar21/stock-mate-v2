import { RotateCcw, Save } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { MarketStockDto } from '@/shared/contracts';
import type { ValuationSummary } from '@/shared/domain';
import { QualityBreakdownCard } from '@/client/components/stock/QualityBreakdownCard';
import {
  Badge,
  Button,
  Card,
  cn,
  Field,
  Input,
  SectionHeader,
  TermTooltip,
} from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatIdr, formatPercent } from '@/client/lib/formatters';
import type { WhatIfDraft } from './useStockDetail';

export function FundamentalTab({
  stock,
  effectivePrice,
  liveValuation,
  draft,
  setDraft,
  targetPer,
  targetPbv,
  discountRatePct,
  isMutating,
  onSaveWhatIf,
}: {
  stock: MarketStockDto;
  effectivePrice: number;
  liveValuation: ValuationSummary;
  draft: WhatIfDraft;
  setDraft: Dispatch<SetStateAction<WhatIfDraft>>;
  targetPer: string;
  targetPbv: string;
  discountRatePct: string;
  isMutating: boolean;
  onSaveWhatIf: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="space-y-6 animate-fade-up">
      <section className="space-y-4">
        <SectionHeader
          title={t.detail.sectionCoreMethods}
          subtitle={t.detail.sectionCoreMethodsSub}
        />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {liveValuation.methods.map((m) => {
            const isPrimaryBankPbv =
              stock.sector === 'FINANCIALS' && m.method === 'relativePbv';
            const diffPct =
              m.status === 'VALID' && m.fairValue !== null
                ? ((m.fairValue - effectivePrice) / m.fairValue) * 100
                : null;
            return (
              <Card
                key={m.method}
                variant={isPrimaryBankPbv ? 'highlight' : 'display'}
                className="flex flex-col justify-between p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      <TermTooltip
                        label={t.methods[m.method]}
                        definition={t.glossary[m.method]}
                      />
                    </span>
                    {isPrimaryBankPbv && <Badge tone="info">{t.detail.primaryBankRef}</Badge>}
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{t.methodDescriptions[m.method]}</p>
                </div>
                <div className="mt-4 border-t border-border/70 pt-3">
                  {m.status === 'VALID' && m.fairValue !== null ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-lg font-bold text-ink tabular-nums">
                        {formatIdr(m.fairValue)}
                      </span>
                      <span
                        className={cn(
                          'font-mono text-xs font-bold tabular-nums',
                          (diffPct ?? 0) >= 30
                            ? 'text-positive-700'
                            : (diffPct ?? 0) >= 0
                              ? 'text-warning-700'
                              : 'text-negative-600',
                        )}
                      >
                        MoS {formatPercent(diffPct, true)}
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-muted">
                      {m.reasonCode ? t.methodReasons[m.reasonCode] : t.common.na}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        {/* Interactive What-If Workbench */}
        <Card variant="editable" className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-editable-header px-5 py-3">
            <div>
              <h3 className="font-display text-sm font-bold text-ink">{t.detail.whatIfTitle}</h3>
              <p className="text-xs text-muted">{t.detail.whatIfSubtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDraft({})}
                disabled={Object.keys(draft).length === 0}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t.common.reset}
              </Button>
              <Button size="sm" onClick={onSaveWhatIf} disabled={isMutating}>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {isMutating ? t.detail.savingAssumptions : t.detail.saveAssumptions}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
            <Field label={t.watchlist.form.targetPer} tooltip={t.glossary.targetPer} htmlFor="wi-per">
              <Input
                id="wi-per"
                type="number"
                min="0.1"
                step="0.5"
                value={targetPer}
                onChange={(e) => setDraft((d) => ({ ...d, targetPer: e.target.value }))}
                className="font-mono tabular-nums"
              />
            </Field>
            <Field label={t.watchlist.form.targetPbv} tooltip={t.glossary.targetPbv} htmlFor="wi-pbv">
              <Input
                id="wi-pbv"
                type="number"
                min="0.1"
                step="0.1"
                value={targetPbv}
                onChange={(e) => setDraft((d) => ({ ...d, targetPbv: e.target.value }))}
                className="font-mono tabular-nums"
              />
            </Field>
            <Field
              label={t.watchlist.form.discountRatePct}
              tooltip={t.glossary.discountRate}
              htmlFor="wi-disc"
            >
              <Input
                id="wi-disc"
                type="number"
                min={1}
                max={50}
                step="0.5"
                value={discountRatePct}
                onChange={(e) => setDraft((d) => ({ ...d, discountRatePct: e.target.value }))}
                className="font-mono tabular-nums"
              />
            </Field>
          </div>
        </Card>
      </section>

      <section className="space-y-4">
        <SectionHeader
          title={t.radar.sectionQualityTitle}
          subtitle={t.radar.sectionQualitySub}
          role="calculated"
          roleLabel={t.common.calculatedTag}
        />
        <QualityBreakdownCard
          quality={stock.quality}
          fundamentals={stock.fundamentals}
          dividendYieldPct={liveValuation.ratios.dividendYieldPct}
          hideLiquidityDuplicates
        />
      </section>
    </div>
  );
}
