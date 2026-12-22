import { describe, expect, it } from 'vitest';
import { isAllowedAdminEmail, isOwnerFullAccessEmail } from './adminAccess';

describe('adminAccess & owner exclusive gating', () => {
  it('grants full owner access exclusively to naimrahmouni emails (case-insensitive)', () => {
    expect(isOwnerFullAccessEmail('naimrahmouni@gmail.com')).toBe(true);
    expect(isOwnerFullAccessEmail('  NAIMRAHMOUNI@GMAIL.COM  ')).toBe(true);
    expect(isOwnerFullAccessEmail('naimrahmouni1998@gmail.com')).toBe(true);
  });

  it('denies owner full access to regular users, guests, and other admins', () => {
    expect(isOwnerFullAccessEmail('user@example.com')).toBe(false);
    expect(isOwnerFullAccessEmail('felipeallouch@gmail.com')).toBe(false);
    expect(isOwnerFullAccessEmail(null)).toBe(false);
    expect(isOwnerFullAccessEmail(undefined)).toBe(false);
    expect(isOwnerFullAccessEmail('')).toBe(false);
  });

  it('preserves admin allowlist for admin console', () => {
    expect(isAllowedAdminEmail('felipeallouch@gmail.com')).toBe(true);
    expect(isAllowedAdminEmail('naimrahmouni@gmail.com')).toBe(true);
    expect(isAllowedAdminEmail('naimrahmouni1998@gmail.com')).toBe(true);
    expect(isAllowedAdminEmail('guest@riffantv.com')).toBe(false);
  });
});
