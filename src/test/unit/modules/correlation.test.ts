import { AxiosHeaders, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import express from 'express';
import request from 'supertest';

import {
  AZURE_REF_HEADER,
  CORRELATION_ID_HEADER,
  Correlation,
  addCorrelationHeader,
  correlationMiddleware,
  getCorrelationId,
  isBackendRequest,
  resolveAzureRef,
  resolveCorrelationId,
} from '../../../main/modules/correlation';
import { getAzureRef, runWithCorrelationId } from '../../../main/modules/correlation/context';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const INBOUND_ID = 'inbound.correlation_id-0123456789AB';
const FIRST_ID = 'first.correlation_id-0123456789ABCD';
const SECOND_ID = 'second.correlation_id-0123456789ABC';
const AZURE_REF = '20261214T145325Z-17946558b47gp9qthC1LON4ry80000000p20000000002bk7';

function requestConfig(url: string, baseURL?: string): InternalAxiosRequestConfig {
  return { url, baseURL, headers: new AxiosHeaders() };
}

describe('correlation', () => {
  const originalApiUrl = process.env.API_URL;

  beforeEach(() => {
    process.env.API_URL = 'http://backend.internal:8080';
  });

  afterAll(() => {
    process.env.API_URL = originalApiUrl;
  });

  describe('resolveCorrelationId', () => {
    test('reuses a well-formed inbound ID', () => {
      expect(resolveCorrelationId('c0ffee12-3456-7890-abcd-ef0123456789')).toBe('c0ffee12-3456-7890-abcd-ef0123456789');
    });

    test('reuses an inbound ID that is not a UUID', () => {
      expect(resolveCorrelationId(INBOUND_ID)).toBe(INBOUND_ID);
    });

    test.each([
      ['missing', undefined],
      ['empty', ''],
      ['too long', 'a'.repeat(65)],
      ['too short', 'a'.repeat(31)],
      ['a line break that could forge a log line', `${'a'.repeat(20)}\ninfo: forged`],
      ['spaces', `${'a'.repeat(20)} ${'b'.repeat(20)}`],
    ])('generates a new ID when the inbound one is %s', (_, inbound) => {
      expect(resolveCorrelationId(inbound)).toMatch(UUID);
    });
  });

  describe('resolveAzureRef', () => {
    test.each([
      ['a current Front Door reference', AZURE_REF],
      ['a classic Front Door reference', '0zYHnXwAAAADmV2+cfoyxS7AbIaoGOMmvTE9OMjFFREdFMDQxMgBlZjExYzExYy0='],
    ])('keeps %s', (_, inbound) => {
      expect(resolveAzureRef(inbound)).toBe(inbound);
    });

    test.each([
      ['missing', undefined],
      ['empty', ''],
      ['too long', 'a'.repeat(129)],
      ['a line break that could forge a log line', `${AZURE_REF}\ninfo: forged`],
      ['spaces', 'abc def'],
    ])('drops a reference that is %s', (_, inbound) => {
      expect(resolveAzureRef(inbound)).toBeUndefined();
    });
  });

  describe('correlationMiddleware', () => {
    function appEchoingContext() {
      const app = express();
      app.use(correlationMiddleware);
      app.get('/', async (req, res) => {
        await Promise.resolve();
        res.json({ correlationId: getCorrelationId(), azureRef: getAzureRef() });
      });
      return app;
    }

    test('reuses the inbound ID, echoes it, and exposes it to the handler', async () => {
      const response = await request(appEchoingContext()).get('/').set(CORRELATION_ID_HEADER, INBOUND_ID);

      expect(response.headers['x-correlation-id']).toBe(INBOUND_ID);
      expect(response.body.correlationId).toBe(INBOUND_ID);
    });

    test('exposes the Front Door reference to the handler', async () => {
      const response = await request(appEchoingContext()).get('/').set(AZURE_REF_HEADER, AZURE_REF);

      expect(response.body.azureRef).toBe(AZURE_REF);
    });

    test('has no Front Door reference when the request did not come through Front Door', async () => {
      const response = await request(appEchoingContext()).get('/');

      expect(response.body.azureRef).toBeUndefined();
    });

    test('generates an ID when none is sent', async () => {
      const response = await request(appEchoingContext()).get('/');

      expect(response.headers['x-correlation-id']).toMatch(UUID);
      expect(response.body.correlationId).toBe(response.headers['x-correlation-id']);
    });

    test('keeps concurrent requests apart', async () => {
      const app = appEchoingContext();
      const [first, second] = await Promise.all([
        request(app).get('/').set(CORRELATION_ID_HEADER, FIRST_ID),
        request(app).get('/').set(CORRELATION_ID_HEADER, SECOND_ID),
      ]);

      expect(first.body.correlationId).toBe(FIRST_ID);
      expect(second.body.correlationId).toBe(SECOND_ID);
    });
  });

  describe('isBackendRequest', () => {
    test.each([
      ['an absolute backend URL', requestConfig('http://backend.internal:8080/applications'), true],
      ['a path against the backend baseURL', requestConfig('/applications', 'http://backend.internal:8080'), true],
      ['another host', requestConfig('https://login.microsoftonline.com/token'), false],
      ['the same host on another port', requestConfig('http://backend.internal:9090/applications'), false],
      ['an unparseable URL', requestConfig('not a url'), false],
    ])('%s -> %s', (_, config, expected) => {
      expect(isBackendRequest(config)).toBe(expected);
    });

    test('respects a path on the backend URL', () => {
      const backend = new URL('http://backend.internal:8080/api');

      expect(isBackendRequest(requestConfig('http://backend.internal:8080/api/applications'), backend)).toBe(true);
      expect(isBackendRequest(requestConfig('http://backend.internal:8080/other'), backend)).toBe(false);
    });
  });

  describe('addCorrelationHeader', () => {
    test('sets the header on backend calls made during a request', () => {
      const config = runWithCorrelationId('abc-123', () =>
        addCorrelationHeader(requestConfig('/applications', 'http://backend.internal:8080'))
      );

      expect(config.headers.get(CORRELATION_ID_HEADER)).toBe('abc-123');
    });

    test('leaves calls to other hosts alone', () => {
      const config = runWithCorrelationId('abc-123', () =>
        addCorrelationHeader(requestConfig('https://graph.microsoft.com/v1.0/me'))
      );

      expect(config.headers.has(CORRELATION_ID_HEADER)).toBe(false);
    });

    test('leaves calls outside a request alone', () => {
      const config = addCorrelationHeader(requestConfig('/applications', 'http://backend.internal:8080'));

      expect(config.headers.has(CORRELATION_ID_HEADER)).toBe(false);
    });
  });

  describe('Correlation.enableFor', () => {
    test('registers the middleware and the axios interceptor', () => {
      const use = jest.fn();
      const client = { interceptors: { request: { use } } } as unknown as AxiosInstance;
      const app = { use: jest.fn() } as unknown as express.Application;

      new Correlation(client).enableFor(app);

      expect(app.use).toHaveBeenCalledWith(correlationMiddleware);
      expect(use).toHaveBeenCalledWith(addCorrelationHeader);
    });
  });
});
