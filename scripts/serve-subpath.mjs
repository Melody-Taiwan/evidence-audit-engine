// Serves ./dist beneath /evidence-audit-engine/ to simulate GitHub Pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const BASE = '/evidence-audit-engine/';
const port = Number(process.env.PORT ?? 4173);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pdf': 'application/pdf' };
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404).end('outside base'); return; }
  let rel = normalize(decodeURIComponent(url.pathname.slice(BASE.length)));
  if (rel.startsWith('..')) { res.writeHead(400).end(); return; }
  if (rel === '.' || rel.endsWith('/')) rel += 'index.html';
  try {
    const body = await readFile(join('dist', rel));
    res.writeHead(200, { 'content-type': types[extname(rel)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(port, () => console.log(`http://localhost:${port}${BASE}`));
