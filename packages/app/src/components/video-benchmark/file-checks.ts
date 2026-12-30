import { at, number, rows, type Json } from './bundle';

const VIDEO_CHECKS = [
  'media.decode',
  'video.codec',
  'video.width',
  'video.height',
  'video.frame_count',
  'video.fps',
  'video.duration_seconds',
  'video.motion_presence',
  'audio.required',
] as const;
const AUDIO_CHECKS = [
  'audio.codec',
  'audio.sample_rate_hz',
  'audio.channels',
  'audio.sound_presence',
] as const;
const MORE_CHECKS = [
  'media.preflight',
  'video.present',
  'video.geometry_stable',
  'video.timestamps',
  'video.corrupt_frames',
  'video.pixel_format',
  'video.encoder_settings',
  'video.cadence',
  'audio.samples',
  'audio.timestamps',
  'audio.continuity',
  'audio.corrupt_frames',
  'video.picture_presence',
  'video.flat_fraction',
  'video.repeated_fraction',
  'video.diagonal_stripes',
] as const;
const MAIN_CHECKS = [...VIDEO_CHECKS, ...AUDIO_CHECKS] as const;

export type FileCheckName = (typeof MAIN_CHECKS)[number] | (typeof MORE_CHECKS)[number];
export type FileCheckStatus = 'passed' | 'failed' | 'not_applicable' | 'missing';
export interface FileCheckRow {
  name: FileCheckName;
  status: FileCheckStatus;
  expected: number | boolean | string | null;
  observed: number | boolean | string | null;
  tolerance?: number;
  greaterThan?: true;
}
export interface FileCheckReport {
  main: FileCheckRow[];
  more: FileCheckRow[];
}

function status(check: Json): FileCheckStatus {
  const recorded = at(check, 'status');
  return recorded === 'passed' || recorded === 'failed' || recorded === 'not_applicable'
    ? recorded
    : 'missing';
}

function value(check: Json, field: 'expected' | 'observed', name: (typeof MAIN_CHECKS)[number]) {
  const raw = at(check, field);
  if (name === 'media.decode' || name === 'audio.required')
    return typeof raw === 'boolean' ? raw : null;
  if (name === 'video.codec' || name === 'audio.codec')
    return typeof raw === 'string' && /^[a-z0-9_.-]{1,24}$/u.test(raw) ? raw : null;
  if (field === 'expected' && (name === 'video.fps' || name === 'video.duration_seconds'))
    return number(at(raw, 'value'));
  if (field === 'expected' && (name === 'video.motion_presence' || name === 'audio.sound_presence'))
    return number(at(raw, 'greater_than'));
  return number(raw);
}

/** Project fixed labels and reported statuses. Other producer details never leave the source. */
export function fileCheckReport(raw: Json, motionOptional = false): FileCheckReport {
  const checks = rows(raw);
  const one = (name: FileCheckName) => {
    const matches = checks.filter((check) => at(check, 'name') === name);
    return matches.length === 1 ? matches[0] : null;
  };
  const requiredAudio = at(one('audio.required'), 'expected') === true;
  const names = requiredAudio
    ? MAIN_CHECKS
    : [...VIDEO_CHECKS, ...AUDIO_CHECKS.filter((name) => one(name) !== null)];
  const main = names.map((name): FileCheckRow => {
    const check = one(name);
    const reported = status(check);
    if (reported === 'missing')
      return {
        name,
        status: reported,
        expected: name === 'video.motion_presence' && motionOptional ? false : null,
        observed: null,
      };
    const tolerance =
      name === 'video.fps' || name === 'video.duration_seconds'
        ? number(at(check, 'expected', 'absolute_tolerance'))
        : null;
    return {
      name,
      status: reported,
      expected: value(check, 'expected', name),
      observed: value(check, 'observed', name),
      ...(tolerance !== null && { tolerance }),
      ...((name === 'video.motion_presence' || name === 'audio.sound_presence') && {
        greaterThan: true as const,
      }),
    };
  });
  const more = MORE_CHECKS.flatMap((name): FileCheckRow[] => {
    const check = one(name);
    return check ? [{ name, status: status(check), expected: null, observed: null }] : [];
  });
  return { main, more };
}

/** Read exactly one measurement slot within the selected cell. */
export function fileCheckReportForSlot(run: Json, slotId: string): FileCheckReport {
  const matches = rows(at(run, 'records')).filter(
    (record) => at(record, 'phase') === 'measurement' && at(record, 'slot_id') === slotId,
  );
  if (matches.length !== 1) return fileCheckReport(null);
  const record = matches[0];
  const cases = rows(at(run, 'plan', 'cases')).filter(
    (item) =>
      at(record, 'case_id') !== null &&
      at(item, 'case_id') === at(record, 'case_id') &&
      at(item, 'seed') === at(record, 'seed'),
  );
  return fileCheckReport(
    at(record, 'media', 'checks'),
    cases.length === 1 && at(cases[0], 'requires_motion') === false,
  );
}
