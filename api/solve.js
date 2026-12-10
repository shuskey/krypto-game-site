import { findSolution, validateSolverInput } from '../dist/solver.js';
import { expression } from '../dist/engine.js';

export const SOLVE_PATH = '/api/krypto/solve';
export const MAX_BODY_BYTES = 4096;
const headers = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'Content-Type',
  'x-content-type-options': 'nosniff',
};
function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });
}
class RequestError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}
async function readJson(request) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get('content-type') || '')) throw new RequestError('Content-Type must be application/json.', 415, 'UNSUPPORTED_MEDIA_TYPE');
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) throw new RequestError('Request body must not exceed 4096 bytes.', 413, 'BODY_TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError('Request body must be valid JSON.', 400, 'INVALID_JSON');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0, text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new RequestError('Request body must not exceed 4096 bytes.', 413, 'BODY_TOO_LARGE');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('Request body must be valid JSON encoded as UTF-8.', 400, 'INVALID_JSON');
  } finally { reader.releaseLock(); }
}

export async function handleSolve(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST /api/krypto/solve with a JSON body.' } }, 405, { allow: 'POST, OPTIONS' });
  try {
    const input = await readJson(request);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError('Body must be a JSON object with cards and target.', 400, 'INVALID_INPUT');
    if (Object.keys(input).some(key => !['cards', 'target', 'whole'].includes(key))) throw new RequestError('Only cards, target, and optional whole are accepted.', 400, 'INVALID_INPUT');
    const { cards, target, whole } = input;
    try { validateSolverInput(cards, target, whole); }
    catch (error) { throw new RequestError(error.message, 400, 'INVALID_INPUT'); }
    // This is the identical function imported by dist/solver-worker.js.
    // It stops at the first solution; it does not know a total solution count.
    const { result } = findSolution(cards, target, whole);
    return json({ solvable: !!result, cards, target, ...(result ? { equation: `${expression(result.tree)} = ${target}` } : {}) });
  } catch (error) {
    if (error instanceof RequestError) return json({ error: { code: error.code, message: error.message } }, error.status);
    return json({ error: { code: 'SOLVER_ERROR', message: 'The solver could not complete this request. Try again.' } }, 500);
  }
}
