import { handleSolve, SOLVE_PATH } from '../api/solve.js';
import assets from 'virtual:krypto-assets';

// All existing game assets are embedded at build time so a single self-contained
// Worker can serve the game and API without changing client URLs or adding storage.
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === SOLVE_PATH) return handleSolve(request);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); }
    catch { return new Response('Bad request', { status: 400 }); }
    const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
    if (!asset) return new Response('Not found', { status: 404 });
    const bytes = Uint8Array.from(atob(asset.data), c => c.charCodeAt(0));
    return new Response(request.method === 'HEAD' ? null : bytes, {
      headers: {
        'content-type': asset.type,
        'cache-control': 'no-cache',
        'content-length': String(bytes.length),
        'x-content-type-options': 'nosniff',
      },
    });
  },
};
