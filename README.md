# @nestlens/nestjs

NestLens integration for NestJS applications: aggregated HTTP metrics, NestJS Logger forwarding, and an optional authenticated read-only architecture snapshot proxy.

> **Early development (0.1.0).** This package is not published to npm and is not production-ready. Validate it against a real NestJS application and complete the security review before releasing.

## Features

- Aggregated HTTP metrics sent to NestLens.
- NestJS `LoggerService` implementation that forwards logs and continues writing to the console.
- Optional, Bearer-authenticated `GET /nestlens/devtools/snapshot` proxy to the local NestJS Devtools graph snapshot.
- Best-effort telemetry: ingestion failures do not block application requests.

## Requirements

- Node.js 20 or newer.
- NestJS 12.
- Express adapter (Fastify is not supported by the current middleware).
- A NestLens dashboard with metrics/log ingestion endpoints configured.
- For architecture snapshots, NestJS Devtools must be installed and enabled separately.

## Installation

After the package is published:

```bash
npm install @nestlens/nestjs
```

Until then, clone this repository and build it locally.

## Quick start

Register the module once in your root application module. For static values, use `forRoot()`:

```typescript
NestLensModule.forRoot({
  endpoint: 'https://nestlens.example.com',
  token: 'your-server-side-token',
  targetId: 'my-api',
});
```

### Using ConfigService

Use `forRootAsync()` when configuration comes from `@nestjs/config` or another injected provider. NestLens does not require `@nestjs/config` as a dependency; it uses Nest's standard dependency injection:

```typescript
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestLensModule } from '@nestlens/nestjs';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    NestLensModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        endpoint: config.getOrThrow<string>('NESTLENS_URL'),
        token: config.getOrThrow<string>('NESTLENS_TOKEN'),
        targetId: config.getOrThrow<string>('NESTLENS_TARGET_ID'),
        metrics: config.get<string>('NESTLENS_METRICS_ENABLED') !== 'false',
        logs: config.get<string>('NESTLENS_LOGS_ENABLED') !== 'false',
        architecture: config.get<string>('NESTLENS_ARCHITECTURE_ENABLED') === 'true',
      }),
    }),
  ],
})
export class AppModule {}
```

The factory can be asynchronous and can inject any Nest provider through the `inject` array.

Server-side environment variables:

```env
NESTLENS_URL=https://your-nestlens-dashboard.example.com
NESTLENS_TOKEN=replace-with-a-long-random-secret
NESTLENS_TARGET_ID=my-api
```

The target ID and token must match the target and ingestion configuration in the dashboard. Never expose the token to browser code. Remote endpoints must use HTTPS; HTTP is accepted only for loopback development URLs.

## Application logger

To use the NestLens logger as the NestJS application logger:

```typescript
const app = await NestFactory.create(AppModule);
app.useLogger(app.get(NestLensLogger));
```

The logger continues writing to stdout/stderr and forwards NestJS Logger calls in batches. It does not capture arbitrary `console.log` calls or third-party library output.

## Architecture snapshot (opt-in)

Install and configure NestJS Devtools separately following its official documentation. Enable the snapshot proxy:

```typescript
NestLensModule.forRoot({
  endpoint: process.env.NESTLENS_URL!,
  token: process.env.NESTLENS_TOKEN!,
  targetId: process.env.NESTLENS_TARGET_ID!,
  architecture: true,
  devtoolsPort: 8000,
});
```

The package adds this endpoint to your NestJS API:

```http
GET /nestlens/devtools/snapshot
Authorization: Bearer <token>
```

The proxy only forwards to `127.0.0.1:<devtoolsPort>/inspector/graph/snapshot`. It does not accept arbitrary URLs or paths and does not expose the Devtools interaction endpoint. The Devtools introspection port must remain private and must not be exposed through public ingress.

For stronger isolation, configure a dedicated `NESTLENS_DEVTOOLS_TOKEN` secret in the application environment. When this variable is absent, the module token is used for the snapshot route.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `endpoint` | required | Base URL of the NestLens dashboard |
| `token` | required | Server-side ingestion token |
| `targetId` | required | Target ID configured in NestLens |
| `metrics` | `true` | Enable HTTP metrics collection |
| `logs` | `true` | Enable NestJS log forwarding |
| `architecture` | `false` | Register the authenticated snapshot proxy |
| `flushIntervalMs` | `10000` | Metrics batch interval |
| `requestTimeoutMs` | `5000` | HTTP delivery and snapshot timeout |
| `devtoolsPort` | `8000` | Local NestJS Devtools port |
| `devtoolsOrigin` | NestJS Devtools URL | Origin sent to the local Devtools server |

## Data collection

Metrics include HTTP method, normalized route, request count, HTTP 5xx count, aggregate duration, and up to 200 latency samples per endpoint per batch.

The SDK does not intentionally collect request/response bodies, query strings, headers, cookies, or user identifiers.

Logs contain the message, timestamp, severity, context, and an optional stack trace. A basic redaction pass is applied, but it is not comprehensive. **Do not log credentials, access tokens, personal information, or request/response payloads.**

## Development

```bash
npm install
npm run typecheck
npm run build
```

The CI workflow runs type checking and build validation. Automated behavior/security tests are still required before a stable release.

## License

MIT is proposed for the SDK. Confirm ownership and third-party licensing before making the repository public or publishing the package.
