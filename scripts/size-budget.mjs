#!/usr/bin/env node
/**
 * Size Budget Checker for RiffanTV + React & TS Architecture Lab (R1)
 * - Measures source directory, Vite dist output, and reachable production dependencies
 * - Warns / fails cleanly if deploy payload exceeds 200 MB (hard Google Cloud limit 250 MB)
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const WARN_MB = 200;
const HARD_LIMIT_MB = 250;

function dirSizeBytes(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  let total = 0;
  const stack = [targetPath];
  while (stack.length > 0) {
    const current = stack.pop();
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      let entries;
      try {
        entries = fs.readdirSync(current);
      } catch {
        continue;
      }
      for (const e of entries) {
        stack.push(path.join(current, e));
      }
    } else {
      total += stat.size;
    }
  }
  return total;
}

function collectProductionPackages(pkgRoot) {
  const pkgJsonPath = path.join(pkgRoot, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) return { visited: new Set(), bytes: 0 };
  const rootPkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const queue = Object.keys(rootPkg.dependencies || {});
  const visited = new Set();
  let totalBytes = 0;

  while (queue.length > 0) {
    const name = queue.pop();
    if (!name || visited.has(name)) continue;
    visited.add(name);
    const modDir = path.join(pkgRoot, 'node_modules', ...name.split('/'));
    if (!fs.existsSync(modDir)) continue;
    totalBytes += dirSizeBytes(modDir);

    const depPkgPath = path.join(modDir, 'package.json');
    if (fs.existsSync(depPkgPath)) {
      try {
        const depPkg = JSON.parse(fs.readFileSync(depPkgPath, 'utf8'));
        for (const sub of Object.keys(depPkg.dependencies || {})) {
          if (!visited.has(sub)) queue.push(sub);
        }
      } catch {
        // ignore invalid dep package.json
      }
    }
  }
  return { visited, bytes: totalBytes };
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

const srcBytes = dirSizeBytes(path.join(ROOT, 'src'));
const serverBytes = dirSizeBytes(path.join(ROOT, 'server'));
const publicBytes = dirSizeBytes(path.join(ROOT, 'public'));
const distBytes = dirSizeBytes(path.join(ROOT, 'dist'));
const distServerBytes = dirSizeBytes(path.join(ROOT, 'dist-server'));
const prodDeps = collectProductionPackages(ROOT);

const deployTotalBytes = srcBytes + serverBytes + publicBytes + distBytes + distServerBytes + prodDeps.bytes;
const deployTotalMb = deployTotalBytes / (1024 * 1024);

console.log('=== RiffanTV + React Lab Size Budget Report ===');
console.log(`src/:                 ${mb(srcBytes)} MB`);
console.log(`server/:              ${mb(serverBytes)} MB`);
console.log(`public/:              ${mb(publicBytes)} MB`);
console.log(`dist/:                ${mb(distBytes)} MB`);
console.log(`dist-server/:         ${mb(distServerBytes)} MB`);
console.log(`prod node_modules/:   ${mb(prodDeps.bytes)} MB (${prodDeps.visited.size} packages)`);
console.log(`-----------------------------------------------`);
console.log(`Estimated Deploy Total: ${deployTotalMb.toFixed(2)} MB (Budget <= ${WARN_MB} MB, Hard Ceiling ${HARD_LIMIT_MB} MB)`);

const assetsDir = path.join(ROOT, 'dist', 'assets');
if (fs.existsSync(assetsDir)) {
  const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js') || f.endsWith('.css'));
  const reactLabFiles = files.filter((f) => /react-lab|labCompilerWorker|domainWorker|ts-compiler/i.test(f));
  const mainIndex = files.filter((f) => /^index-.*\.(js|css)$/i.test(f));
  console.log('\n--- Key Built Bundles ---');
  for (const f of [...mainIndex, ...reactLabFiles]) {
    const sz = fs.statSync(path.join(assetsDir, f)).size;
    console.log(`  ${f}: ${(sz / 1024).toFixed(1)} KB`);
  }
}

if (deployTotalMb > WARN_MB) {
  console.error(`\nFAIL: Estimated deploy size (${deployTotalMb.toFixed(2)} MB) exceeds ${WARN_MB} MB budget!`);
  process.exit(1);
}

console.log('\nPASS: Size budget is safely under 200 MB.');
