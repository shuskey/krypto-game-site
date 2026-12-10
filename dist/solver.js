// Browser adaptation of Scott Huskey's F# KryptoSolver (2015):
// Krypto.getPermutations + Tree.allTreeLeafList / equation-tree forest search.
// Enumerate card orders, every binary grouping, and +, -, ×, ÷ at each branch.
// Generate lazily so one solution is enough; reuse the game's exact arithmetic
// and current whole-number rules instead of the original floating-point math.
import { card, apply, signature } from './engine.js';

function* permutations(items) {
  if (!items.length) { yield []; return; }
  const seen = new Set();
  for (let i = 0; i < items.length; i++) {
    // Equal-valued physical cards are interchangeable for searching expressions.
    const value = items[i].tree.value;
    if (seen.has(value)) continue;
    seen.add(value);
    for (const rest of permutations(items.filter((_, j) => i !== j))) yield [items[i], ...rest];
  }
}

function* equationTrees(operands, whole) {
  if (operands.length === 1) { yield operands[0]; return; }
  for (let split = 1; split < operands.length; split++) {
    for (const left of equationTrees(operands.slice(0, split), whole)) {
      for (const right of equationTrees(operands.slice(split), whole)) {
        for (const op of ['+', '-', '×', '÷']) {
          try { yield apply(left, op, right, whole); }
          catch { /* Invalid division or an intermediate forbidden by the rules. */ }
        }
      }
    }
  }
}

export function validateSolverInput(hand, target, whole = true) {
  if (!Array.isArray(hand) || hand.length !== 5 || !Array.from(hand).every(n => Number.isInteger(n) && n >= 1 && n <= 25)) throw new Error('cards must contain exactly five integers from 1 through 25.');
  // Targets are objectives, not physical deck cards. The API can ask for 42
  // without changing the search order or any arithmetic/intermediate rules.
  if (!Number.isSafeInteger(target) || target < 1) throw new Error('target must be a positive safe integer (1 through 9007199254740991).');
  if (typeof whole !== 'boolean') throw new Error('whole must be a boolean when provided.');
}

export function findSolution(hand, target, whole = true, excluded = []) {
  validateSolverInput(hand, target, whole);
  const skip = new Set(excluded);
  const cards = hand.map((n, i) => card(n, `c${i}`));
  let examined = 0, hasAny = false;
  for (const order of permutations(cards)) {
    for (const result of equationTrees(order, whole)) {
      examined++;
      if (result.value.n !== BigInt(target) * result.value.d) continue;
      hasAny = true;
      if (!skip.has(signature(result.tree))) return { result, examined, hasAny };
    }
  }
  return { result: null, examined, hasAny };
}
