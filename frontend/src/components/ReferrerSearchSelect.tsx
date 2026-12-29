import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Wrench } from 'lucide-react';

export interface SearchableReferrer {
  id: number;
  name: string;
  type: string;
  phone?: string;
  address?: string;
  photo_data?: string;
}

interface Props {
  referrers: SearchableReferrer[];
  referrerId: string;
  referenceText: string;
  onSelect: (referrerId: string, referenceText: string) => void;
  placeholder?: string;
}

export default function ReferrerSearchSelect({
  referrers,
  referrerId,
  referenceText,
  onSelect,
  placeholder = 'Select Electrician / Technician or type name...',
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => referrers.find((r) => String(r.id) === String(referrerId)) || null,
    [referrers, referrerId]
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
    if (!q) return referrers.slice(0, 60);
    const tokens = q.split(/\s+/).filter(Boolean);
    return referrers
      .filter((r) => {
        const hay = `${r.name} ${r.type} ${r.phone || ''} ${r.address || ''}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 60);
  }, [referrers, query]);

  const hasValue = Boolean(selected || referenceText.trim());

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      {!open ? (
        <div
          onClick={() => {
            setOpen(true);
            setQuery(selected ? '' : referenceText);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] hover:border-indigo-300 text-sm flex items-center justify-between gap-2 cursor-pointer transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            {selected ? (
              selected.photo_data ? (
                <img
                  src={selected.photo_data}
                  alt={selected.name}
                  className="w-5 h-5 rounded-full object-cover shrink-0 border border-indigo-200"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                  {selected.name.slice(0, 1).toUpperCase()}
                </span>
              )
            ) : (
              <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span className={`truncate ${hasValue ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
              {selected ? selected.name : referenceText || placeholder}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {selected && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-600 hidden sm:inline">
                {selected.type}
              </span>
            )}
            {hasValue ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect('', '');
                }}
                className="text-slate-400 hover:text-slate-700"
                title="Clear reference"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <Search className="w-3.5 h-3.5 text-slate-400" />
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          <div className="flex items-center border border-indigo-400 rounded-xl bg-white px-3 py-2 ring-2 ring-indigo-500/15">
            <Search className="w-3.5 h-3.5 text-indigo-500 mr-2 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) {
                  e.preventDefault();
                  if (filtered.length === 1) {
                    onSelect(String(filtered[0].id), filtered[0].name);
                  } else {
                    onSelect('', query.trim());
                  }
                  setOpen(false);
                }
              }}
              placeholder="Search electrician / technician or type name..."
              className="w-full text-sm outline-none bg-transparent text-slate-900"
            />
          </div>
          <div className="absolute left-0 top-full mt-1 w-full min-w-[280px] max-h-64 overflow-y-auto bg-white border border-[#eef0f6] rounded-2xl shadow-2xl z-50 divide-y divide-[#f5f6fa]">
            <button
              type="button"
              onClick={() => {
                onSelect('', '');
                setOpen(false);
                setQuery('');
              }}
              className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-500 hover:bg-[#f8f9fc]"
            >
              No Reference / Direct Sale
            </button>

            {query.trim() && (
              <button
                type="button"
                onClick={() => {
                  onSelect('', query.trim());
                  setOpen(false);
                }}
                className="w-full text-left px-3.5 py-2 text-xs font-semibold text-indigo-600 bg-indigo-50/40 hover:bg-indigo-50"
              >
                Use custom name: &ldquo;{query.trim()}&rdquo;
              </button>
            )}

            {filtered.length === 0 ? (
              <div className="p-3 text-xs text-slate-400 text-center">No saved technician matches</div>
            ) : (
              filtered.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onSelect(String(r.id), r.name);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full text-left px-3.5 py-2 hover:bg-indigo-50/70 transition-colors flex items-center justify-between gap-2.5 ${
                    String(r.id) === String(referrerId) ? 'bg-indigo-50' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {r.photo_data ? (
                      <img
                        src={r.photo_data}
                        alt={r.name}
                        className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#eceef5]"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center shrink-0">
                        {r.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800 truncate">{r.name}</div>
                      {r.phone && <div className="text-[11px] text-slate-400 truncate">{r.phone}</div>}
                    </div>
                  </div>
                  <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg bg-[#f4f5fb] text-indigo-600 shrink-0">
                    {r.type}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
