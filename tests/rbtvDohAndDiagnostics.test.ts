import { describe, expect, it } from 'vitest';
import {
  RBTV_DOH_ENDPOINTS,
  buildDnsQueryPacket,
  encodeDnsPacketBase64Url,
  normalizeDohProviderId,
  parseDnsWireResponse,
  probeRbtvUrl,
  resolveDomainViaDoh,
} from '../server/services/rbtvService.ts';
import { resolvePostgresConfig } from '../server/db/postgresClient.ts';
import { extractTechnicalSourceInfo } from '../src/components/player/trackLabelUtils.ts';

describe('RBTV+ DoH wire protocol, allowlist & diagnostics', () => {
  it('registers all 13 DoH resolvers from RBTV+ inventory and resolves provider aliases', () => {
    expect(RBTV_DOH_ENDPOINTS.length).toBe(13);
    expect(normalizeDohProviderId('auto')).toBe('auto');
    expect(normalizeDohProviderId('1.1.1.1')).toBe('cloudflare-ip');
    expect(normalizeDohProviderId('9.9.9.9')).toBe('quad9-ip');
    expect(normalizeDohProviderId('dns.quad9.net')).toBe('quad9');
    expect(normalizeDohProviderId('94.140.14.14')).toBe('adguard-ip');
    expect(normalizeDohProviderId('223.5.5.5')).toBe('alidns-ip');
    expect(normalizeDohProviderId('119.29.29.29')).toBe('dnspod-ip');
    expect(normalizeDohProviderId('doh.opendns.com')).toBe('opendns');
  });

  it('builds a valid RFC 8484 DNS query packet and base64url payload', () => {
    const packet = buildDnsQueryPacket('www.rbtv77.com', 1);
    expect(packet.length).toBeGreaterThan(20);
    // Header QDCOUNT = 1
    expect(packet.readUInt16BE(4)).toBe(1);
    // Ends with QTYPE=1 (A), QCLASS=1 (IN)
    expect(packet.readUInt16BE(packet.length - 4)).toBe(1);
    expect(packet.readUInt16BE(packet.length - 2)).toBe(1);

    const encoded = encodeDnsPacketBase64Url(packet);
    expect(encoded).not.toMatch(/[+/=]/);
  });

  it('parses an RFC 8484 DNS wire response containing an IPv4 A record', () => {
    const query = buildDnsQueryPacket('www.rbtv77.com', 1);
    // Flip QR=1, RA=1, ANCOUNT=1
    const responseHeader = Buffer.from(query);
    responseHeader.writeUInt16BE(0x8180, 2);
    responseHeader.writeUInt16BE(1, 6);
    // Answer: compression pointer 0xc00c, TYPE=1 (A), CLASS=1 (IN), TTL=300, RDLENGTH=4, IP=104.21.10.20
    const answerRecord = Buffer.from([
      0xc0, 0x0c,
      0x00, 0x01,
      0x00, 0x01,
      0x00, 0x00, 0x01, 0x2c,
      0x00, 0x04,
      104, 21, 10, 20,
    ]);
    const parsed = parseDnsWireResponse(
      Buffer.concat([responseHeader, answerRecord]),
      'www.rbtv77.com'
    );
    expect(parsed.rcode).toBe(0);
    expect(parsed.answers).toEqual([
      { name: 'www.rbtv77.com', type: 1, ttl: 300, data: '104.21.10.20' },
    ]);
  });

  it('rejects non-inventory domains and private SSRF targets in probeRbtvUrl and resolveDomainViaDoh', async () => {
    const blockedHost = await probeRbtvUrl({ url: 'https://example.com/secret' });
    expect(blockedHost.ok).toBe(false);
    expect(blockedHost.status).toBe(403);

    const blockedLoopback = await probeRbtvUrl({ url: 'http://127.0.0.1:5432/' });
    expect(blockedLoopback.ok).toBe(false);
    expect(blockedLoopback.status).toBe(403);

    const blockedDoh = await resolveDomainViaDoh('example.com', 'auto');
    expect(blockedDoh.ok).toBe(false);
    expect(blockedDoh.status).toBe(403);
  });
});

describe('PostgreSQL pool clamp & player technical source metadata', () => {
  it('honors PG_POOL_MAX=20 without clamping down to 16', () => {
    const cfg = resolvePostgresConfig({
      DATABASE_URL: 'postgres://admin:secret@localhost:5432/riffan',
      PG_POOL_MAX: '20',
    });
    expect(cfg.configured).toBe(true);
    expect(cfg.poolMax).toBe(20);
  });

  it('resolves non-empty host labels for internal provider stream routes and proxy URLs', () => {
    const providerInfo = extractTechnicalSourceInfo({
      label: 'VOD 4K · Castellano',
      sourceUrl: '/api/providers/series-stream/prov-alpha/9912.mkv',
      resolverType: 'direct_mp4',
    });
    expect(providerInfo.host).not.toBe('—');
    expect(providerInfo.host).toContain('prov-alpha');
    expect(providerInfo.provider).toBe('VOD 4K');

    const proxyInfo = extractTechnicalSourceInfo({
      label: 'GnulaHD · HLS',
      resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example-stream.net%2Flive%2Fmaster.m3u8',
      resolverType: 'direct_hls',
    });
    expect(proxyInfo.host).toBe('cdn.example-stream.net');
    expect(proxyInfo.provider).toBe('GnulaHD');
  });
});
