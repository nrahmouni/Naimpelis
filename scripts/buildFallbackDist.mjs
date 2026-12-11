import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');
const indexHtmlSrc = path.join(rootDir, 'index.html');

try {
  fs.mkdirSync(distDir, { recursive: true });

  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, distDir, { recursive: true });
  }

  let html = '';
  if (fs.existsSync(indexHtmlSrc)) {
    html = fs.readFileSync(indexHtmlSrc, 'utf8');
    // Strip raw module dev script tag so browser doesn't attempt to load unbundled /src/main.tsx in production
    html = html.replace(/<script\s+type="module"\s+src="\/src\/main\.tsx"><\/script>/gi, '');
  } else {
    html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RiffanTV</title>
</head>
<body style="background:#05060A;color:#F4F5F8;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
  <h2>RiffanTV Engine Online</h2>
</body>
</html>`;
  }

  fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
  console.log('✅ Fallback production dist/ directory prepared successfully.');
} catch (err) {
  console.error('Error preparing fallback dist:', err);
  process.exit(1);
}
