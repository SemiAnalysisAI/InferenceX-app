import { at, number, rows, text, type Json } from './bundle';

/**
 * What a run receipt records about one clip's decoded output: container and frame statistics,
 * never a judgement of how the clip looks. Every value is the receipt's own; null where it
 * records none.
 */
export interface ClipIntegrity {
  frames: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  /** The receipt's frame count, width, height and fps checks all passed against the request. */
  asRequested: boolean;
  /** Share of frames, 0 to 1, that are uniformly black or white. */
  blank: number | null;
  /** Share of frames nearly identical to the frame before; recorded, not gated. */
  frozen: number | null;
  /** Share of frames identical to the frame before; recorded, not gated. */
  duplicate: number | null;
  /** How many checks the receipt lists as passed. */
  passed: number;
  /** Each check the receipt lists as failed, by its own name. */
  failed: { name: string; observed: string; expected: string }[];
}

const FORMAT_CHECKS = ['video.frame_count', 'video.width', 'video.height', 'video.fps'];

const shown = (value: Json) => (typeof value === 'object' ? JSON.stringify(value) : String(value));

/** One receipt record's `media` block, as `caseRecords` reads it for every measured clip. */
export function clipIntegrity(media: Json): ClipIntegrity {
  const checks = rows(at(media, 'checks'));
  const status = (name: string) =>
    at(checks.find((check) => at(check, 'name') === name) ?? null, 'status');
  return {
    frames: number(at(media, 'video', 'frame_count')),
    width: number(at(media, 'video', 'width')),
    height: number(at(media, 'video', 'height')),
    fps: number(at(media, 'video', 'fps')),
    asRequested: FORMAT_CHECKS.every((name) => status(name) === 'passed'),
    blank: number(at(media, 'metrics', 'video_blank_fraction')),
    frozen: number(at(media, 'metrics', 'video_frozen_fraction')),
    duplicate: number(at(media, 'metrics', 'video_duplicate_fraction')),
    passed: checks.filter((check) => at(check, 'status') === 'passed').length,
    failed: checks
      .filter((check) => at(check, 'status') === 'failed')
      .map((check) => ({
        name: text(at(check, 'name')),
        observed: shown(at(check, 'observed')),
        expected: shown(at(check, 'expected')),
      })),
  };
}
