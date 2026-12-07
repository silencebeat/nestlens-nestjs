# @nestlens/nestjs

NestLens integration for NestJS applications.

> Early development. This repository is a scaffold; do not use it in production or publish to npm until compatibility, tests, and security review are complete.

## Planned capabilities

- Aggregated HTTP metrics
- NestJS Logger forwarding
- Authenticated read-only NestJS Devtools snapshot proxy

## Planned installation

```bash
npm install @nestlens/nestjs
```

The package has not been published yet.

## Security principles

- Keep all tokens server-side.
- Telemetry is best-effort and must never block API requests.
- Do not capture request/response bodies, cookies, authorization headers, query strings, or user identifiers.
- Snapshot access must be opt-in, authenticated, GET-only, and restricted to loopback.
- Never expose the NestJS Devtools interaction endpoint or its introspection port publicly.

## License

MIT (proposed; confirm ownership and licensing before public release).
