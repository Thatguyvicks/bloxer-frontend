# Bloxer

A creator-first, Roblox-inspired multiplayer gaming platform. Players sign in with Google, discover and play games, and create their own 3D worlds in Bloxer Studio. Creators publish games, sell in-game items, track earnings and request payouts.

The repository is a complete, runnable monorepo: React web app + PWA + Capacitor Android shell, Node/Express API, standalone authoritative game servers, MongoDB persistence, optional Redis, Google OAuth, Paystack payments and Cloudinary (or local) asset storage.

> This is a working application, not a UI prototype. Buttons call real endpoints, the studio has a real 3D editor, games run on real Socket.IO game-server processes, and wallet balances are backed by an idempotent ledger. External services that require your own credentials are called out in [External service status](#external-service-status).

---

## Contents

- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Quick start (local development)](#quick-start-local-development)
- [Environment variables](#environment-variables)
- [Resource packs](#resource-packs)
- [Seed data](#seed-data)
- [Production build](#production-build)
- [Google OAuth setup](#google-oauth-setup)
- [Paystack setup](#paystack-setup)
- [Cloudinary and Redis](#cloudinary-and-redis)
- [Android / Capacitor](#android--capacitor)
- [Testing](#testing)
- [Implemented features](#implemented-features)
- [External service status](#external-service-status)
- [Security notes](#security-notes)
- [Known limitations](#known-limitations)
- [Troubleshooting](#troubleshooting)

---

## Architecture

```
┌──────────────────────────────┐       ┌──────────────────────────────┐
│  Web / PWA / Android shell   │       │  Bloxer Studio (R3F)         │
│  React + Vite + Tailwind     │       │  scene editor, rules, scripts│
│  Zustand + React Router      │       └──────────────┬───────────────┘
└───────────────┬──────────────┘                      │
                │ HTTPS REST + event socket           │ REST
                ▼                                     ▼
┌─────────────────────────────────────────────────────────────────────┐
│  API process (backend/src/index.ts)                                  │
│  Express + Socket.IO notifications at /realtime/notifications        │
│  Auth, profiles, social, discovery, studio projects, publishing,     │
│  wallet, Paystack webhooks, creator payouts, admin, moderation       │
│  Never runs game simulation loops.                                  │
└───────────────┬───────────────────────────────┬─────────────────────┘
                │ MongoDB                       │ internal HTTP
                ▼                               ▼
┌──────────────────────────────┐       ┌──────────────────────────────┐
│  MongoDB                     │       │  Game server process(es)     │
│  users, games, projects,     │◄──────┤  backend/src/game-servers    │
│  sessions, servers, ledger,  │       │  Socket.IO at /socket.io     │
│  payments, earnings, reports │       │  authoritative rooms, rules, │
│  audit logs, settings        │       │  sandboxed creator scripts   │
└──────────────────────────────┘       └──────────────────────────────┘
                │
        ┌───────┴────────┐
        │ Redis (optional)│  cache + pub/sub; in-process fallback if absent
        └────────────────┘
```

Key separation:

- **API process** handles authenticated CRUD, matchmaking, allocation, payments and admin. It never owns a gameplay loop.
- **Game server processes** are standalone HTTP + Socket.IO services registered through a secret-protected internal API. They are discoverable through the `GameServer` collection and optional Redis pub/sub.
- **Matchmaking** finds a heartbeat-fresh server with capacity, or asks a game server to create a new instance. Clients receive a short-lived instance JWT and connect directly to the game server.

## Repository layout

```
/frontend        React 18 + TypeScript + Vite + Tailwind + R3F + PWA + Capacitor
  src/pages      Login, Home, Discover, GameDetail, Player, Studio, Creator, Admin...
  src/studio     Zustand editor store, R3F viewport, TransformControls, panels
  src/player     In-game world, avatar interpolation, mobile input
  src/pwa        IndexedDB resource storage, resumable downloader, native filesystem
/backend         Node + Express + TypeScript + Mongoose + Socket.IO
  src/controllers, routes, services, models, middleware, validators
  src/game-servers   standalone authoritative game server + vm sandbox
  src/test           Vitest + Supertest integration tests
  assets             generated resource packs (WAV, PNG, GLB, JSON)
/shared          Shared TypeScript types, constants, stock asset catalog
/infrastructure  Asset/icon generation scripts
```

## Prerequisites

- **Node.js 20+** and npm 10+ (workspaces).
- **MongoDB 6+** running locally or a MongoDB Atlas connection string. A replica set is optional; when available, wallet operations use transactions, otherwise they use an atomic ledger-first fallback.
- **Redis** is optional. Without `REDIS_URL`, the API uses an in-process cache and skips pub/sub.
- **Google OAuth credentials** for sign-in.
- **Paystack** account/keys for top-ups and automated payouts (optional for local development; top-ups stay disabled without keys).
- For Android: Android Studio + Android SDK and a JDK. Building the web assets alone does not require the SDK.

## Quick start (local development)

```bash
# 1. Install all workspace dependencies
npm install

# 2. Configure secrets (the repository already contains local .env files,
#    which are gitignored). Review and update them for your machine.
#    backend/.env    - API, MongoDB, JWT, Google, Paystack, game server
#    frontend/.env   - VITE_API_URL, VITE_GOOGLE_CLIENT_ID, VITE_PAYSTACK_PUBLIC_KEY

# 3. Start MongoDB (example: local service)
sudo systemctl start mongod
# or: docker run -d --name bloxer-mongo -p 27017:27017 mongo:7

# 4. Build the shared package once (root scripts do this automatically too)
npm run build -w @bloxer/shared

# 5. Generate the PWA resource packs and icons if they are missing
npm run assets
npm run icons

# 6. Optional: seed labelled demo games/categories
npm run seed

# 7. Run API (:5000), game server (:5001) and web app (:5173) together
npm run dev
```

Open <http://localhost:5173>. The API health check is <http://localhost:5000/health>; the game server health check is <http://localhost:5001/health>.

Useful individual commands:

```bash
npm run dev:api    # API only
npm run dev:game   # game server only
npm run dev:web    # Vite dev server only
```

The first launch shows a resource gate that downloads the essential resource pack into IndexedDB (web/PWA) or the native filesystem (Android) with resumable chunk persistence and SHA-256 verification.

## Environment variables

The app validates configuration at startup and fails fast with a readable error if required values are missing.

### `backend/.env`

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | yes | `development`, `test` or `production`. Production enables secure cookies and stricter CORS. |
| `PORT` | yes | API port (default `5000`). |
| `MONGODB_URI` | yes | MongoDB connection string. |
| `JWT_SECRET` | yes | Access-token signing secret, minimum 24 characters. |
| `JWT_REFRESH_SECRET` | yes | Refresh-token signing secret, minimum 24 characters. |
| `GOOGLE_CLIENT_ID` | for Google login | Google OAuth web client id. |
| `GOOGLE_CLIENT_SECRET` | for Google login | Google OAuth web client secret. |
| `GOOGLE_CALLBACK_URL` | for Google login | Must match the authorized redirect URI, e.g. `http://localhost:5000/api/auth/google/callback`. |
| `PAYSTACK_SECRET_KEY` | for payments | Server-side Paystack secret key. Never expose to the client. |
| `PAYSTACK_PUBLIC_KEY` | for payments | Public key for completeness (client uses `VITE_PAYSTACK_PUBLIC_KEY`). |
| `PAYSTACK_WEBHOOK_SECRET` | optional | Optional separate webhook secret; falls back to `PAYSTACK_SECRET_KEY`. |
| `CLIENT_URL` | yes | Allowed web origin and OAuth redirect base (default `http://localhost:5173`). |
| `BACKEND_URL` | yes | Public API base used to build local upload URLs. |
| `REDIS_URL` | optional | Enables shared cache and pub/sub; otherwise in-process fallback. |
| `CLOUDINARY_CLOUD_NAME` | optional | Enables Cloudinary uploads when all three values are set. |
| `CLOUDINARY_API_KEY` | optional | Cloudinary API key. |
| `CLOUDINARY_API_SECRET` | optional | Cloudinary API secret. |
| `GAME_SERVER_PORT` | yes | Game server listen port (default `5001`). |
| `GAME_SERVER_REGION` | yes | Region label displayed in server lists. |
| `GAME_SERVER_URL` | yes | Internal reachable game server URL used by matchmaking. |
| `GAME_SERVER_PUBLIC_URL` | recommended | Public URL clients connect to (defaults to `GAME_SERVER_URL`). Set this behind a proxy. |
| `GAME_SERVER_SECRET` | yes | Shared secret for the game server internal API; minimum 8 characters. |
| `GAME_SERVER_POOL` | optional | Comma-separated game server URLs. If omitted, `GAME_SERVER_URL` is used. |
| `GAME_SERVER_EMBEDDED` | optional | Set `true` for a single-service deployment or `false` for a separate public game-server pool. In production, localhost-only targets automatically select embedded mode. |
| `ADMIN_EMAILS` | optional | Comma-separated emails promoted to administrator on first Google login. |

### `frontend/.env`

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | yes | API base URL, e.g. `http://localhost:5000`. |
| `VITE_GOOGLE_CLIENT_ID` | for Google login | Same web client id as the backend. |
| `VITE_PAYSTACK_PUBLIC_KEY` | optional | Paystack public key for client display/checkout flows. |
| `VITE_APP_NAME` | optional | Branding name (default `Bloxer`). |

> Both `.env` files are gitignored. Do not commit real secrets. Rotate the generated local JWT/game-server secrets before any public deployment.

## Resource packs

`npm run assets` regenerates `backend/assets/packs` with real binary content:

- `essential/` — engine manifest, stock asset catalog, default world/scene JSON, generated PNG textures, WAV audio, and valid GLB box meshes.
- `expansion/` — optional extra textures and audio.

The API exposes:

- `GET /api/assets/manifest` — versioned manifest with path, size, SHA-256 and MIME type per file.
- `GET /api/assets/packs` — pack summary.
- `GET /api/assets/file/*` — downloads a pack file with range support and path-traversal protection.
- `GET /api/assets` — combined stock + uploaded asset catalog.

The manifest is cached for 30 seconds; file responses are immutable and support HTTP range requests, which the resumable downloader uses.

## Seed data

`npm run seed` creates categories, platform settings, demo creators/games and demo projects. Demo content is explicitly labelled as demo, and demo users cannot sign in because they have no Google identity. Seeding is optional and safe to re-run (it is idempotent).

## Production build

```bash
npm install
npm run build          # shared -> backend -> frontend

# API
NODE_ENV=production node backend/dist/index.js

# Game server (one or more processes/machines)
NODE_ENV=production node backend/dist/game-servers/index.js
```

Serve `frontend/dist` from a static host or reverse proxy. Requirements:

- Route `/api/*` and `/uploads/*` to the API.
- Route `/realtime/*` Socket.IO traffic to the API (notifications).
- Game server clients connect directly to each game server's `/socket.io`; expose it publicly and set `GAME_SERVER_PUBLIC_URL`.
- Put the API and game servers behind TLS. Production refresh cookies are `Secure`.
- Set `CLIENT_URL` to the exact deployed web origin.
- Use a MongoDB replica set for transactional wallet operations (optional but recommended).
- Multiple API instances should share `REDIS_URL` for cache consistency and cross-instance pub/sub.
- Use `GAME_SERVER_POOL` to fan new instances across multiple game-server hosts.

### Railway deployment (API + game server)

Railway exposes one port per service. There are two supported layouts.

#### Option A — one service (recommended for a demo/small deployment)

Run the game server inside the API process:

- Start command: `npm run start -w @bloxer/backend`
- Build command: `npm run build -w @bloxer/shared && npm run build -w @bloxer/backend`
- Variables (in addition to the normal API variables):
  ```
  GAME_SERVER_EMBEDDED=true
  ```
- Leave `GAME_SERVER_POOL` unset (or remove it). It is ignored in embedded mode.
- Leave `GAME_SERVER_PUBLIC_URL` unset; the game server URL derives from `BACKEND_URL` (Railway's public API domain).
- Keep the service at **one replica**. Game instances live in that process's memory, so scaling horizontally would split matches across replicas.

The API mounts the game Socket.IO server on `/socket.io` and players connect to the same public domain as the API. This is the simplest setup and is enough for the demo games.

#### Option B — two services (recommended for scaling)

| Service | Start command |
| --- | --- |
| API | `npm run start -w @bloxer/backend` |
| Game server | `npm run start:gameserver -w @bloxer/backend` |

Build command for both: `npm run build -w @bloxer/shared && npm run build -w @bloxer/backend`.

On the game-server service:

- Generate a public domain (Railway → Settings → Networking). Clients connect directly to this domain over WebSocket.
- Give it the same `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GAME_SERVER_SECRET`, `CLIENT_URL` and `NODE_ENV=production` as the API.
- Leave `GAME_SERVER_PUBLIC_URL` unset to let it derive from `RAILWAY_PUBLIC_DOMAIN`, or set it explicitly to the generated public URL.
- The process binds Railway's injected `PORT` automatically; `GAME_SERVER_PORT` is only used when set explicitly (local development).

On the API service, point matchmaking at the game-server domain:

```
GAME_SERVER_POOL=https://<game-server-service-domain>
```

Set `GAME_SERVER_EMBEDDED=false` in this layout. A public pool remains on the separate-server path.

If the production API only has localhost game-server targets, it now automatically hosts game instances on the API service and returns the API's public URL to clients. Keep that service at one replica. The frontend itself is deployed separately (Netlify or another static host) and must be rebuilt after frontend changes.

## Google OAuth setup

1. Create an OAuth 2.0 **Web application** client in Google Cloud Console.
2. Add authorized JavaScript origins: `http://localhost:5173` (and your production web origin).
3. Add authorized redirect URI: `http://localhost:5000/api/auth/google/callback` (and the production API equivalent).
4. Put the client id/secret in `backend/.env`; put the client id in `frontend/.env` as `VITE_GOOGLE_CLIENT_ID`.
5. Restart the API. `GET /api/auth/config` reports whether Google is enabled.

Web sign-in uses Google Identity Services.

The Android/iOS app opens the deployed web app at `/login?native=1` in the system browser, signs in with the same Google Identity Services flow, then calls `POST /api/auth/native-handoff` to mint a one-time exchange code and returns through the `bloxer://auth` deep link. The app exchanges that code at `POST /api/auth/exchange` for an access token and native refresh token. This avoids relying on a server-side OAuth redirect URI, which must match an authorized URL in Google Cloud Console exactly.

If you prefer the server-side flow (`GET /api/auth/oauth/start?redirect=bloxer://auth`), the production URL used for `GOOGLE_CALLBACK_URL` must be registered as an authorized redirect URI in Google Cloud Console; otherwise Google returns `redirect_uri_mismatch`.

## Paystack setup

1. Add `PAYSTACK_SECRET_KEY` to `backend/.env`, and `VITE_PAYSTACK_PUBLIC_KEY` to `frontend/.env`.
2. Configure the webhook URL in Paystack: `https://your-api.example.com/api/wallet/webhook`.
3. Top-ups create a `Payment`, return a Paystack authorization URL, and are only credited after server-side verification. The webhook verifies the raw-body HMAC-SHA512 signature.
4. Credits use an idempotent ledger reference (`paystack:<reference>`), so client verification and webhook delivery cannot double-credit.
5. Creator payouts convert Blox earnings to NGN using the admin-configurable `bloxNgnRate`, hold earnings for `earningHoldDays`, and support Paystack transfers or manual approval.

Without Paystack keys, top-up initialization returns a clear “not configured” error and the rest of the platform still runs.

## Cloudinary and Redis

- **Cloudinary**: if all three Cloudinary variables are set, studio thumbnails and uploaded assets go to Cloudinary. Otherwise uploads are written to `backend/storage/uploads` and served from `/uploads` with content sniffing, immutable caching and path protection.
- **Redis**: if `REDIS_URL` is set, the API uses it for cache and optional pub/sub. If Redis is unavailable or unset, it falls back to an in-process store. Multi-instance deployments should configure Redis.

## Android / Capacitor

The web app is Capacitor-ready (`frontend/capacitor.config.ts`, app id `com.bloxer.app`).

The generated Android project lives in `frontend/android` and already includes the `bloxer://auth` OAuth deep-link intent filter.

```bash
cd frontend
npm run build
npx cap sync android

# Open in Android Studio (requires Android SDK)
npx cap open android

# Or build a debug APK from the CLI (requires Android SDK/Gradle)
cd android && ./gradlew assembleDebug
```

If the Android project is ever deleted, regenerate it with `npx cap add android` and re-add the `bloxer://auth` intent filter to `AndroidManifest.xml` (the generated project in this repository already has it). `npx cap add` itself does not require the Android SDK; compiling does.

Notes:

- Android build outputs, Gradle caches and copied web assets are gitignored. `frontend/ios` is not generated.
- A production APK must set `VITE_API_URL` and `VITE_GOOGLE_CLIENT_ID` at build time, and the backend must allow the Capacitor origins (the API already allows `capacitor://localhost`, `ionic://localhost`, `https://localhost`).
- The Android OAuth flow opens the system browser and returns through the `bloxer://auth` deep link; it does not rely on Google Identity Services inside the WebView.
- Native resource downloads use `@capacitor/filesystem` with resumable progress; web/PWA downloads use IndexedDB.

## Testing

```bash
npm test                      # builds shared, then runs backend integration tests
npm run test -w @bloxer/backend
```

The Vitest suite uses `mongodb-memory-server` and Supertest against the real Express app, with isolated collections between tests. It covers:

- Access-token profile access and unauthenticated rejection.
- Refresh-token rotation and replay detection that revokes all sessions.
- Project create/save/publish, public game detail, validation failures and ownership checks.
- Matchmaking against a heartbeat-fresh online server, session creation and leave handling.
- Wallet ledger idempotency for repeated references.
- Paystack webhook signature rejection and idempotent signed `charge.success` handling.
- Resource manifest, stock asset listing, file download and path-traversal rejection.

Type checking and builds:

```bash
npm run typecheck
npm run build
```

## Implemented features

### Accounts and social

- Google sign-in (web GIS and native system-browser exchange flow), JWT access tokens with rotating refresh tokens, replay detection, logout/revocation.
- Profiles, usernames, avatars, bios, onboarding, badges, roles (`player`, `creator`, `moderator`, `administrator`).
- Followers/following, friends (requests, accept/reject, removal, blocking), user search, recently played.
- Notifications (followers, likes, publications, earnings, purchases, friends, moderation) with real-time delivery over `/realtime/notifications`.

### Discovery and play

- Home feed, featured/popular/trending/recommended games, search, category filters, sorting, pagination.
- Game detail pages with likes, favorites, reviews/ratings, reports, creator info and live server list.
- Matchmaking: reuse a heartbeat-fresh instance with capacity, join by invite code, private servers, or create a new instance through a game server.
- Standalone game server with authoritative ticks, player state interpolation, chat, scores, rounds, collectibles, doors, checkpoints, kicks and disconnect cleanup.
- Creator logic rules and sandboxed scripts run only on game servers (worker thread + `vm`, empty env, no codegen, 50 ms limit, 32 MB heap).
- Mobile touch controls (joystick, jump, interact), full-screen player HUD, chat, scoreboard and round timer.

### Studio and publishing

- Real R3F 3D viewport with orbit controls, `TransformControls` translate/rotate/scale, grid, selection, multi-object operations, scene hierarchy.
- Primitive creation/editing, materials, transparency, physics/collision flags, lights, spawn pads, collectibles, checkpoints, doors, water, terrain, NPC/model placeholders.
- Stock asset catalog and generated packs; thumbnail capture/upload.
- Visual logic rules editor and creator script editor with syntax validation.
- Save/autosave, version history, restore, bounded scene budgets, thumbnail/description/category/publish validation.
- Publishing creates or updates a public game, syncs the scene/settings and notifies followers.
- Gemini AI creation/editing is integrated into Studio. It generates validated Bloxer `SceneData` using the existing stock catalogue, saves it as a normal owned project version, keeps recent AI conversation context, and rejects generated scripts. Studio playtest/save/version restore/publish continue to use the existing project pipeline.

### Economy

- Blox wallet with a ledger-first, reference-idempotent transaction model; Mongo transactions when available and atomic fallback otherwise.
- Paystack top-up initialization, server-side verification, raw-body webhook signature verification and idempotent crediting.
- In-game item purchases (passes/items/cosmetics/VIP/access), inventory grants, creator earnings with configurable commission, hold period and NGN conversion.
- Creator analytics: sales, gross/pending/available/paid earnings, payout history.
- Payout requests with bank details, minimum threshold validation, admin approval/rejection and Paystack transfers when configured.
- Admin economy overview, payment/payout review, settings for currency, packages, commission, FX rate, hold days, capacity and maintenance mode.
- Separate Bloxer AI Token balances, usage ledger and configurable database-backed operation pricing; initial package defaults are seeded into MongoDB and purchases use Paystack initialization, server verification and webhook handling.

### Platform

- PWA manifest, service worker precache, offline shell, asset metadata caching and resource file caching.
- Central appearance settings with eight built-in themes, system appearance detection, custom accent colors, instant CSS-variable switching, local persistence and authenticated MongoDB sync.
- First-launch resource gate with resumable chunked downloads, persisted progress and SHA-256 verification on web and native.
- Responsive dark UI with Framer Motion, accessible components, toasts and loading/error states.
- Security: Helmet, strict CORS, rate limits, Zod validation, role guards, raw webhook verification, audit logs, upload MIME sniffing, path-traversal protection, resource budgets and script sandboxing.
- Health endpoints for both services, graceful shutdown, periodic server reconciliation, stale session cleanup and mature-earnings release.

## External service status

| Service | Status in this repository | What you must provide |
| --- | --- | --- |
| MongoDB | Required and fully integrated. Integration tests run against a real in-memory MongoDB. | A running MongoDB URI. Redis is optional. |
| Google OAuth | Fully implemented. Live sign-in requires credentials. | Client id/secret, authorized origins and callback URL. |
| Paystack | Fully implemented (initialize, verify, webhook, payouts). Disabled when keys are absent. | Secret/public keys and webhook configuration. Live payments require a Paystack account. |
| Gemini | Backend generation/edit integration is implemented for the current Bloxer scene engine. Live generation requires a configured key. | Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in `backend/.env`; keep the key server-side. |
| Cloudinary | Implemented; local disk fallback is active. | Cloud name, API key and secret to use Cloudinary. |
| Redis | Implemented; in-process fallback is active. | `REDIS_URL` for multi-instance cache/pub-sub. |
| Android build | Capacitor project generated in `frontend/android` with all 9 plugins and the `bloxer://auth` deep link; web assets sync successfully. | Android Studio/SDK and a JDK to compile. Signing keys for release builds. |
| Email / SMS | Not included; notifications are in-app and real-time. | An email/SMS provider if you need out-of-band notifications. |
| App stores | Not included. | Store listings, signing and review processes. |

## Security notes

- Access tokens are short-lived and held in memory on the client; refresh tokens are HttpOnly cookies on web and secure native exchange tokens on Android.
- Rotating refresh tokens are stored hashed. Reusing a rotated token revokes every session for that account.
- Paystack webhooks are verified against the exact raw request body before JSON parsing.
- All request bodies pass through Zod schemas. Query values used in database filters are coerced to strings, and regex input is escaped.
- Role guards authenticate independently, so admin and creator routes cannot be reached without a valid access token.
- Uploads are extension-filtered, MIME-sniffed and stored outside the source tree; `/uploads` sets `X-Content-Type-Options: nosniff`.
- Creator scripts are syntax-checked on save and executed in a locked-down worker/VM sandbox only on game servers.

## Known limitations

These are deliberate scope boundaries, documented rather than hidden:

- **No production deployment is included** (no Terraform/Helm/Kubernetes manifests). The app runs natively or behind your own reverse proxy/process manager.
- **No email delivery**; passwordless Google is the only sign-in method.
- **No iOS platform** is generated. The web app is Capacitor-compatible and could be extended to iOS.
- **The Android project is generated but not compiled here** because this environment has no Android SDK; run the Gradle build locally or in CI.
- **Creator scripts are intentionally limited** to a small sandbox API; they are not arbitrary JavaScript with full engine access.
- **No automated anti-cheat** beyond server-authoritative movement validation and sandboxing.
- **Stock assets are original procedural primitives/generated packs**, not licensed third-party art.
- **Android build requires the Android SDK**; generating the platform folder does not require it, but compiling an APK does.
- **Live external flows require credentials.** Without Google keys, sign-in returns a clear configuration error; without Paystack keys, top-ups are disabled.
- **AI engine scope follows current runtime support.** Generated projects use static scene geometry and supported logic rules. Combat, health/damage, vehicle physics, shops/inventories, and moving platforms are not implemented; prompts requesting those receive an explicit limitation notice.
- **AI administration and appearance management are partial.** Admins can change generation/edit prices, packages and grant promotional tokens; the dashboard reports token and request usage. Gemini model controls, enable/disable and rate limits, free-token allowance settings, failed-request browsing, API cost estimates, and administrative theme management are not implemented.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| API exits with “Invalid environment configuration” | Check `backend/.env` against the table above; secrets must be at least 24 characters. |
| Google button reports not configured | Set `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` and `VITE_GOOGLE_CLIENT_ID`, then rebuild/restart. |
| `No game server is reachable` when joining | In production, localhost-only server targets use the embedded runtime; keep the API at one replica. For a separate game-server service, set `GAME_SERVER_EMBEDDED=false`, use its public URL in `GAME_SERVER_POOL`, and match `GAME_SERVER_SECRET`. |
| `Cookie "bloxer_rt" rejected (cross-site, SameSite)` | The web app and API are on different hosts. The API now emits `SameSite=None; Secure` for cross-site requests; rebuild/redeploy both and use HTTPS. For local development, point `VITE_API_URL` at the local API so the cookie is first-party. |
| Top-ups return “not configured” | Add Paystack keys and restart the API. |
| Resources fail to download | Run `npm run assets`, then verify `GET /api/assets/manifest` returns files. The client uses `/api/assets/file/*`. |
| Wallet operations fail on standalone MongoDB | Transactions need a replica set. The service automatically falls back to atomic non-transactional updates. |
| Tests cannot download MongoDB | `mongodb-memory-server` needs network access on first run, or a cached binary. Set `MONGOMS_*` environment variables to reuse an existing `mongod`. |
| CORS errors from a LAN/device URL | Add the exact origin to `CLIENT_URL` (and use HTTPS for production/Capacitor). |

---

Built as a full-stack reference implementation of a creator-driven multiplayer platform.
