import type { DynamicModule } from '@nestjs/common';

export const NESTLENS_MODULE_OPTIONS = Symbol('NESTLENS_MODULE_OPTIONS');

export interface NestLensOptions {
  /** Base URL of the NestLens dashboard. */
  endpoint: string;
  /** Shared server-side ingestion token. */
  token: string;
  /** Stable target identifier configured in the dashboard. */
  targetId: string;
  metrics?: boolean;
  logs?: boolean;
  architecture?: boolean;
  flushIntervalMs?: number;
  requestTimeoutMs?: number;
  devtoolsPort?: number;
  devtoolsOrigin?: string;
  /** Expose the in-memory OpenAPI document through an authenticated NestLens endpoint. */
  swagger?: boolean;
}

/**
 * Async registration options. Use this to inject ConfigService or any other
 * application provider without adding @nestjs/config as a package dependency.
 */
export interface NestLensModuleAsyncOptions {
  imports?: DynamicModule['imports'];
  inject?: Array<string | symbol | Function>;
  useFactory: (...dependencies: any[]) => NestLensOptions | Promise<NestLensOptions>;
}

export interface NestLensModuleOptions {
  endpoint: string;
  token: string;
  targetId: string;
  metrics: boolean;
  logs: boolean;
  architecture: boolean;
  flushIntervalMs: number;
  requestTimeoutMs: number;
  devtoolsPort: number;
  devtoolsOrigin: string;
  swagger: boolean;
}
