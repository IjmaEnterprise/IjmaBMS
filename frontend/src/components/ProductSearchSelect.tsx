import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatStockQty } from '../lib/units';

export interface SearchableVariant {
  id: number;
  product_en: string;
  variant_en: string;
  sku?: string;
  unit?: string;
  brand_en?: string | null;
  sub_category_en?: string | null;
  cost_wac?: number;
  last_purchase_cost?: number;
  sale_price?: number;
  stock_qty?: number;
}

interface Props {
  variants: SearchableVariant[];
  value: string;
  onChange: (variantId: string) => void;
  placeholder?: string;
  showStock?: boolean;
  gojPerCoil?: number;
  blockOutOfStock?: boolean;
  extraCreditByVariant?: Record<number, number>;
}

export default function ProductSearchSelect({
  variants,
  value,
  onChange,
  placeholder = 'Search product...',
  showStock = false,
  gojPerCoil = 108,
  blockOutOfStock = false,
  extraCreditByVariant,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => variants.find((v) => String(v.id) === String(value)) || null,
    [variants, value]
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return variants.slice(0, 50);
    const tokens = q.split(/\s+/).filter(Boolean);
    return variants
      .filter((v) => {
        const hay = `${v.product_en} ${v.variant_en !== 'Standard' ? v.variant_en : ''} ${v.sku || ''} ${v.brand_en || ''} ${v.sub_category_en || ''}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 50);
  }, [variants, query]);

  const displayLabel = selected
    ? `${selected.product_en}${selected.variant_en !== 'Standard' ? ` — ${selected.variant_en}` : ''}`
    : '';

  return (
    <div ref={containerRef} className="relative w-full min-w-[180px] max-w-[280px]">
      {!open ? (
        <div
          onClick={() => {
            setOpen(true);
            setQuery('');
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          title={displayLabel || placeholder}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm flex items-center justify-between gap-1 cursor-pointer hover:border-slate-400"
        >
          <span className={`truncate ${selected ? 'text-slate-800 font-medium' : 'text-slate-400'}`}>
            {displayLabel || placeholder}
          </span>
          {selected ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="text-slate-400 hover:text-slate-600 shrink-0"
              title="Clear"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
        </div>
      ) : (
        <div className="relative">
          <div className="flex items-center border border-blue-500 rounded-lg bg-white px-2 py-1.5 ring-2 ring-blue-100">
            <Search className="w-3.5 h-3.5 text-slate-400 mr-1.5 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type any word (e.g. 7w led)..."
              className="w-full text-sm outline-none bg-transparent"
            />
          </div>
          <div className="absolute left-0 top-full mt-1 w-80 max-w-[90vw] max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-50 divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-3 text-xs text-slate-500 text-center">No matching products found</div>
            ) : (
              filtered.map((v) => {
                const effectiveStock = Number(v.stock_qty ?? 0) + (extraCreditByVariant?.[v.id] ?? 0);
                const isOutOfStock = v.stock_qty !== undefined && effectiveStock <= 1e-6;
                const isDisabled = blockOutOfStock && isOutOfStock && String(v.id) !== String(value);
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={isDisabled}
                    title={isDisabled ? 'Out of stock — add a Purchase first' : undefined}
                    onClick={() => {
                      if (isDisabled) return;
                      onChange(String(v.id));
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full text-left px-3 py-2 transition-colors ${
                      isDisabled
                        ? 'opacity-55 cursor-not-allowed bg-slate-50/80'
                        : 'hover:bg-blue-50'
                    } ${String(v.id) === String(value) ? 'bg-blue-50/70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-slate-800 leading-snug">
                        {v.product_en}
                        {v.variant_en !== 'Standard' ? ` — ${v.variant_en}` : ''}
                      </div>
                      {showStock && isOutOfStock && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                          Out of Stock
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                      {v.brand_en && <span className="bg-slate-100 px-1.5 py-0.5 rounded">{v.brand_en}</span>}
                      {v.sub_category_en && <span>{v.sub_category_en}</span>}
                      {showStock && v.stock_qty !== undefined && (
                        <span className={`ml-auto font-semibold ${isOutOfStock ? 'text-rose-600' : 'text-slate-600'}`}>
                          Stock: {formatStockQty(effectiveStock, v.unit, gojPerCoil)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
