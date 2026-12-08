import { Info, Pencil, Save } from 'lucide-react';
import type { MarketStockDto } from '@/shared/contracts';
import {
  HoldingTranchesEditor,
  type EditableHoldingRow,
} from '@/client/components/stock/HoldingTranchesEditor';
import { Button, Card } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatIdr, formatShortDate } from '@/client/lib/formatters';

export function PositionTab({
  stock,
  effectivePrice,
  activeHoldingRows,
  onChangeHoldingRows,
  onSavePosition,
  onOpenEditModal,
  isMutating,
}: {
  stock: MarketStockDto;
  effectivePrice: number;
  activeHoldingRows: EditableHoldingRow[];
  onChangeHoldingRows: (rows: EditableHoldingRow[]) => void;
  onSavePosition: () => void;
  onOpenEditModal: () => void;
  isMutating: boolean;
}) {
  const { t, lang } = useI18n();

  return (
    <div className="space-y-6 animate-fade-up">
      {!stock.watchlistItemId && (
        <div className="flex items-center gap-2 rounded-xl border border-brand-600/25 bg-brand-50/50 px-4 py-2.5 text-xs text-brand-700">
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.detail.readOnlyHint}</span>
        </div>
      )}

      <Card variant="editable" className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-editable-header px-5 py-3.5">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">{t.detail.myPositionTitle}</h3>
            <p className="text-xs text-muted">{t.detail.sectionPositionSub}</p>
          </div>
          <Button size="sm" onClick={onSavePosition} disabled={isMutating}>
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {t.detail.savePosition}
          </Button>
        </div>

        <div className="p-5">
          <HoldingTranchesEditor
            rows={activeHoldingRows}
            onChange={onChangeHoldingRows}
            currentPrice={effectivePrice}
          />
        </div>
      </Card>

      <Card variant="display" className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-ink">{t.detail.thesisTitle}</h3>
          <Button variant="secondary" size="sm" onClick={onOpenEditModal}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            {t.detail.editStock}
          </Button>
        </div>
        {stock.targetBuyPrice !== null && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-brand-600/30 bg-brand-50/60 px-3 py-1.5 text-xs">
            <span className="text-muted">{t.detail.targetBuy}:</span>
            <strong className="font-mono text-brand-700 tabular-nums">
              {formatIdr(stock.targetBuyPrice)}
            </strong>
          </div>
        )}
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink/90">
          {stock.investmentThesis || <span className="text-muted">{t.detail.noThesis}</span>}
        </p>
        <div className="border-t border-border/70 pt-2.5 text-[11px] text-muted">
          {t.detail.updatedAt}: {formatShortDate(stock.updatedAt, lang)} ·{' '}
          {t.detail.corporateActionNote}
        </div>
      </Card>
    </div>
  );
}
