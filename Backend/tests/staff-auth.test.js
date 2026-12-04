import { beforeEach, describe, expect, it, vi } from 'vitest';
import pool from '../db.js';
import passwords from '../lib/passwords.js';

process.env.STAFF_SESSION_SECRET = 'test-session-secret';

const query = vi.fn();
pool.query = query;
const auth = await import('../lib/staffAuth.js');

const row = (overrides = {}) => ({
  staff_account_id: 4,
  username: 'admin',
  password_hash: passwords.hashPassword('correct-password'),
  is_active: 1,
  ...overrides,
});

const requestWithToken = token => ({
  cookies: { get: name => name === auth.SESSION_COOKIE ? { value: token } : undefined },
});

describe('staff session token logic', () => {
  beforeEach(() => query.mockReset());

  it('creates and validates a signed session token', async () => {
    const accountRow = row();
    query.mockResolvedValueOnce([[accountRow]]).mockResolvedValueOnce([[accountRow]]);
    const login = await auth.loginStaff(' ADMIN ', 'correct-password');
    expect(login.account).toMatchObject({ id: 4, username: 'admin', isActive: true });
    expect(login.token.split('.')).toHaveLength(5);
    await expect(auth.getStaffAccount(requestWithToken(login.token))).resolves.toMatchObject({ id: 4, username: 'admin' });
  });

  it('rejects malformed, tampered, and inactive sessions', async () => {
    await expect(auth.getStaffAccount(requestWithToken('not-a-session'))).resolves.toBeNull();

    const accountRow = row();
    query.mockResolvedValueOnce([[accountRow]]).mockResolvedValueOnce([[accountRow]]);
    const login = await auth.loginStaff('admin', 'correct-password');
    const parts = login.token.split('.');
    parts[3] = 'tampered-nonce';
    await expect(auth.getStaffAccount(requestWithToken(parts.join('.')))).resolves.toBeNull();

    query.mockResolvedValueOnce([[row({ is_active: 0 })]]);
    await expect(auth.getStaffAccount(requestWithToken(login.token))).resolves.toBeNull();
  });

  it('invalidates a token when the password hash changes', async () => {
    const original = row();
    query.mockResolvedValueOnce([[original]]);
    const login = await auth.loginStaff('admin', 'correct-password');
    const changed = row({ password_hash: passwords.hashPassword('new-password') });
    query.mockResolvedValueOnce([[changed]]);
    await expect(auth.getStaffAccount(requestWithToken(login.token))).resolves.toBeNull();
  });

  it('enforces the failed-login threshold and can clear it', () => {
    const ip = `test-${Date.now()}-${Math.random()}`;
    expect(auth.isRateLimited(ip)).toBe(false);
    for (let attempt = 0; attempt < 10; attempt += 1) auth.recordFailedLogin(ip);
    expect(auth.isRateLimited(ip)).toBe(true);
    auth.clearFailedLogins(ip);
    expect(auth.isRateLimited(ip)).toBe(false);
  });
});
