const AR_GLOBAL_HEADER = '!<arch>\n';

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 3988292384 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(data: Uint8Array): number {
  let crc = 4294967295;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 255] ^ (crc >>> 8);
  }
  return (crc ^ 4294967295) >>> 0;
}

export function encodeUtf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  return Uint8Array.from(Buffer.from(text, 'utf8'));
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function writeAsciiFixed(target: Uint8Array, offset: number, value: string, width: number): void {
  const bytes = encodeUtf8(value);
  for (let i = 0; i < width && i < bytes.length; i++) {
    target[offset + i] = bytes[i];
  }
}

function writeOctalField(target: Uint8Array, offset: number, val: number, width: number): void {
  const oct = Math.max(0, Math.floor(val)).toString(8);
  const padded = oct.padStart(width - 1, '0').slice(-(width - 1));
  writeAsciiFixed(target, offset, `${padded}\0`, width);
}

async function gzipBytesDeterministic(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      void writer.write(copy);
      void writer.close();
      const compressed = await new Response(cs.readable).arrayBuffer();
      const out = new Uint8Array(compressed);
      if (out.length >= 10 && out[0] === 31 && out[1] === 139) {
        return out;
      }
    } catch {
      // Fallback to stored deflate gzip blocks below
    }
  }

  const blocks: Uint8Array[] = [];
  blocks.push(new Uint8Array([31, 139, 8, 0, 0, 0, 0, 0, 0, 3]));
  if (raw.length === 0) {
    blocks.push(new Uint8Array([1, 0, 0, 255, 255]));
  } else {
    let pos = 0;
    while (pos < raw.length) {
      const chunkLen = Math.min(65535, raw.length - pos);
      const isFinal = pos + chunkLen >= raw.length ? 1 : 0;
      const nlen = ~chunkLen & 65535;
      const hdr = new Uint8Array(5);
      hdr[0] = isFinal;
      hdr[1] = chunkLen & 255;
      hdr[2] = (chunkLen >>> 8) & 255;
      hdr[3] = nlen & 255;
      hdr[4] = (nlen >>> 8) & 255;
      blocks.push(hdr);
      blocks.push(raw.subarray(pos, pos + chunkLen));
      pos += chunkLen;
    }
  }
  const trailer = new Uint8Array(8);
  const crc = crc32Bytes(raw);
  const size = raw.length >>> 0;
  trailer[0] = crc & 255;
  trailer[1] = (crc >>> 8) & 255;
  trailer[2] = (crc >>> 16) & 255;
  trailer[3] = (crc >>> 24) & 255;
  trailer[4] = size & 255;
  trailer[5] = (size >>> 8) & 255;
  trailer[6] = (size >>> 16) & 255;
  trailer[7] = (size >>> 24) & 255;
  blocks.push(trailer);
  return concatUint8Arrays(blocks);
}

interface TarEntryInput {
  name: string;
  isDir: boolean;
  bytes?: Uint8Array;
  mode?: number;
}

function buildTarHeader(entry: TarEntryInput, mtimeSec: number): Uint8Array {
  const header = new Uint8Array(512);
  let namePart = entry.name;
  let prefixPart = '';
  if (encodeUtf8(entry.name).length > 99) {
    const slashIdx = entry.name.lastIndexOf('/');
    if (slashIdx > 0 && slashIdx <= 154) {
      prefixPart = entry.name.slice(0, slashIdx);
      namePart = entry.name.slice(slashIdx + 1);
    }
  }
  writeAsciiFixed(header, 0, namePart.slice(0, 99), 100);
  writeOctalField(header, 100, entry.mode ?? (entry.isDir ? 493 : 420), 8);
  writeOctalField(header, 108, 0, 8);
  writeOctalField(header, 116, 0, 8);
  writeOctalField(header, 124, entry.isDir ? 0 : (entry.bytes?.length ?? 0), 12);
  writeOctalField(header, 136, mtimeSec, 12);
  for (let i = 148; i < 156; i++) header[i] = 32;
  header[156] = entry.isDir ? 53 : 48;
  writeAsciiFixed(header, 257, 'ustar\0', 6);
  writeAsciiFixed(header, 263, '00', 2);
  if (prefixPart) {
    writeAsciiFixed(header, 345, prefixPart.slice(0, 154), 155);
  }
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  const sumStr = sum.toString(8).padStart(6, '0').slice(-6);
  writeAsciiFixed(header, 148, `${sumStr}\0 `, 8);
  return header;
}

function buildTarArchive(entries: TarEntryInput[], mtimeSec: number): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    blocks.push(buildTarHeader(entry, mtimeSec));
    if (!entry.isDir && entry.bytes && entry.bytes.length > 0) {
      blocks.push(entry.bytes);
      const rem = entry.bytes.length % 512;
      if (rem !== 0) {
        blocks.push(new Uint8Array(512 - rem));
      }
    }
  }
  blocks.push(new Uint8Array(1024));
  return concatUint8Arrays(blocks);
}

function buildArMember(name: string, bytes: Uint8Array, mtimeSec: number): Uint8Array {
  const hdr = new Uint8Array(60);
  hdr.fill(32);
  writeAsciiFixed(hdr, 0, name.slice(0, 16).padEnd(16, ' '), 16);
  writeAsciiFixed(hdr, 16, String(mtimeSec).padEnd(12, ' '), 12);
  writeAsciiFixed(hdr, 28, '0     ', 6);
  writeAsciiFixed(hdr, 34, '0     ', 6);
  writeAsciiFixed(hdr, 40, '100644  ', 8);
  writeAsciiFixed(hdr, 48, String(bytes.length).padEnd(10, ' '), 10);
  hdr[58] = 96;
  hdr[59] = 10;
  const needsPad = bytes.length % 2 === 1;
  return needsPad
    ? concatUint8Arrays([hdr, bytes, new Uint8Array([10])])
    : concatUint8Arrays([hdr, bytes]);
}

export interface IpkInputFile {
  relPath: string;
  bytes: Uint8Array;
}

export interface PackWebOsIpkOptions {
  appId: string;
  version: string;
  appName?: string;
  files: IpkInputFile[];
}

export async function packWebOsIpkBinary(options: PackWebOsIpkOptions): Promise<Uint8Array> {
  const mtimeSec = Math.floor(Date.now() / 1000);
  const cleanTitle = String(options.appName || 'RiffanTV').replace(/[\r\n]/g, ' ').trim();
  const baseAppPath = `./usr/palm/applications/${options.appId}`;
  const debianBinaryBytes = encodeUtf8('2.0\n');
  const controlText = [
    `Package: ${options.appId}`,
    `Version: ${options.version}`,
    'Section: misc',
    'Priority: optional',
    'Architecture: all',
    'Maintainer: RiffanTV <admin@riffantv.local>',
    `Description: ${cleanTitle} Smart TV app for LG webOS`,
    'webOS-Package-Format-Version: 2',
    'Source: riffantv',
    '',
  ].join('\n');

  const controlTar = buildTarArchive(
    [{ name: './control', isDir: false, bytes: encodeUtf8(controlText) }],
    mtimeSec
  );
  const controlTarGz = await gzipBytesDeterministic(controlTar);

  const dirSet = new Set<string>([
    './usr/',
    './usr/palm/',
    './usr/palm/applications/',
    `${baseAppPath}/`,
  ]);
  const tarEntries: TarEntryInput[] = [];
  for (const f of options.files) {
    const cleanRel = f.relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    const parts = cleanRel.split('/');
    let cur = baseAppPath;
    for (let i = 0; i < parts.length - 1; i++) {
      cur = `${cur}/${parts[i]}`;
      dirSet.add(`${cur}/`);
    }
  }
  for (const dirPath of Array.from(dirSet)) {
    tarEntries.push({ name: dirPath, isDir: true });
  }
  for (const f of options.files) {
    const cleanRel = f.relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    tarEntries.push({
      name: `${baseAppPath}/${cleanRel}`,
      isDir: false,
      bytes: f.bytes,
    });
  }

  const dataTar = buildTarArchive(tarEntries, mtimeSec);
  const dataTarGz = await gzipBytesDeterministic(dataTar);

  return concatUint8Arrays([
    encodeUtf8(AR_GLOBAL_HEADER),
    buildArMember('debian-binary', debianBinaryBytes, mtimeSec),
    buildArMember('control.tar.gz', controlTarGz, mtimeSec),
    buildArMember('data.tar.gz', dataTarGz, mtimeSec),
  ]);
}
