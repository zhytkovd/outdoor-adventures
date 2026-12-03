import { beforeEach, describe, expect, it, vi } from 'vitest';

const loginStaff = vi.fn();
const getStaffAccount = vi.fn();
const isStaffLoginConfigured = vi.fn(() => true);
const clientIp = vi.fn(() => '127.0.0.1');
const isRateLimited = vi.fn(() => false);
const recordFailedLogin = vi.fn();
const clearFailedLogins = vi.fn();
const sessionCookieOptions = vi.fn(() => ({ httpOnly: true, sameSite: 'lax', path: '/' }));

vi.mock('../lib/staffAuth', () => ({
  SESSION_COOKIE: 'oa_staff_session', loginStaff, getStaffAccount, isStaffLoginConfigured,
  clientIp, isRateLimited, recordFailedLogin, clearFailedLogins, sessionCookieOptions,
}));
vi.mock('next/server', () => ({
  NextResponse: {
    json(body, init) {
      const response = Response.json(body, init);
      response.cookies = { set: vi.fn((name, value, options) => {
        response.headers.set('x-test-cookie', `${name}=${value}`);
        response.testCookie = { name, value, options };
      }) };
      return response;
    },
  },
}));

const loginRoute = await import('../app/api/staff/login/route.js');
const sessionRoute = await import('../app/api/staff/session/route.js');
const logoutRoute = await import('../app/api/staff/logout/route.js');

const body = async response => ({ status: response.status, body: await response.json() });

describe('authentication and session endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isStaffLoginConfigured.mockReturnValue(true);
    isRateLimited.mockReturnValue(false);
  });

  it('returns 503 when staff login has not been configured', async () => {
    isStaffLoginConfigured.mockReturnValue(false);
    expect(await body(await loginRoute.POST(new Request('http://localhost/api/staff/login', { method: 'POST', body: '{}' })))).toEqual({
      status: 503, body: { error: 'Staff login is not set up on the server.' },
    });
  });

  it('rejects bad credentials and records the attempt', async () => {
    loginStaff.mockResolvedValue(null);
    const response = await body(await loginRoute.POST(new Request('http://localhost/api/staff/login', {
      method: 'POST', body: JSON.stringify({ username: 'admin', password: 'wrong' }),
    })));
    expect(response).toEqual({ status: 401, body: { error: 'Incorrect username or password.' } });
    expect(recordFailedLogin).toHaveBeenCalledWith('127.0.0.1');
  });

  it('rate-limits login attempts before checking credentials', async () => {
    isRateLimited.mockReturnValue(true);
    const response = await body(await loginRoute.POST(new Request('http://localhost/api/staff/login', { method: 'POST', body: '{}' })));
    expect(response).toEqual({ status: 429, body: { error: 'Too many failed attempts. Try again in 15 minutes.' } });
    expect(loginStaff).not.toHaveBeenCalled();
  });

  it('sets a session cookie after successful login', async () => {
    loginStaff.mockResolvedValue({ account: { id: 1, username: 'admin' }, token: 'signed-token' });
    const response = await loginRoute.POST(new Request('http://localhost/api/staff/login', {
      method: 'POST', body: JSON.stringify({ username: 'admin', password: 'correct' }),
    }));
    expect((await body(response)).body).toEqual({ account: { id: 1, username: 'admin' } });
    expect(response.testCookie).toMatchObject({ name: 'oa_staff_session', value: 'signed-token' });
    expect(clearFailedLogins).toHaveBeenCalledWith('127.0.0.1');
  });

  it('reports authenticated and unauthenticated sessions', async () => {
    getStaffAccount.mockResolvedValueOnce(null);
    expect((await body(await sessionRoute.GET(new Request('http://localhost/api/staff/session')))).body).toEqual({ authenticated: false, account: null });
    getStaffAccount.mockResolvedValueOnce({ id: 1, username: 'admin' });
    expect((await body(await sessionRoute.GET(new Request('http://localhost/api/staff/session')))).body).toEqual({ authenticated: true, account: { id: 1, username: 'admin' } });
  });

  it('clears the session cookie on logout', async () => {
    const response = await logoutRoute.POST();
    expect((await body(response)).body).toEqual({ ok: true });
    expect(response.testCookie).toMatchObject({ name: 'oa_staff_session', value: '' });
    expect(response.testCookie.options.maxAge).toBe(0);
  });
});
