import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface SearchableParty {
  id: number;
  name: string;
  phone?: string;
  address?: string;
  current_due?: number;
}

interface Props {
  parties: SearchableParty[];
  value: string;
  onChange: (partyId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
}

export default function PartySearchSelect({
  parties,
  value,
  onChange,
  placeholder = 'Search customer...',
  emptyLabel = 'Walk-in / Optional',
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => parties.find((p) => String(p.id) === String(value)) || null,
    [parties, value]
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
    if (!q) return parties.slice(0, 60);
    const tokens = q.split(/\s+/).filter(Boolean);
    return parties
      .filter((p) => {
        const hay = `${p.name} ${p.phone || ''} ${p.address || ''}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 60);
  }, [parties, query]);

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      {!open ? (
        <div
          onClick={() => {
            setOpen(true);
            setQuery('');
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] hover:border-indigo-300 text-sm flex items-center justify-between gap-2 cursor-pointer transition"
        >
          <span className={`truncate ${selected ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
            {selected ? selected.name : placeholder}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {selected && Number(selected.current_due || 0) !== 0 && (
              <span
                className={`text-[10.5px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                  Number(selected.current_due) < 0
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-rose-50 text-rose-600'
                }`}
              >
                {Number(selected.current_due) < 0
                  ? `Adv ৳${Math.abs(Number(selected.current_due)).toFixed(0)}`
                  : `Due ৳${Number(selected.current_due).toFixed(0)}`}
              </span>
            )}
            {selected ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                }}
                className="text-slate-400 hover:text-slate-700"
                title="Clear selection"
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
              placeholder="Type name, phone, or address..."
              className="w-full text-sm outline-none bg-transparent text-slate-900"
            />
          </div>
          <div className="absolute left-0 top-full mt-1 w-full min-w-[260px] max-h-64 overflow-y-auto bg-white border border-[#eef0f6] rounded-2xl shadow-2xl z-50 divide-y divide-[#f5f6fa]">
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
                setQuery('');
              }}
              className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-500 hover:bg-[#f8f9fc]"
            >
              {emptyLabel}
            </button>
            {filtered.length === 0 ? (
              <div className="p-3 text-xs text-slate-400 text-center">No match found</div>
            ) : (
              filtered.map((p) => {
                const due = Number(p.current_due || 0);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onChange(String(p.id));
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full text-left px-3.5 py-2 hover:bg-indigo-50/70 transition-colors flex items-center justify-between gap-2 ${
                      String(p.id) === String(value) ? 'bg-indigo-50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800 truncate">{p.name}</div>
                      {(p.phone || p.address) && (
                        <div className="text-[11px] text-slate-400 truncate">
                          {[p.phone, p.address].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    {due !== 0 && (
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-lg shrink-0 tabular-nums ${
                          due < 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {due < 0 ? `Adv ৳${Math.abs(due).toFixed(0)}` : `৳${due.toFixed(0)}`}
                      </span>
                    )}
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
