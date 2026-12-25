import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { openDatabase, resolveDefaultDbPath, seedIfEmpty, migrateEmployeePins } from './db.js';
import { FOOD_IMAGE_URLS } from './food-urls.js';
import { MIME_TYPES, HttpError, sendJson, createDbHelpers } from './helpers.js';
import { handlePublicRoutes } from './routes-public.js';
import { handleCustomerRoutes } from './routes-customer.js';
import { handleStaffRoutes } from './routes-staff.js';
import { handleOwnerRoutes } from './routes-owner.js';

export function createApp({ dbPath = resolveDefaultDbPath(), publicDir = resolve('public'), seed = true } = {}) {
  const db = openDatabase(dbPath);
  if (seed) {
    seedIfEmpty(db);
    migrateEmployeePins(db);
  }

  const sseClients = new Map();
  const h = createDbHelpers(db);

  function broadcast(restaurantId, type, payload = {}) {
    const clients = sseClients.get(restaurantId);
    if (!clients || clients.size === 0) return;
    const msg = `event: ${type}\ndata: ${JSON.stringify({ type, payload, timestamp: new Date().toISOString() })}\n\n`;
    for (const client of clients) {
      try { client.write(msg); } catch { clients.delete(client); }
    }
  }

  const routeCtx = { db, h, sseClients, broadcast };

  async function handleApi(req, res, url) {
    for (const handler of [handlePublicRoutes, handleCustomerRoutes, handleStaffRoutes, handleOwnerRoutes]) {
      const handled = await handler(req, res, url, routeCtx);
      if (handled || res.writableEnded || res.headersSent) return;
    }
    throw new HttpError(404, 'API endpoint not found');
  }

  function serveStatic(res, pathname) {
    const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const fullPath = resolve(publicDir, safeRel);
    const rootResolved = resolve(publicDir);

    if (!fullPath.startsWith(rootResolved)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    let target = fullPath;
    if (!existsSync(target) || statSync(target).isDirectory()) {
      target = join(rootResolved, 'index.html');
    }
    if (!existsSync(target)) {
      res.writeHead(404);
      return res.end('Not found');
    }

    const ext = extname(target);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = readFileSync(target);
    const isCodeAsset = ['.html', '.js', '.css', '.json'].includes(ext);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isCodeAsset ? 'no-cache, no-store, must-revalidate' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    res.end(content);
  }

  const requestHandler = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const foodImgMatch = url.pathname.match(/^\/images\/food\/([a-z0-9_]+)\.jpg$/i);
      if (foodImgMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const localImg = join(resolve(publicDir), 'images', 'food', `${foodImgMatch[1]}.jpg`);
        if (existsSync(localImg)) return serveStatic(res, url.pathname);
        const remoteUrl = FOOD_IMAGE_URLS[foodImgMatch[1]];
        if (remoteUrl) {
          res.writeHead(302, { Location: remoteUrl, 'Cache-Control': 'public, max-age=86400' });
          return res.end();
        }
      }
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        serveStatic(res, url.pathname);
      } else {
        sendJson(res, 405, { error: 'Method not allowed' });
      }
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message, details: err.details || undefined });
      } else {
        console.error('Unhandled server error:', err);
        sendJson(res, 500, { error: 'Internal server error' });
      }
    }
  };

  const server = http.createServer(requestHandler);

  return {
    server,
    handler: requestHandler,
    db,
    close: () =>
      new Promise((resolveClose) => {
        for (const set of sseClients.values()) {
          for (const client of set) {
            try { client.end(); } catch {}
          }
        }
        sseClients.clear();
        server.close(() => {
          try { db.close(); } catch {}
          resolveClose();
        });
      }),
  };
}
