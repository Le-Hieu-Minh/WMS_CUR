# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

WMS is a warehouse management system for SMEs: an npm-workspaces monorepo with `backend` (`wms-backend`, Express + Prisma + PostgreSQL on Neon) and `frontend` (`wms-frontend`, React + Vite). JavaScript ESM only; the project conventions forbid TypeScript. UI text, API messages and docs are in Vietnamese.

## Data-loss hazards (read before running anything)

- **Integration tests wipe the database** given by `TEST_DATABASE_URL` (`backend/.env.test`). `src/__tests__/helpers/testDatabase.js` refuses a database whose name lacks the word "test" or that matches `DATABASE_URL` in `.env`. Do not weaken this guard. Without `TEST_DATABASE_URL`, unit tests run against an unreachable URL and integration tests are skipped (`test:integration` fails instead).
- `npm run db:seed` (permissions, system roles, first Admin) only adds what is missing. `npm run db:seed:demo` adds sample data and refuses to run with `NODE_ENV=production`. With `NODE_ENV=production`, creating the first Admin needs `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.
- `npm run db:migrate` is `prisma migrate dev` (may reset the DB). Use `npm run db:migrate:deploy` for shared databases.

## Commands

Run from the repo root (Node >= 20) unless noted.

```bash
npm install              # installs both workspaces
npm run dev              # backend :3000 (/api/v1, Swagger at /api-docs, non-production only) + frontend :5173
npm run build            # frontend only; the backend has no build step
npm run db:generate      # required after any schema.prisma change
npm run test:frontend
```

There is no linter, formatter, or CI.

Full stack in Docker (own PostgreSQL volume, never Neon): copy `.env.docker.example` to `.env.docker`, then `npm run docker:up` and `npm run docker:seed`; app at http://localhost:8080. Images build from the repo root (`backend/Dockerfile` targets `migrate` and `runtime`, `frontend/Dockerfile` is Nginx proxying `/api` to `backend:3000`). `docker compose ... down -v` deletes the data volume. See `docs/sprint-3/docker.md`.

Render deploy: `render.yaml` Blueprint (Node runtime API, static site rewriting `/api/*` to the API so the refresh cookie stays same-site, Render Postgres free). Free plans have no pre-deploy step, so `npm run start:render -w wms-backend` runs `prisma migrate deploy` and the idempotent seed before starting; it needs `SEED_ADMIN_*` set. See `docs/sprint-3/render.md`.

Backend tests (Jest is hoisted to the root, so scripts reference `../node_modules/jest`):

```bash
npm run test:backend                                        # integration skipped unless TEST_DATABASE_URL is set
npm run test:backend -- src/utils/__tests__/pagination.test.js   # one file; add -t "name" for one test

# integration: copy backend/.env.test.example to backend/.env.test first
npm run db:test:up && npm run db:test:migrate   # disposable Postgres in Docker (RAM, port 5433)
npm run test:integration
npm run db:test:down
```

Never run the Prisma CLI directly against the test DB without overriding `DATABASE_URL`: it reads `backend/.env` (the main database). `db:test:migrate` handles this.

Single frontend test: `cd frontend && npx vitest run src/lib/__tests__/utils.test.js`

## Architecture

### Backend request flow

Route (`authenticate` → `authorize('module:action')` → `validate(zodSchema)`) → controller → service → repository → Prisma. Business rules belong in services; controllers only map req/res. `dashboard`, `report` and `audit-log` have no repository and query Prisma from the service.

- `validate` parses `{ body, query, params }` as one object and replaces them on `req`.
- Services throw `ApiError(status, message)`; `error.middleware` also maps known Prisma codes. Responses use `successResponse` / `paginatedResponse` (`{ success, message, data, pagination? }`).
- New modules must be registered in `src/routes/index.js`.
- `src/config/env.js` validates env with Zod and exits the process on failure.

### Auth and permissions

Permissions are embedded in the access JWT at login/refresh, so role changes apply only once the access token (15m by default) is renewed. Refresh tokens are stored hashed, are single-use and rotate on every refresh; replaying an old one (after a 10s grace for concurrent tabs) revokes that login's `family_id`. The frontend serialises refreshes across tabs with Web Locks (`lib/axios.js`). `src/constants/permissions.js` is the source for permission codes and default role grants. The seed never revokes: existing roles only receive newly introduced codes (Admin receives all), so changing a default grant for an existing code does not reach existing databases. The frontend gates with `PermissionRoute` and `usePermissions`. The refresh token travels only in the httpOnly cookie `wms_refresh` (`modules/auth/refreshCookie.js`, path `/api/v1/auth`, SameSite=Strict, Secure per `COOKIE_SECURE`); it is never in a response body or localStorage. The access token is in `localStorage` (`lib/authSession.js`), and `lib/axios.js` refreshes on 401. Frontend and API must be same-site for the cookie (Docker serves both from one origin).

User and role management must go through `modules/role/roleGuard.js` (compares the actor's current DB permissions) so nobody can grant or act on more than they have; the Admin role can never lose permissions.

Documents: `:update` edits drafts, `:confirm` is required to confirm or cancel. Without `:confirm`, a user can only edit drafts they created (`assertCanEditDraft`; mirrored in the frontend by `draftActions` from `usePermissions`). Staff drafts GR/GI/ST only. After adding permission codes, `db:seed` must run on existing databases.

### Inventory model (the core of the system)

- `inventory_lots` (warehouse + product + lotCode) is the source of truth. `inventories` is a per-warehouse/product aggregate recomputed by `syncAggregate`. Change stock only through `inventoryRepository`, inside a transaction, never by writing either table directly.
- Products with `trackExpiry` require a lot code and expiry date on inbound lines; all others use lot `DEFAULT`. Issues consume lots first-expired-first-out and skip expired lots. DECREASE adjustments on `trackExpiry` products take the chosen lot, expired or not (that is how expired goods are written off); other products use FEFO.
- The four documents (goods-receipt GR, goods-issue GI, stock-take ST, stock-adjustment SA) share one lifecycle: DRAFT → CONFIRMED or CANCELLED. Only confirm changes stock; confirmed documents cannot be edited or reversed. Keep changes consistent across all four services and pages, which are near-duplicates.
- The confirm pattern is: `lockDraft` (row lock; 409 if not draft) → re-read the document in the tx → `inventoryRepository.lockStock` (advisory locks in sorted product order, to avoid deadlocks) → mutate → set status. Audit logging and Telegram notifications run after commit and are best-effort.
- Document transactions use `runDocumentTransaction` (30s timeout; confirm costs about 7-8 queries per line), not `prisma.$transaction` directly. Compute allocations with `Prisma.Decimal`, not JS floats.
- A lot has one expiry date: receipts with a different date for an existing lot get 409; an INCREASE adjustment is the only way to change it (quantity 0 is allowed there for that purpose). `trackExpiry` cannot be toggled while the product has stock.
- Stock takes snapshot `systemQty` on save and refuse to confirm (409) if stock has changed since.
- Document codes (`GR-YYYYMMDD-0001`) come from `nextDocumentCode` (atomic counter in `document_sequences`), not from counting rows.
- CHECK constraints enforcing non-negative stock exist only in the SQL migration, not in `schema.prisma`; violations surface as `PrismaClientUnknownRequestError` and are mapped to 409 in `prismaError.js`.

### Dates

Document and expiry dates are `@db.Date` calendar days, always represented as a `Date` at 00:00 UTC. Convert input with `toDateOnly` and get the current business day with `todayDateOnly` (`src/utils/dateOnly.js`); compare DATE columns with these values directly. Never use `setHours`, local getters, or a timestamp range on a DATE column: Prisma truncates to the UTC day. Real instants (`createdAt`, `confirmedAt`) use the zoned helpers in `modules/telegram/telegram.datetime.js`. The business timezone is `APP_TIMEZONE` (frontend: `VITE_APP_TIMEZONE`, form defaults use `lib/date.js`). After date changes run `npm run test:tz -w wms-backend`, which runs the suite under UTC, Asia/Ho_Chi_Minh and America/New_York.

### Optional integrations

- Replaced files are deleted only via `cleanupReplacedFile`, after the DB update; never delete by a URL from the client. Uploads are checked by magic bytes (`fileSignature.js`).
- Cloudflare R2 uploads: without `R2_*`, the upload endpoint returns 503 and everything else works. The DB stores only URLs.
- Telegram: disabled unless both `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set. The daily digest cron starts in `server.js`.

### Frontend

Feature-based (`src/features/{feature}/{pages,api,schemas,...}`, alias `@` → `src`). Server state is TanStack Query, forms are React Hook Form + Zod. Warehouse/product/supplier/customer pages are configurations of the shared `MasterDataListPage`. Pick records with `EntitySelect` (server-side search) plus `useEntityMap`, not a preloaded `limit: 100` list. Pass the mutation to `ConfirmDialog` so failures are shown.

## Project conventions

- `docs/` is maintained alongside code: each module has eight files in `docs/modules/{module}/`, and the required document structure and Definition of Done are in `docs/03-conventions.md`. Docs sometimes claim more than the code does (e.g. Swagger coverage, Staff permissions); verify against source.
- Out of scope unless explicitly requested (`docs/00-overview.md`): approval workflow, purchase/sales orders, barcode, realtime, multi-company, accounting, and others listed there.
- Master data is never hard-deleted; delete sets status `INACTIVE`.
