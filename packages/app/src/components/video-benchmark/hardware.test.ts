import { describe, expect, it } from 'bun:test';
import { costPerGpuHour, hardwareKey, hardwareLabel, hardwareSort } from './hardware';

describe('video hardware mapping', () => {
  it('does not confuse H100 with H1000-style names or MI300X with MI355X', () => {
    expect(hardwareKey('NVIDIA H1000')).toBeNull();
    expect(hardwareKey('AMD Instinct MI300X')).toBe('mi300x');
    expect(hardwareKey('Ascend 950PR')).toBe('ascend950pr');
    expect(hardwareKey('RTX PRO 6000')).toBe('rtx6000pro');
    expect(hardwareKey('GB300 NVL72')).toBe('gb300');
  });
  it('exposes label, sort and TCO tiers from HW_REGISTRY', () => {
    expect(hardwareLabel('h200')).toBe('H200');
    expect(hardwareLabel('unknown')).toBe('unknown');
    expect(hardwareSort('b200')).toBeLessThan(hardwareSort('h100'));
    expect(costPerGpuHour('h200', 'h')).toBe(1.22);
    expect(costPerGpuHour('h200', 'r')).toBe(2.9);
    expect(costPerGpuHour('unknown', 'h')).toBeNull();
    expect(costPerGpuHour('a100', 'h')).toBe(0.78);
    expect(costPerGpuHour('a100', 'r')).toBeNull();
    // The reader's own tier starts from the ownership rate; electricity is not a GPU-hour rate.
    expect(costPerGpuHour('a100', 'u')).toBe(0.78);
    expect(costPerGpuHour('a100', 'u', { a100: 0.5 })).toBe(0.5);
    expect(costPerGpuHour('a100', 'e')).toBeNull();
  });
});
