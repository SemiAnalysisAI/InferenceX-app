import type { Submission } from './submission-systems';

/**
 * TileRT submissions. The first one is announced by the TileRT article entry and is not listed
 * here.
 */
export const TILERT_SUBMISSIONS: readonly Submission[] = [
  {
    date: '2026-08-24',
    hardware: 'b200',
    model: 'GLM-5',
    name: 'GLM-5.1',
    sequence: '8k/1k',
    precision: 'fp8',
    frameworks: ['tilert_mtp'],
  },
  {
    date: '2026-08-27',
    hardware: 'b200',
    model: 'GLM-5',
    name: 'GLM-5.1',
    precision: 'fp8',
    frameworks: ['tilert'],
    alone: true,
  },
  {
    date: '2026-09-14',
    hardware: 'b200',
    model: 'GLM-5',
    name: 'GLM-5.1',
    sequence: '8k/1k',
    precision: 'fp8',
    frameworks: ['tilert_mtp'],
  },
  {
    date: '2026-09-23',
    hardware: 'mi355x',
    model: 'GLM-5.2',
    name: 'GLM-5.3',
    precision: 'fp8',
    frameworks: ['tilert'],
    first: true,
  },
  {
    date: '2026-09-24',
    hardware: 'mi355x',
    model: 'GLM-5.2',
    name: 'GLM-5.3',
    precision: 'fp8',
    frameworks: ['tilert'],
  },
  {
    date: '2026-10-07',
    hardware: 'mi355x',
    model: 'GLM-5.2',
    name: 'GLM-5.3',
    precision: 'fp8',
    frameworks: ['tilert'],
  },
  {
    date: '2026-11-07',
    hardware: 'mi355x',
    model: 'DeepSeek-V4.1-Flash',
    name: 'DeepSeek V4.1 Flash',
    precision: 'fp4',
    frameworks: ['tilert'],
    first: true,
  },
  {
    date: '2026-11-11',
    hardware: 'gb300',
    model: 'DeepSeek-V4.1-Flash',
    name: 'DeepSeek V4.1 Flash',
    precision: 'fp4',
    frameworks: ['tilert'],
    first: true,
  },
  {
    date: '2026-11-24',
    hardware: 'gb300',
    model: 'DeepSeek-V4.1-Flash',
    name: 'DeepSeek V4.1 Flash',
    precision: 'fp4',
    frameworks: ['tilert'],
  },
  {
    date: '2026-12-05',
    hardware: 'mi355x',
    model: 'DeepSeek-V4.1-Flash',
    name: 'DeepSeek V4.1 Flash',
    precision: 'fp4',
    frameworks: ['tilert'],
  },
];
