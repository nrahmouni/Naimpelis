import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

const deps = path.resolve('game-build/dragon-deps');
const pinnedPackages = ['three', 'postprocessing', 'simplex-noise', 'three-mesh-bvh'];

const hasAllPinnedDeps = pinnedPackages.every((pkg) =>
  fsSync.existsSync(path.join(deps, 'node_modules', pkg, 'package.json'))
);

if (!hasAllPinnedDeps) {
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const hasLockfile = fsSync.existsSync(path.join(deps, 'package-lock.json'));
  const installSubcommand = hasLockfile ? 'ci' : 'install';
  execFileSync(
    npmBin,
    [
      installSubcommand,
      '--prefix',
      deps,
      '--omit=dev',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--legacy-peer-deps',
    ],
    { stdio: 'inherit' }
  );
}

await build({
  entryPoints: ['public/games/dragon/src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  outfile: 'public/games/dragon/game.js',
  legalComments: 'eof',
  plugins: [
    {
      name: 'dragon-pinned-deps',
      setup(b) {
        b.onResolve(
          { filter: /^(three(?:\/.*)?|postprocessing|simplex-noise|three-mesh-bvh(?:\/.*)?)$/ },
          async (args) => {
            if (args.pluginData?.pinned) return;
            return b.resolve(args.path, {
              kind: args.kind,
              resolveDir: deps,
              pluginData: { pinned: true },
            });
          }
        );
      },
    },
  ],
});

const noticeDir = path.resolve('public/games/dragon/vendor-notices');
await fs.mkdir(noticeDir, { recursive: true });
for (const name of pinnedPackages) {
  const dir = path.join(deps, 'node_modules', name);
  for (const file of await fs.readdir(dir)) {
    if (/^licen[cs]e(?:\.|$)/i.test(file)) {
      await fs.copyFile(path.join(dir, file), path.join(noticeDir, `${name}-${file}`));
    }
  }
}
