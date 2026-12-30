import {
  requestChartData,
  requestRunFromWire,
  type RequestChartData,
  type RequestRunWire,
} from '@/components/inference/agentic-point/request-charts';
import { readJsonResponse } from '@/lib/api/gzip-json-response';

import { useByIdQuery } from './benchmark-id-query';

const toChartData = (wire: RequestRunWire | RequestChartData): RequestChartData =>
  'columns' in wire ? requestChartData(requestRunFromWire(wire)) : wire;

export function useRequestChartData(id: number | null, enabled = false) {
  return useByIdQuery(
    'request-chart-data',
    id,
    enabled && Boolean(id),
    toChartData,
    false,
    true,
    readJsonResponse,
    '&charts=1',
  );
}
