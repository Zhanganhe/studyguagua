import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT) || 4180;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

createServer(async (request, response) => {
  let pathname;
  try {
    const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400);
    response.end('Bad request');
    return;
  }

  const segments = pathname.split('/');
  const basename = segments[segments.length - 1] ?? '';
  if (
    segments.some((segment) => segment.startsWith('.')) ||
    segments.includes('node_modules') ||
    segments.includes('android') ||
    ['keystore.properties', 'local.properties'].includes(basename) ||
    basename.endsWith('.jks') ||
    basename.endsWith('.qoder.site')
  ) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  const relativePath = pathname === '/' ? '/index.html' : pathname;
  const filePath = resolve(root, `.${relativePath}`);

  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': types[extname(filePath)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Biscuit math running at http://127.0.0.1:${port}`);
});
