import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT) || 8080;
const host = process.env.HOST || '127.0.0.1';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.png': 'image/png', '.json': 'application/json' };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === '/__qa__') {
      console.log('Browser QA:', url.searchParams.get('report'));
      response.writeHead(204); response.end(); return;
    }
    let path = resolve(root, '.' + pathname);
    if (path !== root && !path.startsWith(root + sep)) { response.writeHead(403); response.end(); return; }
    if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html');
    const data = await readFile(path);
    response.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    response.end(data);
  } catch { response.writeHead(404, { 'Content-Type': 'text/plain' }); response.end('Not found'); }
});
server.listen(port, host, () => {
  console.log(`Deep Court is ready at http://127.0.0.1:${port}`);
  if (host === '0.0.0.0') {
    for (const [name, addresses] of Object.entries(networkInterfaces())) {
      if (!/^en\d+$/.test(name)) continue;
      for (const address of addresses) if (address.family === 'IPv4' && !address.internal) {
        console.log(`On the same Wi-Fi, open http://${address.address}:${port}`);
      }
    }
  }
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
