# Krypto King solver API

`POST https://krypto-game.scott674727.chatgpt.site/api/krypto/solve`

Use this direct public hostname; the original chummy-bard hostname may redirect. Public, stateless JSON endpoint. No API key or browser session is required. Browser clients can call it cross-origin (CORS allows POST, OPTIONS and Content-Type). Calls do not change game scores, player names, cards, or the browser's Krypto King turn.

```bash
curl --fail-with-body \
  https://krypto-game.scott674727.chatgpt.site/api/krypto/solve \
  -H 'Content-Type: application/json' \
  -d '{"cards":[3,7,11,18,25],"target":42}'
```

```json
{
  "solvable": true,
  "cards": [3, 7, 11, 18, 25],
  "target": 42,
  "equation": "(3 × (7 × ((11 + 25) ÷ 18))) = 42"
}
```

## Request

| Field | Required | Accepted values |
| --- | --- | --- |
| `cards` | Yes | Exactly five JSON numbers, each an integer from 1 through 99. Duplicate values are separate cards. |
| `target` | Yes | One positive safe integer, 1 through 9,007,199,254,740,991. Targets can exceed the deck's 25-card value range. |
| `whole` | No | Boolean, default `true`, matching the game's default mode. Set `false` to match a game with Whole numbers unchecked. |

Card values outside 1–99 (including 0 and 100) are invalid. The game’s deck distributions remain unchanged; the expanded solver range is available to API callers. Targets still accept positive safe integers, including 99 and larger objectives.

The body must be a JSON object with no additional fields. Strings such as `"7"`, decimals, nulls, missing fields, wrong array lengths, and unsafe integers return 400. Use `Content-Type: application/json`; a charset parameter is accepted. Bodies are limited to 4096 bytes, including streamed bodies.

## Exact shared rules

The HTTP handler imports `findSolution` from **dist/solver.js**, the identical function imported by **dist/solver-worker.js** for the Krypto King button. Both use **dist/engine.js** and BigInt numerator/denominator arithmetic. There is no floating-point comparison or tolerance, alternate solver, or evaluation of caller-supplied expression text.

- Every original card is used exactly once with +, −, × and ÷.
- Default `whole: true`: every intermediate must be a nonnegative whole number; zero is allowed. Fractional and negative intermediates are rejected.
- `whole: false`: exact fractions and negative intermediates are allowed, with the same arithmetic functions used by the game's relaxed mode.
- Division by zero is always rejected.
- The solver returns the first legal exact answer in its existing deterministic search order. Equations use the game's fully parenthesized formatting and Unicode × and ÷ symbols.

The shared validator previously limited targets to 1–25 because targets were drawn from a physical deck. Its target range has been extended for this API, including the requested target 42. Card inputs now accept 1–99 inclusive; the arithmetic/search rules remain the same. The game's normal deck deals still produce targets from their original deck ranges.

The API has no browser-round history: it returns the same first answer as Krypto King for a fresh hand with the same input order and mode. In an existing game, Krypto King may skip solutions that players already scored; the stateless API does not apply those browser-specific exclusions.

## Responses

A valid, exhaustively searched hand with no answer returns HTTP 200:

```json
{"solvable":false,"cards":[1,1,1,1,1],"target":25}
```

There is no `equation` on an unsolvable response. `solution_count` is intentionally omitted: the existing solver stops at its first answer and does not compute a total. A successful search must not imply that exactly one solution exists.

Errors are JSON objects, never `solvable: false`:

```json
{"error":{"code":"INVALID_INPUT","message":"cards must contain exactly five integers from 1 through 99."}}
```

| Status | Meaning |
| --- | --- |
| 200 | A valid request was solved or exhaustively found unsolvable. |
| 204 | Successful OPTIONS preflight. |
| 400 | Invalid JSON/UTF-8 (`INVALID_JSON`) or invalid input (`INVALID_INPUT`). |
| 405 | Wrong method (`METHOD_NOT_ALLOWED`); Allow header lists POST and OPTIONS. |
| 413 | Body exceeds 4096 bytes (`BODY_TOO_LARGE`). |
| 415 | Content-Type is not application/json (`UNSUPPORTED_MEDIA_TYPE`). |
| 500 | Unexpected solver failure (`SOLVER_ERROR`), rather than a false no-solution claim. |

Responses are not cached. Infrastructure failures or resource limits may produce non-200 errors; callers should never interpret a timeout or non-200 response as proof of no solution.

## Local development and hosting

`npm run dev` serves the same endpoint at `http://127.0.0.1:5173/api/krypto/solve` using the same HTTP handler. `npm run build` bundles the handler and exact shared solver into a self-contained Cloudflare Worker at `dist/server/index.js`. It also embeds the existing static game assets byte-for-byte, preserving all client and browser-worker URLs. Generated server output and its manifest are ignored by Git. The original `dist/` game source files remain tracked.

`npm test` checks parity with the actual Krypto King worker module, request validation, no-solution responses, both rule modes, CORS, and the built deployment's API and game assets.
