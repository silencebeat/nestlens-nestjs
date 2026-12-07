import {
  BadGatewayException,
  Controller,
  Get,
  Headers,
  Inject,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { NESTLENS_MODULE_OPTIONS, type NestLensModuleOptions } from '../nestlens.options';

/**
 * Authenticated, read-only bridge to the local NestJS Devtools graph snapshot.
 * No arbitrary path forwarding or Devtools interaction API is exposed.
 */
@Controller('nestlens/devtools')
export class DevtoolsSnapshotController {
  constructor(
    @Inject(NESTLENS_MODULE_OPTIONS) private readonly options: NestLensModuleOptions,
  ) {}

  @Get('snapshot')
  async getSnapshot(@Headers('authorization') authorization?: string): Promise<unknown> {
    if (!this.options.architecture) {
      throw new ServiceUnavailableException('NestLens architecture integration is disabled.');
    }

    const expectedToken = process.env.NESTLENS_DEVTOOLS_TOKEN || this.options.token;
    const suppliedToken = authorization?.startsWith('Bearer ')
      ? authorization.slice(7).trim() : '';
    const expected = Buffer.from(expectedToken);
    const supplied = Buffer.from(suppliedToken);

    if (!suppliedToken || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new UnauthorizedException();
    }

    const url = `http://127.0.0.1:${this.options.devtoolsPort}/inspector/graph/snapshot`;
    try {
      const upstream = await fetch(url, {
        method: 'GET',
        headers: {
          Origin: this.options.devtoolsOrigin,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
        cache: 'no-store',
        redirect: 'error',
      });
      if (!upstream.ok) throw new BadGatewayException(`NestJS Devtools returned HTTP ${upstream.status}`);
      return await upstream.json();
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new BadGatewayException('Unable to read the local NestJS Devtools snapshot.');
    }
  }
}
