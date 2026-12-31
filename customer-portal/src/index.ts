import { Hono, type Context } from 'hono';
import { renderCustomerKhataHtml, renderLandingHtml, renderNotFoundHtml } from './renderPage';
import { renderUniversalDocHtml } from './renderUniversal';
import type {
  CustomerPublicSnapshot,
  PortalEnv,
  UniversalDocType,
  UniversalPublicSnapshot,
} from './types';

const app = new Hono<{ Bindings: PortalEnv }>();

const TOKEN_RE = /^[A-Za-z0-9_-]{20,80}$/;

const DOC_PREFIX: Record<UniversalDocType, string> = {
  supplier: 's',
  sale_memo: 'm',
  purchase_memo: 'p',
  capital_source: 'cap',
  fund_holder: 'f',
};

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Strict security & privacy headers on every response (no indexing, no caching revoked links, no framing)
app.use('*', async (c, next) => {
  await next();
  c.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'no-referrer');
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
  );
});

app.get('/health', (c) => c.json({ status: 'ok', service: 'ijma-customer-khata' }));

app.get('/', (c) => c.html(renderLandingHtml(), 200));

// Internal Authenticated Push Endpoint (Customer Khata — backwards compatible)
app.put('/internal/sync/:token', async (c) => {
  const secret = c.req.header('X-Portal-Sync-Secret') || '';
  if (!timingSafeEqual(secret, c.env.PORTAL_SYNC_SECRET || '')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const token = c.req.param('token') || '';
  if (!TOKEN_RE.test(token)) {
    return c.json({ error: 'Invalid token format' }, 400);
  }

  let body: CustomerPublicSnapshot;
  try {
    body = await c.req.json<CustomerPublicSnapshot>();
  } catch {
    return c.json({ error: 'Invalid JSON snapshot' }, 400);
  }

  if (body?.version !== 1 || !body.customer?.name || !body.summary || !Array.isArray(body.memos)) {
    return c.json({ error: 'Malformed customer snapshot payload' }, 400);
  }

  // Defense-in-depth: strip any accidental sensitive keys before storing in KV
  const cleanSnapshot: CustomerPublicSnapshot = {
    version: 1,
    synced_at: String(body.synced_at || new Date().toISOString()),
    shop: {
      name: String(body.shop?.name || 'Ijma Enterprise'),
      tagline: String(body.shop?.tagline || ''),
      phone: String(body.shop?.phone || ''),
      address: String(body.shop?.address || ''),
    },
    customer: {
      name: String(body.customer.name),
      shop: String(body.customer.shop || ''),
      phone: String(body.customer.phone || ''),
      address: String(body.customer.address || ''),
    },
    summary: {
      opening_due: Number(body.summary.opening_due || 0),
      total_purchased: Number(body.summary.total_purchased || 0),
      total_paid: Number(body.summary.total_paid || 0),
      returns_total: Number(body.summary.returns_total || 0),
      current_due: Number(body.summary.current_due || 0),
      advance_amount: Number(body.summary.advance_amount || 0),
      memo_count: Number(body.summary.memo_count || 0),
      unpaid_memo_count: Number(body.summary.unpaid_memo_count || 0),
      payment_count: Number(body.summary.payment_count || 0),
    },
    memos: body.memos.map((m) => ({
      memo_no: String(m.memo_no || ''),
      date: String(m.date || ''),
      subtotal: Number(m.subtotal || 0),
      less_commission: Number(m.less_commission || 0),
      delivery_cost: Number(m.delivery_cost || 0),
      net_total: Number(m.net_total || 0),
      paid_at_memo: Number(m.paid_at_memo || 0),
      later_paid: Number(m.later_paid || 0),
      total_paid: Number(m.total_paid || 0),
      bill_due: Number(m.bill_due || 0),
      payment_status: m.payment_status === 'paid' || m.payment_status === 'partial' ? m.payment_status : 'unpaid',
      items: Array.isArray(m.items)
        ? m.items.map((it) => ({
            product_name: String(it.product_name || ''),
            qty: Number(it.qty || 0),
            unit: String(it.unit || 'Pcs'),
            unit_price: Number(it.unit_price || 0),
            discount_pct: Number(it.discount_pct || 0),
            line_total: Number(it.line_total || 0),
          }))
        : [],
    })),
    transactions: Array.isArray(body.transactions)
      ? body.transactions.map((tx) => ({
          date: String(tx.date || ''),
          kind: tx.kind === 'opening' || tx.kind === 'memo' || tx.kind === 'payment' || tx.kind === 'return' ? tx.kind : 'payment',
          ref: String(tx.ref || ''),
          detail: String(tx.detail || ''),
          billed: Number(tx.billed || 0),
          paid: Number(tx.paid || 0),
          running_balance: Number(tx.running_balance || 0),
        }))
      : [],
  };

  await c.env.KHATA_SNAPSHOTS.put(`c:${token}`, JSON.stringify(cleanSnapshot));
  return c.json({ ok: true, synced_at: cleanSnapshot.synced_at });
});

app.delete('/internal/sync/:token', async (c) => {
  const secret = c.req.header('X-Portal-Sync-Secret') || '';
  if (!timingSafeEqual(secret, c.env.PORTAL_SYNC_SECRET || '')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const token = c.req.param('token') || '';
  if (!TOKEN_RE.test(token)) {
    return c.json({ error: 'Invalid token format' }, 400);
  }
  await c.env.KHATA_SNAPSHOTS.delete(`c:${token}`);
  return c.json({ ok: true, deleted: true });
});

const FORBIDDEN_PUBLIC_KEYS = new Set([
  'total_profit',
  'line_profit',
  'profit',
  'profit_amount',
  'cost_wac',
  'cost_snapshot',
  'last_purchase_cost',
  'password_hash',
  'jwt_secret',
  'permissions',
]);

function stripForbiddenKeys<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripForbiddenKeys(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (FORBIDDEN_PUBLIC_KEYS.has(k.toLowerCase())) continue;
      out[k] = stripForbiddenKeys(v);
    }
    return out as T;
  }
  return val;
}

// Universal Authenticated Push / Delete Endpoints (Supplier, Sale Memo, Purchase Memo, Capital Source, Fund Holder)
app.put('/internal/sync-doc/:kind/:token', async (c) => {
  const secret = c.req.header('X-Portal-Sync-Secret') || '';
  if (!timingSafeEqual(secret, c.env.PORTAL_SYNC_SECRET || '')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const kind = (c.req.param('kind') || '') as UniversalDocType;
  const prefix = DOC_PREFIX[kind];
  const token = c.req.param('token') || '';
  if (!prefix || !TOKEN_RE.test(token)) {
    return c.json({ error: 'Invalid document kind or token format' }, 400);
  }

  let body: UniversalPublicSnapshot;
  try {
    body = await c.req.json<UniversalPublicSnapshot>();
  } catch {
    return c.json({ error: 'Invalid JSON snapshot' }, 400);
  }

  if (body?.version !== 1 || body.doc_type !== kind || !body.shop?.name) {
    return c.json({ error: 'Malformed snapshot payload' }, 400);
  }

  // Defense-in-depth: recursively strip any sensitive internal keys before writing to public KV
  const cleanBody = stripForbiddenKeys(body);
  await c.env.KHATA_SNAPSHOTS.put(`${prefix}:${token}`, JSON.stringify(cleanBody));
  return c.json({ ok: true, synced_at: cleanBody.synced_at || new Date().toISOString() });
});

app.delete('/internal/sync-doc/:kind/:token', async (c) => {
  const secret = c.req.header('X-Portal-Sync-Secret') || '';
  if (!timingSafeEqual(secret, c.env.PORTAL_SYNC_SECRET || '')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const kind = (c.req.param('kind') || '') as UniversalDocType;
  const prefix = DOC_PREFIX[kind];
  const token = c.req.param('token') || '';
  if (!prefix || !TOKEN_RE.test(token)) {
    return c.json({ error: 'Invalid document kind or token format' }, 400);
  }

  await c.env.KHATA_SNAPSHOTS.delete(`${prefix}:${token}`);
  return c.json({ ok: true, deleted: true });
});

// Public Read-Only Customer Khata Page
app.get('/c/:token', async (c) => {
  const token = c.req.param('token') || '';
  if (!TOKEN_RE.test(token)) return c.html(renderNotFoundHtml(), 404);
  const raw = await c.env.KHATA_SNAPSHOTS.get(`c:${token}`);
  if (!raw) return c.html(renderNotFoundHtml(), 404);
  try {
    const snap = JSON.parse(raw) as CustomerPublicSnapshot;
    return c.html(renderCustomerKhataHtml(snap), 200);
  } catch {
    return c.html(renderNotFoundHtml(), 404);
  }
});

// Public Read-Only Universal Document Routes (/s, /m, /p, /cap, /f)
async function serveUniversal(c: Context<{ Bindings: PortalEnv }>, prefix: string) {
  const token = c.req.param('token') || '';
  if (!TOKEN_RE.test(token)) return c.html(renderNotFoundHtml(), 404);
  const raw = await c.env.KHATA_SNAPSHOTS.get(`${prefix}:${token}`);
  if (!raw) return c.html(renderNotFoundHtml(), 404);
  try {
    const snap = JSON.parse(raw) as UniversalPublicSnapshot;
    return c.html(renderUniversalDocHtml(snap), 200);
  } catch {
    return c.html(renderNotFoundHtml(), 404);
  }
}

app.get('/s/:token', (c) => serveUniversal(c, 's'));
app.get('/m/:token', (c) => serveUniversal(c, 'm'));
app.get('/p/:token', (c) => serveUniversal(c, 'p'));
app.get('/cap/:token', (c) => serveUniversal(c, 'cap'));
app.get('/f/:token', (c) => serveUniversal(c, 'f'));

app.notFound((c) => c.html(renderNotFoundHtml(), 404));

export default app;
