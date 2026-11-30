# Prisma Commerce API: Build Guide (Part 1: everything except Prisma)

Nov 25, 2026 · @Nimo

## How to use this guide

You are building an Express backend by hand, in 10 phases. Each phase ends with
checks. Prisma comes afterwards: you draw an ER diagram, then send me one Prisma
docs page at a time, and each page becomes one phase.

| Label | Meaning                                               |
| ----- | ----------------------------------------------------- |
| NEW   | A file or feature you create from nothing.            |
| EXTRA | Not needed to run, but a real-world safeguard. Do it. |
| LATER | Planned for the Prisma phases. Don't build it now.    |

**Working rules**

- Create a new folder named `prisma-commerce`. Type every line yourself.
- One git commit per step. Start the next phase only when "Done when" passes.
- The app must still start after every phase, and earlier checks must still pass.
- Run `bun run check` (type-check) after every step. Bun does not type-check for you.
- A step marked _unverified_ comes from my general knowledge, not from an official page.
  Check it before you rely on it.
- Stuck for 20 minutes? Write what you expected and what happened. Then ask for
  hint 1 (concept), hint 2 (pseudocode) or hint 3 (code for that step only).
- When you finish a phase, paste your code and I will review it against "Done when".
- Curl examples use `http://localhost:3000`. Use your own PORT if it differs.

**Check before Phase 1**

1. `bun --version` works.
2. After Phase 1.1 installs packages, run `bun pm ls` and confirm Express is 5.x.
   Phases 4, 6 and 8 depend on Express 5 behavior.

## Final folder structure

Create these as you go. Nothing under `prisma/` exists yet.

```text
prisma-commerce/
├── .env
├── .gitignore
├── package.json
├── tsconfig.json
├── README.md
└── src/
    ├── index.ts
    ├── app.ts
    ├── config/
    │   ├── env.ts
    │   └── cors.ts
    ├── routes/
    │   └── index.ts
    ├── infra/
    │   ├── errors/
    │   │   ├── app-error.ts
    │   │   └── error-handlers.ts
    │   ├── utils/
    │   │   ├── response.ts
    │   │   └── duration.ts
    │   ├── middleware/
    │   │   ├── validate.ts
    │   │   └── index.ts
    │   ├── auth/
    │   │   ├── types.ts
    │   │   ├── token.ts
    │   │   ├── cookies.ts
    │   │   ├── guards.ts
    │   │   └── index.ts
    │   └── controllers/
    │       └── index.ts
    └── modules/
        └── identity/
            ├── types/user.types.ts
            ├── services/user.service.ts
            ├── schemas/auth.schema.ts
            ├── logic/auth.logic.ts
            └── routes/auth.routes.ts
```

## Phase map

| Phase | Topic                             | Files                                                                                   |
| ----- | --------------------------------- | --------------------------------------------------------------------------------------- |
| 1     | Project setup and environment     | `package.json`, `tsconfig.json`, `.env`, `.gitignore`, `README.md`, `src/config/env.ts` |
| 2     | Errors                            | `src/infra/errors/app-error.ts`, `src/infra/errors/error-handlers.ts`                   |
| 3     | Response envelope and utilities   | `src/infra/utils/response.ts`, `src/infra/utils/duration.ts`                            |
| 4     | Validation middleware             | `src/infra/middleware/validate.ts`, `src/infra/middleware/index.ts`                     |
| 5     | Tokens and cookies                | `src/infra/auth/types.ts`, `token.ts`, `cookies.ts`, `index.ts`                         |
| 6     | The controller                    | `src/infra/controllers/index.ts`                                                        |
| 7     | `authenticate` and `authorize`    | `src/infra/auth/guards.ts`                                                              |
| 8     | App pipeline and server           | `src/config/cors.ts`, `src/routes/index.ts`, `src/app.ts`, `src/index.ts`               |
| 9     | Identity module (in-memory store) | everything under `src/modules/identity/`                                                |
| 10    | Final review and the ER diagram   | none                                                                                    |

## Coverage map

| Topic                                                      | Phase |
| ---------------------------------------------------------- | ----- |
| `tsconfig` flags, env validation                           | 1     |
| Custom error classes, central handler                      | 2     |
| Response envelope, pagination, duration parsing            | 3     |
| Zod validation as middleware                               | 4     |
| JWT, cookie flags, cookie directives                       | 5     |
| Controller wrapper                                         | 6     |
| Authentication and role guards                             | 7     |
| Middleware order, CORS, graceful shutdown                  | 8     |
| Register, login, refresh rotation, logout, `/me`           | 9     |
| Schema, migrations, client, CRUD, transactions, extensions | LATER |

## Rules that apply to every phase

| Rule                                                             | Why                                           |
| ---------------------------------------------------------------- | --------------------------------------------- |
| Only `src/config/env.ts` reads `process.env`                     | one validated, typed source of configuration  |
| Handlers and logic never touch `req` or `res`                    | they stay easy to test and reuse              |
| Business code throws error classes, never builds error responses | one central place builds every error response |
| Every success response uses the same envelope                    | the client can rely on one shape              |
| Logic never takes `role` from the request body                   | blocks privilege escalation (mass assignment) |
| Passwords and tokens never appear in any response                | secrets stay on the server                    |

---

## Phase 1: Setup and environment

Practices: `tsconfig` flags, zod parsing, fail-fast configuration.

### 1.1 `package.json` (NEW)

Path: `package.json` (created by `bun init`, then edited)

- Run `bun init` in the empty folder, then set `"type": "module"`.
- Install: `express`, `cors`, `cookie-parser`, `zod`, `jsonwebtoken`, `bcryptjs`.
- Install as dev dependencies: `typescript`, `@types/bun`, `@types/express`,
  `@types/cors`, `@types/cookie-parser`, `@types/jsonwebtoken`.
- Do not install any Prisma package yet.
- Scripts:

| Script  | What it runs                           |
| ------- | -------------------------------------- |
| `dev`   | `src/index.ts` in watch mode           |
| `start` | `src/index.ts` once                    |
| `check` | the TypeScript compiler with no output |

Bun loads `.env` automatically, so you do not need `dotenv`.

### 1.2 `tsconfig.json` (NEW)

Path: `tsconfig.json`

Write it by hand. For every flag you include, write one comment saying what it does.
You must be able to explain these five without looking:

| Flag                          | Your task                                               |
| ----------------------------- | ------------------------------------------------------- |
| `strict`                      | list three checks it turns on                           |
| `noUncheckedIndexedAccess`    | show what `arr[0]` and `match[1]` become                |
| `verbatimModuleSyntax`        | show an import it rejects and the fix                   |
| `moduleResolution: "bundler"` | explain why you can import `./app` without an extension |
| `noEmit`                      | explain why Bun does not need build output              |

Set the target and libraries to the latest, add `bun` to the types, and include `src`.

### 1.3 `.env` and `.gitignore` (NEW)

Paths: `.env`, `.gitignore`

`.env` keys:

| Key                     | Example                                       |
| ----------------------- | --------------------------------------------- |
| `NODE_ENV`              | `development`                                 |
| `PORT`                  | `3000`                                        |
| `JWT_ACCESS_SECRET`     | output of `openssl rand -base64 48`           |
| `JWT_REFRESH_SECRET`    | a different secret, same command              |
| `JWT_ACCESS_EXPIRE_AT`  | `15m`                                         |
| `JWT_REFRESH_EXPIRE_AT` | `7d`                                          |
| `CORS_ORIGINS`          | `http://localhost:3000,http://localhost:3001` |

`.gitignore` must contain at least: `node_modules/`, `.env`, `dist/`, `*.log`.
Check with `git status` that `.env` is not tracked.

### 1.4 `src/config/env.ts` (NEW)

Path: `src/config/env.ts`

| Field                   | Rule                                                       |
| ----------------------- | ---------------------------------------------------------- |
| `NODE_ENV`              | one of development, production, test; default development  |
| `PORT`                  | number (the env value is a string), default 3000           |
| `JWT_ACCESS_SECRET`     | string, at least 32 characters                             |
| `JWT_REFRESH_SECRET`    | string, at least 32 characters                             |
| `JWT_ACCESS_EXPIRE_AT`  | string matching a number followed by one of d, h, m, s     |
| `JWT_REFRESH_EXPIRE_AT` | same rule                                                  |
| `CORS_ORIGINS`          | string, turned into an array of trimmed, non-empty origins |

Behavior:

1. Import `zod` directly. Do not import it from any other file of yours.
2. Validate `process.env` once, when the file loads, with the non-throwing parse.
3. On failure: print one readable message per field, then exit with code 1.
4. On success: export one typed object named `env`.

### 1.5 `README.md` (NEW)

Path: `README.md`

Write four short sections: what the project is, how to run it, the environment
variables (names only, no values), and the folder structure. Update it at the end of every phase.

### Check

Break the env on purpose, one change at a time, and read each message:

| Change                     | Expected                         |
| -------------------------- | -------------------------------- |
| delete `JWT_ACCESS_SECRET` | exit 1, message names the field  |
| `PORT=abc`                 | exit 1, message names `PORT`     |
| a secret set to `short`    | exit 1, message about length     |
| a duration set to `15x`    | exit 1, message about the format |

### Done when

- [ ] `bun run check` passes.
- [ ] All four broken cases exit with code 1 and name the field.
- [ ] `git status` does not show `.env`.
- [ ] You can explain why the code exits instead of throwing.
- [ ] You can explain why other files import `env` and never `process.env`.

---

## Phase 2: Errors

Practices: custom error classes, one central error handler, how Express runs errors.

### 2.1 `src/infra/errors/app-error.ts` (NEW)

Path: `src/infra/errors/app-error.ts`

**`AppError`** extends `Error`.

| Field           | Type    | Meaning                                        |
| --------------- | ------- | ---------------------------------------------- |
| `statusCode`    | number  | the HTTP status                                |
| `code`          | string  | a stable word for clients, e.g. `NOT_FOUND`    |
| `isOperational` | boolean | `true` for expected failures, `false` for bugs |

Constructor parameters in this order: status, code, message, isOperational.
Defaults: 500, `INTERNAL_ERROR`, a generic message, `true`.
Make the three fields read-only. Make the stack trace start where the error was thrown.

**Subclasses** (all in the same file):

| Class                 | Status | Code                                   | Constructor takes                       |
| --------------------- | ------ | -------------------------------------- | --------------------------------------- |
| `ValidationError`     | 400    | `VALIDATION_ERROR`                     | message, a list of `{ field, message }` |
| `AuthenticationError` | 401    | `AUTHENTICATION_ERROR`                 | optional message                        |
| `AuthorizationError`  | 403    | `AUTHORIZATION_ERROR`                  | optional message                        |
| `NotFoundError`       | 404    | `NOT_FOUND`                            | resource name, optional identifier      |
| `ConflictError`       | 409    | `CONFLICT`                             | optional message                        |
| `BusinessError`       | 422    | caller picks, default `BUSINESS_ERROR` | message, optional code                  |

Rules:

- `NotFoundError` builds its own message: `("User", 5)` gives "User with id 5 not found"
  and `("User")` gives "User not found". The identifier `0` must count as a real identifier.
- `ValidationError` keeps its list as a public read-only field.
- Every subclass must pass `instanceof AppError` and `instanceof` its own class. Test both.
  Whether you need `Object.setPrototypeOf` with `target: ESNext` is something you decide by testing.

### 2.2 `src/infra/errors/error-handlers.ts` (NEW)

Path: `src/infra/errors/error-handlers.ts`

**`errorHandler`** is an Express error middleware (Express recognises it by its four parameters).

Start from the worst-case answer: status 500, message "Internal server error", code `INTERNAL_ERROR`.
Check these in order and stop at the first match:

| Order | Condition                                                                                | Status      | Notes                                                        |
| ----- | ---------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------ |
| 0     | the response has already started being sent                                              | n/a         | hand the error to `next` and return (EXTRA)                  |
| 1     | a zod error                                                                              | 400         | field list built from the issues                             |
| 2     | an `AppError`                                                                            | its own     | a `ValidationError` also adds its field list                 |
| 3     | a JSON syntax error from the body parser                                                 | 400         | code `INVALID_JSON`                                          |
| 4     | an error from the body parser with a 4xx status of its own (for example, body too large) | that status | EXTRA: find which property carries it                        |
| 5     | anything else                                                                            | 500         | generic message, and **log the error to the server console** |

Response shape: `{ success: false, message, code, errors?, stack? }`.
Add `stack` only when `env.NODE_ENV` is `development`.
Never send an unknown error's message or stack to the client in production.

Detect the zod error by its name, with a type predicate, so this file does not import zod.
Turn a zod issue into `{ field, message }`: the field is the path joined with dots, or `"root"` when the path is empty.

**`notFoundError`** is a normal three-parameter middleware. It answers 404 with a message
containing the method and path, and the code `ROUTE_NOT_FOUND`. It sends the response itself and does not throw.

### Check

In a scratch file (not in `src`), build a tiny Express app and mount the handler last:

| Route does                           | Expected status                               | Expected code                                                     |
| ------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------- |
| `throw new NotFoundError("User", 5)` | 404                                           | `NOT_FOUND`                                                       |
| `throw new ConflictError()`          | 409                                           | `CONFLICT`                                                        |
| `throw new Error("boom")`            | 500                                           | `INTERNAL_ERROR`, no "boom" in the body, "boom" in the server log |
| an unknown URL                       | 404                                           | `ROUTE_NOT_FOUND`                                                 |
| a POST with broken JSON              | 400                                           | `INVALID_JSON`                                                    |
| a 20 KB body behind a 1 KB limit     | write down what you get, then make it correct |

Then run these experiments and write down what you saw:

1. Add `console.log` to three middlewares, call `next(new Error())` in the second, and confirm the third is skipped.
2. Delete the `next` parameter from `errorHandler`. What changes, and why?
3. Throw in three ways: `next(err)`, `throw` in a normal function, `throw` in an async function. Confirm all three reach the handler.
4. Call `res.json()` twice in one route and read the error.
5. Print the stack of an error thrown two functions deep, with and without the stack-trace line.

### Done when

- [ ] All six rows match, and the "boom" text appears only in the server log.
- [ ] You can explain how Express knows a function is an error handler.
- [ ] You can list every step from a throw inside a service to the JSON the client receives.
- [ ] You can explain why the handler starts from a generic 500.
- [ ] You can explain the difference between "no route matched" and "an error was thrown".

---

## Phase 3: Response envelope and utilities

Practices: one response shape, parsing text into milliseconds.

### 3.1 `src/infra/utils/response.ts` (NEW)

Path: `src/infra/utils/response.ts`

Types:

| Type             | Fields                                                      |
| ---------------- | ----------------------------------------------------------- |
| `PaginationMeta` | `page`, `limit`, `total`, `totalPage`, `hasNext`, `hasPrev` |
| `ApiResponse<T>` | `success`, `message`, `data`, optional `meta`               |

Functions:

| Function                                  | Behavior                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `generateResponse(data, message?, meta?)` | default message `"Success"`; `meta` appears in the result only when it was given |
| `parsePagination(query)`                  | table below; `page` and `limit` are both optional in the type                    |

`parsePagination`:

| Input                        | Output `{ page, limit, skip }` |
| ---------------------------- | ------------------------------ |
| `{}`                         | page 1, limit 10, skip 0       |
| `{ page: "3", limit: "20" }` | page 3, limit 20, skip 40      |
| `{ page: "-5" }`             | page 1                         |
| `{ limit: "9999" }`          | limit 100 (the maximum)        |
| `{ limit: "abc" }`           | limit 10                       |

### 3.2 `src/infra/utils/duration.ts` (NEW)

Path: `src/infra/utils/duration.ts`

| Input                         | `parseDurationToMs` output |
| ----------------------------- | -------------------------- |
| `"15m"`                       | 900000                     |
| `"7d"`                        | 604800000                  |
| `"30s"`                       | 30000                      |
| `"abc"`, `"10x"`, `undefined` | the fallback you pass in   |

Two exported functions: `parseDurationToMs(value, fallbackMs)` and
`expiresAtFromDuration(value, fallbackMs)`, which returns a `Date` equal to now plus the duration.
Use a lookup table for the unit letters, not a chain of `if` statements.
Explain in a comment why the regex result needs special handling under `noUncheckedIndexedAccess`.

### Check

Write a scratch file that prints every row of both tables and compare by eye.

### Done when

- [ ] Every row of both tables matches.
- [ ] `generateResponse` leaves out `meta` when none is given.
- [ ] You can explain why a lookup table is better than `if` statements here.

---

## Phase 4: Validation middleware

Practices: middleware factories, zod 4, an Express 5 detail.

### 4.1 `src/infra/middleware/validate.ts` (NEW)

Path: `src/infra/middleware/validate.ts`

**`validate(schema, target)`** is a function that returns a middleware.
`target` is `"body"`, `"query"` or `"params"`, default `"body"`.

| Step | Behavior                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------- |
| 1    | read that part of the request                                                                                 |
| 2    | parse it with the schema                                                                                      |
| 3    | replace that part of the request with the **parsed** result                                                   |
| 4    | continue to the next function                                                                                 |
| fail | wrap a zod error into a `ValidationError` with a field list and pass it on; pass any other error on unchanged |

Also export `formatZodErrors(error)` (the same field-list builder the error handler uses, but typed with zod) and the type `ValidationTarget`.

**The query problem (find it yourself).** In Express 5, replacing the query on the request
does not behave like replacing the body. First write the obvious code and see what happens.
Then find a way that works. _Hint 1: it is a property-definition problem, not a zod problem._
Write the reason in a comment above your fix.

**`commonSchema`**: one exported object holding reusable pieces:

| Piece              | Rule                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `uuid`             | a valid UUID, message "Invalid UUID"                                                                  |
| `pagination`       | `page` number, default 1, positive integer; `limit` number, default 10, positive integer, maximum 100 |
| `email`            | trimmed, lowercase, valid email                                                                       |
| `password`         | 8 to 72 characters, at least one letter and one number                                                |
| `nonEmptyString`   | trimmed, at least 1 character                                                                         |
| `noNegativeNumber` | a number (strings allowed) that is zero or more                                                       |
| `booleanString`    | the strings `"true"` and `"false"` and real booleans become booleans                                  |
| `slug`             | lowercase letters, digits and single hyphens                                                          |

EXTRA: the maximum of 72 exists because bcrypt ignores everything after 72 bytes.

### 4.2 `src/infra/middleware/index.ts` (NEW)

Path: `src/infra/middleware/index.ts`

A barrel file: re-export `validate`, `formatZodErrors`, `commonSchema`, the `ValidationTarget` type and `z`.
Other files import zod's `z` from here. `env.ts` must not import from this file.

### Check

Mount temporary routes in a scratch app:

```bash
curl "localhost:3000/t?page=2"
curl "localhost:3000/t?page=abc"
curl -X POST localhost:3000/t -H 'Content-Type: application/json' -d '{"email":"  A@B.COM "}'
curl -X POST localhost:3000/t -d '{"email":"a@b.com"}'
```

The last call has no `Content-Type` header. Write down what `req.body` contains and what zod says.

Experiments:

1. Parse `{ a: "1", extra: true }` with an object schema that coerces `a`. Where did `extra` go?
2. Parse `""`, `null`, `"abc"` and `"5"` with a coerced number schema. Predict first.
3. Compare "check email, then lowercase and trim" with "trim and lowercase, then check email" on `"  A@B.COM "`. Which passes?
4. Print `req.query === req.query`. Try `req.query = {}` in a middleware and read the error.

### Done when

- [ ] `page=2` reaches the handler as the number 2.
- [ ] `page=abc` returns 400 with a field list.
- [ ] The body email arrives trimmed and lowercase.
- [ ] Unknown body keys are gone after `validate`.
- [ ] You can explain what `validate` changes on the request besides checking it.

---

## Phase 5: Tokens and cookies

Practices: JWT, cookie flags, the directive pattern.

### 5.1 `src/infra/auth/types.ts` (NEW)

Path: `src/infra/auth/types.ts`

| Type                   | Content                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `UserRole`             | `CUSTOMER`, `VENDOR`, `ADMIN`                                  |
| `JwtPayload`           | `id`, `email`, `phone`, `role`, optional `iat` and `exp`       |
| `AuthenticatedRequest` | an Express request type that has a `user` of type `JwtPayload` |

### 5.2 `src/infra/auth/token.ts` (NEW)

Path: `src/infra/auth/token.ts`

| Function               | Takes                                                          | Returns       | Notes               |
| ---------------------- | -------------------------------------------------------------- | ------------- | ------------------- |
| `generateToken`        | payload (without `iat`, `exp`), secret, expiry (default `24h`) | signed string |                     |
| `generateRefreshToken` | payload, secret, expiry (default `7d`)                         | signed string |                     |
| `verifyToken`          | token, secret                                                  | `JwtPayload`  | see the error table |

`verifyToken` errors, all status 401:

| Situation     | Error class           | Message                   |
| ------------- | --------------------- | ------------------------- |
| token expired | `AuthenticationError` | "Token is expired"        |
| token invalid | `AuthenticationError` | "Invalid token"           |
| anything else | `AuthenticationError` | "Token validation failed" |

The expiry error is a subclass of the invalid-token error in the library, so the order of your checks matters. Find out which comes first and why.
EXTRA: restrict verification to the one algorithm you sign with.
EXTRA: add a random `jwtid` when signing, so two tokens for the same user in the same second are never identical. Experiment 3 shows why.

### 5.3 `src/infra/auth/cookies.ts` (NEW)

Path: `src/infra/auth/cookies.ts`

Export the two cookie names as constants: `accessToken` and `refreshToken`.

**Options:**

| Option     | Value                                                                                      | Write the attack it blocks, in your own words |
| ---------- | ------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `httpOnly` | true                                                                                       | ...                                           |
| `secure`   | true only when `env.NODE_ENV` is production                                                | ...                                           |
| `sameSite` | `"lax"`                                                                                    | ...                                           |
| `path`     | `"/"`                                                                                      | n/a                                           |
| `maxAge`   | access: derived from `JWT_ACCESS_EXPIRE_AT`; refresh: derived from `JWT_REFRESH_EXPIRE_AT` | the cookie must expire with its token         |

`maxAge` is in milliseconds. Use the duration utility from Phase 3, with a sensible fallback.

**Directives.** A directive is plain data: an action (`set` or `clear`), a name, a value (set only), and options.
Model it as a discriminated union, so a `set` directive always has a value and a `clear` directive never does.

| Function                                          | Behavior                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `setCookie(name, value, options)`                 | returns one `set` directive                                                                            |
| `clearCookie(name, options)`                      | returns one `clear` directive                                                                          |
| `setAuthCookies({ accessToken?, refreshToken? })` | returns a list; skips any token that is missing or empty                                               |
| `clearAuthCookies()`                              | returns two `clear` directives using the same options as the matching `set`                            |
| `applyCookieDirectives(res, directives)`          | loops over the list; the **only** function in the project that calls `res.cookie` or `res.clearCookie` |

A `clear` must use the same path and flags as the `set`, or the browser keeps the old cookie.

### 5.4 `src/infra/auth/index.ts` (NEW)

Path: `src/infra/auth/index.ts`

A barrel file that re-exports the types from `types.ts`. Keep it to types only.

### Check

Use a scratch file for tokens and a temporary route for cookies:

1. Generate a token. Decode the middle part with `JSON.parse(Buffer.from(part, "base64url").toString())`. Find `iat` and `exp`.
2. Change one character of the payload and verify. Then verify with the wrong secret. Compare the two errors.
3. Sign two tokens with the same payload in the same second. Compare them with `===`. Then add the random id and compare again.
4. Generate a token with a 1-second expiry, wait 2 seconds, and verify.
5. A temporary route returns `setAuthCookies(...)` through `applyCookieDirectives`. Run `curl -i` and read both `Set-Cookie` headers. Then clear them and compare the attributes.
6. Set a cookie `Max-Age` to 10 seconds in a browser, and watch it expire.

### Done when

- [ ] Tampered, wrong-secret and expired tokens all give 401 with different messages.
- [ ] The `Set-Cookie` headers show HttpOnly, SameSite=Lax and a lifetime that matches your env.
- [ ] No cookie lifetime number is hardcoded in `cookies.ts`.
- [ ] You can explain each cookie flag and the attack it blocks.
- [ ] You can explain why directives keep handlers free of `res`.

---

## Phase 6: The controller

Practices: higher-order functions, closures, one place that reads `req` and writes `res`.

### 6.1 `src/infra/controllers/index.ts` (NEW)

Path: `src/infra/controllers/index.ts`

**Contracts:**

| Type                    | Fields                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `RequestContext<B,Q,P>` | `body: B`, `query: Q`, `params: P`, `cookies` (values may be undefined), optional `user` |
| `ActionResult<T>`       | `data`; optional `message`, `meta`, `status`, `cookies` (a list of directives)           |

Give the three type parameters defaults (`unknown`, `unknown`, a string map).

**`controller(handler, options?)`** returns the real Express function. `options` is `{ status?: number }`.

| Situation                 | Behavior                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------- |
| Build the context         | the **only** place that reads `req`; copy body, query, params, cookies and the user |
| Handler returns nothing   | 204, no body                                                                        |
| Result has cookies        | apply them **before** sending the body                                              |
| Status                    | the handler's `status`, then the route option, then 200                             |
| Body                      | `generateResponse(data, message ?? "Success", meta)`                                |
| Handler throws or rejects | pass the error to `next`                                                            |

Notes you must be able to explain:

- The outer function runs once when routes are defined. The inner function runs on every request.
- The type parameters are a promise to the compiler, not a runtime check. Where does the real check come from?
- Why the user field is optional.

Write the whole file from a blank screen. Do not look at the explanation while you type.

### Check

Mount temporary routes in a scratch app, one per row of the table, plus a precedence test:
a handler returning `status: 202`, a route option of 201, and neither.

1. Add `console.log("outer")` and `console.log("inner")`. Define 3 routes, hit one 4 times, and count each log.
2. Remove `validate` from a route and send garbage. Does TypeScript warn? What does `ctx.body` hold?
3. Make a handler `throw`, and another `Promise.reject`. Confirm both reach the error handler.
4. Write `ctx.body.emial` (a typo) with a typed body and read the compiler error.

### Done when

- [ ] Every row of the table works, and all three status levels are proved.
- [ ] The typo in step 4 fails `bun run check`.
- [ ] You rewrote the file from a blank screen in under 15 minutes.
- [ ] You can explain, in order, what runs from "request arrives" to "response leaves".
- [ ] You can explain why the controller is the only file that knows about `req` and `res`.

---

## Phase 7: `authenticate` and `authorize`

Practices: middleware that sets `req.user`, and a middleware factory for roles.

### 7.1 `src/infra/auth/guards.ts` (NEW)

Path: `src/infra/auth/guards.ts`

| Function              | Behavior                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `authenticate`        | a middleware: read the access cookie; missing gives 401; verify it with the access secret; put the payload on `req.user`; continue |
| `authorize(...roles)` | returns a middleware: no `req.user` gives 401; a role not in the list gives 403; an empty list means any logged-in user            |

Rules:

- Use the error classes from Phase 2, so the error handler formats the response.
- `authorize` never runs without `authenticate` before it. Say in a comment what happens if you forget.
- Make `user` on the request optional in your own thinking: public routes have no user. Check how `AuthenticatedRequest` handles that.

### Check

Mount a temporary protected route in a scratch app and use a cookie jar:

```bash
curl -i localhost:3000/t/me
curl -i -b jar.txt localhost:3000/t/me
curl -i -b jar.txt localhost:3000/t/admin-only
```

The cookie in `jar.txt` comes from a temporary route that sets a customer token.

### Done when

- [ ] No cookie gives 401, a valid cookie gives your user, a customer on an admin route gives 403.
- [ ] A handler receives the real user in `ctx.user`.
- [ ] You can explain why `authorize` is a function that returns a middleware.
- [ ] You can explain why `authenticate` and `authorize` are two separate steps.

---

## Phase 8: App pipeline and server

Practices: middleware order, CORS, graceful shutdown.

### 8.1 `src/config/cors.ts` (NEW)

Path: `src/config/cors.ts`

Export a function `configCors()` that returns the configured `cors` middleware.

| Option             | Value                                                    |
| ------------------ | -------------------------------------------------------- |
| origins            | the allowlist from `env.CORS_ORIGINS`                    |
| no `Origin` header | allowed (curl, server-to-server)                         |
| not on the list    | an `AuthorizationError` (403), not a plain `Error` (500) |
| methods            | GET, POST, PUT, PATCH, DELETE, OPTIONS                   |
| allowed headers    | `Content-Type`, `Authorization`                          |
| credentials        | true                                                     |

In a comment, explain why `credentials: true` forbids a wildcard origin.

### 8.2 `src/routes/index.ts` (NEW)

Path: `src/routes/index.ts`

Create the root router and export it. For now it has no routes. Phase 9 mounts the identity router at `/auth`.

### 8.3 `src/app.ts` (NEW)

Path: `src/app.ts`

First write your order in your notes, with one line of reasoning per position. Then build it.
Things to place: the `trust proxy` setting (explain whether position matters), CORS, the cookie parser,
the JSON body parser with a `16kb` limit, the URL-encoded body parser with a `16kb` limit,
a `GET /health` route, a `GET /api/v1/my-ip` route that returns `req.ip`,
the router mounted at `/api/v1`, `notFoundError`, `errorHandler`.

| Question to answer in your notes                                    |
| ------------------------------------------------------------------- |
| What breaks if `errorHandler` is registered before the router?      |
| What breaks if `cors` is registered after the router?               |
| What does `trust proxy` do, and what happens if it is set too high? |
| Why does the 404 handler come after all routes?                     |

`/health` returns `{ success: true, message: "HEALTHY" }`. Export `app`. Do not call `listen` here.
`my-ip` is a debug route for testing `trust proxy`. Mark it with a comment to delete before production.

### 8.4 `src/index.ts` (NEW)

Path: `src/index.ts`

| Step     | Behavior                                                                                                                                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| start    | connect to dependencies first (leave a comment where the database goes), then listen on `env.PORT`. On failure, log and exit with 1. Handle the "port already in use" case (find where Express reports it). |
| shutdown | on `SIGINT` **and** `SIGTERM`: stop accepting connections, wait for requests to finish, exit with 0. Run only once if signalled twice. EXTRA: force an exit after 10 seconds.                               |
| fallback | `uncaughtException` and `unhandledRejection`: log, exit with 1                                                                                                                                              |

### Check

```bash
curl -i localhost:3000/health
curl -i localhost:3000/api/v1/nope
curl -i -X POST localhost:3000/api/v1/x -H 'Content-Type: application/json' -d '{bad'
curl -i localhost:3000/health -H 'Origin: http://evil.example'
curl -i localhost:3000/health -H 'Origin: http://localhost:3000'
```

Write each expectation down before you run it. Then:

1. Press Ctrl+C. Then run again and send `kill -TERM <pid>`. Read both shutdown logs.
2. Add a temporary route that waits 5 seconds. Stop the server during it and see if it finishes.
3. Start two copies on one port and read what each prints.
4. Call `/api/v1/my-ip` with `X-Forwarded-For: 1.2.3.4` while `trust proxy` is `false`, `1` and `true`.
5. Explain why `curl` still receives a body from the "evil" origin, and what CORS actually protects.

### Done when

- [ ] The five curls behave as you wrote down.
- [ ] Ctrl+C and SIGTERM both shut down cleanly.
- [ ] Your order from 8.3 is written down and you can justify every position.
- [ ] The second server on a used port reports the error and exits.
- [ ] You can explain what CORS protects, and who it protects.

---

## Phase 9: Identity module (in-memory store)

Practices: layered design, bcrypt, refresh-token rotation. The service stores users in an array now.
In the Prisma phases you replace the contents of one file, and nothing else changes.

### Layers

| Layer   | Knows about                 | Must not know about   |
| ------- | --------------------------- | --------------------- |
| routes  | URLs, middleware order      | business rules        |
| schemas | what valid input looks like | the database          |
| logic   | the rules                   | `req`, `res`          |
| service | the store                   | HTTP, tokens, cookies |

### 9.1 `src/modules/identity/types/user.types.ts` (NEW)

Path: `src/modules/identity/types/user.types.ts`

Define by hand the `User` type:

| Field                    | Type                        |
| ------------------------ | --------------------------- |
| `id`                     | string                      |
| `firstName`, `lastName`  | string                      |
| `username`, `email`      | string                      |
| `gender`                 | `MALE`, `FEMALE` or `OTHER` |
| `phone`                  | string                      |
| `password`               | string (always a hash)      |
| `role`                   | the role type from Phase 5  |
| `isActive`               | boolean                     |
| `createdAt`, `updatedAt` | Date                        |
| `refreshToken`           | string or null              |
| `refreshTokenExpiresAt`  | Date or null                |

Also define `NewUser`: a `User` without `id`, `createdAt`, `updatedAt`, `refreshToken`, `refreshTokenExpiresAt`, `isActive`.
Also define `PublicUser`: a `User` without `password`, `refreshToken` and `refreshTokenExpiresAt`.

### 9.2 `src/modules/identity/services/user.service.ts` (NEW)

Path: `src/modules/identity/services/user.service.ts`

A class with a private array of users, and one exported instance named `userService`.

| Method               | Takes                                                      | Returns         |
| -------------------- | ---------------------------------------------------------- | --------------- |
| `findUserById`       | id                                                         | user or nothing |
| `findUserByEmail`    | email                                                      | user or nothing |
| `findUserByUserName` | username                                                   | user or nothing |
| `findByIdentifier`   | an email or a username (decide by whether it contains `@`) | user or nothing |
| `userCreate`         | a `NewUser`                                                | the new user    |
| `updateRefreshToken` | id, token or null, expiry or null                          | nothing         |

Rules:

- Every method is `async` and returns a promise, even though an array does not need it. Prisma will.
- `userCreate` generates the id with `crypto.randomUUID()`, sets both timestamps, sets `isActive` to true, and sets both refresh fields to null.
- Return **copies** of stored users, not the stored objects. Write a comment on why.
- Emails and usernames are compared in lowercase.

### 9.3 `src/modules/identity/schemas/auth.schema.ts` (NEW)

Path: `src/modules/identity/schemas/auth.schema.ts`

Import zod's `z` from the middleware barrel file.

| Schema                     | Rules                                                                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userRegistrationSchema`   | `firstName`, `lastName`, `username`: trimmed, not empty; `gender`: enum; `email`: trimmed, lowercase, valid; `password`: the `commonSchema` password rule; `phone`: optional, a Bangladeshi mobile number pattern (11 digits, starts with `01`, third digit 3 to 9) |
| `vendorRegistrationSchema` | the first schema extended with `storeName` (trimmed, not empty) and optional `description`                                                                                                                                                                          |
| `userLoginSchema`          | accepts `identifier` (trimmed, not empty) and `password` (not empty); also accepts the field `email` in place of `identifier` (rewrite it **before** validation)                                                                                                    |

Export the inferred types `UserRegisterBody` and `UserLoginBody`.
The vendor schema has no route yet. It is for a later phase.

### 9.4 `src/modules/identity/logic/auth.logic.ts` (NEW)

Path: `src/modules/identity/logic/auth.logic.ts`

Top of the file:

- A constant for the bcrypt cost (12).
- A constant `DUMMY_PASSWORD_HASH`: a **real bcrypt hash with cost 12**, made once by a scratch script. It is used only to keep one failure path as slow as the other.
- Helpers: `generateTokens(payload)` returns both tokens; `buildTokenPayload(user)` picks `id`, `email`, `role`, `phone`;
  `sanitizedUser(user)` returns a `PublicUser`; `getRefreshTokenExpire()` returns the expiry date from env.

Every logic function takes a `RequestContext` and returns an `ActionResult`.

| Function             | Steps (arrange them yourself)                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userRegister`       | 1. conflict if the email exists. 2. conflict if the username exists. 3. hash the password. 4. create the user with the role **fixed in code** and named fields, never a spread of the body. 5. generate both tokens. 6. store the refresh token and its expiry. 7. return the user without secrets, status 201, and the cookies.                                                                                 |
| `userLogin`          | 1. find the user by identifier. 2. compare the password with the real hash, or the dummy hash when the user does not exist. 3. one generic 401 message if the user is missing or the password is wrong. 4. reject an inactive user (decide whether this comes before or after step 2, and why). 5. generate and store tokens. 6. return the user without secrets, status 200, and cookies.                       |
| `refreshAccessToken` | 1. read the refresh cookie, 401 if missing. 2. verify it with the refresh secret. 3. load the user, 401 if missing or inactive. 4. 401 if the cookie does not equal the stored token. 5. if the stored expiry is missing or past, clear the stored token and return 401. 6. generate new tokens and store the **new** refresh token (rotation). 7. return the user from the store without secrets, plus cookies. |
| `logout`             | 1. if a refresh cookie exists, try to verify it, load the user, and clear the stored token only if it matches. 2. never fail: swallow and log verification errors. 3. always return the clear-cookie directives.                                                                                                                                                                                                 |
| `getMe`              | return the logged-in user from the store without secrets; 401 if the context has no user, 404 if the user no longer exists                                                                                                                                                                                                                                                                                       |

Notes you must be able to explain:

- Why the role is never read from the request.
- What the dummy hash protects against (two things).
- What rotation protects against.
- Why an unknown email on register gives a 409 but on login does not reveal anything.
- Why `logout` must succeed even when the token is invalid.

### 9.5 `src/modules/identity/routes/auth.routes.ts` (NEW)

Path: `src/modules/identity/routes/auth.routes.ts`

| Method | Path        | Pipeline (in order)                                    |
| ------ | ----------- | ------------------------------------------------------ |
| POST   | `/register` | validate the body, then the controller with status 201 |
| POST   | `/login`    | validate the body, then the controller                 |
| POST   | `/refresh`  | the controller                                         |
| POST   | `/logout`   | the controller                                         |
| GET    | `/me`       | `authenticate`, then the controller                    |

Export the router as the default export.

### 9.6 Wire it up

Path: `src/routes/index.ts`

Mount the identity router at `/auth`. The full URLs are now `/api/v1/auth/...`.

### Check

Use `curl -i -c jar.txt -b jar.txt` so cookies persist.

| #   | Request                                                         | Expected                                               |
| --- | --------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | register valid                                                  | 201, two `Set-Cookie` headers, no password in the body |
| 2   | register the same email again                                   | 409                                                    |
| 3   | register with a short password and a bad email                  | 400 with a field list                                  |
| 4   | register with `"role":"ADMIN"` in the body                      | user is created as CUSTOMER                            |
| 5   | login by email, then by username                                | 200 both                                               |
| 6   | login with a wrong password, and with an unknown user           | 401 both, same message, similar time                   |
| 7   | login as a deactivated user (flip the flag in the array)        | rejected                                               |
| 8   | `/me` without the cookie, then with it                          | 401, then your user                                    |
| 9   | refresh, wait 2 seconds, then replay the **old** refresh cookie | 200, then 401                                          |
| 10  | logout, then refresh                                            | cookies cleared, then 401                              |

Experiments:

1. Hash `"secret123"` three times. Compare the outputs and read the salt part. `compare` each against the password.
2. Time `bcrypt.hash` at cost 10, 12 and 14.
3. Time login for a wrong password and for an unknown user, with and without the dummy-hash trick.
4. Log in from two cookie jars ("two devices"), then refresh with the first one. What happens, and why?
5. Hash a 100-character password and compare it with its first 72 characters.

### Done when

- [ ] All ten rows match.
- [ ] `grep -rn "password" src` shows the field only in schemas, types, the service and the logic, and never in a response.
- [ ] You can draw the whole request pipeline from memory (boxes and arrows).
- [ ] You can explain why the service knows nothing about cookies.
- [ ] You can explain why the stored refresh token exists even though the token is already a JWT.

---

## Phase 10: Final review and the ER diagram

### 10.1 Where each piece runs

Write a numbered list from memory first, then compare with your code. Include: CORS, cookie parser,
body parser, router, `validate`, `authenticate`, `authorize`, controller wrapper, handler, service, error handler.

### 10.2 Audit commands

| Command                        | Expected                                   |
| ------------------------------ | ------------------------------------------ |
| `grep -rn "process.env" src`   | only `src/config/env.ts`                   |
| `grep -rn "res\." src/modules` | none                                       |
| `grep -rn "res.cookie" src`    | only in `cookies.ts`                       |
| `grep -rn "bcrypt" src`        | only in the identity logic                 |
| `grep -rn "JWT_" src`          | only in `env.ts` and code that reads `env` |
| `grep -rn "console.log" src`   | only where you decided to keep a log       |
| `bun run check`                | zero errors                                |

### 10.3 Written review (answer in your own words)

1. Why does a handler return data instead of calling `res.json()`?
2. Why is `controller` a function that returns a function?
3. Where does an error go after `throw` inside a handler?
4. What is the difference between `validate` and the generic types?
5. Why store the refresh token in the database when it is already a JWT?
6. Two ways the dummy-hash trick protects users.
7. What breaks if `errorHandler` is registered before the routes?
8. Why must a cleared cookie use the same options as the one that was set?
9. What does CORS protect, and who is it protecting?
10. Why does the server close the database after the HTTP server?

### 10.4 The ER diagram

Draw it yourself. For an e-commerce platform with users, vendors, products, categories,
tags, carts, orders, reviews and addresses:

| Include                                                              |
| -------------------------------------------------------------------- |
| every entity and every field with its type                           |
| every relation: one-to-one, one-to-many, many-to-many, self-relation |
| the delete rule on each relation (cascade, set null, restrict)       |
| the id type for each table, with a reason                            |
| one line per table saying which Prisma concept it practises          |

Mixed id types (UUID, auto-increment, cuid) are allowed, because you want to practise all of them.
Then send me the diagram.

### Done when

- [ ] All audits pass.
- [ ] All ten answers are written and I have reviewed them.
- [ ] The ER diagram is drawn and sent.

---

## Final topic checklist

Tick a line only when you have run its check.

- [ ] Phase 1: env validated at startup, nothing else reads `process.env`
- [ ] Phase 2: error classes, central handler that logs unknown errors, 404 handler
- [ ] Phase 3: one response shape, pagination parsing, duration parsing
- [ ] Phase 4: `validate` factory, Express 5 query fix, `commonSchema`
- [ ] Phase 5: token functions with correct 401s, cookie flags explained, directives
- [ ] Phase 6: controller written from a blank screen
- [ ] Phase 7: `authenticate` sets `req.user`, `authorize` guards roles
- [ ] Phase 8: app order justified, CORS from env, SIGINT and SIGTERM shutdown
- [ ] Phase 9: register, login, refresh with rotation, logout, `/me`, ten-row matrix passes
- [ ] Phase 10: audits, written review, ER diagram sent

## Next: the Prisma phases (filled in as you send each docs page)

| Phase | Topic                                                            | Docs page you send            |
| ----- | ---------------------------------------------------------------- | ----------------------------- |
| 11    | Prisma config, datasource, generator, client with the pg adapter | config and client setup pages |
| 12    | Models, fields, `@id`, `@default`, `@unique`, `@map`, `@@map`    | schema or models page         |
| 13    | Enums and native database types                                  | enums, native types           |
| 14    | Relations and referential actions                                | relations pages               |
| 15    | Indexes and constraints                                          | indexes page                  |
| 16    | Migrations (dev and deploy)                                      | migrate pages                 |
| 17    | CRUD, then swap the in-memory identity service                   | client CRUD pages             |
| 18    | Filtering, sorting, pagination, `select` and `include`           | query pages                   |
| 19    | Transactions (orders and stock)                                  | transactions page             |
| 20    | Client extensions (soft delete, done properly)                   | extensions page               |
| 21    | Raw queries, seeding, Prisma error handling                      | remaining pages               |

In Phase 17 the swap must change one file only: `user.service.ts`. If it touches more, a layer has a leak,
and you will find it there.

## What this guide does not cover

| Topic                                    | Why it is out for now                  |
| ---------------------------------------- | -------------------------------------- |
| Rate limiting, security headers (helmet) | Add after Phase 10.                    |
| Automated tests (Bun's test runner)      | Good as a phase after the Prisma ones. |
| Logging library, request ids             | `console` is enough while learning.    |
| API docs (OpenAPI)                       | Out of scope for the learning goal.    |
