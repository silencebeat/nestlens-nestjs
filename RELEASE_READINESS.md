# NestLens SDK — Release Readiness Audit

**Repository:** `silencebeat/nestlens-nestjs`  
**Audited ref:** `main`  
**Audit branch:** `chore/release-readiness-audit`  
**Package version:** `0.1.0`  
**Audit type:** Static source review plus authored Node.js test suite. The test suite has not been executed in this environment; no runtime integration test, npm pack, dependency scan, or penetration test was performed.

## Executive summary

The SDK has a working initial integration shape: metrics middleware, optional NestJS logger forwarding, an authenticated OpenAPI endpoint, and an authenticated read-only Devtools snapshot proxy. The GigFlex integration has been manually exercised by the maintainer.

**Release recommendation: HOLD public npm release.** This branch adds an initial 13-case automated test suite and CI execution, but those tests have not yet been run and HTTP-level integration/failure-path coverage, package-artifact verification, and a release pipeline remain outstanding.

## Implementation update on this branch

- Added a Node.js built-in test suite covering sync/async module registration consistency, async factory injection, option validation, OpenAPI and snapshot Bearer authentication, disabled-feature behavior, metrics route normalization/aggregation, and basic logger redaction.
- Added `npm test` and included it in CI.
- Made `forRoot()` and `forRootAsync()` register the same optional controllers. The controllers enforce feature flags and return HTTP 503 while disabled.
- Rejected endpoint URLs containing embedded credentials, query parameters, or fragments.
- Standardized authentication across telemetry, OpenAPI, and architecture snapshot endpoints on the single `token` option (`NESTLENS_TOKEN` in the documented environment configuration). Legacy per-feature environment overrides are ignored.
- Updated README instructions for running the test suite and clarified disabled-route behavior.

These changes are authored but have **not yet been run**. CI results must be reviewed before treating the findings as verified fixes.

## Findings

### P1 — Automated test coverage is still incomplete and unverified

**Evidence**
- This branch adds `test/release-readiness.test.cjs` and an `npm test` script; neither has been executed in this environment.
- The suite currently tests selected module/controller/middleware behaviors, but does not boot a real NestJS HTTP application.

**Risk**
- Token authorization, feature flags, middleware behavior, logger redaction, batching, shutdown flush, and upstream failures can regress without detection.
- A successful manual GigFlex test does not cover invalid credentials, disabled features, timeouts, or malformed configuration.

**Required before release**
- Run the new suite in CI and fix any failures.
- Add HTTP-level integration tests using a minimal NestJS application for `forRoot` and `forRootAsync`.
- Add coverage for 502 upstream errors, timeouts, dashboard delivery failures, graceful shutdown, and ensuring telemetry failures never block application requests.

### P1 — `forRootAsync()` optional controller registration (addressed in this branch)

**Original issue**
- `forRoot()` conditionally included controllers while `forRootAsync()` always included both `DevtoolsSnapshotController` and `NestLensOpenApiController`.

**Change in this branch**
- Both registration modes now register the same controllers. Each controller enforces its feature flag and returns HTTP 503 when disabled.

**Remaining verification**
- The authored test checks that both dynamic modules expose the same controller list and that async factory options are normalized. It has not yet been executed.
- Confirm the behavior in an actual NestJS HTTP application before release.

### P2 — Endpoint URL validation (addressed in this branch)

**Evidence**
- `normalizeOptions()` now rejects URL username/password, query parameters, and fragments in addition to enforcing HTTPS except loopback HTTP.

**Remaining verification**
- Tests for the rejected URL components and loopback/remote HTTP behavior have been authored but not executed.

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

- [ ] New unit tests pass in CI and cover option validation, auth, feature flags, redaction, and route normalization.
- [ ] HTTP integration tests cover Express NestJS applications with both `forRoot()` and `forRootAsync()`.
- [ ] Failure-path tests cover dashboard unavailable, timeout, 401/403/502, and graceful shutdown.
- [ ] CI passes tests, typecheck, build, and package-artifact verification.
- [ ] Supported Node.js/NestJS matrix is explicit and tested.
- [ ] README examples are exercised against the released package artifact.
- [ ] License and package ownership are confirmed.
- [ ] Versioning and npm publish workflow are configured and protected.

## Audit limitations

This document is a static review of the repository contents on `main`. It is not a penetration test, dependency vulnerability scan, or runtime verification. No claims are made that the build, tests, or npm packaging currently pass. The existing manual GigFlex integration is useful evidence of basic compatibility, but it does not replace the release gates above.
