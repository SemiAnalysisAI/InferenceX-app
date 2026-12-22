import { buildTrainium3Result, parseTrainium3Dataset } from '../../trainium3/dataset';
import data from './data.json';
import { inFlightDerivation } from './view-model';

const dataset = parseTrainium3Dataset(data);

/**
 * The in-flight MMA view and the read-only API both read this one result. Every chart gains the
 * columns computed from its measured ones: burst latency, cycles per MMA and FLOP utilization.
 */
export const MMA_IN_FLIGHT_RESULT = buildTrainium3Result(
  dataset,
  Object.fromEntries(
    dataset.charts.map((chart) => [
      chart.id,
      inFlightDerivation(
        (data.extras.configuration as Record<string, { bursts_per_run: number }>)[chart.id]
          .bursts_per_run,
      ),
    ]),
  ),
);
