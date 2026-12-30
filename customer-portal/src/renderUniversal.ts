import type { UniversalPublicSnapshot } from './types';

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function pageTitle(snap: UniversalPublicSnapshot): string {
  if (snap.doc_type === 'supplier') return `${snap.supplier.name} — Supplier Statement · ${snap.shop.name}`;
  if (snap.doc_type === 'sale_memo') return `Sales Memo #${snap.memo.memo_no} — ${snap.shop.name}`;
  if (snap.doc_type === 'purchase_memo') return `Purchase Memo #${snap.memo.memo_no} — ${snap.shop.name}`;
  if (snap.doc_type === 'capital_source') return `${snap.source.name} — Capital Statement · ${snap.shop.name}`;
  return `${snap.holder.name} — Deposit Statement · ${snap.shop.name}`;
}

export function renderUniversalDocHtml(snap: UniversalPublicSnapshot): string {
  const title = pageTitle(snap);
  const payloadJson = safeJsonForScript(snap);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>${esc(title)}</title>
  <style>
    :root{
      --bg:#f5f6fb; --card:#ffffff; --border:#eef0f6; --border-strong:#e2e6f0;
      --text:#0f172a; --muted:#64748b; --soft:#94a3b8;
      --indigo:#6366f1; --indigo-dark:#4f46e5; --indigo-soft:#eef2ff;
      --emerald:#059669; --emerald-soft:#ecfdf5; --emerald-border:#a7f3d0;
      --rose:#e11d48; --rose-soft:#fff1f2; --rose-border:#fecdd3;
      --amber:#b45309; --amber-soft:#fffbeb; --amber-border:#fde68a;
    }
    *{box-sizing:border-box}
    body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;-webkit-font-smoothing:antialiased}
    .wrap{max-width:960px;margin:0 auto;padding:18px 14px 48px}
    .topbar{background:var(--card);border:1px solid var(--border);border-radius:20px;padding:18px 20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;box-shadow:0 2px 10px rgba(15,23,42,.03)}
    .shop-brand{display:flex;align-items:center;gap:12px;min-width:0}
    .shop-logo{width:44px;height:44px;border-radius:14px;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-size:17px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
    .shop-name{font-size:17px;font-weight:800;margin:0;line-height:1.2}
    .shop-sub{font-size:12px;color:var(--muted);margin-top:3px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .shop-sub a{color:var(--indigo-dark);text-decoration:none;font-weight:600}
    .top-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .lang-pill{display:inline-flex;background:#f4f5fb;border-radius:12px;padding:3px;border:1px solid var(--border)}
    .lang-pill button{border:0;background:transparent;padding:6px 11px;border-radius:9px;font-size:12px;font-weight:700;color:var(--muted);cursor:pointer}
    .lang-pill button.active{background:#fff;color:var(--indigo-dark);box-shadow:0 1px 3px rgba(15,23,42,.08)}
    .btn{border:1px solid var(--border-strong);background:#fff;color:var(--text);padding:8px 13px;border-radius:12px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
    .btn:hover{background:#f8f9fc;border-color:#cbd5e1}
    .btn-primary{background:var(--indigo);border-color:var(--indigo);color:#fff}
    .btn-primary:hover{background:var(--indigo-dark)}

    .banner{margin-top:14px;background:var(--card);border:1px solid var(--border);border-radius:20px;padding:18px 20px;box-shadow:0 2px 10px rgba(15,23,42,.03)}
    .banner-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:14px;border-bottom:1px solid #f1f3f9}
    .title-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    .doc-title{font-size:18px;font-weight:800;margin:0}
    .doc-badge{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:var(--indigo-soft);color:var(--indigo-dark);border:1px solid #c7d2fe}
    .pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700}
    .pill-due{background:var(--rose-soft);color:var(--rose);border:1px solid var(--rose-border)}
    .pill-adv{background:var(--indigo-soft);color:var(--indigo-dark);border:1px solid #c7d2fe}
    .pill-ok{background:var(--emerald-soft);color:var(--emerald);border:1px solid var(--emerald-border)}
    .pill-warn{background:var(--amber-soft);color:var(--amber);border:1px solid var(--amber-border)}
    .meta-sub{font-size:12px;color:var(--muted);margin-top:4px}
    .updated{font-size:11.5px;color:var(--muted)}

    .kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}
    .kpis-4{grid-template-columns:repeat(4,minmax(0,1fr))}
    @media (max-width:720px){.kpis,.kpis-4{grid-template-columns:1fr}}
    .kpi{border-radius:16px;padding:15px 16px;border:1px solid var(--border);background:#f8f9fc;font-variant-numeric:tabular-nums}
    .kpi-label{font-size:11.5px;font-weight:700;color:var(--muted)}
    .kpi-val{font-size:21px;font-weight:800;margin-top:5px;line-height:1.15}
    .kpi-sub{font-size:11.5px;color:var(--soft);margin-top:4px}
    .kpi-paid{background:#f0fdf7;border-color:var(--emerald-border)}
    .kpi-paid .kpi-label,.kpi-paid .kpi-val{color:var(--emerald)}
    .kpi-due{background:var(--rose-soft);border-color:var(--rose-border)}
    .kpi-due .kpi-label,.kpi-due .kpi-val{color:var(--rose)}
    .kpi-adv{background:var(--indigo-soft);border-color:#c7d2fe}
    .kpi-adv .kpi-label,.kpi-adv .kpi-val{color:var(--indigo-dark)}
    .bar-wrap{display:flex;align-items:center;gap:8px;margin-top:7px}
    .bar{flex:1;height:6px;border-radius:999px;background:#d1fae5;overflow:hidden}
    .bar>div{height:100%;background:var(--emerald);border-radius:999px}

    .panel{margin-top:16px;background:var(--card);border:1px solid var(--border);border-radius:20px;overflow:hidden;box-shadow:0 2px 10px rgba(15,23,42,.03)}
    .panel-head{padding:14px 18px;border-bottom:1px solid #f1f3f9;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
    .panel-title{font-size:14px;font-weight:800;color:var(--text)}
    .tabs{display:inline-flex;background:#f4f5fb;border-radius:12px;padding:3px}
    .tabs button{border:0;background:transparent;padding:7px 14px;border-radius:9px;font-size:12.5px;font-weight:700;color:var(--muted);cursor:pointer}
    .tabs button.active{background:#fff;color:var(--indigo-dark);box-shadow:0 1px 3px rgba(15,23,42,.08)}
    .search{padding:7px 12px;border-radius:11px;border:1px solid var(--border-strong);background:#f8f9fc;font-size:12.5px;width:220px;max-width:100%;outline:none}
    .search:focus{background:#fff;border-color:var(--indigo)}

    .memo-card{border-bottom:1px solid #f1f3f9}
    .memo-card:last-child{border-bottom:0}
    .memo-summary{width:100%;text-align:left;border:0;background:#fff;padding:14px 18px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;cursor:pointer}
    .memo-summary:hover{background:#fafbff}
    .memo-left{display:flex;align-items:center;gap:10px}
    .chev{width:26px;height:26px;border-radius:999px;background:#f4f5fb;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0}
    .memo-card.open .chev{background:var(--indigo);color:#fff}
    .memo-no{font-size:14px;font-weight:800;color:var(--indigo-dark)}
    .memo-date{font-size:11.5px;color:var(--muted);margin-top:2px}
    .memo-nums{display:flex;flex-wrap:wrap;align-items:center;gap:14px;font-variant-numeric:tabular-nums;font-size:12.5px}
    .memo-nums .lbl{font-size:10.5px;color:var(--soft);display:block;text-align:right}
    .memo-nums .val{font-weight:800;text-align:right;display:block}
    .memo-body{background:#fbfcff;border-top:1px solid #eef0f6;padding:14px 18px 18px}
    .memo-body-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}

    .tbl-wrap{overflow-x:auto}
    table{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}
    th{background:#f8f9fc;color:var(--soft);font-size:10.5px;text-transform:uppercase;letter-spacing:.03em;padding:9px 12px;text-align:left;border-bottom:1px solid #f1f3f9;white-space:nowrap}
    td{padding:10px 12px;border-bottom:1px solid #f5f6fa;vertical-align:top}
    tr:last-child td{border-bottom:0}
    .r{text-align:right;white-space:nowrap}
    .c{text-align:center}
    .bold{font-weight:700}
    .text-rose{color:var(--rose)}
    .text-emerald{color:var(--emerald)}
    .text-indigo{color:var(--indigo-dark)}
    .text-muted{color:var(--muted)}
    .totals-box{margin-top:14px;margin-left:auto;max-width:320px;background:#fff;border:1px solid var(--border);border-radius:14px;padding:11px 15px;font-size:12.5px;font-variant-numeric:tabular-nums}
    .tot-row{display:flex;justify-content:space-between;padding:3px 0;color:#475569}
    .tot-row.grand{border-top:1px dashed var(--border-strong);margin-top:6px;padding-top:7px;font-weight:800;color:var(--text);font-size:13.5px}
    .note-box{margin-top:12px;padding:10px 13px;border-radius:12px;background:#f8f9fc;border:1px solid var(--border);font-size:12px;color:#475569}

    .pager{padding:11px 18px;border-top:1px solid #f1f3f9;background:#fafbff;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--muted)}
    .pager-btns{display:flex;align-items:center;gap:6px}
    .pager button{padding:5px 11px;border-radius:9px;border:1px solid var(--border-strong);background:#fff;font-size:12px;font-weight:700;cursor:pointer}
    .pager button:disabled{opacity:.4;cursor:not-allowed}

    .empty{padding:32px 16px;text-align:center;font-size:13px;color:var(--soft)}
    .footer{margin-top:20px;text-align:center;font-size:11.5px;color:var(--soft)}

    @media print{
      body{background:#fff}
      .wrap{padding:0;max-width:100%}
      .no-print{display:none !important}
      .topbar,.banner,.panel{box-shadow:none;border-color:#cbd5e1}
      .memo-body{display:block !important}
    }
  </style>
</head>
<body>
  <div class="wrap" id="app"></div>
  <script>
    const SNAP = ${payloadJson};
    let lang = 'en';
    let activeTab = 'memos';
    let searchText = '';
    let page = 1;
    const PER_PAGE = 10;
    const openMemos = new Set();

    function escHtml(v){
      return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }
    function money(n){
      const num = Number(n || 0);
      return '৳ ' + Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    function fmtTime(iso){
      try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso || '').slice(0, 16);
        return d.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
      } catch { return String(iso || '').slice(0, 16); }
    }
    function statusBadge(st){
      const isBn = lang === 'bn';
      if (st === 'paid') return '<span class="pill pill-ok">' + (isBn ? 'পরিশোধিত' : 'Paid') + '</span>';
      if (st === 'partial') return '<span class="pill pill-warn">' + (isBn ? 'আংশিক' : 'Partial') + '</span>';
      return '<span class="pill pill-due">' + (isBn ? 'বাকি' : 'Unpaid') + '</span>';
    }
    function topbarHtml(printLabel){
      const s = SNAP.shop || {};
      const initials = (s.name || 'IE').split(/\\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'IE';
      return '<div class="topbar">'
        + '<div class="shop-brand">'
        + '<div class="shop-logo">' + escHtml(initials) + '</div>'
        + '<div>'
        + '<h1 class="shop-name">' + escHtml(s.name || 'Ijma Enterprise') + '</h1>'
        + '<div class="shop-sub">'
        + (s.address ? '<span>' + escHtml(s.address) + '</span>' : '')
        + (s.phone ? '<a href="tel:' + escHtml(s.phone) + '">📞 ' + escHtml(s.phone) + '</a>' : '')
        + '</div></div></div>'
        + '<div class="top-actions no-print">'
        + '<div class="lang-pill">'
        + '<button type="button" class="' + (lang==='en'?'active':'') + '" onclick="setLang(\\'en\\')">EN</button>'
        + '<button type="button" class="' + (lang==='bn'?'active':'') + '" onclick="setLang(\\'bn\\')">বাংলা</button>'
        + '</div>'
        + '<button type="button" class="btn btn-primary" onclick="window.print()">🖨️ ' + escHtml(printLabel) + '</button>'
        + '</div></div>';
    }

    function pagerHtml(total){
      if (total <= PER_PAGE) return '';
      const pages = Math.max(1, Math.ceil(total / PER_PAGE));
      const start = (page - 1) * PER_PAGE + 1;
      const end = Math.min(page * PER_PAGE, total);
      const isBn = lang === 'bn';
      return '<div class="pager no-print">'
        + '<span>' + (isBn ? 'দেখানো হচ্ছে ' : 'Showing ') + start + '–' + end + (isBn ? ' / মোট ' : ' of ') + total + '</span>'
        + '<div class="pager-btns">'
        + '<button type="button" ' + (page<=1?'disabled':'') + ' onclick="setPage(' + (page-1) + ')">' + (isBn?'পূর্ববর্তী':'Prev') + '</button>'
        + '<span class="bold">' + page + ' / ' + pages + '</span>'
        + '<button type="button" ' + (page>=pages?'disabled':'') + ' onclick="setPage(' + (page+1) + ')">' + (isBn?'পরবর্তী':'Next') + '</button>'
        + '</div></div>';
    }

    function renderSupplier(){
      const isBn = lang === 'bn';
      const sup = SNAP.supplier;
      const sum = SNAP.summary;
      const paidPct = (sum.opening_due + sum.total_purchased) > 0
        ? Math.min(100, Math.round((sum.total_paid / (sum.opening_due + sum.total_purchased)) * 100))
        : 100;

      const balPill = sum.current_due > 0.005
        ? '<span class="pill pill-due">' + (isBn?'বকেয়া':'Payable') + ': ' + money(sum.current_due) + '</span>'
        : sum.advance_amount > 0.005
        ? '<span class="pill pill-adv">' + (isBn?'অগ্রিম':'Advance') + ': ' + money(sum.advance_amount) + '</span>'
        : '<span class="pill pill-ok">' + (isBn?'পরিশোধিত':'Settled') + '</span>';

      let html = topbarHtml(isBn ? 'স্টেটমেন্ট প্রিন্ট' : 'Print Statement');
      html += '<div class="banner">'
        + '<div class="banner-head">'
        + '<div><div class="title-row"><h2 class="doc-title">' + escHtml(sup.name) + '</h2>'
        + '<span class="doc-badge">' + (isBn ? 'সাপ্লায়ার খাতা' : 'Supplier Khata') + '</span>' + balPill + '</div>'
        + '<div class="meta-sub">' + [sup.shop, sup.phone, sup.address].filter(Boolean).map(escHtml).join(' · ') + '</div></div>'
        + '<div class="updated">' + (isBn?'সর্বশেষ আপডেট':'Last Updated') + ': ' + escHtml(fmtTime(SNAP.synced_at)) + '</div>'
        + '</div>'
        + '<div class="kpis">'
        + '<div class="kpi"><div class="kpi-label">' + (isBn?'মোট পণ্য ক্রয়':'Total Purchased') + '</div><div class="kpi-val">' + money(sum.total_purchased) + '</div><div class="kpi-sub">' + sum.memo_count + (isBn?' টি মেমো':' memos') + '</div></div>'
        + '<div class="kpi kpi-paid"><div class="kpi-label">' + (isBn?'মোট পরিশোধ':'Total Paid') + '</div><div class="kpi-val">' + money(sum.total_paid) + '</div>'
        + '<div class="bar-wrap"><div class="bar"><div style="width:' + paidPct + '%"></div></div><span class="bold text-emerald" style="font-size:11px">' + paidPct + '%</span></div></div>'
        + '<div class="kpi ' + (sum.current_due > 0.005 ? 'kpi-due' : sum.advance_amount > 0.005 ? 'kpi-adv' : 'kpi-paid') + '">'
        + '<div class="kpi-label">' + (sum.current_due > 0.005 ? (isBn?'বর্তমান বাকি':'Remaining Payable') : sum.advance_amount > 0.005 ? (isBn?'অগ্রিম জমা':'Advance Paid') : (isBn?'হিসাব পরিশোধিত':'Settled')) + '</div>'
        + '<div class="kpi-val">' + money(sum.current_due > 0.005 ? sum.current_due : sum.advance_amount) + '</div>'
        + '<div class="kpi-sub">' + (sum.unpaid_memo_count > 0 ? sum.unpaid_memo_count + (isBn?' টি বকেয়া মেমো':' unpaid memos') : (isBn?'কোনো বকেয়া নেই':'No unpaid bills')) + '</div></div>'
        + '</div></div>';

      const q = searchText.trim().toLowerCase();
      html += '<div class="panel"><div class="panel-head">'
        + '<div class="tabs">'
        + '<button type="button" class="' + (activeTab==='memos'?'active':'') + '" onclick="setTab(\\'memos\\')">' + (isBn?'ক্রয় মেমো':'Purchase Memos') + ' (' + SNAP.memos.length + ')</button>'
        + '<button type="button" class="' + (activeTab==='tx'?'active':'') + '" onclick="setTab(\\'tx\\')">' + (isBn?'সব পেমেন্ট ও লেনদেন':'Payments & Ledger') + ' (' + SNAP.transactions.length + ')</button>'
        + '</div>'
        + '<input class="search no-print" type="text" value="' + escHtml(searchText) + '" oninput="setSearch(this.value)" placeholder="' + (isBn?'মেমো, পণ্য বা তারিখ খুঁজুন...':'Search memo, product, date...') + '" />'
        + '</div>';

      if (activeTab === 'memos') {
        const filtered = SNAP.memos.filter(m => !q || m.memo_no.toLowerCase().includes(q) || m.date.includes(q) || m.items.some(i => i.product_name.toLowerCase().includes(q)));
        const slice = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
        if (!slice.length) {
          html += '<div class="empty">' + (isBn?'কোনো মেমো পাওয়া যায়নি।':'No purchase memos found.') + '</div>';
        } else {
          slice.forEach((m, idx) => {
            const key = m.memo_no + '_' + idx;
            const isOpen = openMemos.has(key);
            html += '<div class="memo-card ' + (isOpen?'open':'') + '">'
              + '<button type="button" class="memo-summary" onclick="toggleMemo(\\'' + escHtml(key) + '\\')">'
              + '<div class="memo-left"><span class="chev">' + (isOpen?'▾':'▸') + '</span>'
              + '<div><div class="memo-no">' + escHtml(m.memo_no) + '</div><div class="memo-date">' + escHtml(m.date) + ' · ' + m.items.length + (isBn?' আইটেম':' items') + '</div></div></div>'
              + '<div class="memo-nums">'
              + '<div><span class="lbl">' + (isBn?'বিল':'Bill') + '</span><span class="val">' + money(m.final_payable) + '</span></div>'
              + '<div><span class="lbl">' + (isBn?'পরিশোধ':'Paid') + '</span><span class="val text-emerald">' + money(m.total_paid) + '</span></div>'
              + '<div><span class="lbl">' + (isBn?'বাকি':'Due') + '</span><span class="val ' + (m.bill_due>0.005?'text-rose':'text-muted') + '">' + money(m.bill_due) + '</span></div>'
              + statusBadge(m.payment_status) + '</div></button>';
            if (isOpen) {
              html += '<div class="memo-body"><div class="tbl-wrap"><table><thead><tr>'
                + '<th>#</th><th>' + (isBn?'পণ্যের নাম':'Product') + '</th><th class="r">' + (isBn?'পরিমাণ':'Qty') + '</th><th class="r">' + (isBn?'দর':'Rate') + '</th><th class="r">' + (isBn?'ছাড় %':'Disc %') + '</th><th class="r">' + (isBn?'মোট':'Total') + '</th>'
                + '</tr></thead><tbody>';
              m.items.forEach((it, i) => {
                html += '<tr><td>' + (i+1) + '</td><td class="bold">' + escHtml(it.product_name) + '</td><td class="r">' + it.qty + ' ' + escHtml(it.unit) + '</td><td class="r">' + money(it.unit_price) + '</td><td class="r">' + (it.discount_pct ? it.discount_pct + '%' : '—') + '</td><td class="r bold">' + money(it.line_final_cost) + '</td></tr>';
              });
              html += '</tbody></table></div>'
                + '<div class="totals-box">'
                + '<div class="tot-row"><span>' + (isBn?'সাবটোটাল':'Subtotal') + '</span><b>' + money(m.subtotal) + '</b></div>'
                + (m.group_discount_total > 0 ? '<div class="tot-row"><span>' + (isBn?'মোট ছাড়':'Discount') + '</span><b class="text-emerald">−' + money(m.group_discount_total) + '</b></div>' : '')
                + (m.transport_cost > 0 ? '<div class="tot-row"><span>' + (isBn?'ভাড়া/পরিবহন':'Transport/Freight') + '</span><b>+' + money(m.transport_cost) + '</b></div>' : '')
                + '<div class="tot-row grand"><span>' + (isBn?'নিট বিল':'Final Payable') + '</span><span>' + money(m.final_payable) + '</span></div>'
                + '<div class="tot-row"><span>' + (isBn?'মেমোতে পরিশোধ':'Paid at Memo') + '</span><b class="text-emerald">' + money(m.paid_at_memo) + '</b></div>'
                + (m.later_paid > 0 ? '<div class="tot-row"><span>' + (isBn?'পরে খাতায় পরিশোধ':'Later Khata Paid') + '</span><b class="text-emerald">' + money(m.later_paid) + '</b></div>' : '')
                + '<div class="tot-row grand"><span>' + (isBn?'মেমো বাকি':'Memo Due') + '</span><span class="' + (m.bill_due>0.005?'text-rose':'text-emerald') + '">' + money(m.bill_due) + '</span></div>'
                + '</div></div>';
            }
            html += '</div>';
          });
        }
        html += pagerHtml(filtered.length);
      } else {
        const filtered = SNAP.transactions.filter(t => !q || t.date.includes(q) || t.ref.toLowerCase().includes(q) || t.detail.toLowerCase().includes(q));
        const slice = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
        html += '<div class="tbl-wrap"><table><thead><tr>'
          + '<th>' + (isBn?'তারিখ':'Date') + '</th><th>' + (isBn?'বিবরণ':'Ref') + '</th><th>' + (isBn?'বিস্তারিত':'Details') + '</th><th class="r">' + (isBn?'বিল (+)':'Bill (+)') + '</th><th class="r">' + (isBn?'পরিশোধ (−)':'Paid (−)') + '</th><th class="r">' + (isBn?'জের':'Balance') + '</th>'
          + '</tr></thead><tbody>';
        if (!slice.length) {
          html += '<tr><td colspan="6" class="empty">' + (isBn?'কোনো লেনদেন নেই।':'No transactions found.') + '</td></tr>';
        } else {
          slice.forEach(t => {
            html += '<tr><td>' + escHtml(t.date) + '</td><td class="bold">' + escHtml(t.ref) + '</td><td class="text-muted">' + escHtml(t.detail) + '</td>'
              + '<td class="r">' + (t.billed > 0 ? money(t.billed) : '—') + '</td>'
              + '<td class="r text-emerald bold">' + (t.paid > 0 ? money(t.paid) : '—') + '</td>'
              + '<td class="r bold ' + (t.running_balance > 0.005 ? 'text-rose' : 'text-emerald') + '">' + (t.running_balance < -0.005 ? 'Adv ' : '') + money(t.running_balance) + '</td></tr>';
          });
        }
        html += '</tbody></table></div>' + pagerHtml(filtered.length);
      }
      html += '</div>';
      return html;
    }

    function renderSingleMemo(isSale){
      const isBn = lang === 'bn';
      const party = isSale ? SNAP.customer : SNAP.supplier;
      const m = SNAP.memo;
      const totalAmt = isSale ? m.net_total : m.final_payable;

      let html = topbarHtml(isBn ? 'মেমো প্রিন্ট / PDF' : 'Print / Save PDF');
      html += '<div class="banner">'
        + '<div class="banner-head">'
        + '<div><div class="title-row">'
        + '<h2 class="doc-title">' + (isSale ? (isBn?'বিক্রয় মেমো #':'Sales Memo #') : (isBn?'ক্রয় মেমো #':'Purchase Memo #')) + escHtml(m.memo_no) + '</h2>'
        + statusBadge(m.payment_status) + '</div>'
        + '<div class="meta-sub">'
        + '<b>' + escHtml(party.name) + '</b>'
        + (party.shop ? ' (' + escHtml(party.shop) + ')' : '')
        + (party.phone ? ' · ' + escHtml(party.phone) : '')
        + (party.address ? ' · ' + escHtml(party.address) : '')
        + '</div></div>'
        + '<div class="updated">' + (isBn?'তারিখ':'Date') + ': <b>' + escHtml(m.date) + '</b><br/>' + (isBn?'আপডেট':'Updated') + ': ' + escHtml(fmtTime(SNAP.synced_at)) + '</div>'
        + '</div>'
        + '<div class="kpis">'
        + '<div class="kpi"><div class="kpi-label">' + (isSale ? (isBn?'নিট বিল':'Net Bill') : (isBn?'মোট প্রদেয়':'Final Payable')) + '</div><div class="kpi-val">' + money(totalAmt) + '</div><div class="kpi-sub">' + m.items.length + (isBn?' টি পণ্য':' items') + '</div></div>'
        + '<div class="kpi kpi-paid"><div class="kpi-label">' + (isBn?'মোট পরিশোধ':'Total Paid') + '</div><div class="kpi-val">' + money(m.total_paid) + '</div><div class="kpi-sub">' + (isBn?'মেমোতে ':'At memo: ') + money(m.paid_at_memo) + (m.later_paid > 0 ? ' + ' + money(m.later_paid) : '') + '</div></div>'
        + '<div class="kpi ' + (m.bill_due > 0.005 ? 'kpi-due' : 'kpi-paid') + '"><div class="kpi-label">' + (isBn?'বাকি':'Remaining Due') + '</div><div class="kpi-val">' + money(m.bill_due) + '</div><div class="kpi-sub">' + (m.bill_due > 0.005 ? (isBn?'বকেয়া আছে':'Balance pending') : (isBn?'সম্পূর্ণ পরিশোধিত':'Fully settled')) + '</div></div>'
        + '</div></div>';

      html += '<div class="panel"><div class="panel-head"><div class="panel-title">' + (isBn?'পণ্যের তালিকা':'Itemized Products') + '</div></div>'
        + '<div class="tbl-wrap"><table><thead><tr>'
        + '<th>#</th><th>' + (isBn?'পণ্যের নাম':'Product') + '</th><th class="r">' + (isBn?'পরিমাণ':'Qty') + '</th><th class="r">' + (isBn?'দর':'Rate') + '</th><th class="r">' + (isBn?'ছাড় %':'Disc %') + '</th><th class="r">' + (isBn?'মোট টাকা':'Total') + '</th>'
        + '</tr></thead><tbody>';
      m.items.forEach((it, i) => {
        const lineTot = isSale ? it.line_total : it.line_final_cost;
        html += '<tr><td>' + (i+1) + '</td><td class="bold">' + escHtml(it.product_name) + '</td>'
          + '<td class="r">' + it.qty + ' ' + escHtml(it.unit) + '</td>'
          + '<td class="r">' + money(it.unit_price) + '</td>'
          + '<td class="r">' + (it.discount_pct ? it.discount_pct + '%' : '—') + '</td>'
          + '<td class="r bold">' + money(lineTot) + '</td></tr>';
      });
      html += '</tbody></table></div><div style="padding:0 18px 18px"><div class="totals-box">'
        + '<div class="tot-row"><span>' + (isBn?'সাবটোটাল':'Subtotal') + '</span><b>' + money(m.subtotal) + '</b></div>';
      if (isSale) {
        if (m.less_commission > 0) html += '<div class="tot-row"><span>' + (isBn?'ছাড় / কমিশন':'Discount / Less') + '</span><b class="text-emerald">−' + money(m.less_commission) + '</b></div>';
        if (m.delivery_cost > 0) html += '<div class="tot-row"><span>' + (isBn?'ডেলিভারি খরচ':'Delivery') + '</span><b>+' + money(m.delivery_cost) + '</b></div>';
      } else {
        if (m.group_discount_total > 0) html += '<div class="tot-row"><span>' + (isBn?'ডিসকাউন্ট':'Discount') + '</span><b class="text-emerald">−' + money(m.group_discount_total) + '</b></div>';
        if (m.extra_deduction_1_amount > 0) html += '<div class="tot-row"><span>' + escHtml(m.extra_deduction_1_label || 'Deduction 1') + '</span><b class="text-emerald">−' + money(m.extra_deduction_1_amount) + '</b></div>';
        if (m.extra_deduction_2_amount > 0) html += '<div class="tot-row"><span>' + escHtml(m.extra_deduction_2_label || 'Deduction 2') + '</span><b class="text-emerald">−' + money(m.extra_deduction_2_amount) + '</b></div>';
        if (m.transport_cost > 0) html += '<div class="tot-row"><span>' + (isBn?'পরিবহন খরচ':'Transport / Freight') + '</span><b>+' + money(m.transport_cost) + '</b></div>';
      }
      html += '<div class="tot-row grand"><span>' + (isSale ? (isBn?'নিট বিল':'Net Bill') : (isBn?'চূড়ান্ত বিল':'Final Payable')) + '</span><span>' + money(totalAmt) + '</span></div>'
        + '<div class="tot-row"><span>' + (isBn?'মেমোতে পরিশোধ':'Paid on Memo') + '</span><b class="text-emerald">' + money(m.paid_at_memo) + '</b></div>'
        + (m.later_paid > 0 ? '<div class="tot-row"><span>' + (isBn?'পরে পরিশোধ':'Paid Later (Khata)') + '</span><b class="text-emerald">' + money(m.later_paid) + '</b></div>' : '')
        + '<div class="tot-row grand"><span>' + (isBn?'বাকি':'Remaining Due') + '</span><span class="' + (m.bill_due>0.005?'text-rose':'text-emerald') + '">' + money(m.bill_due) + '</span></div>'
        + '</div>'
        + (m.notes ? '<div class="note-box"><b>' + (isBn?'নোট: ':'Note: ') + '</b>' + escHtml(m.notes) + '</div>' : '')
        + '</div></div>';

      if (m.linked_payments && m.linked_payments.length > 0) {
        html += '<div class="panel"><div class="panel-head"><div class="panel-title">' + (isBn?'পরে পরিশোধের ইতিহাস':'Later Khata Payments Linked to This Memo') + '</div></div>'
          + '<div class="tbl-wrap"><table><thead><tr><th>' + (isBn?'তারিখ':'Date') + '</th><th>' + (isBn?'মাধ্যম':'Account') + '</th><th>' + (isBn?'নোট':'Note') + '</th><th class="r">' + (isBn?'টাকা':'Amount') + '</th></tr></thead><tbody>';
        m.linked_payments.forEach(lp => {
          html += '<tr><td>' + escHtml(lp.paid_at) + '</td><td class="bold">' + escHtml(lp.account_name) + '</td><td class="text-muted">' + escHtml(lp.note || '—') + '</td><td class="r bold text-emerald">' + money(lp.amount) + '</td></tr>';
        });
        html += '</tbody></table></div></div>';
      }
      return html;
    }

    function renderCapitalSource(){
      const isBn = lang === 'bn';
      const src = SNAP.source;
      const sum = SNAP.summary;
      const pct = src.target_amount && src.target_amount > 0 ? Math.min(100, Math.round((sum.total_injected / src.target_amount) * 100)) : null;

      let html = topbarHtml(isBn ? 'স্টেটমেন্ট প্রিন্ট' : 'Print Statement');
      html += '<div class="banner">'
        + '<div class="banner-head">'
        + '<div><div class="title-row"><h2 class="doc-title">' + escHtml(src.name) + '</h2>'
        + '<span class="doc-badge">' + (isBn?'মূলধন ও তহবিল স্টেটমেন্ট':'Capital & Fund Source') + '</span></div>'
        + '<div class="meta-sub">' + (isBn?'সময়কাল: ':'Period: ') + escHtml(sum.first_date) + ' → ' + escHtml(sum.last_date) + '</div></div>'
        + '<div class="updated">' + (isBn?'সর্বশেষ আপডেট':'Last Updated') + ': ' + escHtml(fmtTime(SNAP.synced_at)) + '</div>'
        + '</div>'
        + '<div class="kpis">'
        + '<div class="kpi kpi-paid"><div class="kpi-label">' + (isBn?'মোট মূলধন জমা':'Total Capital Received') + '</div><div class="kpi-val">' + money(sum.total_injected) + '</div>'
        + (pct !== null ? '<div class="bar-wrap"><div class="bar"><div style="width:' + pct + '%"></div></div><span class="bold text-emerald" style="font-size:11px">' + pct + '% of ' + money(src.target_amount) + '</span></div>' : '<div class="kpi-sub">' + (isBn?'মোট বিনিয়োগকৃত তহবিল':'Verified cumulative funding') + '</div>') + '</div>'
        + '<div class="kpi"><div class="kpi-label">' + (isBn?'মোট এন্ট্রি':'Total Entries') + '</div><div class="kpi-val">' + sum.entry_count + '</div><div class="kpi-sub">' + (isBn?'তারিখভিত্তিক রেকর্ড':'Dated fund records') + '</div></div>'
        + '<div class="kpi kpi-adv"><div class="kpi-label">' + (isBn?'সর্বশেষ তারিখ':'Latest Entry Date') + '</div><div class="kpi-val" style="font-size:18px">' + escHtml(sum.last_date || '—') + '</div><div class="kpi-sub">' + (isBn?'প্রথম তারিখ: ':'First: ') + escHtml(sum.first_date || '—') + '</div></div>'
        + '</div></div>';

      const q = searchText.trim().toLowerCase();
      const filtered = SNAP.entries.filter(e => !q || e.date.includes(q) || e.account_name.toLowerCase().includes(q) || e.note.toLowerCase().includes(q));
      const slice = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
      html += '<div class="panel"><div class="panel-head">'
        + '<div class="panel-title">' + (isBn?'বিস্তারিত জমা তালিকা':'All Dated Capital Entries') + ' (' + filtered.length + ')</div>'
        + '<input class="search no-print" type="text" value="' + escHtml(searchText) + '" oninput="setSearch(this.value)" placeholder="' + (isBn?'তারিখ, মাধ্যম বা নোট খুঁজুন...':'Search date, account, note...') + '" />'
        + '</div><div class="tbl-wrap"><table><thead><tr>'
        + '<th>#</th><th>' + (isBn?'তারিখ':'Date') + '</th><th>' + (isBn?'অ্যাকাউন্ট':'Account') + '</th><th>' + (isBn?'নোট / বিবরণ':'Remarks / Note') + '</th><th class="r">' + (isBn?'জমা টাকা':'Amount') + '</th><th class="r">' + (isBn?'ক্রমবর্ধমান মোট':'Running Total') + '</th>'
        + '</tr></thead><tbody>';
      if (!slice.length) {
        html += '<tr><td colspan="6" class="empty">' + (isBn?'কোনো রেকর্ড নেই।':'No entries found.') + '</td></tr>';
      } else {
        slice.forEach((e, idx) => {
          html += '<tr><td>' + ((page - 1) * PER_PAGE + idx + 1) + '</td><td class="bold">' + escHtml(e.date) + '</td><td>' + escHtml(e.account_name) + '</td><td class="text-muted">' + escHtml(e.note || '—') + '</td>'
            + '<td class="r bold text-emerald">+' + money(e.amount) + '</td>'
            + '<td class="r bold text-indigo">' + money(e.running_total) + '</td></tr>';
        });
      }
      html += '</tbody></table></div>' + pagerHtml(filtered.length) + '</div>';
      return html;
    }

    function renderFundHolder(){
      const isBn = lang === 'bn';
      const h = SNAP.holder;
      const sum = SNAP.summary;
      const typeLabel = h.holder_type === 'loan' ? (isBn?'ঋণ হিসাব':'Loan Account') : h.holder_type === 'temporary_fund' ? (isBn?'অস্থায়ী তহবিল':'Temporary Fund') : (isBn?'সদস্য অগ্রিম জমা':'Member Advance Deposit');

      let html = topbarHtml(isBn ? 'স্টেটমেন্ট প্রিন্ট' : 'Print Statement');
      html += '<div class="banner">'
        + '<div class="banner-head">'
        + '<div><div class="title-row"><h2 class="doc-title">' + escHtml(h.name) + '</h2>'
        + '<span class="doc-badge">' + escHtml(typeLabel) + '</span>'
        + (sum.status === 'settled' ? '<span class="pill pill-ok">' + (isBn?'পরিশোধিত':'Settled') + '</span>' : '<span class="pill pill-warn">' + (isBn?'সক্রিয়':'Active Balance') + '</span>')
        + '</div><div class="meta-sub">' + [h.phone, h.note].filter(Boolean).map(escHtml).join(' · ') + '</div></div>'
        + '<div class="updated">' + (isBn?'সর্বশেষ আপডেট':'Last Updated') + ': ' + escHtml(fmtTime(SNAP.synced_at)) + '</div>'
        + '</div>'
        + '<div class="kpis">'
        + '<div class="kpi kpi-adv"><div class="kpi-label">' + (isBn?'মোট জমা':'Total Deposited') + '</div><div class="kpi-val">' + money(sum.total_in) + '</div><div class="kpi-sub">' + sum.tx_count + (isBn?' টি লেনদেন':' transactions') + '</div></div>'
        + '<div class="kpi kpi-paid"><div class="kpi-label">' + (isBn?'মোট ফেরত':'Total Returned') + '</div><div class="kpi-val">' + money(sum.total_out) + '</div><div class="kpi-sub">' + (isBn?'পরিশোধকৃত অংশ':'Paid back to holder') + '</div></div>'
        + '<div class="kpi ' + (sum.remaining_liability > 0.005 ? 'kpi-due' : 'kpi-paid') + '"><div class="kpi-label">' + (isBn?'বর্তমান প্রদেয়':'Remaining Balance') + '</div><div class="kpi-val">' + money(sum.remaining_liability) + '</div><div class="kpi-sub">' + (sum.remaining_liability > 0.005 ? (isBn?'ফেরতযোগ্য জের':'Payable balance') : (isBn?'সম্পূর্ণ পরিশোধিত':'Fully settled')) + '</div></div>'
        + '</div></div>';

      const q = searchText.trim().toLowerCase();
      const filtered = SNAP.transactions.filter(t => !q || t.date.includes(q) || t.account_name.toLowerCase().includes(q) || t.note.toLowerCase().includes(q));
      const slice = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
      html += '<div class="panel"><div class="panel-head">'
        + '<div class="panel-title">' + (isBn?'সব লেনদেনের ইতিহাস':'Transaction Ledger') + ' (' + filtered.length + ')</div>'
        + '<input class="search no-print" type="text" value="' + escHtml(searchText) + '" oninput="setSearch(this.value)" placeholder="' + (isBn?'তারিখ, মাধ্যম বা নোট খুঁজুন...':'Search date, account, note...') + '" />'
        + '</div><div class="tbl-wrap"><table><thead><tr>'
        + '<th>' + (isBn?'তারিখ':'Date') + '</th><th>' + (isBn?'ধরন':'Type') + '</th><th>' + (isBn?'মাধ্যম':'Account') + '</th><th>' + (isBn?'নোট':'Note') + '</th><th class="r">' + (isBn?'জমা (+)':'Deposit (+)') + '</th><th class="r">' + (isBn?'ফেরত (−)':'Return (−)') + '</th><th class="r">' + (isBn?'জের':'Balance') + '</th>'
        + '</tr></thead><tbody>';
      if (!slice.length) {
        html += '<tr><td colspan="7" class="empty">' + (isBn?'কোনো লেনদেন নেই।':'No transactions found.') + '</td></tr>';
      } else {
        slice.forEach(t => {
          html += '<tr><td class="bold">' + escHtml(t.date) + '</td>'
            + '<td>' + (t.direction === 'in' ? '<span class="pill pill-adv">' + (isBn?'জমা':'Deposit') + '</span>' : '<span class="pill pill-ok">' + (isBn?'ফেরত':'Returned') + '</span>') + '</td>'
            + '<td>' + escHtml(t.account_name) + '</td><td class="text-muted">' + escHtml(t.note || '—') + '</td>'
            + '<td class="r bold text-indigo">' + (t.amount_in > 0 ? '+' + money(t.amount_in) : '—') + '</td>'
            + '<td class="r bold text-emerald">' + (t.amount_out > 0 ? '−' + money(t.amount_out) : '—') + '</td>'
            + '<td class="r bold">' + money(t.running_balance) + '</td></tr>';
        });
      }
      html += '</tbody></table></div>' + pagerHtml(filtered.length) + '</div>';
      return html;
    }

    function render(){
      let body = '';
      if (SNAP.doc_type === 'supplier') body = renderSupplier();
      else if (SNAP.doc_type === 'sale_memo') body = renderSingleMemo(true);
      else if (SNAP.doc_type === 'purchase_memo') body = renderSingleMemo(false);
      else if (SNAP.doc_type === 'capital_source') body = renderCapitalSource();
      else if (SNAP.doc_type === 'fund_holder') body = renderFundHolder();

      body += '<div class="footer">' + (lang === 'bn' ? 'ডিজিটাল রিড-অনলি স্টেটমেন্ট · ' : 'Read-only digital statement · Powered by ') + escHtml((SNAP.shop && SNAP.shop.name) || 'Ijma Enterprise') + '</div>';
      document.getElementById('app').innerHTML = body;
    }

    window.setLang = function(l){ lang = l; render(); };
    window.setTab = function(t){ activeTab = t; page = 1; render(); };
    window.setSearch = function(v){ searchText = v; page = 1; render(); };
    window.setPage = function(p){ page = Math.max(1, p); render(); };
    window.toggleMemo = function(k){ if (openMemos.has(k)) openMemos.delete(k); else openMemos.add(k); render(); };
    render();
  <\/script>
</body>
</html>`;
}
