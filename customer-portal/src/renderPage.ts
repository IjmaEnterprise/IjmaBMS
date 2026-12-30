import type { CustomerPublicSnapshot } from './types';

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

export function renderLandingHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Customer Digital Khata</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;color:#0f172a;padding:20px}
    .card{max-width:420px;width:100%;background:#fff;border:1px solid #eef0f6;border-radius:20px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(15,23,42,.05)}
    .icon{width:52px;height:52px;border-radius:16px;background:#eef2ff;color:#4f46e5;display:inline-flex;align-items:center;justify-content:center;font-size:24px;margin-bottom:14px}
    h1{margin:0 0 8px;font-size:18px;font-weight:800}
    p{margin:0;font-size:13px;color:#64748b;line-height:1.6}
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">📒</div>
    <h1>Digital Customer Khata</h1>
    <p>Please open the personal share link sent to you by your shop to view your purchase memos and payment statement.</p>
  </div>
</body>
</html>`;
}

export function renderNotFoundHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Link Unavailable — Customer Khata</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;color:#0f172a;padding:20px}
    .card{max-width:440px;width:100%;background:#fff;border:1px solid #fecdd3;border-radius:20px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(15,23,42,.05)}
    .icon{width:54px;height:54px;border-radius:16px;background:#fff1f2;color:#e11d48;display:inline-flex;align-items:center;justify-content:center;font-size:24px;margin-bottom:14px}
    h1{margin:0 0 8px;font-size:18px;font-weight:800;color:#0f172a}
    p{margin:0 0 10px;font-size:13px;color:#64748b;line-height:1.6}
    .bn{font-size:13px;color:#475569;margin-top:8px;padding-top:10px;border-top:1px solid #f1f5f9}
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🔒</div>
    <h1>Link Expired or Disabled</h1>
    <p>This customer statement link is no longer active or has been replaced. Please ask the shop for a fresh link.</p>
    <p class="bn">এই খাতা লিংকটি আর সক্রিয় নেই অথবা পরিবর্তন করা হয়েছে। নতুন লিংকের জন্য দোকানে যোগাযোগ করুন।</p>
  </div>
</body>
</html>`;
}

export function renderCustomerKhataHtml(snap: CustomerPublicSnapshot): string {
  const title = `${snap.customer.name} — ${snap.shop.name}`;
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
    .lang-pill button{border:0;background:transparent;padding:6px 11px;border-radius:9px;font-size:12px;font-weight:700;color:var(--muted);cursor:pointer;transition:.15s}
    .lang-pill button.active{background:#fff;color:var(--indigo-dark);box-shadow:0 1px 3px rgba(15,23,42,.08)}
    .btn{border:1px solid var(--border-strong);background:#fff;color:var(--text);padding:8px 13px;border-radius:12px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:.15s}
    .btn:hover{background:#f8f9fc;border-color:#cbd5e1}
    .btn-primary{background:var(--indigo);border-color:var(--indigo);color:#fff}
    .btn-primary:hover{background:var(--indigo-dark)}

    .cust-banner{margin-top:14px;background:var(--card);border:1px solid var(--border);border-radius:20px;padding:18px 20px;box-shadow:0 2px 10px rgba(15,23,42,.03)}
    .cust-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:14px;border-bottom:1px solid #f1f3f9}
    .cust-name-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    .cust-name{font-size:18px;font-weight:800;margin:0}
    .pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700}
    .pill-due{background:var(--rose-soft);color:var(--rose);border:1px solid var(--rose-border)}
    .pill-adv{background:var(--indigo-soft);color:var(--indigo-dark);border:1px solid #c7d2fe}
    .pill-ok{background:var(--emerald-soft);color:var(--emerald);border:1px solid var(--emerald-border)}
    .pill-warn{background:var(--amber-soft);color:var(--amber);border:1px solid var(--amber-border)}
    .updated{font-size:11.5px;color:var(--muted)}
    .cust-meta{font-size:12px;color:var(--muted);margin-top:4px}

    .kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}
    @media (max-width:640px){.kpis{grid-template-columns:1fr}}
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
    .opening-note{margin-top:12px;padding:9px 12px;border-radius:12px;background:#f8f9fc;border:1px solid var(--border);font-size:12px;color:#475569;display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;font-variant-numeric:tabular-nums}

    .panel{margin-top:16px;background:var(--card);border:1px solid var(--border);border-radius:20px;overflow:hidden;box-shadow:0 2px 10px rgba(15,23,42,.03)}
    .panel-head{padding:14px 18px;border-bottom:1px solid #f1f3f9;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
    .tabs{display:inline-flex;background:#f4f5fb;border-radius:12px;padding:3px}
    .tabs button{border:0;background:transparent;padding:7px 14px;border-radius:9px;font-size:12.5px;font-weight:700;color:var(--muted);cursor:pointer}
    .tabs button.active{background:#fff;color:var(--indigo-dark);box-shadow:0 1px 3px rgba(15,23,42,.08)}
    .search{padding:7px 12px;border-radius:11px;border:1px solid var(--border-strong);background:#f8f9fc;font-size:12.5px;width:210px;max-width:100%;outline:none}
    .search:focus{background:#fff;border-color:var(--indigo)}

    .memo-list{divide-y:1px solid #f1f3f9}
    .memo-card{border-bottom:1px solid #f1f3f9}
    .memo-card:last-child{border-bottom:0}
    .memo-summary{width:100%;text-align:left;border:0;background:#fff;padding:14px 18px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;transition:.12s}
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
    .totals-box{margin-top:12px;margin-left:auto;max-width:290px;background:#fff;border:1px solid var(--border);border-radius:14px;padding:10px 14px;font-size:12.5px;font-variant-numeric:tabular-nums}
    .tot-row{display:flex;justify-content:space-between;padding:3px 0;color:#475569}
    .tot-row.grand{border-top:1px dashed var(--border-strong);margin-top:5px;padding-top:7px;font-weight:800;color:var(--text);font-size:13.5px}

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
      .topbar,.cust-banner,.panel{box-shadow:none;border-color:#cbd5e1}
      .memo-body{display:block !important}
    }
  </style>
</head>
<body>
  <div class="wrap" id="app"></div>
  <script>
    const SNAP = ${payloadJson};

    const T = {
      en: {
        updated: 'Last Updated',
        printFull: 'Print Statement',
        printMemo: 'Print Memo',
        totalPurchase: 'Total Purchase',
        totalPaid: 'Total Paid',
        totalDue: 'Current Due',
        advanceBal: 'Advance Balance',
        settled: 'Account Settled',
        dueBadge: 'Due',
        advBadge: 'Advance',
        settledBadge: 'Settled',
        memos: 'memos',
        memo: 'memo',
        unpaidMemos: 'unpaid memos',
        unpaidMemo: 'unpaid memo',
        creditAvail: 'Advance credit available',
        noDue: 'No outstanding balance',
        openingBal: 'Opening Balance (Brought Forward)',
        tabMemos: 'Purchase Memos',
        tabTx: 'All Transactions',
        searchPlaceholder: 'Search memo, product, date...',
        bill: 'Bill',
        paid: 'Paid',
        due: 'Due',
        statusPaid: 'Paid',
        statusPartial: 'Partial',
        statusUnpaid: 'Unpaid',
        itemsHeading: 'Purchased Products',
        colSl: '#',
        colProduct: 'Product',
        colQty: 'Qty',
        colRate: 'Rate',
        colDisc: 'Disc',
        colTotal: 'Total',
        subtotal: 'Subtotal',
        lessDisc: 'Less / Discount',
        delivery: 'Delivery',
        netPayable: 'Net Bill',
        paidAtMemo: 'Paid on Memo',
        paidLater: 'Paid Later',
        memoDue: 'Memo Due',
        colDate: 'Date',
        colType: 'Type',
        colRef: 'Memo / Account',
        colDetail: 'Details',
        colBilled: 'Bill (+)',
        colPaid: 'Paid (−)',
        colBalance: 'Balance',
        typeOpening: 'Opening',
        typeMemo: 'Purchase',
        typePayment: 'Payment',
        typeReturn: 'Return',
        showing: 'Showing',
        of: 'of',
        prev: 'Prev',
        next: 'Next',
        noRecords: 'No records found.',
        retNote: 'Return',
        footerNote: 'Read-only digital customer statement · Powered by',
      },
      bn: {
        updated: 'সর্বশেষ আপডেট',
        printFull: 'স্টেটমেন্ট প্রিন্ট',
        printMemo: 'মেমো প্রিন্ট',
        totalPurchase: 'মোট কেনাকাটা',
        totalPaid: 'মোট পরিশোধ',
        totalDue: 'বর্তমান বকেয়া',
        advanceBal: 'অগ্রিম জমা',
        settled: 'হিসাব পরিশোধিত',
        dueBadge: 'বকেয়া',
        advBadge: 'অগ্রিম',
        settledBadge: 'পরিশোধিত',
        memos: 'টি মেমো',
        memo: 'টি মেমো',
        unpaidMemos: 'টি বকেয়া মেমো',
        unpaidMemo: 'টি বকেয়া মেমো',
        creditAvail: 'আপনার অগ্রিম টাকা জমা আছে',
        noDue: 'কোনো বকেয়া নেই',
        openingBal: 'পূর্বের জের (Opening Balance)',
        tabMemos: 'পণ্য ও মেমো তালিকা',
        tabTx: 'সব লেনদেন',
        searchPlaceholder: 'মেমো, পণ্য বা তারিখ খুঁজুন...',
        bill: 'বিল',
        paid: 'জমা',
        due: 'বাকি',
        statusPaid: 'পরিশোধিত',
        statusPartial: 'আংশিক',
        statusUnpaid: 'বাকি',
        itemsHeading: 'ক্রয়কৃত পণ্যের বিবরণ',
        colSl: 'নং',
        colProduct: 'পণ্যের নাম',
        colQty: 'পরিমাণ',
        colRate: 'দর',
        colDisc: 'ছাড়',
        colTotal: 'মোট',
        subtotal: 'উপমোট',
        lessDisc: 'ডিসকাউন্ট / লেস',
        delivery: 'ডেলিভারি খরচ',
        netPayable: 'সর্বমোট বিল',
        paidAtMemo: 'মেমোতে জমা',
        paidLater: 'পরবর্তীতে জমা',
        memoDue: 'মেমো বাকি',
        colDate: 'তারিখ',
        colType: 'ধরন',
        colRef: 'মেমো / মাধ্যম',
        colDetail: 'বিবরণ',
        colBilled: 'বিল (+)',
        colPaid: 'জমা (−)',
        colBalance: 'জের / ব্যালেন্স',
        typeOpening: 'পূর্বের জের',
        typeMemo: 'ক্রয় মেমো',
        typePayment: 'পরিশোধ',
        typeReturn: 'রিটার্ন',
        showing: 'দেখানো হচ্ছে',
        of: 'এর মধ্যে',
        prev: 'পূর্ববর্তী',
        next: 'পরবর্তী',
        noRecords: 'কোনো তথ্য পাওয়া যায়নি।',
        retNote: 'রিটার্ন',
        footerNote: 'ডিজিটাল কাস্টমার খাতা (শুধুমাত্র দেখার জন্য) ·',
      }
    };

    let lang = 'bn';
    try {
      const saved = localStorage.getItem('ijma_portal_lang');
      if (saved === 'en' || saved === 'bn') lang = saved;
    } catch {}
    let activeTab = 'memos';
    let searchQ = '';
    let expandedMemoNo = SNAP.memos.length > 0 ? SNAP.memos[0].memo_no : null;
    let memoPage = 1;
    let txPage = 1;
    const PER_PAGE = 10;

    function escH(v) {
      return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }
    function fmt(n) {
      return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    function tk(n) { return '৳ ' + fmt(n); }

    function formatUpdated(iso) {
      if (!iso) return '';
      try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return iso;
        return d.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
          year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
        });
      } catch { return iso; }
    }

    function printSingleMemo(memoNo) {
      const memo = SNAP.memos.find(m => m.memo_no === memoNo);
      if (!memo) return;
      const t = T[lang];
      const w = window.open('', '_blank', 'width=760,height=820');
      if (!w) { window.print(); return; }
      const rows = memo.items.map((it, i) => \`
        <tr>
          <td>\${i + 1}</td>
          <td><b>\${escH(it.product_name)}</b></td>
          <td style="text-align:right">\${it.qty} \${escH(it.unit)}</td>
          <td style="text-align:right">\${tk(it.unit_price)}</td>
          <td style="text-align:right">\${it.discount_pct > 0 ? it.discount_pct + '%' : '—'}</td>
          <td style="text-align:right"><b>\${tk(it.line_total)}</b></td>
        </tr>\`).join('');
      w.document.write(\`<!doctype html><html><head><meta charset="utf-8"><title>Memo #\${escH(memo.memo_no)} — \${escH(SNAP.shop.name)}</title>
        <style>
          body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans Bengali',sans-serif;padding:24px;color:#0f172a;font-size:12.5px}
          .hd{border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-start}
          h2{margin:0;font-size:20px} .sub{color:#475569;font-size:12px;margin-top:3px}
          .meta{display:flex;justify-content:space-between;margin-bottom:14px;background:#f8fafc;padding:10px 12px;border-radius:8px;border:1px solid #e2e8f0}
          table{width:100%;border-collapse:collapse;margin-bottom:14px}
          th,td{border-bottom:1px solid #e2e8f0;padding:8px 8px;text-align:left}
          th{background:#f1f5f9;font-size:11px;text-transform:uppercase;color:#475569}
          .sum{max-width:280px;margin-left:auto}
          .sum div{display:flex;justify-content:space-between;padding:4px 0}
          .sum .big{border-top:2px solid #0f172a;margin-top:6px;padding-top:6px;font-weight:800;font-size:14px}
        </style></head><body>
        <div class="hd">
          <div><h2>\${escH(SNAP.shop.name)}</h2><div class="sub">\${escH(SNAP.shop.address)} \${SNAP.shop.phone ? '· ' + escH(SNAP.shop.phone) : ''}</div></div>
          <div style="text-align:right"><b>Memo #\${escH(memo.memo_no)}</b><div class="sub">\${escH(memo.date)}</div></div>
        </div>
        <div class="meta">
          <div><b>\${escH(SNAP.customer.name)}</b>\${SNAP.customer.shop ? ' · ' + escH(SNAP.customer.shop) : ''}<div class="sub">\${escH(SNAP.customer.phone)} \${SNAP.customer.address ? '· ' + escH(SNAP.customer.address) : ''}</div></div>
          <div style="text-align:right"><b>\${memo.bill_due > 0.005 ? t.memoDue + ': ' + tk(memo.bill_due) : t.statusPaid}</b></div>
        </div>
        <table>
          <thead><tr><th>\${t.colSl}</th><th>\${t.colProduct}</th><th style="text-align:right">\${t.colQty}</th><th style="text-align:right">\${t.colRate}</th><th style="text-align:right">\${t.colDisc}</th><th style="text-align:right">\${t.colTotal}</th></tr></thead>
          <tbody>\${rows}</tbody>
        </table>
        <div class="sum">
          <div><span>\${t.subtotal}</span><span>\${tk(memo.subtotal)}</span></div>
          \${memo.less_commission > 0 ? \`<div><span>\${t.lessDisc}</span><span>−\${tk(memo.less_commission)}</span></div>\` : ''}
          \${memo.delivery_cost > 0 ? \`<div><span>\${t.delivery}</span><span>+\${tk(memo.delivery_cost)}</span></div>\` : ''}
          <div class="big"><span>\${t.netPayable}</span><span>\${tk(memo.net_total)}</span></div>
          <div><span>\${t.paidAtMemo}</span><span>\${tk(memo.paid_at_memo)}</span></div>
          \${memo.later_paid > 0 ? \`<div><span>\${t.paidLater}</span><span>\${tk(memo.later_paid)}</span></div>\` : ''}
          <div class="big"><span>\${t.memoDue}</span><span>\${tk(memo.bill_due)}</span></div>
        </div>
        <script>window.onload=function(){window.print();}<\\/script>
      </body></html>\`);
      w.document.close();
    }

    function render() {
      const t = T[lang];
      const s = SNAP.summary;
      const denom = s.total_purchased + Math.max(0, s.opening_due);
      const paidPct = denom > 0.005 ? Math.min(100, Math.round((s.total_paid / denom) * 100)) : (s.current_due <= 0.005 ? 100 : 0);
      const shopInitials = (SNAP.shop.name || 'IE').trim().split(/\\s+/).slice(0,2).map(w => w[0]).join('').toUpperCase();

      const statusBadge = s.advance_amount > 0.005
        ? \`<span class="pill pill-adv">\${t.advBadge} \${tk(s.advance_amount)}</span>\`
        : s.current_due > 0.005
        ? \`<span class="pill pill-due">\${t.dueBadge} \${tk(s.current_due)}</span>\`
        : \`<span class="pill pill-ok">\${t.settledBadge}</span>\`;

      const balanceCard = s.advance_amount > 0.005
        ? \`<div class="kpi kpi-adv"><div class="kpi-label">\${t.advanceBal}</div><div class="kpi-val">\${t.advBadge} \${tk(s.advance_amount)}</div><div class="kpi-sub">\${t.creditAvail}</div></div>\`
        : s.current_due > 0.005
        ? \`<div class="kpi kpi-due"><div class="kpi-label">\${t.totalDue}</div><div class="kpi-val">\${tk(s.current_due)}</div><div class="kpi-sub">\${s.unpaid_memo_count} \${s.unpaid_memo_count === 1 ? t.unpaidMemo : t.unpaidMemos}</div></div>\`
        : \`<div class="kpi kpi-paid"><div class="kpi-label">\${t.settled}</div><div class="kpi-val">\${tk(0)}</div><div class="kpi-sub">\${t.noDue}</div></div>\`;

      const q = searchQ.trim().toLowerCase();

      let bodyHtml = '';
      if (activeTab === 'memos') {
        const filtered = q ? SNAP.memos.filter(m => {
          const itemNames = m.items.map(i => i.product_name).join(' ');
          return (m.memo_no + ' ' + m.date + ' ' + itemNames).toLowerCase().includes(q);
        }) : SNAP.memos;
        const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
        if (memoPage > totalPages) memoPage = totalPages;
        const paged = filtered.slice((memoPage - 1) * PER_PAGE, memoPage * PER_PAGE);

        if (paged.length === 0) {
          bodyHtml = \`<div class="empty">\${t.noRecords}</div>\`;
        } else {
          bodyHtml = '<div class="memo-list">' + paged.map(m => {
            const isOpen = expandedMemoNo === m.memo_no;
            const stCls = m.payment_status === 'paid' ? 'pill-ok' : m.payment_status === 'partial' ? 'pill-warn' : 'pill-due';
            const stTxt = m.payment_status === 'paid' ? t.statusPaid : m.payment_status === 'partial' ? t.statusPartial : t.statusUnpaid;
            const itemsRows = m.items.map((it, idx) => \`
              <tr>
                <td class="text-muted">\${idx + 1}</td>
                <td class="bold">\${escH(it.product_name)}</td>
                <td class="r">\${it.qty} <span class="text-muted">\${escH(it.unit)}</span></td>
                <td class="r">\${tk(it.unit_price)}</td>
                <td class="r text-muted">\${it.discount_pct > 0 ? it.discount_pct + '%' : '—'}</td>
                <td class="r bold">\${tk(it.line_total)}</td>
              </tr>\`).join('');

            return \`<div class="memo-card \${isOpen ? 'open' : ''}">
              <button type="button" class="memo-summary" data-toggle-memo="\${escH(m.memo_no)}">
                <div class="memo-left">
                  <span class="chev">\${isOpen ? '▾' : '▸'}</span>
                  <div>
                    <div class="memo-no">#\${escH(m.memo_no)} <span class="pill \${stCls}" style="margin-left:6px">\${stTxt}</span></div>
                    <div class="memo-date">\${escH(m.date)} · \${m.items.length} item\${m.items.length === 1 ? '' : 's'}</div>
                  </div>
                </div>
                <div class="memo-nums">
                  <div><span class="lbl">\${t.bill}</span><span class="val">\${tk(m.net_total)}</span></div>
                  <div><span class="lbl">\${t.paid}</span><span class="val text-emerald">\${tk(m.total_paid)}</span></div>
                  <div><span class="lbl">\${t.due}</span><span class="val \${m.bill_due > 0.005 ? 'text-rose' : 'text-muted'}">\${tk(m.bill_due)}</span></div>
                </div>
              </button>
              \${isOpen ? \`<div class="memo-body">
                <div class="memo-body-top">
                  <span class="bold" style="font-size:12.5px">\${t.itemsHeading} (#\${escH(m.memo_no)})</span>
                  <button type="button" class="btn no-print" data-print-memo="\${escH(m.memo_no)}">🖨️ \${t.printMemo}</button>
                </div>
                <div class="tbl-wrap" style="background:#fff;border:1px solid var(--border);border-radius:14px;overflow:hidden">
                  <table>
                    <thead><tr><th>\${t.colSl}</th><th>\${t.colProduct}</th><th class="r">\${t.colQty}</th><th class="r">\${t.colRate}</th><th class="r">\${t.colDisc}</th><th class="r">\${t.colTotal}</th></tr></thead>
                    <tbody>\${itemsRows || \`<tr><td colspan="6" class="empty">\${t.noRecords}</td></tr>\`}</tbody>
                  </table>
                </div>
                <div class="totals-box">
                  <div class="tot-row"><span>\${t.subtotal}</span><span>\${tk(m.subtotal)}</span></div>
                  \${m.less_commission > 0 ? \`<div class="tot-row"><span>\${t.lessDisc}</span><span class="text-emerald">−\${tk(m.less_commission)}</span></div>\` : ''}
                  \${m.delivery_cost > 0 ? \`<div class="tot-row"><span>\${t.delivery}</span><span>+\${tk(m.delivery_cost)}</span></div>\` : ''}
                  <div class="tot-row grand"><span>\${t.netPayable}</span><span>\${tk(m.net_total)}</span></div>
                  <div class="tot-row"><span>\${t.paidAtMemo}</span><span class="text-emerald bold">\${tk(m.paid_at_memo)}</span></div>
                  \${m.later_paid > 0 ? \`<div class="tot-row"><span>\${t.paidLater}</span><span class="text-emerald bold">\${tk(m.later_paid)}</span></div>\` : ''}
                  <div class="tot-row grand"><span>\${t.memoDue}</span><span class="\${m.bill_due > 0.005 ? 'text-rose' : 'text-emerald'}">\${tk(m.bill_due)}</span></div>
                </div>
              </div>\` : ''}
            </div>\`;
          }).join('') + '</div>';

          if (filtered.length > PER_PAGE) {
            bodyHtml += \`<div class="pager no-print">
              <span>\${t.showing} \${(memoPage - 1) * PER_PAGE + 1}–\${Math.min(memoPage * PER_PAGE, filtered.length)} \${t.of} \${filtered.length}</span>
              <div class="pager-btns">
                <button type="button" data-memo-page="\${memoPage - 1}" \${memoPage <= 1 ? 'disabled' : ''}>\${t.prev}</button>
                <span class="bold">\${memoPage} / \${totalPages}</span>
                <button type="button" data-memo-page="\${memoPage + 1}" \${memoPage >= totalPages ? 'disabled' : ''}>\${t.next}</button>
              </div>
            </div>\`;
          }
        }
      } else {
        const filtered = q ? SNAP.transactions.filter(r => (r.date + ' ' + r.ref + ' ' + r.detail + ' ' + r.kind).toLowerCase().includes(q)) : SNAP.transactions;
        const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
        if (txPage > totalPages) txPage = totalPages;
        const paged = filtered.slice((txPage - 1) * PER_PAGE, txPage * PER_PAGE);

        const rows = paged.map(r => {
          const kindCls = r.kind === 'memo' ? 'pill-adv' : r.kind === 'payment' ? 'pill-ok' : r.kind === 'return' ? 'pill-warn' : 'pill';
          const kindTxt = r.kind === 'memo' ? t.typeMemo : r.kind === 'payment' ? t.typePayment : r.kind === 'return' ? t.typeReturn : t.typeOpening;
          const balCls = r.running_balance > 0.005 ? 'text-rose' : r.running_balance < -0.005 ? 'text-indigo' : 'text-emerald';
          const balTxt = r.running_balance < -0.005 ? (t.advBadge + ' ' + tk(Math.abs(r.running_balance))) : tk(r.running_balance);
          return \`<tr>
            <td style="font-family:ui-monospace,monospace;white-space:nowrap">\${escH(r.date)}</td>
            <td><span class="pill \${kindCls}">\${kindTxt}</span></td>
            <td class="bold">\${escH(r.ref)}</td>
            <td class="text-muted">\${escH(r.detail)}</td>
            <td class="r bold">\${r.billed > 0 ? tk(r.billed) : '—'}</td>
            <td class="r bold text-emerald">\${r.paid > 0 ? tk(r.paid) : '—'}</td>
            <td class="r bold \${balCls}">\${balTxt}</td>
          </tr>\`;
        }).join('');

        bodyHtml = \`<div class="tbl-wrap"><table>
          <thead><tr><th>\${t.colDate}</th><th>\${t.colType}</th><th>\${t.colRef}</th><th>\${t.colDetail}</th><th class="r">\${t.colBilled}</th><th class="r">\${t.colPaid}</th><th class="r">\${t.colBalance}</th></tr></thead>
          <tbody>\${rows || \`<tr><td colspan="7" class="empty">\${t.noRecords}</td></tr>\`}</tbody>
        </table></div>\`;

        if (filtered.length > PER_PAGE) {
          bodyHtml += \`<div class="pager no-print">
            <span>\${t.showing} \${(txPage - 1) * PER_PAGE + 1}–\${Math.min(txPage * PER_PAGE, filtered.length)} \${t.of} \${filtered.length}</span>
            <div class="pager-btns">
              <button type="button" data-tx-page="\${txPage - 1}" \${txPage <= 1 ? 'disabled' : ''}>\${t.prev}</button>
              <span class="bold">\${txPage} / \${totalPages}</span>
              <button type="button" data-tx-page="\${txPage + 1}" \${txPage >= totalPages ? 'disabled' : ''}>\${t.next}</button>
            </div>
          </div>\`;
        }
      }

      document.getElementById('app').innerHTML = \`
        <div class="topbar">
          <div class="shop-brand">
            <div class="shop-logo">\${escH(shopInitials)}</div>
            <div>
              <h1 class="shop-name">\${escH(SNAP.shop.name)}</h1>
              <div class="shop-sub">
                \${SNAP.shop.address ? \`<span>\${escH(SNAP.shop.address)}</span>\` : ''}
                \${SNAP.shop.phone ? \`<a href="tel:\${escH(SNAP.shop.phone)}">📞 \${escH(SNAP.shop.phone)}</a>\` : ''}
              </div>
            </div>
          </div>
          <div class="top-actions no-print">
            <div class="lang-pill">
              <button type="button" data-lang="bn" class="\${lang === 'bn' ? 'active' : ''}">বাংলা</button>
              <button type="button" data-lang="en" class="\${lang === 'en' ? 'active' : ''}">EN</button>
            </div>
            <button type="button" class="btn btn-primary" id="btnPrintAll">🖨️ \${t.printFull}</button>
          </div>
        </div>

        <div class="cust-banner">
          <div class="cust-head">
            <div>
              <div class="cust-name-row">
                <h2 class="cust-name">\${escH(SNAP.customer.name)}</h2>
                \${statusBadge}
              </div>
              <div class="cust-meta">
                \${[SNAP.customer.shop, SNAP.customer.phone, SNAP.customer.address].filter(Boolean).map(escH).join(' · ')}
              </div>
            </div>
            <div class="updated">\${t.updated}: <b>\${escH(formatUpdated(SNAP.synced_at))}</b></div>
          </div>

          <div class="kpis">
            <div class="kpi">
              <div class="kpi-label">\${t.totalPurchase}</div>
              <div class="kpi-val">\${tk(s.total_purchased)}</div>
              <div class="kpi-sub">\${s.memo_count} \${s.memo_count === 1 ? t.memo : t.memos}\${s.returns_total > 0.005 ? ' · ' + t.retNote + ' ' + tk(s.returns_total) : ''}</div>
            </div>
            <div class="kpi kpi-paid">
              <div class="kpi-label">\${t.totalPaid}</div>
              <div class="kpi-val">\${tk(s.total_paid)}</div>
              <div class="bar-wrap"><div class="bar"><div style="width:\${paidPct}%"></div></div><span class="bold" style="font-size:11px;color:var(--emerald)">\${paidPct}%</span></div>
            </div>
            \${balanceCard}
          </div>

          \${Math.abs(s.opening_due) > 0.005 ? \`<div class="opening-note">
            <span>\${t.openingBal}: <b class="\${s.opening_due > 0 ? 'text-rose' : 'text-indigo'}">\${s.opening_due < 0 ? t.advBadge + ' ' + tk(Math.abs(s.opening_due)) : tk(s.opening_due)}</b></span>
          </div>\` : ''}
        </div>

        <div class="panel">
          <div class="panel-head no-print">
            <div class="tabs">
              <button type="button" data-tab="memos" class="\${activeTab === 'memos' ? 'active' : ''}">\${t.tabMemos} (\${SNAP.memos.length})</button>
              <button type="button" data-tab="tx" class="\${activeTab === 'tx' ? 'active' : ''}">\${t.tabTx} (\${SNAP.transactions.length})</button>
            </div>
            <input type="search" id="searchBox" class="search" placeholder="\${escH(t.searchPlaceholder)}" value="\${escH(searchQ)}" />
          </div>
          \${bodyHtml}
        </div>

        <div class="footer">\${t.footerNote} <b>\${escH(SNAP.shop.name)}</b></div>
      \`;

      // Bind interactive listeners
      document.querySelectorAll('[data-lang]').forEach(btn => {
        btn.addEventListener('click', () => {
          lang = btn.getAttribute('data-lang');
          try { localStorage.setItem('ijma_portal_lang', lang); } catch {}
          render();
        });
      });
      document.querySelectorAll('[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeTab = btn.getAttribute('data-tab');
          render();
        });
      });
      document.querySelectorAll('[data-toggle-memo]').forEach(btn => {
        btn.addEventListener('click', () => {
          const mn = btn.getAttribute('data-toggle-memo');
          expandedMemoNo = expandedMemoNo === mn ? null : mn;
          render();
        });
      });
      document.querySelectorAll('[data-print-memo]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          printSingleMemo(btn.getAttribute('data-print-memo'));
        });
      });
      document.querySelectorAll('[data-memo-page]').forEach(btn => {
        btn.addEventListener('click', () => { memoPage = Number(btn.getAttribute('data-memo-page')); render(); });
      });
      document.querySelectorAll('[data-tx-page]').forEach(btn => {
        btn.addEventListener('click', () => { txPage = Number(btn.getAttribute('data-tx-page')); render(); });
      });
      const printAll = document.getElementById('btnPrintAll');
      if (printAll) printAll.addEventListener('click', () => window.print());
      const sBox = document.getElementById('searchBox');
      if (sBox) {
        sBox.addEventListener('input', (e) => {
          searchQ = e.target.value;
          memoPage = 1;
          txPage = 1;
          render();
          const nb = document.getElementById('searchBox');
          if (nb) { nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); }
        });
      }
    }

    render();
  </script>
</body>
</html>`;
}
