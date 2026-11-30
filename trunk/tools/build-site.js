import { cp, mkdir, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const entries = ['index.html', 'style.css', 'js', 'resources'];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const entry of entries) {
  await cp(new URL(entry, root), new URL(entry, output), {
    recursive: true,
    filter: source => !source.endsWith('/.DS_Store')
  });
}
await writeFile(new URL('.nojekyll', output), '');
console.log('Game packaged in dist/ for static hosting.');
