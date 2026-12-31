const TOKEN_KEY = 'bms_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status?: number;
  isNetworkError: boolean;
  constructor(message: string, opts?: { status?: number; isNetworkError?: boolean }) {
    super(message);
    this.name = 'ApiError';
    this.status = opts?.status;
    this.isNetworkError = Boolean(opts?.isNetworkError);
  }
}

export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return err.isNetworkError;
  if (err instanceof TypeError) return true;
  if (err instanceof Error && (err.name === 'AbortError' || /failed to fetch|network/i.test(err.message))) {
    return true;
  }
  return false;
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 25000, ...fetchOpts } = options;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError(
      'No internet connection. Your entered data is safe — please retry once connected.',
      { isNetworkError: true }
    );
  }

  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(fetchOpts.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const base = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...fetchOpts,
      headers,
      signal: fetchOpts.signal ?? controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const timedOut = err instanceof Error && err.name === 'AbortError';
    throw new ApiError(
      timedOut
        ? 'Connection timed out while contacting the server. Your data is safe — please retry (duplicate save is automatically prevented).'
        : 'Cannot reach server (no internet or server offline). Your data is safe — please retry when connected.',
      { isNetworkError: true }
    );
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login')) {
      clearToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('bms:unauthorized'));
      }
    }
    throw new ApiError((data as { error?: string }).error || `Request failed (${res.status})`, {
      status: res.status,
      isNetworkError: false,
    });
  }

  return data as T;
}
