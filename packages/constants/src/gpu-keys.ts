export interface HwEntry {
  vendor: string;
  /** Stable URL and API identifier when it differs from the chip maker's name. */
  vendorKey?: string;
  arch: string;
  label: string;
  badgeLabel?: string;
  sort: number;
  /** Rated watts per chip; null until a vendor figure is verified. */
  tdp: number | null;
  /**
   * Set when `tdp` is a modeling assumption instead of a published vendor rating. Power
   * maths still uses it; pages and rating comparisons must not present it as the chip TDP
   * (see `publishedTdp`).
   */
  tdpAssumed?: true;
  /** All-in kW per GPU; null when no modeled value is published. */
  power: number | null;
  /** $/GPU/hr owning at hyperscaler volume; null when unpublished. */
  costh: number | null;
  /** $/GPU/hr renting on a 3-year commit; null when unpublished. */
  costr: number | null;
}

/** A registry entry whose TDP is verified and whose all-in power and both cost tiers are published. */
export type PublishedHwEntry = HwEntry & {
  tdp: number;
  power: number;
  costh: number;
  costr: number;
};

export function isPublishedHwEntry(entry: HwEntry): entry is PublishedHwEntry {
  return entry.tdp !== null && entry.power !== null && entry.costh !== null && entry.costr !== null;
}

export const HW_REGISTRY: Record<string, HwEntry> = {
  vr200: {
    vendor: 'NVIDIA',
    arch: 'Vera Rubin',
    label: 'Vera Rubin NVL72',
    sort: -1,
    tdp: 2300,
    power: 3.3,
    costh: 3.61,
    costr: 8.5,
  },
  h100: {
    vendor: 'NVIDIA',
    arch: 'Hopper',
    label: 'H100',
    sort: 7,
    tdp: 700,
    power: 1.37,
    costh: 1.17,
    costr: 2,
  },
  a100: {
    vendor: 'NVIDIA',
    arch: 'Ampere',
    label: 'A100',
    sort: 7.5,
    tdp: 400,
    // No published all-in power or 3-year rental rate yet.
    power: null,
    costh: 0.78,
    costr: null,
  },
  h200: {
    vendor: 'NVIDIA',
    arch: 'Hopper',
    label: 'H200',
    sort: 5,
    tdp: 700,
    power: 1.37,
    costh: 1.22,
    costr: 2.9,
  },
  b200: {
    vendor: 'NVIDIA',
    arch: 'Blackwell',
    label: 'B200',
    sort: 3,
    tdp: 1000,
    power: 1.71,
    costh: 1.73,
    costr: 3.7,
  },
  b300: {
    vendor: 'NVIDIA',
    arch: 'Blackwell',
    label: 'B300',
    sort: 2,
    tdp: 1100,
    power: 1.9,
    costh: 2.26,
    costr: 4.25,
  },
  gb200: {
    vendor: 'NVIDIA',
    arch: 'Blackwell',
    label: 'GB200 NVL72',
    sort: 1,
    tdp: 1200,
    power: 1.87,
    costh: 1.86,
    costr: 4,
  },
  gb300: {
    vendor: 'NVIDIA',
    arch: 'Blackwell',
    label: 'GB300 NVL72',
    sort: 0,
    tdp: 1400,
    power: 2.12,
    costh: 2.31,
    costr: 5,
  },
  mi300x: {
    vendor: 'AMD',
    arch: 'CDNA 3',
    label: 'MI300X',
    sort: 8,
    tdp: 750,
    power: 1.39,
    costh: 0.95,
    costr: 1.3,
  },
  mi325x: {
    vendor: 'AMD',
    arch: 'CDNA 3',
    label: 'MI325X',
    sort: 6,
    tdp: 1000,
    power: 1.69,
    costh: 1.1,
    costr: 1.6,
  },
  mi355x: {
    vendor: 'AMD',
    arch: 'CDNA 4',
    label: 'MI355X',
    sort: 4,
    tdp: 1400,
    power: 2.09,
    costh: 1.5,
    costr: 2.9,
  },
  rtx6000pro: {
    vendor: 'NVIDIA',
    arch: 'Blackwell',
    label: 'RTX PRO 6000',
    sort: 9,
    tdp: 600,
    power: 0.975,
    costh: 0.68,
    costr: 0.52,
  },
  rtx5090: {
    vendor: 'NVIDIA',
    arch: 'Blackwell',
    label: 'RTX 5090',
    sort: 9.1,
    tdp: 575,
    power: null,
    costh: null,
    costr: null,
  },
  rtx4090: {
    vendor: 'NVIDIA',
    arch: 'Ada Lovelace',
    label: 'RTX 4090',
    sort: 9.2,
    tdp: 450,
    power: null,
    costh: null,
    costr: null,
  },
  jalapeno: {
    vendor: 'OpenAI',
    arch: 'Jalapeño',
    label: 'OpenAI Jalapeño',
    badgeLabel: 'OpenAI Jalapeño',
    sort: 10,
    tdp: 700,
    power: 1.125,
    costh: 1.27,
    costr: 1.27,
  },
  tpuv7: {
    vendor: 'Google',
    arch: 'Ironwood',
    label: 'TPU7x',
    badgeLabel: 'TPU7x',
    sort: 11,
    tdp: 980,
    power: 1.5,
    costh: 1.21,
    costr: 2,
  },
  trn3: {
    vendor: 'Amazon',
    vendorKey: 'AWS',
    arch: 'Trainium3',
    label: 'Trainium3 PDS',
    badgeLabel: 'Trn3',
    sort: 12,
    // No verified TDP yet.
    tdp: null,
    power: 1.2,
    costh: 1.05,
    costr: 1.05,
  },
  ascend950pr: {
    vendor: 'Huawei',
    arch: 'Ascend',
    label: 'Ascend 950PR',
    sort: 13,
    // No verified TDP, all-in power or cost tier yet.
    tdp: null,
    power: null,
    costh: null,
    costr: null,
  },
  // SambaNova SN50 (RDU) decode sockets. No vendor TDP or price is published.
  // tdp is the 20 kW average rack draw over its 16 RDUs. power and costh are the AI Cloud TCO
  // model's pure-SN50 figures on the Hyperscaler basis: a 16-chip rack at a $1.45M placeholder rack
  // price, with all-in power counting the rack, network and storage; the B200 prefill chips that
  // SN50 runs pair with are priced separately. No SN50 rental price exists, so costr is null.
  // tdp, power and costh are placeholders until vendor figures are available.
  sn50: {
    vendor: 'SambaNova',
    arch: 'RDU',
    label: 'SN50',
    sort: 14,
    tdp: 1250,
    tdpAssumed: true,
    power: 1.33,
    costh: 2.78,
    costr: null,
  },
};

export const GPU_KEYS = new Set(Object.keys(HW_REGISTRY));

/** The chip TDP a page may state as a vendor rating: null when unverified or only assumed. */
export function publishedTdp(entry: HwEntry): number | null {
  return entry.tdpAssumed ? null : entry.tdp;
}

/**
 * Registered chips with no published benchmark results yet. They are in the registry so
 * rows that pair them with another chip can be priced, but lists of benchmarked hardware
 * leave them out. Remove a key once its results are published. This is separate from the
 * dashboard's preview notice, which marks SN50 results as a non-standard preview once
 * they exist and stays after the key is removed here.
 */
export const GPU_KEYS_WITHOUT_RESULTS: ReadonlySet<string> = new Set<string>();

/**
 * Runner names that differ from their canonical GPU key. Benchmark artifacts and
 * changelog config keys carry the runner name (`vrnvl72`); stored rows, chart
 * points and the legend use the GPU key (`vr200`).
 */
export const GPU_RUNNER_ALIASES: Record<string, string> = {
  vrnvl72: 'vr200',
};

export const GPU_VENDORS: Record<string, string> = Object.fromEntries(
  Object.entries(HW_REGISTRY).map(([k, v]) => [k, v.vendor]),
);

/** Use these keys for filtering and grouping, GPU_VENDORS for attribution. */
export const GPU_VENDOR_KEYS: Record<string, string> = Object.fromEntries(
  Object.entries(HW_REGISTRY).map(([k, v]) => [k, v.vendorKey ?? v.vendor]),
);

const vendorNames = new Map(
  Object.entries(GPU_VENDOR_KEYS).map(([hardware, key]) => [key, GPU_VENDORS[hardware]]),
);

export function vendorDisplayName(key: string): string {
  return vendorNames.get(key) ?? key;
}

export const GOOGLE_BLUE = '#4285F4';
export const AWS_ORANGE = '#FF9900';

export const HUAWEI_CHART_PALETTE = {
  colors: { light: '#946A00', dark: '#EBC04A' },
  oklch: { start: 80, end: 100, chroma: { light: 0.14, dark: 0.16 } },
  // iwanthue uses CIE Lab hue, not OKLCH.
  lab: { hmin: 75, hmax: 100 },
  reservedLab: { hmin: 60, hmax: 115 },
} as const;

export const HUAWEI_CHART_COLORS = HUAWEI_CHART_PALETTE.colors;

export const VENDOR_OKLCH_ZONES: Record<
  string,
  { start: number; end: number; chroma: { light: number; dark: number } }
> = {
  huawei: HUAWEI_CHART_PALETTE.oklch,
  amd: { start: 12, end: 42, chroma: { light: 0.18, dark: 0.22 } },
  nvidia: { start: 120, end: 170, chroma: { light: 0.15, dark: 0.15 } },
  openai: { start: 290, end: 330, chroma: { light: 0.16, dark: 0.18 } },
  google: { start: 250, end: 275, chroma: { light: 0.16, dark: 0.18 } },
  aws: { start: 60, end: 75, chroma: { light: 0.17, dark: 0.18 } },
  sambanova: { start: 185, end: 235, chroma: { light: 0.12, dark: 0.14 } },
  unknown: { start: 185, end: 235, chroma: { light: 0.12, dark: 0.14 } },
};

export const VENDOR_HSL_ZONES: Record<string, { start: number; span: number }[]> = {
  nvidia: [{ start: 40, span: 140 }],
  openai: [{ start: 255, span: 45 }],
  amd: [
    { start: 300, span: 60 },
    { start: 0, span: 40 },
  ],
  google: [{ start: 205, span: 30 }],
  unknown: [{ start: 180, span: 25 }],
};

/**
 * Whether a row, or a stored row's metrics, names a different chip for its prefill and
 * decode pools. Ingest stores the two keys only for such rows with known pool sizes.
 */
export function hasDistinctPoolChips(
  row: { prefill_hw?: unknown; decode_hw?: unknown } | null | undefined,
): boolean {
  const { prefill_hw: prefillHw, decode_hw: decodeHw } = row ?? {};
  return (
    typeof prefillHw === 'string' &&
    typeof decodeHw === 'string' &&
    prefillHw !== '' &&
    decodeHw !== '' &&
    prefillHw !== decodeHw
  );
}
