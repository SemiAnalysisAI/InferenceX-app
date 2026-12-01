import { allocatedGpus } from './allocation';
import { at, number, ROLES, rows, text } from './bundle';
import { perGpuHour } from './metrics';
import { participatingGpuCount, selectServingRecord, servingCells } from './serving';
import { storedBundle, storedFidelityBundle, type StoredSource } from './stored';
import { validVideoSeconds } from './tradeoff';

/** Data behind the public result panels, without browser-only media state. */
export function selectVideoEvidence(
  source: StoredSource,
  selection: {
    cell: string | null;
    slot: string | null;
    phase: 'measurement' | 'startup' | 'warmup';
    gpuBasis: 'participating' | 'allocated';
  },
) {
  if (source.kind === 'fidelity') {
    const bundle = storedFidelityBundle(source);
    const slots = rows(at(bundle.portable, 'slots'));
    const slot = slots.find((item) => at(item, 'slot_id') === selection.slot) ?? slots[0] ?? null;
    return {
      kind: 'fidelity',
      source: source.id,
      slot: text(at(slot, 'slot_id')),
      selectedSlot: slot,
      comparison: bundle.comparison,
      comparisonSha256: bundle.comparisonSha256,
    };
  }
  const bundle = storedBundle(source);
  const cells = servingCells(bundle);
  const current = cells.find((cell) => cell.id === selection.cell) ?? cells[0];
  if (current) {
    const verified = at(current.cell, 'verified') === true;
    const metrics = verified ? at(current.cell, 'metrics') : null;
    const record = selectServingRecord(current.run, selection.slot);
    const participating = participatingGpuCount(current.spec);
    const allocated = allocatedGpus(bundle);
    const gpuCount = selection.gpuBasis === 'participating' ? participating : allocated;
    const wall = number(at(metrics, 'measurement', 'wall_seconds'));
    const phase = at(current.power, 'phases', selection.phase);
    return {
      kind: 'serving',
      source: source.id,
      cell: current.id,
      slot: text(at(record, 'slot_id')),
      selectedCell: current,
      selectedSlot: record,
      verified,
      metrics,
      participating,
      allocated,
      gpuCount,
      clipsPerGpuHour: perGpuHour(number(at(current.cell, 'completion', 'valid')), wall, gpuCount),
      videoSecondsPerGpuHour: perGpuHour(
        validVideoSeconds(at(current.run, 'records')),
        wall,
        gpuCount,
      ),
      power: verified && at(phase, 'valid') === true ? phase : null,
    };
  }
  const observations = (role: string) => [
    ...rows(at(bundle.report, 'roles', role, 'observations')),
    ...rows(at(bundle.report, 'roles', role, 'warmups')),
  ];
  const slots = [
    ...new Map(ROLES.flatMap(observations).map((row) => [text(at(row, 'slot_id')), row])).keys(),
  ];
  const slot =
    selection.slot && slots.includes(selection.slot) ? selection.slot : (slots[0] ?? null);
  return {
    kind: 'paired',
    source: source.id,
    slot,
    roles: Object.fromEntries(
      ROLES.map((role) => {
        const phase = at(bundle.result, 'roles', role, 'power', 'phases', selection.phase);
        return [
          role,
          {
            observation: observations(role).find((row) => at(row, 'slot_id') === slot) ?? null,
            power: at(phase, 'valid') === true ? phase : null,
          },
        ];
      }),
    ),
    comparison: slot ? at(bundle.report, 'slot_comparisons', slot) : null,
  };
}
