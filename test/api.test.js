import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { handleSolve, MAX_BODY_BYTES } from '../api/solve.js';
import { findSolution } from '../dist/solver.js';
import { expression } from '../dist/engine.js';

function request(input, overrides = {}) {
  return new Request('https://example.test/api/krypto/solve', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), ...overrides,
  });
}
const example = { cards: [3,7,11,18,25], target: 42 };

test('the requested target-42 example uses the exact shared solver answer', async () => {
  const response = await handleSolve(request(example));
  assert.equal(response.status, 200);
  const expected = findSolution(example.cards, example.target);
  assert.ok(expected.result);
  assert.deepEqual(await response.json(), { solvable: true, ...example, equation: `${expression(expected.result.tree)} = 42` });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('API answers match the actual Krypto King worker in both rule modes', async () => {
  const workerURL = new URL('../dist/solver-worker.js', import.meta.url).href;
  // Bridge browser self/postMessage to Node threads; run the real worker module.
  const worker = new Worker(`
    const { parentPort } = require('node:worker_threads');
    globalThis.self = { postMessage: message => parentPort.postMessage(message) };
    import(${JSON.stringify(workerURL)}).then(() => parentPort.on('message', data => self.onmessage({ data })));
  `, { eval: true });
  try {
    for (const input of [example, { ...example, whole: false }, { cards: [26,26,99,1,1], target: 99 }, { cards: [3,3,8,8,1], target: 24, whole: false }, { cards: [1,1,1,1,1], target: 25 }]) {
      const message = new Promise((resolve, reject) => { worker.once('message', resolve); worker.once('error', reject); });
      worker.postMessage({ hand: input.cards, target: input.target, whole: input.whole ?? true, round: 1 });
      const actualWorker = await message;
      assert.equal(actualWorker.error, undefined);
      const response = await handleSolve(request(input));
      assert.equal(response.status, 200);
      const actual = await response.json();
      assert.equal(actual.solvable, !!actualWorker.result);
      assert.equal(actual.equation, actualWorker.result ? `${expression(actualWorker.result.tree)} = ${input.target}` : undefined);
      assert.equal(actual.solution_count, undefined, 'an early-stop search must not report a fabricated count');
    }
  } finally { await worker.terminate(); }
});

test('a proven unsolvable valid hand returns 200 false, with no equation', async () => {
  const input = { cards: [1,1,1,1,1], target: 25 };
  const response = await handleSolve(request(input));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { solvable: false, ...input });
});

test('card values through 99 inclusive are accepted in both rule modes', async () => {
  for (const whole of [true, false]) {
    const input = { cards: [26,26,99,1,1], target: 99, whole };
    const response = await handleSolve(request(input));
    assert.equal(response.status,200);
    const body = await response.json();
    const expected = findSolution(input.cards,input.target,whole);
    assert.equal(body.solvable,true);
    assert.deepEqual(body.cards,input.cards);
    assert.equal(body.equation,`${expression(expected.result.tree)} = 99`);
  }
});

test('invalid inputs are 400 errors, never no-solution responses', async () => {
  for (const input of [null, [], 42, {}, { cards:[1,2,3,4] ,target:5 }, { cards:[1,2,3,4,5,6],target:5 },
    { cards:[0,2,3,4,5],target:5 }, { cards:[100,2,3,4,5],target:5 }, { cards:[-1,2,3,4,5],target:5 }, { cards:[1.5,2,3,4,5],target:5 },
    { cards:['1',2,3,4,5],target:5 }, { cards:[null,2,3,4,5],target:5 },
    { cards:[1,2,3,4,5] }, { ...example,target:null }, { ...example,target:'42' }, { ...example,target:0 },
    { ...example,target:-1 }, { ...example,target:42.0000000001 }, { ...example,target:Number.MAX_SAFE_INTEGER+1 },
    { ...example,whole:'false' }, { ...example,whole:null }, { ...example,unexpected:true }]) {
    const response = await handleSolve(request(input));
    assert.equal(response.status, 400, JSON.stringify(input));
    const body = await response.json();
    assert.equal(body.error.code, 'INVALID_INPUT');
    assert.ok(body.error.message); assert.equal(body.solvable, undefined);
  }
});

test('malformed JSON and invalid UTF-8 return clear 400 errors', async () => {
  for (const body of ['{', '', '{"cards":[1,2,3,4,5],"target":NaN}', Uint8Array.of(0xff)]) {
    const response = await handleSolve(request(example, { body }));
    assert.equal(response.status,400); assert.equal((await response.json()).error.code,'INVALID_JSON');
  }
});

test('request media type, streamed size, methods, and CORS are explicit', async () => {
  const wrongType = await handleSolve(request(example, { headers: { 'content-type':'text/plain' } }));
  assert.equal(wrongType.status,415);
  const large = await handleSolve(request(example, { body:' '.repeat(MAX_BODY_BYTES+1) }));
  assert.equal(large.status,413);
  const length = await handleSolve(request(example, { headers:{'content-type':'application/json','content-length':String(MAX_BODY_BYTES+1)} }));
  assert.equal(length.status,413);
  const get = await handleSolve(new Request('https://example.test/api/krypto/solve'));
  assert.equal(get.status,405); assert.equal(get.headers.get('allow'),'POST, OPTIONS');
  const options = await handleSolve(new Request('https://example.test/api/krypto/solve',{method:'OPTIONS'}));
  assert.equal(options.status,204); assert.equal(options.headers.get('access-control-allow-origin'),'*');
  assert.match(options.headers.get('access-control-allow-methods'),/POST/);
});

test('default mode remains whole-number mode; explicit false passes through unmodified', async () => {
  const { cards, target } = example;
  const equations = [];
  for (const whole of [true,false]) {
    const expected = findSolution(cards,target,whole);
    const response = await handleSolve(request({cards,target,whole}));
    const body = await response.json();
    assert.equal(body.solvable, !!expected.result);
    assert.equal(body.equation, expected.result ? `${expression(expected.result.tree)} = ${target}` : undefined);
    equations.push(body.equation);
  }
  assert.notEqual(equations[0],equations[1], 'the relaxed search can choose a different first answer');
});
