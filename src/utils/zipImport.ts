import JSZip from 'jszip';

export interface ExtractedZipTextFile {
  name: string;
  baseName: string;
  text: string;
}

const SUPPORTED_EXT_RE = /\.(csv|json|m3u|m3u8|txt)$/i;

export async function extractTextFilesFromZip(file: File | Blob): Promise<ExtractedZipTextFile[]> {
  try {
    const zip = await JSZip.loadAsync(file);
    const results: ExtractedZipTextFile[] = [];
    const entryNames = Object.keys(zip.files);

    for (const entryName of entryNames) {
      const entry = zip.files[entryName];
      if (!entry || entry.dir) continue;
      if (entryName.startsWith('__MACOSX/') || entryName.split('/').pop()?.startsWith('.')) {
        continue;
      }
      if (!SUPPORTED_EXT_RE.test(entryName)) continue;
      const text = await entry.async('string');
      if (!text.trim()) continue;
      const fileName = entryName.split('/').pop() || entryName;
      const baseName = fileName.replace(SUPPORTED_EXT_RE, '');
      results.push({ name: entryName, baseName, text });
    }

    return results;
  } catch {
    return [];
  }
}
