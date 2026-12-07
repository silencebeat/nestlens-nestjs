import {
  Inject,
  Injectable,
  type LoggerService,
  type OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { NESTLENS_MODULE_OPTIONS, type NestLensModuleOptions } from '../nestlens.options';

type Severity = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR' | 'FATAL';
interface LogEntry {
  id: string;
  timestamp: string;
  severity: Severity;
  message: string;
  context?: string;
  stack?: string;
}

@Injectable()
export class NestLensLogger implements LoggerService, OnModuleDestroy {
  private readonly buffer: LogEntry[] = [];
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(
    @Inject(NESTLENS_MODULE_OPTIONS) private readonly options: NestLensModuleOptions,
  ) {
    this.timer = setInterval(() => void this.flush(), 5_000);
    this.timer.unref?.();
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write('INFO', message, optionalParams);
    console.log(message, ...optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    const stack = typeof optionalParams[0] === 'string' && optionalParams[0].includes('\n')
      ? optionalParams[0] : undefined;
    this.write('ERROR', message, optionalParams, stack);
    console.error(message, ...optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write('WARNING', message, optionalParams);
    console.warn(message, ...optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write('DEBUG', message, optionalParams);
    console.debug(message, ...optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write('DEBUG', message, optionalParams);
    console.debug(message, ...optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write('FATAL', message, optionalParams);
    console.error(message, ...optionalParams);
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  private write(severity: Severity, message: unknown, params: unknown[], stack?: string): void {
    if (!this.options.logs) return;
    const text = redact(toText(message));
    const context = params.find((value) => typeof value === 'string' && value !== stack) as string | undefined;
    this.buffer.push({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      severity,
      message: text.slice(0, 8_000),
      context: context ? redact(context).slice(0, 200) : undefined,
      stack: stack ? redact(stack).slice(0, 12_000) : undefined,
    });
    if (this.buffer.length >= 100) void this.flush();
  }

  private async flush(): Promise<void> {
    if (!this.options.logs || this.buffer.length === 0) return;
    const batch = this.buffer.splice(0, 100);
    try {
      const response = await fetch(`${this.options.endpoint}/api/logs/ingest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetId: this.options.targetId, logs: batch }),
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      console.warn('[NestLens] log delivery failed:', safeErrorMessage(error));
    }
  }
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value) ?? String(value); } catch { return '[unserializable log value]'; }
}

function redact(value: string): string {
  return value
    .replace(/(authorization\s*[:=]\s*bearer\s+)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/((?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*)["']?[^\s"',;]+/gi, '$1[REDACTED]');
}

function safeErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
}
