import {
  Inject,
  Injectable,
  Logger,
  type NestMiddleware,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { NESTLENS_MODULE_OPTIONS, type NestLensModuleOptions } from '../nestlens.options';

interface EndpointBucket {
  method: string;
  route: string;
  requestCount: number;
  errorCount: number;
  durationTotalMs: number;
  latencySamples: number[];
}

@Injectable()
export class NestLensMetricsMiddleware implements NestMiddleware, OnModuleDestroy {
  private readonly logger = new Logger(NestLensMetricsMiddleware.name);
  private readonly buckets = new Map<string, EndpointBucket>();
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(
    @Inject(NESTLENS_MODULE_OPTIONS) private readonly options: NestLensModuleOptions,
  ) {
    this.timer = setInterval(() => void this.flush(), this.options.flushIntervalMs);
    this.timer.unref?.();
  }

  use(request: Request, response: Response, next: NextFunction): void {
    if (!this.options.metrics) return next();

    const startedAt = process.hrtime.bigint();
    response.once('finish', () => {
      const routePath = request.route?.path;
      const route = typeof routePath === 'string'
        ? `${request.baseUrl || ''}${routePath}`
        : normalizePath(request.path);
      const method = request.method.toUpperCase();
      const key = `${method} ${route}`;
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const bucket = this.buckets.get(key) ?? {
        method, route, requestCount: 0, errorCount: 0, durationTotalMs: 0, latencySamples: [],
      };

      bucket.requestCount += 1;
      if (response.statusCode >= 500) bucket.errorCount += 1;
      bucket.durationTotalMs += durationMs;
      if (bucket.latencySamples.length < 200) {
        bucket.latencySamples.push(Math.round(durationMs * 100) / 100);
      }
      this.buckets.set(key, bucket);
    });

    next();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  private async flush(): Promise<void> {
    if (!this.options.metrics || this.buckets.size === 0) return;
    const batch = [...this.buckets.values()];
    this.buckets.clear();

    try {
      const response = await fetch(`${this.options.endpoint}/api/metrics/ingest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          targetId: this.options.targetId,
          capturedAt: new Date().toISOString(),
          metrics: batch,
        }),
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      this.logger.warn(`Metrics delivery failed: ${safeErrorMessage(error)}`);
    }
  }
}

function normalizePath(path: string): string {
  return path.split('/').map((segment) =>
    /^[0-9]+$/.test(segment) || /^[0-9a-f-]{8,}$/i.test(segment) ? ':id' : segment,
  ).join('/');
}

function safeErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
}
