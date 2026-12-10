import { build } from 'esbuild';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const publicDir = path.join(root, 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

export async function buildSite() {
  const assets = {};
  async function collect(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || (dir === publicDir && entry.name === 'server')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { await collect(full); continue; }
      if (!entry.isFile()) throw new Error(`Unsupported asset: ${full}`);
      const route = '/' + path.relative(publicDir, full).split(path.sep).join('/');
      assets[route] = { type: types[path.extname(full)] || 'application/octet-stream', data: (await readFile(full)).toString('base64') };
    }
  }
  await collect(publicDir);
  if (!assets['/index.html'] || !assets['/solver-worker.js']) throw new Error('Required game assets are missing.');
  assets['/'] = assets['/index.html'];
  const manifest = JSON.parse(await readFile(path.join(root, '.openai/hosting.json'), 'utf8'));
  if (!manifest.project_id || manifest.static) throw new Error('The solver API needs a Worker hosting manifest.');
  await mkdir(path.join(publicDir, 'server'), { recursive: true });
  await mkdir(path.join(publicDir, '.openai'), { recursive: true });
  await build({
    absWorkingDir: root,
    entryPoints: ['worker/index.js'],
    outfile: 'dist/server/index.js',
    bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
    plugins: [{ name: 'game-assets', setup(bundler) {
      bundler.onResolve({ filter: /^virtual:krypto-assets$/ }, () => ({ path: 'game-assets', namespace: 'embedded' }));
      bundler.onLoad({ filter: /.*/, namespace: 'embedded' }, () => ({ contents: `export default ${JSON.stringify(assets)};`, loader: 'js' }));
    } }],
  });
  await writeFile(path.join(publicDir, '.openai/hosting.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { routes: Object.keys(assets).length, entrypoint: 'dist/server/index.js' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await buildSite()));
