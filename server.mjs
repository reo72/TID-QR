import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import QRCode from 'qrcode';
const root = fileURLToPath(new URL('.', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};
http
  .createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname === '/api/qr') {
        const value = u.searchParams.get('url');
        if (!value || value.length > 2000 || !/^https?:\/\//.test(value)) {
          res.writeHead(400).end();
          return;
        }
        res.setHeader('Content-Type', 'image/png');
        res.end(await QRCode.toBuffer(value, { width: 400, margin: 3, errorCorrectionLevel: 'M' }));
        return;
      }
      const name = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname.slice(1));
      if (
        !['index.html', 'style.css', 'app.js', 'game.js', 'assets/aster.png', 'assets/pirika.png'].includes(
          name,
        )
      ) {
        res.writeHead(404).end('Not found');
        return;
      }
      const data = await readFile(path.join(root, name));
      res.setHeader('Content-Type', types[path.extname(name)]);
      res.end(data);
    } catch {
      res.writeHead(500).end('Server error');
    }
  })
  .listen(5173, '0.0.0.0', () => console.log('Local: http://localhost:5173'));
