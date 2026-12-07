import {
  DynamicModule,
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
  type Provider,
  type Type,
} from '@nestjs/common';
import {
  NESTLENS_MODULE_OPTIONS,
  type NestLensModuleAsyncOptions,
  type NestLensModuleOptions,
  type NestLensOptions,
} from './nestlens.options';
import { NestLensMetricsMiddleware } from './metrics/nestlens-metrics.middleware';
import { NestLensLogger } from './logger/nestlens.logger';
import { DevtoolsSnapshotController } from './devtools/devtools-snapshot.controller';
import { NestLensOpenApiController } from './swagger/nestlens-openapi.controller';
import { NestLensOpenApiService } from './swagger/nestlens-openapi.service';

@Module({})
export class NestLensModule implements NestModule {
  static forRoot(options: NestLensOptions): DynamicModule {
    const normalized = normalizeOptions(options);
    return createDynamicModule({
      providers: [{ provide: NESTLENS_MODULE_OPTIONS, useValue: normalized }],
      // Both optional routes are registered in sync and async modes. Each
      // controller enforces its feature flag and returns 503 while disabled.
      controllers: [DevtoolsSnapshotController, NestLensOpenApiController],
    });
  }

  /**
   * Register NestLens asynchronously, for example with ConfigService.
   *
   * NestLensModule.forRootAsync({
   *   imports: [ConfigModule],
   *   inject: [ConfigService],
   *   useFactory: (config: ConfigService) => ({
   *     endpoint: config.getOrThrow<string>('NESTLENS_URL'),
   *     token: config.getOrThrow<string>('NESTLENS_TOKEN'),
   *     targetId: config.getOrThrow<string>('NESTLENS_TARGET_ID'),
   *   }),
   * })
   */
  static forRootAsync(options: NestLensModuleAsyncOptions): DynamicModule {
    return createDynamicModule({
      imports: options.imports ?? [],
      controllers: [DevtoolsSnapshotController, NestLensOpenApiController],
      providers: [{
        provide: NESTLENS_MODULE_OPTIONS,
        useFactory: async (...dependencies: unknown[]) =>
          normalizeOptions(await options.useFactory(...dependencies)),
        inject: options.inject ?? [],
      }],
    });
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(NestLensMetricsMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}

function createDynamicModule(config: {
  imports?: DynamicModule['imports'];
  controllers: Type<unknown>[];
  providers: Provider[];
}): DynamicModule {
  return {
    module: NestLensModule,
    global: true,
    imports: config.imports,
    controllers: config.controllers,
    providers: [
      ...config.providers,
      NestLensMetricsMiddleware,
      NestLensLogger,
      NestLensOpenApiService,
    ],
    exports: [NestLensMetricsMiddleware, NestLensLogger, NestLensOpenApiService],
  };
}

function normalizeOptions(options: NestLensOptions): NestLensModuleOptions {
  if (!options || typeof options !== 'object') {
    throw new Error('NestLensModule registration requires an options object.');
  }

  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint);
  } catch {
    throw new Error('NestLens endpoint must be a valid absolute URL.');
  }

  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('NestLens endpoint cannot contain credentials, query parameters, or fragments.');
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
    swagger: options.swagger ?? false,
    flushIntervalMs,
    requestTimeoutMs,
    devtoolsPort,
    devtoolsOrigin: options.devtoolsOrigin ?? 'https://devtools.nestjs.com',
  };
}
