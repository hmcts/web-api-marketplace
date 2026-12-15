const delegateLogger = {
  silly: jest.fn(),
  debug: jest.fn(),
  verbose: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};
const trackTrace = jest.fn();

jest.mock('@hmcts/nodejs-logging', () => ({
  Logger: {
    getLogger: jest.fn().mockReturnValue(delegateLogger),
  },
}));

import { runWithCorrelationId } from '../../../../main/modules/correlation/context';
import { Logger, setAppInsightsClient } from '../../../../main/modules/logging';

describe('Logger', () => {
  beforeAll(() => {
    setAppInsightsClient({ trackTrace });
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('writes errors to the console logger and Application Insights', () => {
    const logger = Logger.getLogger('app');
    const details = {
      name: 'ZodError',
      message: 'Data API response failed schema validation',
      issueCount: 1,
      issues: [
        {
          code: 'invalid_type',
          path: 'courtAccessibilityOptions',
          message: 'Invalid input: expected string, received null',
        },
      ],
    };

    logger.error('Error fetching court details:', details);

    expect(delegateLogger.error).toHaveBeenCalledWith('Error fetching court details:', details);
    expect(trackTrace).toHaveBeenCalledWith({
      message: expect.stringContaining(
        'Error fetching court details: name=ZodError, message=Data API response failed schema validation'
      ),
      severity: 'Error',
      properties: {
        loggerName: 'app',
      },
    });
    expect(trackTrace.mock.calls[0][0].message).toContain(
      'issues=[code=invalid_type, path=courtAccessibilityOptions, message=Invalid input: expected string, received null]'
    );
  });

  test('does not interrupt console logging if telemetry throws', () => {
    trackTrace.mockImplementationOnce(() => {
      throw new Error('telemetry unavailable');
    });

    expect(() => Logger.getLogger('app').warn('Application warning')).not.toThrow();
    expect(delegateLogger.warn).toHaveBeenCalledWith('Application warning');
  });

  test('an_event_should_send_its_properties_to_application_insights_without_losing_the_logger_name', () => {
    Logger.getLogger('security').event('warn', 'SIGN_IN_FAILED reason=cancelled', {
      event: 'SIGN_IN_FAILED',
      reason: 'cancelled',
      loggerName: 'not-this',
    });

    expect(delegateLogger.warn).toHaveBeenCalledWith('SIGN_IN_FAILED reason=cancelled');
    expect(trackTrace).toHaveBeenCalledWith({
      message: 'SIGN_IN_FAILED reason=cancelled',
      severity: 'Warning',
      properties: { event: 'SIGN_IN_FAILED', reason: 'cancelled', loggerName: 'security' },
    });
  });

  describe('during a request', () => {
    test('adds the correlation ID as metadata and to Application Insights', () => {
      runWithCorrelationId('abc-123', () => Logger.getLogger('app').info('Application created'));

      expect(delegateLogger.info).toHaveBeenCalledWith('Application created', { 'X-Correlation-Id': 'abc-123' });
      expect(trackTrace).toHaveBeenCalledWith({
        message: 'Application created',
        severity: 'Information',
        properties: { loggerName: 'app', 'X-Correlation-Id': 'abc-123' },
      });
    });

    test('adds the Front Door reference next to the correlation ID', () => {
      runWithCorrelationId('abc-123', () => Logger.getLogger('app').info('Application created'), 'fd-ref-1');

      expect(delegateLogger.info).toHaveBeenCalledWith('Application created', {
        'X-Correlation-Id': 'abc-123',
        'X-Azure-Ref': 'fd-ref-1',
      });
      expect(trackTrace).toHaveBeenCalledWith({
        message: 'Application created',
        severity: 'Information',
        properties: { loggerName: 'app', 'X-Correlation-Id': 'abc-123', 'X-Azure-Ref': 'fd-ref-1' },
      });
    });

    test('merges into existing metadata rather than adding a second object', () => {
      const details = { status: 409 };

      runWithCorrelationId('abc-123', () => Logger.getLogger('app').warn('APIM rejected the key', details));

      expect(delegateLogger.warn).toHaveBeenCalledWith('APIM rejected the key', {
        status: 409,
        'X-Correlation-Id': 'abc-123',
      });
      expect(details).toEqual({ status: 409 });
    });

    test('appends after an error rather than merging into it', () => {
      const error = new Error('boom');

      runWithCorrelationId('abc-123', () => Logger.getLogger('app').error('Failed', error));

      expect(delegateLogger.error).toHaveBeenCalledWith('Failed', error, { 'X-Correlation-Id': 'abc-123' });
    });
  });

  test('leaves the arguments untouched outside a request', () => {
    Logger.getLogger('app').info('Startup complete');

    expect(delegateLogger.info).toHaveBeenCalledWith('Startup complete');
    expect(trackTrace).toHaveBeenCalledWith(expect.objectContaining({ properties: { loggerName: 'app' } }));
  });
});
