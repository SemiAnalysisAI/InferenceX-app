// SPDX-License-Identifier: GPL-3.0-only

/* oxlint-disable max-classes-per-file -- mirrors the upstream Python module, class for class */

import { FrozenModel, PowerComponentBreakdown, Provenance, sum_watts } from '../../../../base';
import type { FixedPowerComponent } from '../../components/base';
import { BlackwellNVSwitch } from '../../components/blackwell_nvswitch';
import { DCConverterAssembly } from '../../components/dc_converter';
import { EPYCEmbedded3151CPU } from '../../components/epyc3151';
import { RackFanAssembly, solve_cooling } from '../../components/rack_fans';
import { RubinNVSwitch } from '../../components/rubin_nvswitch';

const NVL72_NVSWITCH_TRAY = new Provenance({
  profile_id: 'nvl72-nvswitch-tray',
  version: '1',
  kind: 'estimated',
  source: 'User inventory with provisional fan and converter assembly',
  input_boundary: 'One switch-tray rack-bus input, before rack AC/DC',
  assumptions: [
    'Two liquid-cooled switch electrical budgets plus one 45 W management CPU.',
    'Four representative fan modules and a 250 W air-heat anchor are provisional.',
    'Management CPU and tray converter heat are air cooled.',
    'Switch local regulation is included in its electrical budget; management CPU ' +
      '45 W is treated as an intermediate-rail budget for this tray profile.',
    'Unspecified management DRAM, storage and other auxiliaries are outside this BoM.',
  ],
});

export interface NVSwitchTrayFields {
  switch?: FixedPowerComponent;
  cpu?: EPYCEmbedded3151CPU;
  fans?: RackFanAssembly | null;
  converter?: DCConverterAssembly;
  provenance?: Provenance;
}

export class NVSwitchTray extends FrozenModel {
  static override readonly typeName: string = 'NVSwitchTray';
  static readonly switch_count: number = 2;
  readonly switch: FixedPowerComponent;
  readonly cpu: EPYCEmbedded3151CPU;
  readonly fans: RackFanAssembly | null;
  readonly converter: DCConverterAssembly;
  readonly provenance: Provenance;

  constructor({
    switch: nvswitch = new BlackwellNVSwitch(),
    cpu = new EPYCEmbedded3151CPU(),
    fans = new RackFanAssembly({ fan_count: 4, design_air_heat_w: 250 }),
    converter = new DCConverterAssembly(),
    provenance = NVL72_NVSWITCH_TRAY,
  }: NVSwitchTrayFields = {}) {
    super();
    this.switch = nvswitch;
    this.cpu = cpu;
    this.fans = fans;
    this.converter = converter;
    this.provenance = provenance;
  }

  estimate_breakdown(): PowerComponentBreakdown {
    const switch_count = (this.constructor as typeof NVSwitchTray).switch_count;
    const switches = this.switch.estimate_breakdown().scaled(switch_count);
    const cpu = this.cpu.estimate_breakdown();
    const load = sum_watts([switches.power_w, cpu.power_w]);
    const fans =
      this.fans === null
        ? []
        : [solve_cooling(load, cpu.power_w, this.fans, (output) => this.converter.loss_w(output))];
    const loss = this.converter.estimate_loss_breakdown(
      load + sum_watts(fans.map((fan) => fan.power_w)),
    );
    return PowerComponentBreakdown.group('NVSwitchTray', [switches, cpu, ...fans, loss], {
      provenance: this.provenance,
    });
  }

  protected fields() {
    return {
      switch: this.switch,
      cpu: this.cpu,
      fans: this.fans,
      converter: this.converter,
      provenance: this.provenance,
    };
  }
}

const VR200_NVSWITCH_TRAY = new Provenance({
  profile_id: 'vr200-nvswitch-tray',
  version: '2',
  kind: 'estimated',
  source:
    'NVIDIA DGX VR NVL72 user guide (4 NVSwitch ASICs, a BMC and a CPU ERoT per tray); ' +
    'NVIDIA Vera Rubin POD blog (fanless NVLink switch trays)',
  input_boundary: 'One switch-tray rack-bus input, before rack AC/DC',
  assumptions: [
    'No fans: the tray is fanless and cold-plated.',
    'The user guide lists a CPU ERoT, so the tray has a management CPU running NVOS, but ' +
      'no public NVIDIA source names it; the GB300 45 W EPYC Embedded 3151 budget stands in.',
    'BMC, management DRAM and NVOS storage have no public figure and are not modeled.',
    'Converter curve assumed equal to GB300 until measured.',
  ],
});

export class VR200NVSwitchTray extends NVSwitchTray {
  static override readonly typeName: string = 'VR200NVSwitchTray';
  static override readonly switch_count: number = 4;

  constructor({
    switch: nvswitch = new RubinNVSwitch(),
    fans = null,
    provenance = VR200_NVSWITCH_TRAY,
    ...rest
  }: NVSwitchTrayFields = {}) {
    super({ switch: nvswitch, fans, provenance, ...rest });
  }
}
