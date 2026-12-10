import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildSite } from '../tools/build-site.mjs';
await buildSite();
const { default: worker } = await import('../dist/server/index.js');

test('the self-contained deployment serves the solver API', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/krypto/solve', {
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cards:[3,7,11,18,25],target:42}),
  }));
  assert.equal(response.status,200);
  const result=await response.json(); assert.equal(result.solvable,true); assert.match(result.equation,/ = 42$/);
});

test('the deployed bundle accepts 99 and rejects 100 with the updated range error', async () => {
  for (const value of [99,100]) {
    const response = await worker.fetch(new Request('https://example.test/api/krypto/solve', {
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cards:[value,26,26,1,1],target:99}),
    }));
    assert.equal(response.status,value === 99 ? 200 : 400);
    const body=await response.json();
    if (value === 99) assert.equal(body.solvable,true);
    else assert.match(body.error.message,/1 through 99/);
  }
});

test('deployed game assets retain exact bytes and browser-worker module URLs', async () => {
  for (const file of ['index.html','app.js','engine.js','solver.js','solver-worker.js','scoring.js','analytics.js','style.css','favicon.svg','assets/social-preview.png']) {
    const response = await worker.fetch(new Request(`https://example.test/${file}`));
    assert.equal(response.status,200,file);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(new URL(`../dist/${file}`,import.meta.url)),file);
    if (file.endsWith('.js')) assert.match(response.headers.get('content-type'),/javascript/);
    if (file.endsWith('.png')) assert.equal(response.headers.get('content-type'),'image/png');
  }
  const home = await worker.fetch(new Request('https://example.test/'));
  assert.equal(home.status,200); assert.match(await home.text(),/Krypto/);
});

test('deployment hides build output and handles HEAD, missing routes, and methods', async () => {
  for (const route of ['/server/index.js','/.openai/hosting.json','/api/unknown','/missing.js']) {
    assert.equal((await worker.fetch(new Request(`https://example.test${route}`))).status,404);
  }
  const head=await worker.fetch(new Request('https://example.test/style.css',{method:'HEAD'}));
  assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);assert.ok(Number(head.headers.get('content-length'))>0);
  assert.equal((await worker.fetch(new Request('https://example.test/',{method:'POST',body:'x'}))).status,405);
});
