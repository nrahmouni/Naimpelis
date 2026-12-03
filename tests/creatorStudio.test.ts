import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CREATOR_STUDIO_OWNER_EMAIL,
  isCreatorStudioOwner,
} from '../src/shared/adminAccess.ts';
import {
  ALL_RESERVED_SLUGS,
  SYSTEM_RESERVED_SLUGS,
  parseAppRoute,
} from '../src/shared/dedicatedRoutes.ts';
import { normalizeCustomRoomSlug, extractRoomCodeFromInput } from '../src/utils/shortLink.ts';
import {
  isAuthorizedCreatorEmail,
  signStudioMediaToken,
  signStudioSessionToken,
  verifyStudioMediaToken,
  verifyStudioSessionToken,
} from '../server/services/creatorStudioAuth.ts';
import {
  isValidStudioAssetId,
  resolveStudioExportDimensions,
  resolveStudioStreamSource,
} from '../server/services/creatorStudioService.ts';

describe('Creator Studio Access & Security', () => {
  it('grants client studio access strictly to naimrahmouni1998@gmail.com', () => {
    expect(CREATOR_STUDIO_OWNER_EMAIL).toBe('naimrahmouni1998@gmail.com');
    expect(isCreatorStudioOwner('naimrahmouni1998@gmail.com')).toBe(true);
    expect(isCreatorStudioOwner('  NaimRahmouni1998@Gmail.Com  ')).toBe(true);
    expect(isCreatorStudioOwner('felipeallouch@gmail.com')).toBe(false);
    expect(isCreatorStudioOwner('naimbrahimmoni1998@gmail.com')).toBe(false);
    expect(isCreatorStudioOwner('')).toBe(false);
    expect(isCreatorStudioOwner(null)).toBe(false);
    expect(isCreatorStudioOwner(undefined)).toBe(false);
  });

  it('requires verified email on server auth check', () => {
    expect(isAuthorizedCreatorEmail('naimrahmouni1998@gmail.com', true)).toBe(true);
    expect(isAuthorizedCreatorEmail('NaimRahmouni1998@gmail.com', true)).toBe(true);
    expect(isAuthorizedCreatorEmail('naimrahmouni1998@gmail.com', false)).toBe(false);
    expect(isAuthorizedCreatorEmail('other@gmail.com', true)).toBe(false);
    expect(isAuthorizedCreatorEmail(null, true)).toBe(false);
  });

  it('signs and verifies studio session and media HMAC tokens and rejects tampering/expiry/scope mismatch', () => {
    const now = Date.now();
    const sessionToken = signStudioSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      name: 'Naim',
      scope: 'creator-studio',
      iat: now,
      exp: now + 60_000,
    });
    const verifiedSession = verifyStudioSessionToken(sessionToken);
    expect(verifiedSession?.sub).toBe('uid-owner');
    expect(verifiedSession?.email).toBe('naimrahmouni1998@gmail.com');

    // Tampered signature or payload must fail
    const [payloadB64, sig] = sessionToken.split('.');
    expect(verifyStudioSessionToken(`${payloadB64}.tampered_${sig}`)).toBeNull();

    // Expired token must fail
    const expiredSession = signStudioSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      scope: 'creator-studio',
      iat: now - 120_000,
      exp: now - 1_000,
    });
    expect(verifyStudioSessionToken(expiredSession)).toBeNull();

    // Wrong email inside claims must fail
    const wrongEmailSession = signStudioSessionToken({
      sub: 'uid-other',
      email: 'attacker@gmail.com',
      scope: 'creator-studio',
      iat: now,
      exp: now + 60_000,
    });
    expect(verifyStudioSessionToken(wrongEmailSession)).toBeNull();

    // Media token works for studio-media scope only
    const mediaToken = signStudioMediaToken('uid-owner');
    expect(verifyStudioMediaToken(mediaToken)?.sub).toBe('uid-owner');
    expect(verifyStudioSessionToken(mediaToken)).toBeNull();
    expect(verifyStudioMediaToken(sessionToken)).toBeNull();
  });

  it('reserves /studio dedicated route and prevents room slug collision', () => {
    expect(SYSTEM_RESERVED_SLUGS.has('studio')).toBe(true);
    expect(ALL_RESERVED_SLUGS.has('studio')).toBe(true);
    expect(parseAppRoute('/studio')).toEqual({ kind: 'system', systemType: 'studio' });
    expect(normalizeCustomRoomSlug('studio')).toBe('');
    expect(extractRoomCodeFromInput('https://tvriffan.ai.studio/studio')).toBe('');
  });

  it('validates asset IDs, export dimensions, and blocks SSRF targets in live stream sources', async () => {
    expect(isValidStudioAssetId('rec_1234abcd')).toBe(true);
    expect(isValidStudioAssetId('../etc/passwd')).toBe(false);
    expect(isValidStudioAssetId('bad id with spaces')).toBe(false);
    expect(isValidStudioAssetId('ab')).toBe(false);

    expect(resolveStudioExportDimensions('16:9', '1080p')).toEqual({ width: 1920, height: 1080 });
    expect(resolveStudioExportDimensions('9:16', '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(resolveStudioExportDimensions('1:1', '720p')).toEqual({ width: 720, height: 720 });

    await expect(resolveStudioStreamSource('http://127.0.0.1:8080/live.m3u8')).rejects.toThrow();
    await expect(resolveStudioStreamSource('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(resolveStudioStreamSource('file:///etc/passwd')).rejects.toThrow();

    const internal = await resolveStudioStreamSource('/api/hls-proxy?url=test');
    expect(internal.ffmpegUrl.startsWith('http://127.0.0.1:')).toBe(true);
  });

  it('enforces owner-only UI entry points and isolates feature-studio bundle chunk', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const avatarSheet = fs.readFileSync(
      path.join(repoRoot, 'src/components/AvatarMenuSheet.tsx'),
      'utf8'
    );
    const lobby = fs.readFileSync(path.join(repoRoot, 'src/components/LobbyScreen.tsx'), 'utf8');
    const appTsx = fs.readFileSync(path.join(repoRoot, 'src/App.tsx'), 'utf8');
    const viteConfig = fs.readFileSync(path.join(repoRoot, 'vite.config.ts'), 'utf8');
    const studioApi = fs.readFileSync(
      path.join(repoRoot, 'src/components/studio/studioApi.ts'),
      'utf8'
    );
    const studioRoutes = fs.readFileSync(
      path.join(repoRoot, 'server/routes/creatorStudioRoutes.ts'),
      'utf8'
    );

    expect(avatarSheet).toContain('isCreatorStudioOwner');
    expect(lobby).toContain('isCreatorStudioOwner');
    expect(appTsx).toContain('isCreatorStudioOwner');
    expect(viteConfig).toContain("feature-studio");
    expect(studioApi).not.toContain('localStorage');
    expect(studioApi).not.toContain('sessionStorage');
    expect(studioApi).toContain('data.movies');
    expect(studioApi).toContain('data.series');
    expect(studioApi).toContain('/api/studio/resolve-live');
    expect(studioRoutes).toContain("app.post('/api/studio/resolve-live'");
  });
});
