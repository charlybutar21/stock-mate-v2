import { AlertTriangle, HelpCircle, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';
import type { RadarSignalRegime, RadarSignalSummary } from '@/shared/domain';
import { Badge, cn, Modal, type BadgeTone } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';

export function signalRegimeTone(regime: RadarSignalRegime): BadgeTone {
  if (regime === 'STRONG_BULLISH') return 'positive';
  if (regime === 'CONSTRUCTIVE') return 'info';
  if (regime === 'NEUTRAL') return 'warning';
  if (regime === 'CAUTION') return 'negative';
  return 'neutral';
}

export function SignalBadge({
  signal,
  compact = false,
  onClick,
}: {
  signal: RadarSignalSummary;
  compact?: boolean;
  onClick?: () => void;
}) {
  const { t } = useI18n();
  const label = t.radar.signalRegimes[signal.regime];
  const hasGuardrail = signal.guardrails.length > 0;

  const badgeClasses = cn(
    'inline-flex items-center gap-1 rounded-md border font-semibold transition-colors',
    compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
    signal.regime === 'STRONG_BULLISH' &&
      'border-positive-600/45 bg-positive-50 text-positive-700',
    signal.regime === 'CONSTRUCTIVE' && 'border-brand-600/40 bg-brand-50 text-brand-700',
    signal.regime === 'NEUTRAL' && 'border-warning-600/40 bg-warning-50 text-warning-700',
    signal.regime === 'CAUTION' && 'border-negative-600/40 bg-negative-50 text-negative-700',
    signal.regime === 'INSUFFICIENT_DATA' && 'border-border bg-subtle text-muted',
    onClick && 'cursor-pointer hover:brightness-95',
  );

  const content = (
    <>
      {signal.regime === 'STRONG_BULLISH' || signal.regime === 'CONSTRUCTIVE' ? (
        <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : signal.regime === 'CAUTION' ? (
        <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : null}
      <span className="truncate">{label}</span>
      {signal.score !== null && (
        <span className="font-mono font-bold tabular-nums opacity-90">{signal.score}</span>
      )}
      {hasGuardrail && (
        <AlertTriangle className="h-2.5 w-2.5 shrink-0 opacity-80" aria-hidden="true" />
      )}
    </>
  );

  const tooltip = hasGuardrail
    ? `${label} (${signal.score ?? '-'}/100) — ${signal.guardrails
        .map((g) => t.radar.signalGuardrails[g])
        .join(' ')}`
    : `${label} (${signal.score ?? '-'}/100)`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={tooltip} className={badgeClasses}>
        {content}
      </button>
    );
  }

  return (
    <span title={tooltip} className={badgeClasses}>
      {content}
    </span>
  );
}

export function SignalMethodologyModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.radar.signalMethodologyTitle}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs leading-relaxed text-ink">
        <p className="text-muted">{t.radar.signalMethodologyIntro}</p>

        <div className="space-y-2 rounded-xl border border-border bg-subtle/40 p-3.5">
          <div className="flex items-start gap-2">
            <Badge tone="positive" className="shrink-0">
              45%
            </Badge>
            <span>{t.radar.signalMethodologyPillar1}</span>
          </div>
          <div className="flex items-start gap-2">
            <Badge tone="info" className="shrink-0">
              30%
            </Badge>
            <span>{t.radar.signalMethodologyPillar2}</span>
          </div>
          <div className="flex items-start gap-2">
            <Badge tone="warning" className="shrink-0">
              25%
            </Badge>
            <span>{t.radar.signalMethodologyPillar3}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            ['STRONG_BULLISH', 'CONSTRUCTIVE', 'NEUTRAL', 'CAUTION'] as const
          ).map((regime) => (
            <div key={regime} className="rounded-lg border border-border bg-panel p-2.5">
              <Badge tone={signalRegimeTone(regime)}>{t.radar.signalRegimes[regime]}</Badge>
              <p className="mt-1.5 text-[11px] text-muted">{t.radar.signalRegimeHints[regime]}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-warning-600/30 bg-warning-50/50 p-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-warning-700">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.radar.signalMethodologyGuardrailsTitle}</span>
          </div>
          <ul className="mt-2 space-y-1.5 text-ink/90">
            {(
              [
                'LOW_LIQUIDITY_CAP',
                'HIGH_RISK_TRAP_OR_WEAK_FQS_CAP',
                'FALLING_KNIFE_GUARD',
                'OVERVALUED_VALUATION_CAP',
              ] as const
            ).map((code) => (
              <li key={code} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning-600" />
                <span>{t.radar.signalGuardrails[code]}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-border bg-subtle/60 p-3 text-[11px] text-muted">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
          <p>{t.radar.signalMethodologyDisclaimer}</p>
        </div>
      </div>
    </Modal>
  );
}
