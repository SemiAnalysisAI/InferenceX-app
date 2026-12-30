import { Scenario } from '../catalog/data-mappings';

/** The chips measured per scenario. */
export type ScenarioChips = ReadonlyMap<string, ReadonlySet<string>>;

export function resolveEffectiveScenario({
  selectedScenario,
  availableScenarios,
  availabilityLoaded,
  scenarioExplicit = false,
  chips,
}: {
  selectedScenario: Scenario;
  availableScenarios: Scenario[];
  availabilityLoaded: boolean;
  scenarioExplicit?: boolean;
  chips?: ScenarioChips;
}): Scenario | null {
  if (!availabilityLoaded) return null;

  // One chip is nothing to compare, so 8K/1K opens instead when it has several.
  const agenticAlone =
    chips?.get(Scenario.AgenticTraces)?.size === 1 &&
    (chips.get(Scenario.EightK_OneK)?.size ?? 0) > 1;
  if (!scenarioExplicit && !agenticAlone && availableScenarios.includes(Scenario.AgenticTraces)) {
    return Scenario.AgenticTraces;
  }

  if (availableScenarios.includes(selectedScenario)) return selectedScenario;

  if (availableScenarios.includes(Scenario.EightK_OneK)) return Scenario.EightK_OneK;

  return availableScenarios[0] ?? selectedScenario;
}
