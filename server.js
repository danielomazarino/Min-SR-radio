import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const dist = new URL('./dist/', import.meta.url);
const root = existsSync(new URL('index.html', dist)) ? dist : new URL('./', import.meta.url);
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};

const server = createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }
  const path = req.url.split('?')[0];
  const file = path === '/' ? 'index.html' : path.slice(1);
  // Only serve the app, even when previewing directly from a checkout.
  if (!/^(?:index\.html|manifest\.webmanifest|sw\.js|app(?:\.[a-f0-9]+)?\.js|styles(?:\.[a-f0-9]+)?\.css|src\/[\w-]+\.mjs|icons\/[\w-]+\.(?:png|svg))$/.test(file)) {
    return res.writeHead(404).end();
  }
  try {
    const data = await readFile(new URL(file, root));
    res.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});
server.listen(Number(process.env.PORT ?? 3000), () => {
  console.log(`Min Radio preview http://localhost:${server.address().port}/`);
});
