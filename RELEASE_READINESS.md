# NestLens SDK — Release Readiness Audit

**Repository:** `silencebeat/nestlens-nestjs`  
**Audited ref:** `main`  
**Audit branch:** `chore/release-readiness-audit`  
**Package version:** `0.1.0`  
**Audit type:** Static source/configuration review. No local install, build, runtime test, or security test was executed as part of this audit.

## Executive summary

The SDK has a working initial integration shape: metrics middleware, optional NestJS logger forwarding, an authenticated OpenAPI endpoint, and an authenticated read-only Devtools snapshot proxy. The GigFlex integration has been manually exercised by the maintainer.

**Release recommendation: HOLD public npm release.** The package README already describes the package as early development and not production-ready. The current repository does not yet provide automated behavioral/security coverage or a release pipeline.

## Findings

### P1 — No automated tests for security-sensitive and runtime behavior

**Evidence**
- No test files or test script are present in `package.json`.
- CI only runs `npm run typecheck` and `npm run build`.

**Risk**
- Token authorization, feature flags, middleware behavior, logger redaction, batching, shutdown flush, and upstream failures can regress without detection.
- A successful manual GigFlex test does not cover invalid credentials, disabled features, timeouts, or malformed configuration.

**Required before release**
- Add unit tests for option validation, OpenAPI token authentication, snapshot token authentication, feature flags, metrics route normalization, and logger redaction.
- Add integration tests using a minimal NestJS application for `forRoot` and `forRootAsync`.
- Test HTTP 401/503/502 behavior and ensure protected endpoints never return documents/snapshots without valid Bearer tokens.

### P1 — `forRootAsync()` registers both optional controllers unconditionally

**Evidence**
- `src/nestlens.module.ts`: `forRoot()` conditionally includes controllers based on normalized `architecture` and `swagger`.
- `forRootAsync()` always includes both `DevtoolsSnapshotController` and `NestLensOpenApiController`.
- The controllers currently return HTTP 503 when their corresponding feature flag is false.

**Risk**
- Async and sync registration have different route-registration behavior.
- Disabled features still appear as registered routes under `forRootAsync()`, which is surprising and can confuse route discovery/security reviews.

**Required before release**
- Make sync/async registration semantics explicit and consistent. If Nest's dynamic-module lifecycle prevents conditionally adding controllers after an async factory resolves, document that routes remain registered but return 503, or redesign registration so disabled endpoints are not mounted.
- Add tests for both registration modes and each feature-flag combination.

### P2 — Endpoint URL validation is incomplete

**Evidence**
- `normalizeOptions()` validates that the endpoint is an absolute URL and enforces HTTPS except loopback HTTP.
- It does not reject URL username/password, query parameters, or fragments.

**Risk**
- Misconfigured credentials or query strings can be embedded in the configured base URL and reused in telemetry requests.
- This increases the chance of secrets being retained in configuration, logs, or diagnostics.

**Required before release**
- Reject endpoint URLs containing username/password, query, or fragment components.
- Add tests for valid HTTPS, loopback HTTP, remote HTTP rejection, and each rejected URL component.

### P2 — Telemetry delivery is best-effort and drops failed batches

**Evidence**
- `src/metrics/nestlens-metrics.middleware.ts`: buckets are cleared before the HTTP request; failed delivery is logged and the batch is discarded.
- `src/logger/nestlens.logger.ts`: log entries are removed from the buffer before delivery; failed delivery is logged and entries are discarded.

**Risk**
- Temporary network or dashboard outages result in permanent telemetry loss.
- This is acceptable for a low-overhead best-effort agent only if the behavior and operational trade-off are explicit.

**Required before release**
- Keep the default non-blocking behavior, but document at-most-once/best-effort delivery clearly.
- Add tests proving application requests are not blocked by telemetry failures.
- Consider a bounded retry strategy only if it can remain memory-bounded and cannot delay application requests.

### P2 — Logger redaction is heuristic, not comprehensive

**Evidence**
- `src/logger/nestlens.logger.ts` redacts a limited set of key/value patterns for authorization, password, secret, token, and API key.
- The README already warns that redaction is basic and users must not log credentials or personal data.

**Risk**
- Nested JSON, alternate credential formats, URL query parameters, and arbitrary secrets may pass through.
- The logger also forwards the original message to console output, as expected for a console-preserving NestJS logger; the SDK cannot sanitize logs already emitted elsewhere.

**Required before release**
- Add representative redaction tests and document that redaction is defense-in-depth, not a guarantee.
- Do not claim that the SDK prevents sensitive data from being logged.
- Keep the explicit user responsibility not to log secrets, tokens, personal information, or request/response payloads.

### P2 — Package compatibility and publish metadata need verification

**Evidence**
- `package.json` declares Node.js >=20 and NestJS 12 peer dependencies.
- The README states Express adapter support only.
- There is no lockfile in the repository and no npm release workflow was found in the reviewed paths.
- The package is version `0.1.0` and the README says it is not yet published.

**Risk**
- Consumers may assume broader NestJS/adapter compatibility than has been validated.
- A publish without a reproducible release process can ship an unverified artifact.

**Required before release**
- Decide and document the supported Node.js and NestJS version matrix.
- Test the packed npm artifact, not only the source tree.
- Verify the contents of `npm pack --dry-run`, declaration output, CommonJS entrypoint, and package exports.
- Add a release workflow with version/tag checks and CI gating.
- Confirm the MIT license file and ownership/third-party licensing before publication.

## Existing positive controls

- OpenAPI endpoint uses Bearer authentication and constant-time comparison after checking token length.
- Snapshot proxy uses a fixed loopback destination and fixed path; it does not accept arbitrary URLs or paths.
- Snapshot proxy uses an upstream timeout and rejects redirects.
- Metrics/log delivery uses timeouts and does not await telemetry inside the request middleware.
- Remote dashboard endpoints require HTTPS; loopback HTTP is allowed for local development.
- Package exports are restricted to the package root and published files are limited to `dist`, `README.md`, and `LICENSE`.

## Release gates

Do not publish a stable release until all of the following are true:

- [ ] Unit tests cover option validation, auth, feature flags, redaction, and route normalization.
- [ ] Integration tests cover Express NestJS applications with both `forRoot()` and `forRootAsync()`.
- [ ] Failure-path tests cover dashboard unavailable, timeout, 401/403, and graceful shutdown.
- [ ] CI runs tests, typecheck, build, and package-artifact verification.
- [ ] Supported Node.js/NestJS matrix is explicit and tested.
- [ ] README examples are exercised against the released package artifact.
- [ ] License and package ownership are confirmed.
- [ ] Versioning and npm publish workflow are configured and protected.

## Audit limitations

This document is a static review of the repository contents on `main`. It is not a penetration test, dependency vulnerability scan, or runtime verification. No claims are made that the build, tests, or npm packaging currently pass. The existing manual GigFlex integration is useful evidence of basic compatibility, but it does not replace the release gates above.
