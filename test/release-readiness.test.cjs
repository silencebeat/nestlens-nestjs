const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const {
  NestLensModule,
  NESTLENS_MODULE_OPTIONS,
  NestLensOpenApiService,
  DevtoolsSnapshotController,
  NestLensMetricsMiddleware,
} = require('../dist');
const { NestLensOpenApiController } = require('../dist/swagger/nestlens-openapi.controller');

const baseOptions = {
  endpoint: 'https://nestlens.example.test',
  token: 'module-token',
  targetId: 'gigflex',
};

function statusOf(error) {
  return error && typeof error.getStatus === 'function' ? error.getStatus() : undefined;
}

test('sync and async registration expose the same optional controller routes', async () => {
  const syncModule = NestLensModule.forRoot(baseOptions);
  const asyncModule = NestLensModule.forRootAsync({
    useFactory: async () => baseOptions,
  });

  const expected = [DevtoolsSnapshotController, NestLensOpenApiController];
  assert.deepEqual(syncModule.controllers, expected);
  assert.deepEqual(asyncModule.controllers, expected);

  const optionsProvider = asyncModule.providers.find(
    (provider) => provider.provide === NESTLENS_MODULE_OPTIONS,
  );
  const normalized = await optionsProvider.useFactory();
  assert.equal(normalized.architecture, false);
  assert.equal(normalized.swagger, false);
});

test('forRootAsync passes injected dependencies to the options factory', async () => {
  const asyncModule = NestLensModule.forRootAsync({
    inject: ['CONFIG'],
    useFactory: (config) => ({ ...baseOptions, targetId: config.targetId }),
  });
  const optionsProvider = asyncModule.providers.find(
    (provider) => provider.provide === NESTLENS_MODULE_OPTIONS,
  );

  const normalized = await optionsProvider.useFactory({ targetId: 'from-config' });
  assert.equal(normalized.targetId, 'from-config');
});

test('rejects endpoint credentials, query parameters, and fragments', () => {
  for (const endpoint of [
    'https://user:password@nestlens.example.test',
    'https://nestlens.example.test?token=secret',
    'https://nestlens.example.test#fragment',
  ]) {
    assert.throws(
      () => NestLensModule.forRoot({ ...baseOptions, endpoint }),
      /cannot contain credentials, query parameters, or fragments/,
    );
  }
});

test('rejects remote HTTP endpoints but allows loopback HTTP', () => {
  assert.throws(
    () => NestLensModule.forRoot({ ...baseOptions, endpoint: 'http://nestlens.example.test' }),
    /must use HTTPS/,
  );
  assert.doesNotThrow(
    () => NestLensModule.forRoot({ ...baseOptions, endpoint: 'http://127.0.0.1:3000' }),
  );
});

test('validates required tokens and numeric options', () => {
  assert.throws(
    () => NestLensModule.forRoot({ ...baseOptions, token: '  ' }),
    /token is required/,
  );
  assert.throws(
    () => NestLensModule.forRoot({ ...baseOptions, flushIntervalMs: 10 }),
    /flushIntervalMs/,
  );
  assert.throws(
    () => NestLensModule.forRoot({ ...baseOptions, requestTimeoutMs: 100_000 }),
    /requestTimeoutMs/,
  );
});

test('OpenAPI endpoint rejects missing and incorrect Bearer tokens', () => {
  const service = new NestLensOpenApiService();
  service.setDocument({ openapi: '3.0.0', paths: {} });
  const controller = new NestLensOpenApiController(
    { ...baseOptions, swagger: true },
    service,
  );

  assert.throws(() => controller.getOpenApi(), (error) => statusOf(error) === 401);
  assert.throws(
    () => controller.getOpenApi('Bearer wrong-token'),
    (error) => statusOf(error) === 401,
  );
});

test('OpenAPI endpoint uses the shared module token even when a legacy override is present', () => {
  const previous = process.env.NESTLENS_SWAGGER_TOKEN;
  process.env.NESTLENS_SWAGGER_TOKEN = 'legacy-different-token';
  try {
    const service = new NestLensOpenApiService();
    const document = { openapi: '3.0.0', paths: {} };
    service.setDocument(document);
    const controller = new NestLensOpenApiController({ ...baseOptions, swagger: true }, service);
    assert.deepEqual(controller.getOpenApi('Bearer module-token'), document);
    assert.throws(() => controller.getOpenApi('Bearer legacy-different-token'), (error) => statusOf(error) === 401);
  } finally {
    if (previous === undefined) delete process.env.NESTLENS_SWAGGER_TOKEN;
    else process.env.NESTLENS_SWAGGER_TOKEN = previous;
  }
});

test('OpenAPI endpoint returns the in-memory document for a valid Bearer token', () => {
  const service = new NestLensOpenApiService();
  const document = { openapi: '3.0.0', paths: { '/health': { get: {} } } };
  service.setDocument(document);
  const controller = new NestLensOpenApiController(
    { ...baseOptions, swagger: true },
    service,
  );

  assert.deepEqual(controller.getOpenApi('Bearer module-token'), document);
});

test('OpenAPI endpoint returns 503 when disabled or document is not registered', () => {
  const service = new NestLensOpenApiService();
  const disabled = new NestLensOpenApiController(
    { ...baseOptions, swagger: false },
    service,
  );
  const missingDocument = new NestLensOpenApiController(
    { ...baseOptions, swagger: true },
    service,
  );

  assert.throws(
    () => disabled.getOpenApi('Bearer module-token'),
    (error) => statusOf(error) === 503,
  );
  assert.throws(
    () => missingDocument.getOpenApi('Bearer module-token'),
    (error) => statusOf(error) === 503,
  );
});

test('snapshot endpoint rejects invalid tokens before making an upstream request', async () => {
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };

  try {
    const controller = new DevtoolsSnapshotController({
      ...baseOptions,
      architecture: true,
      devtoolsPort: 8000,
      requestTimeoutMs: 1000,
    });
    await assert.rejects(
      controller.getSnapshot('Bearer wrong-token'),
      (error) => statusOf(error) === 401,
    );
    assert.equal(called, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('snapshot endpoint uses the shared module token even when a legacy override is present', async () => {
  const previous = process.env.NESTLENS_DEVTOOLS_TOKEN;
  process.env.NESTLENS_DEVTOOLS_TOKEN = 'legacy-different-token';
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ nodes: [], edges: [] }), { status: 200 });
  try {
    const controller = new DevtoolsSnapshotController({ ...baseOptions, architecture: true, devtoolsPort: 8000, requestTimeoutMs: 1000 });
    assert.deepEqual(await controller.getSnapshot('Bearer module-token'), { nodes: [], edges: [] });
    await assert.rejects(controller.getSnapshot('Bearer legacy-different-token'), (error) => statusOf(error) === 401);
  } finally {
    global.fetch = originalFetch;
    if (previous === undefined) delete process.env.NESTLENS_DEVTOOLS_TOKEN;
    else process.env.NESTLENS_DEVTOOLS_TOKEN = previous;
  }
});

test('snapshot endpoint uses the fixed local Devtools URL with a valid token', async () => {
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ nodes: [], edges: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  try {
    const controller = new DevtoolsSnapshotController({
      ...baseOptions,
      architecture: true,
      devtoolsPort: 8123,
      requestTimeoutMs: 1000,
    });
    const result = await controller.getSnapshot('Bearer module-token');
    assert.equal(requestedUrl, 'http://127.0.0.1:8123/inspector/graph/snapshot');
    assert.deepEqual(result, { nodes: [], edges: [] });
  } finally {
    global.fetch = originalFetch;
  }
});

test('metrics middleware normalizes identifier path segments and flushes aggregate data', async () => {
  const originalFetch = global.fetch;
  let requestBody;
  global.fetch = async (_url, init) => {
    requestBody = JSON.parse(init.body);
    return new Response(null, { status: 204 });
  };

  const middleware = new NestLensMetricsMiddleware({
    ...baseOptions,
    metrics: true,
    logs: false,
    architecture: false,
    swagger: false,
    flushIntervalMs: 60_000,
    requestTimeoutMs: 1000,
    devtoolsPort: 8000,
    devtoolsOrigin: 'https://devtools.nestjs.com',
  });

  try {
    const response = new EventEmitter();
    response.statusCode = 500;
    let nextCalled = false;
    middleware.use(
      {
        method: 'GET',
        path: '/users/12345678/orders/42',
        baseUrl: '',
        route: undefined,
      },
      response,
      () => { nextCalled = true; },
    );

    assert.equal(nextCalled, true);
    response.emit('finish');
    await middleware.onModuleDestroy();

    assert.equal(requestBody.targetId, 'gigflex');
    assert.equal(requestBody.metrics.length, 1);
    assert.equal(requestBody.metrics[0].method, 'GET');
    assert.equal(requestBody.metrics[0].route, '/users/:id/orders/:id');
    assert.equal(requestBody.metrics[0].requestCount, 1);
    assert.equal(requestBody.metrics[0].errorCount, 1);
  } finally {
    global.fetch = originalFetch;
  }
});


test('snapshot endpoint returns 503 when the architecture feature is disabled', async () => {
  const controller = new DevtoolsSnapshotController({
    ...baseOptions,
    architecture: false,
    devtoolsPort: 8000,
    requestTimeoutMs: 1000,
  });
  await assert.rejects(
    controller.getSnapshot('Bearer module-token'),
    (error) => statusOf(error) === 503,
  );
});

test('logger redacts common credential assignments before buffering', async () => {
  const { NestLensLogger } = require('../dist');
  const logger = new NestLensLogger({
    ...baseOptions,
    metrics: false,
    logs: true,
    architecture: false,
    swagger: false,
    flushIntervalMs: 60_000,
    requestTimeoutMs: 1000,
    devtoolsPort: 8000,
    devtoolsOrigin: 'https://devtools.nestjs.com',
  });

  const originalLog = console.log;
  const originalFetch = global.fetch;
  console.log = () => {};
  global.fetch = async () => new Response(null, { status: 204 });
  try {
    logger.log('request failed token=top-secret password=private-value');
    assert.equal(
      logger.buffer[0].message,
      'request failed token=[REDACTED] password=[REDACTED]',
    );
  } finally {
    console.log = originalLog;
    await logger.onModuleDestroy();
    global.fetch = originalFetch;
  }
});
