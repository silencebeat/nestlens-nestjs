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
}
