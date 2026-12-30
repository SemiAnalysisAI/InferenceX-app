import { rowToScenario } from '@semianalysisai/inferencex-constants';

import { cachedDerivedData } from '@/lib/cache/api-cache';
import { Scenario } from '@/lib/catalog/data-mappings';
import { getCachedAvailability } from '@/lib/compare/compare-availability';

import { parseScenarioParam, scenarioParamName } from './params';

/** One chip on 8K/1K is nothing to compare, so AgentX answers for models measured there instead. */
const getDefaultScenario = cachedDerivedData(async (dbModelKeys: readonly string[]) => {
  const fixedSequenceChips = new Set<string>();
  let hasAgentic = false;
  for (const row of await getCachedAvailability()) {
    if (!dbModelKeys.includes(row.model)) continue;
    const scenario = rowToScenario(row);
    if (scenario === Scenario.EightK_OneK) fixedSequenceChips.add(row.hardware);
    else if (scenario === Scenario.AgenticTraces) hasAgentic = true;
  }
  return hasAgentic && fixedSequenceChips.size < 2 ? Scenario.AgenticTraces : Scenario.EightK_OneK;
}, 'default-scenario');

/** The requested workload, or the model's default when the request names none. */
export function resolveScenarioParam(
  search: URLSearchParams,
  dbModelKeys: readonly string[],
): Promise<Scenario> {
  return search.get(scenarioParamName(search))
    ? Promise.resolve(parseScenarioParam(search, Scenario.EightK_OneK))
    : getDefaultScenario(dbModelKeys);
}
