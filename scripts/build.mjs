import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const url = process.env.PUBLIC_SUPABASE_URL?.trim() ?? '';
const key = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
const demo = process.env.PUBLIC_DEMO === 'true';
if (!demo && (!url || !key)) {
  throw new Error('Set PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_PUBLISHABLE_KEY, or explicitly set PUBLIC_DEMO=true.');
}
if (!demo && (new URL(url).protocol !== 'https:' || key.startsWith('sb_secret_'))) {
  throw new Error('Use an HTTPS project URL and a browser-safe Supabase publishable key.');
}
if (!demo && !key.startsWith('sb_publishable_')) {
  let role;
  try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role; } catch {}
  if (role !== 'anon') throw new Error('Only a publishable key or legacy anon key may enter the browser bundle.');
}
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
for (const name of ['index.html', 'styles.css', 'manifest.webmanifest', 'assets']) {
  await cp(`web/${name}`, `dist/${name}`, { recursive: true });
}
const { metafile } = await build({
  metafile: true,
  entryPoints: ['web/app.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  splitting: true,
  target: ['es2022'],
  outdir: 'dist',
  chunkNames: 'assets/[name]-[hash]',
  define: { __PUBLIC_CONFIG__: JSON.stringify(demo ? { demo } : { url, key, demo }) },
});

// Fetch static dependencies with the entry script. Dynamic print and workforce imports remain deferred.
const startup = new Set();
function collectStartup(path) {
  for (const dependency of metafile.outputs[path].imports) {
    if (dependency.external || dependency.kind !== 'import-statement' || startup.has(dependency.path)) continue;
    startup.add(dependency.path);
    collectStartup(dependency.path);
  }
}
collectStartup('dist/app.js');
const links = [...startup].map(path => `<link rel="modulepreload" href="./${path.slice('dist/'.length)}">`);
if (!demo) {
  const origin = new URL(url).origin.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  links.unshift(`<link rel="preconnect" href="${origin}" crossorigin>`);
}
const html = await readFile('dist/index.html', 'utf8');
const worker = await readFile('web/sw.js', 'utf8');
const publicFiles = (await readdir('dist/assets')).map(name => `dist/assets/${name}`);
const hash = createHash('sha256').update(html).update(worker);
for (const path of ['dist/app.js', 'dist/styles.css', 'dist/manifest.webmanifest', ...publicFiles.sort()]) {
  hash.update(path).update(await readFile(path));
}
const version = hash.digest('hex').slice(0, 16);
const publicScripts = Object.keys(metafile.outputs)
  .filter(path => /^dist\/assets\/[\w-]+-[A-Z0-9]{8}\.js$/.test(path))
  .map(path => path.slice('dist'.length));
await Promise.all([
  writeFile('dist/index.html', html.replace('__PRF_BUILD_ID__', version)
    .replace('<link rel="stylesheet"', `${links.join('\n  ')}\n  <link rel="stylesheet"`)),
  writeFile('dist/version.json', JSON.stringify({ version })),
  writeFile('dist/sw.js', worker.replace('__PRF_BUILD_ID__', version)
    .replace('__PRF_STATIC_ASSETS__', JSON.stringify(publicScripts))),
]);
