import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const tempSyncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riffan-drive-sync-test-'));
process.env.DRIVE_SYNC_STORAGE_DIR = tempSyncDir;

describe('Server Google Drive Persistent Sync & Outbox', () => {
  afterAll(() => {
    fs.rmSync(tempSyncDir, { recursive: true, force: true });
  });

  it('queues disk videos, deduplicates by riffanRefId, and never exposes OAuth tokens in status', async () => {
    const syncSvc = await import('../server/services/serverGoogleDriveSync.ts');

    const sampleMp4 = path.join(tempSyncDir, 'sample_goal.mp4');
    fs.writeFileSync(sampleMp4, Buffer.alloc(4096, 0x41));

    const first = await syncSvc.enqueueServerDriveUpload({
      riffanRefId: 'goal_test_1',
      filePath: sampleMp4,
      fileName: 'riffantv_FCB_RMA_1-0.mp4',
      title: 'Gol · FCB vs RMA (1-0)',
      folderKind: 'goals',
    });
    expect(first.queued).toBe(true);

    // Duplicate refId must be ignored
    const dup = await syncSvc.enqueueServerDriveUpload({
      riffanRefId: 'goal_test_1',
      filePath: sampleMp4,
      fileName: 'riffantv_FCB_RMA_1-0.mp4',
      title: 'Gol · FCB vs RMA (1-0)',
      folderKind: 'goals',
    });
    expect(dup.queued).toBe(false);
    expect(dup.reason).toBe('already_queued');

    // Non-existent disk file must not queue
    const missing = await syncSvc.enqueueServerDriveUpload({
      riffanRefId: 'goal_missing',
      filePath: path.join(tempSyncDir, 'does_not_exist.mp4'),
      fileName: 'missing.mp4',
      title: 'Missing',
      folderKind: 'goals',
    });
    expect(missing.queued).toBe(false);
    expect(missing.reason).toBe('missing_source_file');

    const secretAccessToken = 'ya29.test_secret_oauth_token_should_never_leak_123456';
    const syncedStatus = await syncSvc.setLiveOwnerDriveSession({
      accessToken: secretAccessToken,
      email: 'naimrahmouni1998@gmail.com',
      expiresInSec: 1800,
    });
    expect(syncedStatus.mode).toBe('live_session');
    expect(syncedStatus.liveSessionActive).toBe(true);
    expect(syncedStatus.pendingOutboxCount).toBe(1);
    expect(JSON.stringify(syncedStatus)).not.toContain(secretAccessToken);

    const clearedStatus = await syncSvc.clearLiveOwnerDriveSession();
    expect(clearedStatus.liveSessionActive).toBe(false);
    expect(clearedStatus.mode).toBe('queued_offline');
    expect(JSON.stringify(clearedStatus)).not.toContain(secretAccessToken);
  });

  it('protects all /api/drive/server-sync endpoints behind owner auth and keeps browser tokens out of storage', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const driveRoutes = fs.readFileSync(
      path.join(repoRoot, 'server/routes/driveStreamRoutes.ts'),
      'utf8'
    );
    const clientDrive = fs.readFileSync(
      path.join(repoRoot, 'src/services/googleDriveService.ts'),
      'utf8'
    );

    expect(driveRoutes).toContain("'/api/drive/server-sync/status', ticketRateLimit, requireCreatorStudioOwner");
    expect(driveRoutes).toContain("'/api/drive/server-sync/session'");
    expect(driveRoutes).toContain('requireCreatorStudioOwner');
    expect(driveRoutes).toContain("'/api/drive/server-sync/flush', ticketRateLimit, requireCreatorStudioOwner");

    // Must preserve exact single Drive scope and never persist OAuth access tokens in browser storage
    expect(clientDrive).toContain("DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file']");
    expect(clientDrive).not.toMatch(/sessionStorage\.(setItem|getItem)/);
    expect(clientDrive).toContain('DRIVE_LINKED_EMAIL_HINT_KEY');
    expect(clientDrive).not.toMatch(/localStorage\.setItem\([^)]*accessToken/i);
  });
});
