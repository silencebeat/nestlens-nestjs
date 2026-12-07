import {
  Controller,
  Get,
  Headers,
  Inject,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { NESTLENS_MODULE_OPTIONS, type NestLensModuleOptions } from '../nestlens.options';
import { NestLensOpenApiService } from './nestlens-openapi.service';

/** Serves the application's in-memory OpenAPI document to NestLens securely. */
@Controller('nestlens')
export class NestLensOpenApiController {
  constructor(
    @Inject(NESTLENS_MODULE_OPTIONS) private readonly options: NestLensModuleOptions,
    private readonly openApi: NestLensOpenApiService,
  ) {}

  @Get('openapi')
  getOpenApi(@Headers('authorization') authorization?: string): unknown {
    if (!this.options.swagger) {
      throw new ServiceUnavailableException('NestLens Swagger integration is disabled.');
    }

    const expectedToken = process.env.NESTLENS_SWAGGER_TOKEN || this.options.token;
    const suppliedToken = authorization?.startsWith('Bearer ')
      ? authorization.slice(7).trim() : '';
    const expected = Buffer.from(expectedToken);
    const supplied = Buffer.from(suppliedToken);

    if (!suppliedToken || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new UnauthorizedException();
    }

    const document = this.openApi.getDocument();
    if (!document) {
      throw new ServiceUnavailableException(
        'OpenAPI document has not been registered. Call NestLensOpenApiService.setDocument() after SwaggerModule.createDocument().',
      );
    }

    return document;
  }
}
