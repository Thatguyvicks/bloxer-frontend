# Bloxer platform upgrade checklist

This is a phased implementation tracker. “Complete” means implemented and checked in this workspace; it does not imply production deployment or external service verification.

## Phase 0 — repository and compatibility audit

- [x] Map the frontend, backend, shared scene schema, game server, AI integration, Studio, publishing flow, and wallet/token system.
- [x] Confirm the current runtime is React Three Fiber / Three.js with a shared `SceneData` contract.
- [x] Confirm AI generation uses Gemini, validates against current engine capabilities, stores versions/history, and refunds reserved tokens on failures.
- [x] Make Gemini rate-limit handling perform one bounded retry; provider tests cover success, unavailable models, and rate limits.
- [x] Record current limitations: server-authoritative rules are limited to the declared rule schema; generated scripts are rejected; no background AI job runner or asset-generation provider is configured.

## Phase 1 — rendering and mobile player experience

- [x] Add Low / Medium / High / Ultra profiles and device-based Auto selection.
- [x] Make graphics quality user configurable and persist it on the device.
- [x] Apply quality settings to the actual Three.js player renderer, including pixel ratio, antialiasing, and shadows.
- [x] Respect each game's mobile-controls setting and add camera-look guidance for touch players.
- [x] Add quality-scaled rain, snow, and storm particles plus configurable time of day and a day/night cycle in gameplay and Studio preview.
- [x] Add an authored 2D side-view platform mode with orthographic gameplay/preview cameras, side-scrolling horizontal movement, jumping, collision checks, and a visible local character.
- [ ] Exercise profiles on real low-end and high-end devices and tune from measured frame times.
- [ ] Add terrain generation/detailing, storm lightning, reflections/ambient occlusion, and animated character models.

## Phase 2 — AI builder and project context

- [x] Add a structured per-request development plan and persistent project-specific AI context (engine summary, implemented systems/assets, previous AI changes, last request, and plan).
- [x] Retrieve saved AI context on edits and give current project JSON precedence when context may be stale.
- [x] Preserve existing project scripts byte-for-byte during AI scene edits; reject any model-generated script changes.
- [x] Add resumable/background generation jobs, client request idempotency, lease-based worker recovery, graceful shutdown for in-flight jobs, and visible stage progress in Studio.
- [ ] Add bounded project context (scripts, scene, assets, engine docs) to edit requests.
- [ ] Expand engine capabilities only alongside real runtime systems and validation.
- [x] Verify provider usage persistence, token reservation, duplicate-request idempotency, and failure refunds in integration tests; safely retry project-version finalization after a worker interruption.
- [ ] Add automatic build/runtime checks and only report checks that actually ran.
- [ ] Integrate asset generation only when a configured provider and safe import path exist.

## Phase 3 — Studio workflow

- [ ] Improve hierarchy, inspector, asset import, materials, lighting, and responsive panel workflows.
- [x] Make undo/redo cover scene objects, world settings, spawn, game settings, and project metadata; existing transform/duplicate controls remain connected to the same history.
- [x] Persist dirty Studio state in IndexedDB and offer recover/discard after reload; detect stale server baselines and require an explicit save before overwriting.
- [ ] Complete accessible tool feedback.
- [ ] Improve preview, console diagnostics, and project/version management.

## Phase 4 — product UI, accessibility, and performance

- [ ] Audit and improve all major routes with a consistent responsive design system.
- [ ] Add reduced-motion-aware transitions and consistent loading, error, and empty states.
- [ ] Profile client rendering and API/database hot paths; optimize measured bottlenecks.
- [x] Spatially index player floor-collision candidates to avoid scanning every collidable object each rendered frame.
- [ ] Review sandbox, authorization, rate limits, and asset handling against the expanded workflows.

## Phase 5 — verification and delivery

- [ ] Complete runtime/browser/device checks for graphics profiles, weather, touch controls, generation, and publishing.
- [ ] Verify generation, save/reopen, preview, publish, join, and mobile controls using real configured services where available.
- [ ] Report external services, environment variables, device testing, and remaining limitations.

### Workspace verification completed so far

- [x] `npm run typecheck`
- [x] `npm run build`
- [x] `npm test` (25 backend tests passed, including project memory, script preservation, and backwards-compatible scene defaults)
- [x] `npm test` after background job integration (28 backend tests passed; AI job queue, worker completion, duplicate request, project persistence, history, stale-save conflict, unpublished-game 404, instance-service 503, and instance-registration success are covered)
- [x] `npm run build` after graphics, environment, and 2D runtime changes
- [x] `npm run build` after full-state Studio undo/redo changes
- [x] Manually exercise Studio store undo/redo across world settings, game settings, and project metadata.
- [ ] Browser/device verification of graphics profiles and touch controls
- [ ] End-to-end AI generation and publishing against configured production providers
- [x] Add a join regression test proving a game-server 404 becomes API 503 while a missing/unpublished game remains API 404.
- [ ] Verify Railway game-server URL, `/internal/instances` deployment, and secret alignment from production environment/logs; this workspace cannot access Railway configuration.
