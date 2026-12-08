import type { IhsgBenchmarkDto, MarketStockDto, PerformanceDto, TechnicalDto } from '@/shared/contracts';
import type { RadarSignalSummary } from '@/shared/domain';
import { SectionHeader } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { PerformanceSection } from './PerformanceSection';
import { TechnicalAnalysisSection } from './TechnicalAnalysisSection';

export function TechnicalTab({
  stock,
  effectivePrice,
  effectiveTechnical,
  effectivePerformance,
  liveSignal,
  benchmark,
}: {
  stock: MarketStockDto;
  effectivePrice: number;
  effectiveTechnical: TechnicalDto;
  effectivePerformance: PerformanceDto;
  liveSignal: RadarSignalSummary;
  benchmark: IhsgBenchmarkDto | null;
}) {
  const { t } = useI18n();

  return (
    <div className="space-y-6 animate-fade-up">
      <section className="space-y-4">
        <SectionHeader
          title={t.detail.sectionTechnical}
          subtitle={t.detail.sectionTechnicalSub}
          role="calculated"
          roleLabel={t.common.calculatedTag}
        />
        <TechnicalAnalysisSection
          currentPrice={effectivePrice}
          technical={effectiveTechnical}
          signal={liveSignal}
        />
      </section>

      <section className="space-y-4">
        <SectionHeader
          title={t.detail.sectionPerformance}
          subtitle={t.detail.sectionPerformanceSub}
          role="calculated"
          roleLabel={t.common.calculatedTag}
        />
        <PerformanceSection
          ticker={stock.ticker}
          dailyChangePct={stock.dailyChangePct}
          performance={effectivePerformance}
          benchmark={benchmark}
        />
      </section>
    </div>
  );
}
