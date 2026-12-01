import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const tvDir = path.resolve(process.cwd(), 'public/tv');
const files = fs
  .readdirSync(tvDir)
  .filter((name) => name.endsWith('.js'))
  .sort();

let failedCount = 0;

for (const fileName of files) {
  const fullPath = path.join(tvDir, fileName);
  const source = fs.readFileSync(fullPath, 'utf8');
  try {
    esbuild.transformSync(source, {
      loader: 'js',
      target: 'es5',
      sourcefile: fileName,
    });
  } catch (err) {
    failedCount += 1;
    console.error(`[verify-tv-es5] FAILED on ${fileName}:`, err instanceof Error ? err.message : err);
  }
}

if (failedCount > 0) {
  console.error(`[verify-tv-es5] ${failedCount} Smart TV file(s) failed ES5 validation.`);
  process.exit(1);
}

console.log(`[verify-tv-es5] Verified ${files.length} public/tv/*.js files are ES5-safe.`);
