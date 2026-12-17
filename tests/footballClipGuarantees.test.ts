import { describe, expect, it } from 'vitest';
import { isAllowedPublicOriginHostname } from '../server/utils/ssrfGuard';

describe('Public origin validation', () => {
  it('allows explicitly configured origins and rejects unrelated domains', () => {
    expect(isAllowedPublicOriginHostname('tvriffan.aimstudio', 'aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('app.aimstudio', 'aimstudio')).toBe(true);
    expect(isAllowedPublicOriginHostname('tvriffan.ai.studio', 'ai.studio')).toBe(true);
    expect(isAllowedPublicOriginHostname('127.0.0.1')).toBe(true);
    expect(isAllowedPublicOriginHostname('evil.example.com')).toBe(false);
  });

});
