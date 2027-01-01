// Tests del lote "100 cosas top" — #82: verificación de integridad APK antes
// de servir binarios desde /api/apk/* (magic ZIP, EOCD y carga DEX).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  validateApkFileQuick,
  validateApkIntegrity,
} from '../server/routes/catalog/apkDownloadHelper.ts';

/** Construye un ZIP mínimo con estructura APK válida (STORE + DEX + EOCD). */
function buildMiniApkBuffer(payload: Buffer = Buffer.concat([
  Buffer.from('dex\n035\0', 'latin1'),
  Buffer.alloc(100),
])): Buffer {
  const name = Buffer.from('AndroidManifest.xml', 'utf8');
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0);
  lh.writeUInt16LE(20, 4);
  lh.writeUInt16LE(0, 6);
  lh.writeUInt16LE(0, 8);
  lh.writeUInt16LE(0, 10);
  lh.writeUInt16LE(0, 12);
  lh.writeUInt32LE(0, 14);
  lh.writeUInt32LE(payload.length, 18);
  lh.writeUInt32LE(payload.length, 22);
  lh.writeUInt16LE(name.length, 26);
  lh.writeUInt16LE(0, 28);
  const local = Buffer.concat([lh, name, payload]);

  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(0, 8);
  cd.writeUInt16LE(0, 10);
  cd.writeUInt32LE(0, 14);
  cd.writeUInt32LE(payload.length, 18);
  cd.writeUInt32LE(payload.length, 22);
  cd.writeUInt16LE(name.length, 28);
  cd.writeUInt16LE(0, 30);
  cd.writeUInt16LE(0, 32);
  cd.writeUInt16LE(0, 34);
  cd.writeUInt16LE(0, 36);
  cd.writeUInt32LE(0, 38);
  cd.writeUInt32LE(0, 42);
  const central = Buffer.concat([cd, name]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([local, central, eocd]);
}

describe('#82 integridad APK antes de servir', () => {
  it('accepts a structurally valid mini APK (ZIP magic + EOCD + DEX)', () => {
    expect(validateApkIntegrity(buildMiniApkBuffer())).toEqual({ ok: true });
  });

  it('rejects too-small, magic-less, EOCD-less and DEX-less buffers with precise reasons', () => {
    expect(validateApkIntegrity(Buffer.alloc(50)).reason).toBe('too_small');

    const noMagic = buildMiniApkBuffer();
    noMagic[0] = 0x00;
    expect(validateApkIntegrity(noMagic).reason).toBe('missing_zip_magic');

    const noEocd = buildMiniApkBuffer().subarray(0, buildMiniApkBuffer().length - 30);
    expect(validateApkIntegrity(Buffer.from(noEocd)).reason).toBe('missing_eocd');

    const noDex = buildMiniApkBuffer(Buffer.alloc(120, 0x41));
    expect(validateApkIntegrity(noDex).reason).toBe('missing_dex');
  });

  it('validateApkFileQuick reads only head+tail and detects truncation on disk', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apk-integ-'));
    try {
      const good = path.join(dir, 'good.apk');
      const buf = buildMiniApkBuffer();
      fs.writeFileSync(good, buf);
      expect(validateApkFileQuick(good)).toBe(true);

      const truncated = path.join(dir, 'truncated.apk');
      fs.writeFileSync(truncated, buf.subarray(0, buf.length - 30));
      expect(validateApkFileQuick(truncated)).toBe(false);

      expect(validateApkFileQuick(path.join(dir, 'missing.apk'))).toBe(false);
      expect(validateApkFileQuick('')).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});