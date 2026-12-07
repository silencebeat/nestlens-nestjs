import {
  DynamicModule,
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { NESTLENS_MODULE_OPTIONS, type NestLensModuleOptions, type NestLensOptions } from './nestlens.options';
import { NestLensMetricsMiddleware } from './metrics/nestlens-metrics.middleware';
import { NestLensLogger } from './logger/nestlens.logger';
import { DevtoolsSnapshotController } from './devtools/devtools-snapshot.controller';

@Module({})
export class NestLensModule implements NestModule {
  static forRoot(options: NestLensOptions): DynamicModule {
    const normalized = normalizeOptions(options);

    return {
      module: NestLensModule,
      global: true,
      controllers: normalized.architecture ? [DevtoolsSnapshotController] : [],
      providers: [
        { provide: NESTLENS_MODULE_OPTIONS, useValue: normalized },
        NestLensMetricsMiddleware,
        NestLensLogger,
      ],
      exports: [NestLensMetricsMiddleware, NestLensLogger],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(NestLensMetricsMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}

function normalizeOptions(options: NestLensOptions): NestLensModuleOptions {
  if (!options || typeof options !== 'object') {
    throw new Error('NestLensModule.forRoot requires an options object.');
  }

  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint);
  } catch {
    throw new Error('NestLens endpoint must be a valid absolute URL.');
  }

  const isLoopback = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && isLoopback)) {
    throw new Error('NestLens endpoint must use HTTPS. HTTP is allowed only for loopback development URLs.');
  }

  if (!options.token?.trim()) throw new Error('NestLens token is required.');
  if (!options.targetId?.trim()) throw new Error('NestLens targetId is required.');

  const flushIntervalMs = options.flushIntervalMs ?? 10_000;
  const requestTimeoutMs = options.requestTimeoutMs ?? 5_000;
  const devtoolsPort = options.devtoolsPort ?? 8000;
  if (!Number.isInteger(flushIntervalMs) || flushIntervalMs < 1_000) {
    throw new Error('flushIntervalMs must be an integer of at least 1000.');
  }
  if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 500 || requestTimeoutMs > 60_000) {
    throw new Error('requestTimeoutMs must be an integer between 500 and 60000.');
  }
  if (!Number.isInteger(devtoolsPort) || devtoolsPort < 1 || devtoolsPort > 65535) {
    throw new Error('devtoolsPort must be a valid TCP port.');
  }

  return {
    endpoint: endpoint.toString().replace(/\/$/, ''),
    token: options.token,
    targetId: options.targetId,
    metrics: options.metrics ?? true,
    logs: options.logs ?? true,
    architecture: options.architecture ?? false,
    flushIntervalMs,
    requestTimeoutMs,
    devtoolsPort,
    devtoolsOrigin: options.devtoolsOrigin ?? 'https://devtools.nestjs.com',
  };
}
