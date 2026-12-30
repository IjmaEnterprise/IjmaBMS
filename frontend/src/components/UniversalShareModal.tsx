import { useEffect, useMemo, useState } from 'react';
import {
  Share2,
  X,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  ShieldOff,
  MessageCircle,
  Send,
  MessageSquare,
  Mail,
  Link2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';

export type ShareEntityType =
  | 'customer'
  | 'supplier'
  | 'sale_memo'
  | 'purchase_memo'
  | 'capital_source'
  | 'fund_holder';

export interface ShareTarget {
  type: ShareEntityType;
  key: string | number;
  label: string;
  sublabel?: string;
  phone?: string;
}

interface ShareStatusResponse {
  is_active: boolean;
  portal_configured: boolean;
  url: string;
  last_synced_at: string | null;
  last_sync_status: string;
  last_sync_error: string;
  sync_ok?: boolean;
  sync_error?: string;
  meta?: {
    title: string;
    subtitle: string;
    recipient_phone: string;
    summary_lines: string[];
  } | null;
}

const TYPE_BADGE: Record<ShareEntityType, string> = {
  customer: 'Customer Khata',
  supplier: 'Supplier Khata',
  sale_memo: 'Sales Memo',
  purchase_memo: 'Purchase Memo',
  capital_source: 'Capital & Fund Source',
  fund_holder: 'Member Deposit / Loan',
};

function normalizeBdPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

export default function UniversalShareModal({
  target,
  onClose,
}: {
  target: ShareTarget | null;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<ShareStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [customNote, setCustomNote] = useState('');

  useEffect(() => {
    if (!target) {
      setStatus(null);
      setToast(null);
      setCustomNote('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setToast(null);
    setCustomNote('');
    api<ShareStatusResponse>(
      `/api/share/status?type=${encodeURIComponent(target.type)}&key=${encodeURIComponent(String(target.key))}`
    )
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setToast({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load share status' });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target]);

  const phone = useMemo(
    () => (status?.meta?.recipient_phone || target?.phone || '').trim(),
    [status?.meta?.recipient_phone, target?.phone]
  );

  const shareText = useMemo(() => {
    if (!target || !status?.url) return '';
    const lines = status.meta?.summary_lines?.length
      ? [...status.meta.summary_lines]
      : [`${target.label}${target.sublabel ? ` (${target.sublabel})` : ''}`];
    if (customNote.trim()) {
      lines.push(`Note: ${customNote.trim()}`);
    }
    lines.push('', `View full statement online: ${status.url}`);
    return lines.join('\n');
  }, [target, status, customNote]);

  const emailSubject = useMemo(() => {
    if (!target) return 'Statement';
    return status?.meta?.title || `${target.label} — ${TYPE_BADGE[target.type]}`;
  }, [target, status]);

  if (!target) return null;

  const flash = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const handleEnableOrSync = async () => {
    setBusy(true);
    setToast(null);
    try {
      const res = await api<ShareStatusResponse>('/api/share/enable', {
        method: 'POST',
        body: JSON.stringify({
          type: target.type,
          key: String(target.key),
        }),
      });
      setStatus(res);
      if (res.sync_ok === false) {
        flash('err', res.sync_error || 'Link created, but portal sync failed.');
      } else {
        flash('ok', 'Synced live to isolated Cloudflare Portal.');
      }
    } catch (err: unknown) {
      flash('err', err instanceof Error ? err.message : 'Failed to enable share link');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    if (!window.confirm('Generate a brand-new link? The previous link will immediately stop working.')) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await api<ShareStatusResponse>('/api/share/regenerate', {
        method: 'POST',
        body: JSON.stringify({
          type: target.type,
          key: String(target.key),
        }),
      });
      setStatus(res);
      flash('ok', 'New secure link generated and synced. Old link is disabled.');
    } catch (err: unknown) {
      flash('err', err instanceof Error ? err.message : 'Failed to regenerate link');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!window.confirm('Disable this share link? Anyone opening it will see "Link Disabled".')) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await api<ShareStatusResponse>(
        `/api/share/revoke?type=${encodeURIComponent(target.type)}&key=${encodeURIComponent(String(target.key))}`,
        { method: 'DELETE' }
      );
      setStatus(res);
      flash('ok', 'Share link disabled and removed from portal.');
    } catch (err: unknown) {
      flash('err', err instanceof Error ? err.message : 'Failed to revoke link');
    } finally {
      setBusy(false);
    }
  };

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      } catch {
        return false;
      }
    }
  };

  const handleCopyUrl = async () => {
    if (!status?.url) return;
    if (await copyToClipboard(status.url)) {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const handleCopyMessage = async () => {
    if (!shareText) return;
    if (await copyToClipboard(shareText)) {
      setCopiedMsg(true);
      flash('ok', 'Full formatted message + link copied!');
      window.setTimeout(() => setCopiedMsg(false), 2000);
    }
  };

  const handleWhatsApp = () => {
    if (!status?.url) return;
    const norm = normalizeBdPhone(phone);
    const waUrl = norm
      ? `https://wa.me/${norm}?text=${encodeURIComponent(shareText)}`
      : `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleMessenger = async () => {
    if (!status?.url) return;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    await copyToClipboard(shareText);
    if (isMobile && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: emailSubject, text: shareText, url: status.url });
        return;
      } catch {
        // fall through to Messenger URL
      }
    }
    flash('ok', 'Message & link copied! Paste directly into your Messenger chat.');
    window.open('https://www.messenger.com/new', '_blank', 'noopener,noreferrer');
  };

  const handleSms = () => {
    if (!status?.url) return;
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const sep = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? '&' : '?';
    const smsHref = cleanPhone
      ? `sms:${cleanPhone}${sep}body=${encodeURIComponent(shareText)}`
      : `sms:${sep}body=${encodeURIComponent(shareText)}`;
    window.location.href = smsHref;
  };

  const handleEmail = () => {
    if (!status?.url) return;
    const mailHref = `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(shareText)}`;
    window.location.href = mailHref;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-[#eef0f6] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#f1f3f9] bg-gradient-to-r from-[#fafbff] to-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-slate-900 truncate">{target.label}</h3>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 text-[10.5px] font-bold">
                  {TYPE_BADGE[target.type]}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {status?.meta?.subtitle || target.sublabel || 'Isolated Cloudflare read-only statement link'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {toast && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{toast.text}</span>
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">Checking portal share status...</div>
          ) : !status?.is_active ? (
            <div className="rounded-2xl border border-[#eef0f6] bg-[#fafbff] p-5 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Create Isolated Share Link</div>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                  Publishes a safe read-only snapshot to your separate Cloudflare portal. Your main BMS app, profits, and other records stay 100% private.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleEnableOrSync}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-bold shadow-sm shadow-indigo-500/20 disabled:opacity-50"
              >
                <Link2 className="w-4 h-4" />
                {busy ? 'Publishing to Portal...' : 'Generate & Sync Share Link'}
              </button>
            </div>
          ) : (
            <>
              {/* Live Status + URL */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Live on Isolated Cloudflare Portal
                  </span>
                  {status.last_synced_at && (
                    <span className="text-slate-500">Synced: {status.last_synced_at.slice(0, 16).replace('T', ' ')}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={status.url}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white border border-emerald-200 text-xs font-mono text-slate-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-[#dce2ee] text-xs font-bold text-slate-700 shrink-0"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUrl ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={status.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-bold shrink-0"
                    title="Open public read-only page"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open
                  </a>
                </div>
              </div>

              {/* Optional Short Note */}
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
                  Optional Message Note
                </label>
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="e.g. Please review and confirm..."
                  className="w-full px-3 py-2 rounded-xl bg-[#f8f9fc] border border-[#eceef5] text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-400"
                />
              </div>

              {/* 4 Share Channels + Copy Full Summary */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                  Share Directly Via
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={handleWhatsApp}
                    className="flex flex-col items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-xs transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleMessenger}
                    className="flex flex-col items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Send className="w-4 h-4" />
                    <span>Messenger</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSms}
                    className="flex flex-col items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-violet-500 hover:bg-violet-600 text-white text-xs font-bold shadow-xs transition"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>SMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleEmail}
                    className="flex flex-col items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-xs transition"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Email</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#f4f5fb] hover:bg-indigo-50 text-indigo-700 text-xs font-bold transition"
                >
                  {copiedMsg ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedMsg ? 'Formatted Summary + Link Copied!' : 'Copy Full Formatted Summary & Link'}
                </button>
              </div>

              {/* Link Controls Footer */}
              <div className="pt-3 border-t border-[#f1f3f9] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleEnableOrSync}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f4f5fb] hover:bg-indigo-50 text-indigo-700 text-xs font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Sync Now
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRegenerate}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f8f9fc] hover:bg-slate-100 border border-[#e5e8f0] text-slate-600 text-xs font-semibold disabled:opacity-50"
                  >
                    New Link
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRevoke}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold disabled:opacity-50"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  Disable Link
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
