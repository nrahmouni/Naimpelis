import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildSignedRbtvStreamUrl,
  computeMatchTiming,
  decodeRbtvCtuParam,
  decodeRbtvCtuSegmentUrl,
  decodeRbtvStreamUrl,
  decodeRot47,
  parseBodySignatures,
  parseLiveMatchesResponse,
  parseMatchCounts,
  parseMatchDetailStreams,
  parseStreamDetailPayload,
  sanitizeExternalHttpUrl,
  signRbtvSessionToken,
  unwrapProtoEnvelope,
} from './rbtvProtoDecoder';

function encodeVarint(value: number): Buffer {
  let v = BigInt(value);
  const bytes: number[] = [];
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v));
  return Buffer.from(bytes);
}

function fieldVarint(field: number, value: number): Buffer {
  return Buffer.concat([encodeVarint((field << 3) | 0), encodeVarint(value)]);
}

function fieldBytes(field: number, data: Buffer | string): Buffer {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return Buffer.concat([encodeVarint((field << 3) | 2), encodeVarint(buf.length), buf]);
}

test('ROT47 decodes obfuscated stream URLs and trims 8-char nonce prefix', () => {
  const plain = 'ABCD1234https://fhlsport956.cdq805neth.xyz/cfall/s2001/index.m3u8';
  const obfuscated = decodeRot47(plain);
  assert.equal(decodeRbtvStreamUrl(obfuscated), 'https://fhlsport956.cdq805neth.xyz/cfall/s2001/index.m3u8');
});

test('AES-256-CBC rb-session signing emits urlsafe "b" token for UUIDv7 sessions and "a" otherwise', () => {
  const v7Session = '8712db9d-8e2f-71d1-abed-b92bb67f1949-34.96.39.198-1797675352eude396982';
  const tokenB = signRbtvSessionToken(v7Session);
  assert.ok(tokenB.endsWith('b'));
  assert.ok(!tokenB.includes('+'));
  assert.ok(!tokenB.includes('/'));

  const v4Session = '8712db9d-8e2f-41d1-abed-b92bb67f1949';
  const tokenA = signRbtvSessionToken(v4Session);
  assert.ok(tokenA.endsWith('a'));

  const signed = buildSignedRbtvStreamUrl(
    'https://fhlsport956.cdq805neth.xyz/cfall/s2001/index.m3u8?v=1',
    v7Session
  );
  assert.equal(
    signed,
    `https://fhlsport956.cdq805neth.xyz/token-${tokenB}/cfall/s2001/index.m3u8?v=1`
  );
});

test('sanitizeExternalHttpUrl rejects javascript:, data:, and private IP hosts', () => {
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalHttpUrl('http://127.0.0.1/test'), '');
  assert.equal(sanitizeExternalHttpUrl('http://169.254.169.254/latest'), '');
  assert.equal(sanitizeExternalHttpUrl('https://10.0.0.1/stream.m3u8'), '');
  assert.equal(
    sanitizeExternalHttpUrl('https://logos1.tcpwe138stya.ru/team.png'),
    'https://logos1.tcpwe138stya.ru/team.png'
  );
});

test('parses envelope, body signatures, and match counts', () => {
  const sigEntry = fieldBytes(1, Buffer.concat([fieldVarint(1, 100), fieldBytes(2, 'g12345abc')]));
  const env = Buffer.concat([fieldVarint(2, 0), fieldBytes(3, 'Success'), fieldBytes(10, sigEntry)]);
  const unwrapped = unwrapProtoEnvelope(env);
  assert.equal(unwrapped.code, 0);
  assert.equal(unwrapped.message, 'Success');
  assert.ok(unwrapped.payload);
  const sigs = parseBodySignatures(unwrapped.payload);
  assert.equal(sigs[100], 'g12345abc');

  const countPayload = Buffer.concat([
    fieldBytes(1, fieldVarint(2, 50)),
    fieldBytes(1, Buffer.concat([fieldVarint(1, 1), fieldVarint(2, 310)])),
  ]);
  const counts = parseMatchCounts(countPayload);
  assert.equal(counts[0], 50);
  assert.equal(counts[1], 310);
});

test('parses live football match with score, minute, teams, competition, and stream availability', () => {
  const now = 1_800_000_000_000;
  const h2Start = now - 5 * 60_000; // 50th minute
  const compMsg = Buffer.concat([
    fieldVarint(1, 4922),
    fieldBytes(3, Buffer.concat([fieldVarint(1, 4), fieldBytes(2, 'Super Liga')])),
    fieldBytes(4, 'https://logos1.tcpwe138stya.ru/comp.png'),
    fieldBytes(
      80,
      Buffer.concat([
        fieldBytes(3, Buffer.concat([fieldVarint(1, 4), fieldBytes(2, 'Malasia')])),
        fieldBytes(4, 'https://logos1.tcpwe138stya.ru/mas.png'),
      ])
    ),
  ]);
  const teamHome = fieldBytes(
    30,
    Buffer.concat([
      fieldVarint(1, 1),
      fieldBytes(
        10,
        Buffer.concat([
          fieldVarint(1, 10),
          fieldBytes(3, Buffer.concat([fieldVarint(1, 4), fieldBytes(2, 'Penang')])),
          fieldBytes(4, 'https://logos1.tcpwe138stya.ru/penang.png'),
        ])
      ),
    ])
  );
  const teamAway = fieldBytes(
    30,
    Buffer.concat([
      fieldVarint(1, 1),
      fieldBytes(
        10,
        Buffer.concat([
          fieldVarint(1, 11),
          fieldBytes(3, Buffer.concat([fieldVarint(1, 4), fieldBytes(2, 'Negeri Sembilan')])),
          fieldBytes(4, 'https://logos1.tcpwe138stya.ru/negeri.png'),
        ])
      ),
    ])
  );
  const scoreMsg = fieldBytes(
    100,
    Buffer.concat([
      fieldBytes(1, fieldVarint(16, 5)), // home 0 goals (omitted f10)
      fieldBytes(2, fieldVarint(10, 2)), // away 2 goals
    ])
  );
  const timingMsg = fieldBytes(150, fieldVarint(4, h2Start));

  const matchMsg = Buffer.concat([
    fieldVarint(1, 4455120),
    fieldVarint(2, 1),
    fieldVarint(3, now - 60 * 60_000),
    fieldVarint(4, 103),
    fieldBytes(10, compMsg),
    fieldBytes(30, fieldBytes(2, 'Penang vs Negeri Sembilan')),
    teamHome,
    teamAway,
    fieldBytes(85, '/football/malaysian-super-league-4455120/penang-vs-negeri.html'),
    scoreMsg,
    timingMsg,
  ]);
  const streamSummary = fieldBytes(2, Buffer.concat([fieldVarint(2, 1), fieldVarint(50, 4455120)]));

  const payload = Buffer.concat([fieldBytes(1, matchMsg), streamSummary]);
  const parsed = parseLiveMatchesResponse(payload, now);

  assert.equal(parsed.matches.length, 1);
  const m = parsed.matches[0];
  assert.equal(m.matchId, 4455120);
  assert.equal(m.phase, 'live');
  assert.equal(m.minuteText, "51'");
  assert.equal(m.countryName, 'Malasia');
  assert.equal(m.competitionName, 'Super Liga');
  assert.equal(m.homeTeam?.name, 'Penang');
  assert.equal(m.awayTeam?.name, 'Negeri Sembilan');
  assert.equal(m.homeScore, 0);
  assert.equal(m.awayScore, 2);
  assert.equal(m.hasStream, true);
  assert.equal(m.streamCount, 1);
});

test('parses match detail streams and stream detail signed URLs', () => {
  const streamMeta = fieldBytes(
    2,
    Buffer.concat([
      fieldVarint(1, 1040953),
      fieldVarint(2, 1),
      fieldBytes(3, 'TyR'),
      fieldVarint(5, 1),
      fieldVarint(9, 2001),
      fieldVarint(50, 4455120),
    ])
  );
  const channels = parseMatchDetailStreams(streamMeta);
  assert.equal(channels.length, 1);
  assert.equal(channels[0].streamId, 1040953);
  assert.equal(channels[0].siteType, 2001);
  assert.equal(channels[0].label, 'TyR');

  const encPrimary = decodeRot47('12345678https://fhlsport956.cdq805neth.xyz/cfall/s2001/index.m3u8');
  const encBackup = decodeRot47('87654321https://fhlsport726.tm3troops31patrol.ru');
  const detailPayload = fieldBytes(
    2,
    Buffer.concat([
      fieldVarint(1, 1040953),
      fieldBytes(3, 'TyR'),
      fieldBytes(4, encPrimary),
      fieldBytes(12, encBackup),
    ])
  );
  const session = '8712db9d-8e2f-71d1-abed-b92bb67f1949-34.96.39.198-1797675352eude396982';
  const decoded = parseStreamDetailPayload(detailPayload, session);
  assert.ok(decoded);
  assert.equal(decoded.primaryRawUrl, 'https://fhlsport956.cdq805neth.xyz/cfall/s2001/index.m3u8');
  assert.ok(decoded.signedPrimaryUrl.includes('/token-'));
  assert.equal(decoded.signedBackupUrls.length, 1);
  assert.ok(decoded.signedBackupUrls[0].startsWith('https://fhlsport726.tm3troops31patrol.ru/token-'));
});

test('computeMatchTiming handles HT and finished statuses', () => {
  assert.equal(computeMatchTiming(102, 1, undefined).minuteText, 'DESC');
  assert.equal(computeMatchTiming(10000, 1, undefined).minuteText, 'FIN');
  assert.equal(computeMatchTiming(0, 1, undefined).minuteText, '');
});

function encodeCtuParamForTest(plain: string, salt = 'AbCd1234'): string {
  const b64 = Buffer.from(plain, 'utf8').toString('base64');
  const rot13 = b64.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
  return `${salt}${rot13}`;
}

test('decodeRbtvCtuParam and decodeRbtvCtuSegmentUrl unwrap CDN smart-link segments', () => {
  const ctump = encodeCtuParamForTest('WW:cf@eve.c6v3rich82xy8wdiscussion.xyz');
  const ctuph = encodeCtuParamForTest('/cfall/s2001/v3b/live/1797684472131.tif?_ver=1797684477&_s1=abc');

  assert.equal(decodeRbtvCtuParam(ctump), 'WW:cf@eve.c6v3rich82xy8wdiscussion.xyz');
  assert.equal(
    decodeRbtvCtuSegmentUrl(
      `https://fhlsport956.cdq805neth.xyz/token-xyz/1797684472131.json?_ctump=${encodeURIComponent(ctump)}&_ctuph=${encodeURIComponent(ctuph)}`
    ),
    'https://eve.c6v3rich82xy8wdiscussion.xyz/cfall/s2001/v3b/live/1797684472131.tif?_ver=1797684477&_s1=abc'
  );

  // Supports plain host without region@ prefix
  const plainHostMp = encodeCtuParamForTest('cdn2.4kjwn7originaltyd4e7consist.xyz');
  const relPathPh = encodeCtuParamForTest('live/seg-001.ogg');
  assert.equal(
    decodeRbtvCtuSegmentUrl(
      `https://fhlsport956.cdq805neth.xyz/seg.json?_ctump=${encodeURIComponent(plainHostMp)}&_ctuph=${encodeURIComponent(relPathPh)}`
    ),
    'https://cdn2.4kjwn7originaltyd4e7consist.xyz/live/seg-001.ogg'
  );

  // Rejects private IP targets (SSRF guard) and ignores standard non-CTU segments
  const ssrfMp = encodeCtuParamForTest('WW:cf@127.0.0.1');
  assert.equal(
    decodeRbtvCtuSegmentUrl(
      `https://fhlsport956.cdq805neth.xyz/seg.json?_ctump=${encodeURIComponent(ssrfMp)}&_ctuph=${encodeURIComponent(ctuph)}`
    ),
    null
  );
  assert.equal(
    decodeRbtvCtuSegmentUrl('https://fhlsport956.cdq805neth.xyz/live/segment001.ts'),
    null
  );
});
