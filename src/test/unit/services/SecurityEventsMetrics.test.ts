import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  DataPointType,
  MeterProvider,
  MetricData,
  MetricReader,
} from '@opentelemetry/sdk-metrics';

import { recordSignInFailure, recordSignInSuccess } from '../../../main/services/SecurityEvents';

// Runs the real OpenTelemetry pipeline, so a renamed metric, meter or tag fails here before it
// empties a panel on the Grafana dashboard (AMP-1435), which queries these names.
class InMemoryReader extends MetricReader {
  protected onForceFlush(): Promise<void> {
    return Promise.resolve();
  }

  protected onShutdown(): Promise<void> {
    return Promise.resolve();
  }
}

// Delta: each collect returns only what was recorded since the last one, so the tests don't add up.
const reader = new InMemoryReader({ aggregationTemporalitySelector: () => AggregationTemporality.DELTA });

/** Everything the web's meter recorded since the last collect, by metric name. */
async function collected(): Promise<Record<string, MetricData>> {
  const { resourceMetrics } = await reader.collect();
  return Object.fromEntries(
    resourceMetrics.scopeMetrics
      .filter(scope => scope.scope.name === 'amp-marketplace-web')
      .flatMap(scope => scope.metrics)
      .map(metric => [metric.descriptor.name, metric])
  );
}

function countsBy(metric: MetricData | undefined, tag: string): Record<string, number> {
  return Object.fromEntries((metric?.dataPoints ?? []).map(point => [point.attributes[tag], point.value as number]));
}

describe('SecurityEvents metrics, through the OpenTelemetry SDK', () => {
  beforeAll(() => {
    metrics.setGlobalMeterProvider(new MeterProvider({ readers: [reader] }));
  });

  afterAll(async () => {
    await reader.shutdown();
    metrics.disable();
  });

  test('failed_sign_ins_should_be_counted_as_amp_sign_in_failures_by_reason', async () => {
    recordSignInFailure('token_rejected');
    recordSignInFailure('token_rejected');
    recordSignInFailure('cancelled');

    const metric = (await collected())['amp.sign_in.failures'];

    expect(metric).toBeDefined();
    // A counter: a sum that only goes up, which the dashboard's sum() queries rely on.
    expect(metric?.dataPointType === DataPointType.SUM && metric.isMonotonic).toBe(true);
    expect(countsBy(metric, 'reason')).toEqual({ token_rejected: 2, cancelled: 1 });
  });

  test('every_failure_reason_should_be_recorded_under_its_own_name', async () => {
    const reasons = [
      'cancelled',
      'state_mismatch',
      'token_exchange_failed',
      'token_rejected',
      'user_not_saved',
      'session_not_started',
    ] as const;
    reasons.forEach(reason => recordSignInFailure(reason));

    const recorded = Object.keys(countsBy((await collected())['amp.sign_in.failures'], 'reason'));

    expect(recorded.sort()).toEqual([...reasons].sort());
  });

  test('successful_sign_ins_should_be_counted_as_amp_sign_in_successes_by_role', async () => {
    recordSignInSuccess('admin');
    recordSignInSuccess('consumer');
    recordSignInSuccess('consumer');

    const metric = (await collected())['amp.sign_in.successes'];

    expect(metric).toBeDefined();
    // A counter: a sum that only goes up, which the dashboard's sum() queries rely on.
    expect(metric?.dataPointType === DataPointType.SUM && metric.isMonotonic).toBe(true);
    expect(countsBy(metric, 'role')).toEqual({ admin: 1, consumer: 2 });
  });

  test('sign_in_metrics_should_carry_only_their_one_low_cardinality_tag', async () => {
    recordSignInFailure('state_mismatch');
    recordSignInSuccess('admin');

    const recorded = await collected();
    const failures = recorded['amp.sign_in.failures'];
    const successes = recorded['amp.sign_in.successes'];

    expect(failures?.dataPoints).toHaveLength(1);
    expect(successes?.dataPoints).toHaveLength(1);
    failures?.dataPoints.forEach(point => expect(Object.keys(point.attributes)).toEqual(['reason']));
    successes?.dataPoints.forEach(point => expect(Object.keys(point.attributes)).toEqual(['role']));
  });
});
