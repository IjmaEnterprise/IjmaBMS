import { Hono } from 'hono';
import { cors } from 'hono/cors';
import authRoutes from './routes/auth';
import settingsRoutes from './routes/settings';
import usersRoutes from './routes/users';
import catalogRoutes from './routes/catalog';
import partiesRoutes from './routes/parties';
import dashboardRoutes from './routes/dashboard';
import purchasesRoutes from './routes/purchases';
import salesRoutes from './routes/sales';
import expensesRoutes from './routes/expenses';
import mobileRoutes from './routes/mobile';
import returnsRoutes from './routes/returns';
import accountingRoutes from './routes/accounting';
import referrersRoutes from './routes/referrers';
import shareRoutes from './routes/share';
import type { AppVariables, Env } from './types';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use('/api/*', cors());
app.use('/api/*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Cache-Control', 'no-store');
});

app.onError((err, c) => {
  console.error('Unhandled API error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

app.get('/api/health', (c) => {
  return c.json({ status: 'ok', service: 'ijma-bms-api' });
});

app.route('/api/auth', authRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/users', usersRoutes);
app.route('/api/catalog', catalogRoutes);
app.route('/api/parties', partiesRoutes);
app.route('/api/dashboard', dashboardRoutes);
app.route('/api/purchases', purchasesRoutes);
app.route('/api/sales', salesRoutes);
app.route('/api/expenses', expensesRoutes);
app.route('/api/mobile', mobileRoutes);
app.route('/api/returns', returnsRoutes);
app.route('/api/accounting', accountingRoutes);
app.route('/api/referrers', referrersRoutes);
app.route('/api/share', shareRoutes);

export default app;
