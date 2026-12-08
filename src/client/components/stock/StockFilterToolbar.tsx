import { RotateCcw, Search, X } from 'lucide-react';
import type { CatalogSortOption } from '@/shared/contracts';
import { IDX_SECTORS, type IdxSector } from '@/shared/domain';
import { Button, cn, Input, Select } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';

export interface SortOptionItem {
  value: CatalogSortOption;
  label: string;
}

export function StockFilterToolbar({
  search,
  onSearchChange,
  sector,
  onSectorChange,
  sort,
  onSortChange,
  sortOptions,
  sortAriaLabel,
  hasActiveFilters,
  onResetFilters,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  sector: IdxSector | '';
  onSectorChange: (value: IdxSector | '') => void;
  sort: CatalogSortOption;
  onSortChange: (value: CatalogSortOption) => void;
  sortOptions: SortOptionItem[];
  sortAriaLabel: string;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-panel p-3.5 sm:grid-cols-2 lg:grid-cols-12 surface-elevated">
      <div className="relative sm:col-span-2 lg:col-span-5">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <Input
          placeholder={t.watchlist.searchPlaceholder}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={t.watchlist.searchPlaceholder}
          className="h-9 pl-9 pr-8 text-xs"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="lg:col-span-3">
        <Select
          value={sector}
          onChange={(e) => onSectorChange(e.target.value as IdxSector | '')}
          aria-label={t.watchlist.allSectors}
          className={cn(
            'h-9 text-xs',
            sector && 'border-brand-600/55 font-medium text-brand-700',
          )}
        >
          <option value="">{t.watchlist.allSectors}</option>
          {IDX_SECTORS.map((s) => (
            <option key={s} value={s}>
              {t.sectors[s]}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex items-center gap-2 lg:col-span-4">
        <Select
          value={sort}
          onChange={(e) => onSortChange(e.target.value as CatalogSortOption)}
          aria-label={sortAriaLabel}
          className="h-9 flex-1 text-xs"
        >
          {sortOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onResetFilters}
            className="h-9 shrink-0 px-2.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t.watchlist.resetFilters}
          </Button>
        )}
      </div>
    </div>
  );
}
