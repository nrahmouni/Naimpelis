import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { describe, expect, it, vi } from 'vitest';
import { buildSignedApkBuffer } from '../server/services/apkBuilderService';
import { triggerApkDownload } from '../src/utils/apkDownload';

function parseZipEntries(buf: Buffer) {
  let eocdOff = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65560); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  expect(eocdOff).toBeGreaterThan(0);

  const cdCount = buf.readUInt16LE(eocdOff + 10);
  const cdOffset = buf.readUInt32LE(eocdOff + 16);
  const entries = new Map<
    string,
    {
      compression: number;
      compressedSize: number;
      uncompressedSize: number;
      crc32: number;
      localHeaderOffset: number;
      dataOffset: number;
      data: Buffer;
    }
  >();

  let pos = cdOffset;
  for (let idx = 0; idx < cdCount; idx++) {
    expect(buf.readUInt32LE(pos)).toBe(0x02014b50);
    const compression = buf.readUInt16LE(pos + 10);
    const crc32 = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    expect(buf.readUInt32LE(localHeaderOffset)).toBe(0x04034b50);
    const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataOffset = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = buf.subarray(dataOffset, dataOffset + compressedSize);
    const data = compression === 0 ? rawSlice : zlib.inflateRawSync(rawSlice);
    expect(data.length).toBe(uncompressedSize);

    entries.set(name, {
      compression,
      compressedSize,
      uncompressedSize,
      crc32,
      localHeaderOffset,
      dataOffset,
      data,
    });

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return { entries, cdOffset, eocdOff };
}

describe('Signed Android APK Builder Service', () => {
  it('builds a valid signed mobile APK with APKv2 block, 4-byte aligned resources.arsc, and valid DEX', () => {
    const mobileApk = buildSignedApkBuffer('mobile', 'https://naimcine.example.app');
    expect(mobileApk.length).toBeGreaterThan(10_000);

    const { entries, cdOffset } = parseZipEntries(mobileApk);
    expect(entries.has('AndroidManifest.xml')).toBe(true);
    expect(entries.has('classes.dex')).toBe(true);
    expect(entries.has('resources.arsc')).toBe(true);
    expect(entries.has('res/mipmap-xxxhdpi-v4/ic_launcher.png')).toBe(true);
    expect(entries.has('META-INF/MANIFEST.MF')).toBe(true);
    expect(entries.has('META-INF/CERT.SF')).toBe(true);
    expect(entries.has('META-INF/CERT.RSA')).toBe(true);

    // resources.arsc must be STORED and 4-byte aligned for Android R+
    const arsc = entries.get('resources.arsc')!;
    expect(arsc.compression).toBe(0);
    expect(arsc.dataOffset % 4).toBe(0);

    // APK Signature Scheme v2 magic right before Central Directory
    const magic = mobileApk.subarray(cdOffset - 16, cdOffset).toString('ascii');
    expect(magic).toBe('APK Sig Block 42');

    // DEX header checksums + launch URL inside string table
    const dex = entries.get('classes.dex')!.data;
    expect(dex.subarray(0, 8).toString('ascii')).toBe('dex\n035\0');
    const sha1 = crypto.createHash('sha1').update(dex.subarray(32)).digest();
    expect(dex.subarray(12, 32).equals(sha1)).toBe(true);
    const dexText = dex.toString('utf8');
    expect(dexText).toContain('https://naimcine.example.app/?platform=android&web=1');
    expect(dexText).toContain('NaimWebChromeClient');
    expect(dexText).toContain('onPermissionRequest');
    expect(dexText).toContain('onJsPrompt');
    expect(dexText).toContain('__riffan_pip__');
    expect(dexText).toContain('__riffan_pip_armed__');
    expect(dexText).toContain('pipArmed');
    expect(dexText).toContain('onUserLeaveHint');
    expect(dexText).toContain('onPause');
    expect(dexText).toContain('onResume');
    expect(dexText).toContain('__riffan_exit__');
    expect(dexText).toContain('__riffanAndroidBackPress');
    expect(dexText).toContain('enterPictureInPictureMode');
    expect(dexText).toContain('requestPermissions');
    expect(dexText).toContain('android.permission.RECORD_AUDIO');
    expect(dexText).toContain('NaimWebViewClient');
    expect(dexText).toContain('onRenderProcessGone');

    // Verify map_list code_item section has methods with tries_size > 0
    const mapOff = dex.readUInt32LE(52);
    const mapCount = dex.readUInt32LE(mapOff);
    let codeItemCount = 0;
    let codeItemOff = 0;
    for (let i = 0; i < mapCount; i++) {
      const itemType = dex.readUInt16LE(mapOff + 4 + i * 12);
      if (itemType === 0x2001) {
        codeItemCount = dex.readUInt32LE(mapOff + 4 + i * 12 + 4);
        codeItemOff = dex.readUInt32LE(mapOff + 4 + i * 12 + 8);
        break;
      }
    }
    expect(codeItemCount).toBe(11);
    expect(codeItemOff).toBeGreaterThan(0);

    let cursor = codeItemOff;
    let methodsWithTries = 0;
    for (let i = 0; i < codeItemCount; i++) {
      const triesSize = dex.readUInt16LE(cursor + 6);
      const insnsSize = dex.readUInt32LE(cursor + 12);
      if (triesSize > 0) methodsWithTries += 1;
      const padInsns = triesSize > 0 && insnsSize % 2 === 1 ? 2 : 0;
      cursor += 16 + insnsSize * 2 + padInsns;
      if (triesSize > 0) {
        cursor += triesSize * 8;
        // read uleb128 handler_list size (1), sleb128 catch count (0 -> 1 byte), uleb128 catch_all_addr
        cursor += 2;
        while ((dex[cursor] & 0x80) !== 0) cursor += 1;
        cursor += 1;
      }
      if (cursor % 4 !== 0) cursor += 4 - (cursor % 4);
    }
    expect(methodsWithTries).toBeGreaterThanOrEqual(5);

    const manifestTxt = entries.get('AndroidManifest.xml')!.data.toString('utf16le');
    expect(manifestTxt).toContain('android.permission.RECORD_AUDIO');
    expect(manifestTxt).toContain('android.permission.MODIFY_AUDIO_SETTINGS');
    expect(manifestTxt).toContain('launchMode');
  });

  it('builds a valid signed Google TV APK targeting /tv with Leanback launcher', () => {
    const tvApk = buildSignedApkBuffer('tv', 'https://naimcine.example.app');
    expect(tvApk.length).toBeGreaterThan(10_000);

    const { entries } = parseZipEntries(tvApk);
    const dex = entries.get('classes.dex')!.data;
    expect(dex.toString('utf8')).toContain('https://naimcine.example.app/tv');

    const manifestTxt = entries.get('AndroidManifest.xml')!.data.toString('utf16le');
    expect(manifestTxt).toContain('com.naimcine.tv');
    expect(manifestTxt).toContain('LEANBACK_LAUNCHER');
  });

  it('embeds riffan.ai.studio launch URL, RiffanTV resources.arsc label, and exposes /RIFFAN-TV*.apk routes on server', () => {
    const apk = buildSignedApkBuffer('mobile', 'https://riffan.ai.studio');
    const { entries } = parseZipEntries(apk);
    expect(entries.get('classes.dex')!.data.toString('utf8')).toContain(
      'https://riffan.ai.studio/?platform=android&web=1'
    );
    expect(entries.get('resources.arsc')!.data.toString('utf16le')).toContain('RiffanTV');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain("'/RIFFAN-TV.apk'");
    expect(serverSrc).toContain("'/RIFFAN-TV-TV.apk'");
  });

  it('rejects text/html SPA fallback responses in triggerApkDownload', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    ) as unknown as typeof fetch;

    try {
      const res = await triggerApkDownload('/RIFFAN-TV.apk', 'RIFFAN-TV.apk');
      expect(res.ok).toBe(false);
      expect(res.error).toContain('HTML');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('points Design System poster URLs and QR to riffan.ai.studio and keeps friend notice banner above floating bubble', () => {
    const dsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DesignSystemShowcase.tsx'),
      'utf8'
    );
    const postersTabSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/design/DesignPostersTab.tsx'),
      'utf8'
    );
    expect(dsSrc).toContain('https://riffan.ai.studio/');
    expect(postersTabSrc).toContain('<QRCodeSVG value="https://riffan.ai.studio/"');

    const friendsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/friends/GlobalIncomingInviteBanner.tsx'),
      'utf8'
    );
    expect(friendsSrc).toContain('z-[240]');
    expect(friendsSrc).toContain('window.setTimeout');
    expect(friendsSrc).toContain('onDismissFriendNotice()');
  });
});
