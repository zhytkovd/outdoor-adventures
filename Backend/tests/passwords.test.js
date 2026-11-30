import { describe, expect, it } from 'vitest';
import passwords from '../lib/passwords.js';

describe('staff password and username helpers', () => {
  it('hashes and verifies passwords without storing the plaintext', () => {
    const hash = passwords.hashPassword('correct horse battery staple');
    expect(hash).toMatch(/^scrypt:[^:]+:[^:]+$/);
    expect(passwords.verifyPassword('correct horse battery staple', hash)).toBe(true);
    expect(passwords.verifyPassword('wrong password', hash)).toBe(false);
    expect(hash).not.toContain('correct horse battery staple');
  });

  it('generates readable passwords in the documented format', () => {
    expect(passwords.generatePassword()).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
  });

  it.each([
    ['abc', true],
    ['staff_01', true],
    ['a-b', true],
    ['ab', false],
    ['-staff', false],
    ['staff name', false],
    ['UPPER', false],
  ])('validates username %s', (username, expected) => {
    expect(passwords.isValidUsername(username)).toBe(expected);
  });
});
