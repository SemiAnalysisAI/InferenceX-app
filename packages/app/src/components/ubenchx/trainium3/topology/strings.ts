/** Every user-visible string of the topology view, in both languages. */
export const STRINGS = {
  en: {
    aria: 'Trainium3 UltraServer topology: latency and bandwidth between NeuronCores',
    colorBy: 'Colour links by',
    colorByTooltip:
      'Link class gives each kind of link one colour. Latency and bandwidth colour each link by its measured value, with one scale for links inside a chip and another for links between chips, because the two are measured differently.',
    colorModes: {
      class: 'Link class',
      latency: 'Latency (512 B, cycles)',
      bandwidth: 'Bandwidth (GB/s)',
    },
    show: 'Show links',
    showTooltip:
      'Which link classes are drawn. The legend beside the scene turns single classes on and off.',
    showModes: {
      all: 'All link classes',
      core: 'Inside chips only',
      chip: 'Between chips only',
      custom: 'Custom (legend)',
    },
    view: 'View',
    viewTooltip:
      'The 3D model, or a flat schematic of the same structure. The schematic is used when WebGL is unavailable or reduced motion is requested.',
    views: { '3d': '3D model', '2d': '2D schematic' },
    heatmap: 'Heatmap',
    heatmapTooltip:
      'The matrix under the scene: the NeuronCores of one chip, the chips of one node, or all 64 chips of the UltraServer.',
    heatmaps: {
      chip: 'One chip: 8 × 8 NeuronCores',
      node: 'One node: 16 × 16 chips',
      ultraserver: 'UltraServer: 64 × 64 chips',
    },
    title: 'Trainium3 UltraServer topology: latency and bandwidth between any two NeuronCores',
    qualifier:
      'trn3.48xlarge UltraServer, 4 nodes, Gen1 switch trays · Neuron SDK 2.33, NKI 0.7, runtime 2.35.30 · 2026-11-11 to 2026-11-13',
    autoRotate: 'Auto-rotate',
    autoRotateTooltip:
      'Slowly turns the 3D model while the pointer is outside it. Off when reduced motion is requested. Reset view returns the camera to its starting position.',
    listSeparator: ', ',
    sentenceSeparator: '; ',
    resetView: 'Reset view',
    scene3d:
      '3D model of a Trainium3 UltraServer: 512 NeuronCores on 64 chips, in 32 trays, 4 nodes and 2 racks, with the links between them',
    scene2d:
      'Schematic of a Trainium3 UltraServer: 512 NeuronCores on 64 chips, in 32 trays, 4 nodes and 2 racks, with the links between them',
    instructions3d:
      'Drag to rotate, scroll to zoom, right-drag or Shift-drag to pan. Click a link, a chip, or one NeuronCore and then another.',
    instructions2d:
      'Click a link, a chip, or one NeuronCore and then another. Keyboard: arrow keys move between NeuronCores, Enter selects, C selects the chip, Esc clears.',
    loading3d: 'Loading the 3D model. Until it is ready, the schematic shows the same structure.',
    noWebgl:
      'This browser cannot draw the 3D model (WebGL is unavailable). The schematic shows the same structure.',
    reducedMotion:
      'Reduced motion is requested, so the schematic is shown. Choose “3D model” under View to open the model without auto-rotation.',
    rack: (rack: number) => `Rack ${rack}`,
    node: (node: number) => `Node ${node}`,
    switchGap: 'switch trays (not drawn)',
    coreName: (node: number, chip: number, core: number) => `Node ${node}, chip ${chip}, NC${core}`,
    chipName: (node: number, chip: number) => `Node ${node}, chip ${chip}`,
    chipShort: (node: number, chip: number) => `node ${node} · chip ${chip}`,
    sengineName: (first: number) => `SEngine {${first},${first + 1}}`,
    ncName: (core: number) => `NC${core}`,
    panelTitle: 'Selection details',
    panelEmpty: 'Select an element to see its details',
    panelHint: 'Click a link, a chip, or one NeuronCore and then another.',
    clear: 'Clear selection',
    kinds: {
      link: 'Link',
      pair: 'Pair of NeuronCores',
      chips: 'Pair of chips',
      core: 'NeuronCore',
      chip: 'Chip',
    },
    classes: {
      seng: 'Same SEngine (shared HBM stack)',
      r: 'R link (same die)',
      d2d: 'D2D link (die to die)',
      diagonal: 'No direct link: 2 hops inside the chip',
      tray: 'Tray link',
      'plane-node': 'Switch plane, same node',
      'twohop-node': 'Two hops, same node',
      'plane-rack': 'Switch plane, other node of the rack',
      'twohop-rack': 'Two hops, other node of the rack',
      cable: 'Rack-to-rack cable',
      'efa-same-slot': 'EFA: other rack, same slot',
      'efa-other-slot': 'EFA: other rack, other slot',
    },
    classDescriptions: {
      seng: 'The two NeuronCores of one SEngine. They share an HBM stack and are the default LNC=2 pair.',
      r: 'Two SEngines of the same die, joined by an R link: one hop.',
      d2d: 'Facing SEngines of the two dies, joined by a D2D link: one hop.',
      diagonal:
        'SEngines on different dies and in different columns. No link joins them, so the exchange takes two hops. Every stock collective refuses this pair; nisa.sendrecv reaches it only through the core-map shim.',
      tray: 'The two chips of one tray, joined directly by the tray link.',
      'plane-node':
        'Two chips of the same parity in one node: one hop through their switch plane. The switch is not drawn.',
      'twohop-node':
        'Chips of different parity in different trays of one node. No direct path: a switch hop, then a tray link.',
      'plane-rack':
        'Two chips of the same parity in the two nodes of one rack: one hop through their switch plane. The switch is not drawn.',
      'twohop-rack':
        'Chips of different parity in the two nodes of one rack. No direct path: two hops at 512 B, and at 64 MiB the stock runtime carries the pair over EFA.',
      cable:
        'The same chip index in the same slot of the other rack, joined by one rack-to-rack cable per chip.',
      'efa-same-slot':
        'Other rack, same slot, different chip index. No NeuronLink path as a 2-rank group: the stock runtime uses EFA.',
      'efa-other-slot':
        'Other rack, other slot. No NeuronLink path as a 2-rank group: the stock runtime uses EFA.',
    },
    linkNotes: {
      tray: 'Drawn as two lines per tray, one per port pair. The value is for the chip over both lines.',
      cable: 'Which port carries the cable is not known, so the line is anchored on the chip body.',
    },
    latency: 'Latency, 512 B',
    cycles: (value: string) => `${value} cycles`,
    cyclesWithTime: (value: string, time: string) => `${value} cycles (${time})`,
    clockCore:
      'Profiler clock: slope of device time over a chain of nisa.sendrecv exchanges, default DMA engine.',
    clockChip: (algorithm: string) =>
      `nccom-test clock: median time of one HBM all_gather, ${algorithm} algorithm.`,
    gpsimd: 'With the GPSIMD engine',
    gpsimdNote: 'Works inside an SEngine only, up to 128 KiB.',
    otherClock: 'Other clock (profiled chain)',
    otherClockNote: (clock: string, ranks: number) =>
      `Dependent chain under the profiler inside node 0 (${clock}, ${ranks} ranks). Not comparable with the nccom-test value.`,
    otherClockMissing: 'Not measured across nodes.',
    chainClocks: {
      'collectives span': 'collectives queue',
      'instruction span': 'instruction queue',
    },
    bandwidth: 'Bandwidth',
    bandwidthCore: (value: string) => `${value} GB/s per NeuronCore pair, per direction`,
    bandwidthCoreNote: (cycles: string) =>
      `2 MiB per exchange (${cycles} cycles). Still latency-bound: not a link rate.`,
    bandwidthChip: (value: string) => `${value} GB/s per chip, one direction`,
    bandwidthChipNote: '64 MiB per NeuronCore, all 8 NeuronCore pairs of the chip pair at once.',
    bandwidthSources: {
      steady_chain_ring:
        'Ring algorithm. Host-clock slope over chained all_gathers on node 0, median over 16 chips (entered by hand upstream).',
      steady_chain_mesh:
        'Mesh algorithm with a larger channel buffer, because the ring refuses two-hop pairs. The chain slope was taken on chip offset 3 and entered for all seven odd offsets (by hand upstream).',
      steady_500_op_unchecked:
        '500-operation run across the four nodes, outputs not checked (entered by hand upstream). For the other node of a rack it ran on chip offsets 0 and 2 and was entered for all eight even offsets.',
      steady_two_node_ring:
        'Ring algorithm. Two-node job on nodes 0 and 3, 50 checked operations (entered by hand upstream).',
      nccom_forced_ring: 'Ring algorithm, forced. Fastest checked nccom-test run.',
      nccom_mean: 'Mean of the checked nccom-test runs with the runtime’s default algorithm.',
    },
    efa: 'Over EFA at 64 MiB',
    efaYes: 'Yes',
    efaNote: 'The stock runtime sends this 2-rank group over EFA, not NeuronLink.',
    budget: 'Link budget',
    budgetValue: (budget: string, share: string) =>
      `${budget} GB/s per chip; the measured rate is ${share} of it`,
    budgetNote: 'A design value from an earlier SemiAnalysis article, not a measurement.',
    classRange: 'Range in this class',
    classRangeValue: (latency: string, bandwidth: string) => `${latency} cycles, ${bandwidth} GB/s`,
    classRangeNote: (masks: number) =>
      `Over the ${masks} offsets of the class. The values above are for this offset.`,
    range: (min: string, max: string) => (min === max ? min : `${min}–${max}`),
    measuredOn: 'Measured on',
    measuredCore: (partner: number, run: string, chains: string) =>
      `NC0 with NC${partner} on chip 0 of node 3 (run ${run}, chains of ${chains} exchanges).`,
    measuredCoreLarge: (chip: number, chains: string) =>
      `The 2 MiB value: chip ${chip} of node 3, chains of ${chains}.`,
    measuredCoreClass: (first: number, second: number) =>
      `NC0 with NC${first} and with NC${second} on chip 0 of node 3; the link shows the mean of the two.`,
    measuredChip: (launches: string) =>
      `512 B: nccom-test jobs ${launches}. Each job runs every chip pair with this offset at once.`,
    launch: (scope: string, node: string) => `${scope} on ${node}`,
    classMeasurement: 'Class measurement',
    sharedCore: (mask: number, pairs: string, inClass: string) =>
      `One measurement per NeuronCore offset (XOR mask ${mask}), shown on all ${pairs} pairs with that offset. The class has ${inClass} pairs.`,
    sharedChip: (nodeMask: number, chipMask: number, pairs: string, inClass: string) =>
      `One measurement per offset (node XOR ${nodeMask}, chip XOR ${chipMask}), shown on all ${pairs} chip pairs with that offset. The class has ${inClass} chip pairs.`,
    sharedSpan: (first: number, second: number, links: string) =>
      `This link carries four NeuronCore pairs with two offsets (XOR masks ${first} and ${second}). It shows their mean, as do all ${links} links of this class.`,
    otherIndex: 'Different core indices',
    otherIndexIntro: 'The values above are between equal core indices of the two chips.',
    otherIndexRuns: (min: string, max: string, partner: number) =>
      `Between these two core indices only HBM collective_permute runs: ${min}–${max} cycles on the profiler clock (measured on chips 0 and ${partner} of node 0).`,
    otherIndexRefused: (partner: number) =>
      `Between these two core indices nothing runs on the stock runtime (measured on chips 0 and ${partner} of node 0).`,
    otherIndexMissing: 'Between different core indices across nodes: not measured.',
    coreFields: {
      rack: 'Rack',
      tray: 'Tray',
      die: 'Die (driver number)',
      sengine: 'SEngine and HBM stack',
      physical: 'Physical NeuronCore',
      port: 'Port of its SEngine',
      plane: 'Switch plane',
      partner: 'Tray partner',
      cabled: 'Cabled to',
      both: 'Tray link and plane at once',
    },
    ports: { tray: 'tray link', plane: 'switch plane' },
    planes: ['even chips of the rack', 'odd chips of the rack'],
    bothValue: (value: string, budget: string) =>
      `${value} GB/s per chip, of a ${budget} GB/s budget`,
    coreHint: 'Click a second NeuronCore to read the pair.',
    connections: 'Links',
    connectionGroups: {
      inside: 'Inside the chip',
      between: 'To other chips',
      plane: 'Through the switch plane',
    },
    legendTitle: 'Link classes',
    legendHint: 'Tick a class to draw its links.',
    legendShort: {
      seng: 'Same SEngine',
      r: 'R link',
      d2d: 'D2D link',
      tray: 'Tray link',
      'plane-node': 'Switch plane, same node',
      'plane-rack': 'Switch plane, other node',
      cable: 'Rack-to-rack cable',
    },
    legendCount: (links: string) => `${links} links`,
    legendSwitched: (links: string) => `${links} switched paths`,
    legendRouted: 'No direct link: dashed, drawn for a selected pair',
    legendReset: 'Show all',
    scales: {
      core_latency_cycles: 'Inside a chip: cycles per 512 B exchange (profiler)',
      chip_latency_cycles: 'Chip to chip: cycles per 512 B all_gather (nccom-test)',
      core_bandwidth_gbps: 'Inside a chip: GB/s per NeuronCore pair, per direction, 2 MiB',
      chip_bandwidth_gbps: 'Chip to chip: GB/s per chip, one direction, 64 MiB per NeuronCore',
    },
    lighterLatency: 'lighter = fewer cycles',
    lighterBandwidth: 'lighter = more GB/s',
    offScale: (min: string, max: string) =>
      `EFA pairs (${min}–${max} cycles) are beyond this scale.`,
    scaleSeparate: 'Two scales: the two halves are different experiments and are not comparable.',
    heatmapTitles: {
      chip: 'Core to core inside one chip (nisa.sendrecv)',
      node: 'Chip to chip in one node (HBM all_gather)',
      ultraserver: 'Chip to chip across the UltraServer (HBM all_gather)',
    },
    heatmapCaptions: {
      chip: 'Above the diagonal: cycles per 512 B exchange. Below: cycles per 2 MiB exchange, with GB/s per direction. One colour scale, in cycles, for both. Framed: no route on the stock runtime. One measurement per NeuronCore offset (NC0 with NCb on chip 0 of node 3; one 2 MiB value from chip 1), shown for every pair with that offset and for every chip.',
      node: 'Above the diagonal: cycles per 512 B all_gather, timed by nccom-test. Below: GB/s per chip at 64 MiB per NeuronCore. Framed: two hops. Between the same NeuronCore of two chips. One measurement per chip offset: 512 B on nodes 1, 3 and 0; GB/s on node 0, median over 16 chips.',
      ultraserver:
        'Above the diagonal: cycles per 512 B all_gather, timed by nccom-test with outputs checked. Below: GB/s per chip at 64 MiB per NeuronCore. Hatched: the runtime used EFA. Framed: two hops. One measurement per offset of node and chip. Link budget (design values): 512 GB/s tray link, 512 GB/s to the switch plane, 128 GB/s rack to rack.',
    },
    heatmapContext: {
      chip: (name: string) => `Shown for ${name}. Every chip has the same matrix.`,
      node: (node: number) => `Shown for node ${node}. Every node has the same matrix.`,
      ultraserver:
        'Chips are numbered 16 × node + chip: nodes 0 and 1 are rack 0, nodes 2 and 3 rack 1.',
    },
    heatmapAria: {
      chip: 'Heatmap of the 8 NeuronCores of one chip: latency and bandwidth of every pair',
      node: 'Heatmap of the 16 chips of one node: latency and bandwidth of every pair',
      ultraserver:
        'Heatmap of the 64 chips of the UltraServer: latency and bandwidth of every pair',
    },
    heatmapInstructions:
      'Hover a cell to highlight the pair in the scene; click to select it. Keyboard: arrow keys move, Enter selects.',
    axisNode: (node: number) => `node ${node}`,
    dieLabel: (die: number) => `die ${die} (driver)`,
    cellLabels: {
      gpsimd: 'GPSIMD',
      oneHop: '1 hop',
      twoHops: '2 hops',
      gbps: 'GB/s',
    },
    heatmapScales: {
      core_latency_cycles: 'cycles per exchange (1.2 GHz NeuronCore clock)',
      chip_latency_cycles: 'cycles per 512 B message (1.2 GHz)',
      chip_bandwidth_gbps: 'GB/s per chip, one direction, 64 MiB per NeuronCore',
    },
    cellUpperCore: (cycles: string) => `512 B exchange: ${cycles} cycles`,
    cellUpperGpsimd: (cycles: string, dma: string) =>
      `512 B exchange: ${cycles} cycles with the GPSIMD engine (${dma} with the default DMA engine)`,
    cellLowerCore: (cycles: string, gbps: string) =>
      `2 MiB exchange: ${cycles} cycles, ${gbps} GB/s per direction`,
    cellUpperChip: (cycles: string) => `512 B all_gather: ${cycles} cycles`,
    cellLowerChip: (gbps: string) => `64 MiB per NeuronCore: ${gbps} GB/s per chip`,
    cellEfa: 'carried over EFA',
    cellFramedCore: 'no route on the stock runtime',
    cellFramedChip: 'two hops',
    tooltipLatency: 'Latency, 512 B',
    tooltipBandwidth: 'Bandwidth',
    tooltipClick: 'Click for details',
    articleNote:
      'The article’s core-to-core figure was drawn from a newer run that is not published. This matrix is the public file, and differs from the article by up to 0.47%.',
    trainium3nNote:
      'The article also shows a node heatmap for Trainium3n (one switch plane). Its data is not public, so it is not shown here.',
    notes: {
      classMeasurement:
        'Every value is a class measurement, not a measurement of that link. Upstream measured one or two placements per XOR offset of the two endpoints, and the value is shown on every pair with the same offset; the selection panel says where it was measured. Positions in the drawing are schematic, and switch trays are not drawn.',
      separate:
        'Numbers inside a chip and numbers between chips come from different experiments. Inside a chip: a profiled chain of nisa.sendrecv exchanges, and GB/s per NeuronCore pair at 2 MiB. Between chips: one nccom-test all_gather, and GB/s per chip with eight NeuronCore pairs at 64 MiB each. Do not compare or subtract across the two.',
      article:
        'The page shows the public result files. The article’s core-to-core matrix comes from a newer, unpublished run and differs by up to 0.47%. The article’s Trainium3n node heatmap has no public data and is not shown.',
    },
    methodology: [
      'Measured on a trn3.48xlarge UltraServer: 2 racks × 2 nodes × 16 chips × 8 NeuronCores = 512 NeuronCores, with Gen1 switch trays and two switch planes per rack. Software: Neuron SDK 2.33, NKI 0.7, runtime 2.35.30. Dates: 2026-11-11 to 2026-11-13. Cycles are at the 1.2 GHz NeuronCore clock, a configured value: every time was measured in nanoseconds and multiplied by 1.2.',
      'Inside a chip: nisa.sendrecv between two NeuronCores, default DMA engine. Latency is the slope of profiled device time against the length of a chain of 512 B exchanges. Bandwidth is GB/s per NeuronCore pair, per direction, at 2 MiB, and is still latency-bound. The stock runtime only pairs a NeuronCore with the other NeuronCore of its SEngine; the other pairs were reached with an LD_PRELOAD shim that swaps entries of the driver’s core map, leaving compiler, runtime and driver unchanged. One NeuronCore pair per offset was measured, on chip 0 of node 3.',
      'Inside an SEngine the GPSIMD engine is faster at 512 B (858 cycles against 2,254), but it stops at 128 KiB and does not work across SEngines. The chip heatmap shows it on the same-SEngine cells above the diagonal, as the upstream figure does.',
      'Between chips: an HBM all_gather between the same NeuronCore of two chips, as 2-rank groups. Latency is the median time of one 512 B operation reported by nccom-test (50 operations after 10 warm-up operations), with the runtime’s default algorithm: mesh, except ring for the other rack at the same slot and another chip index. Bandwidth is GB/s per chip, one direction, with all 8 NeuronCore pairs of the chip pair sending 64 MiB each: ring algorithm, or mesh for two-hop pairs.',
      'The steady-state rates (385, 245, 112, 149 and 100 GB/s) were entered by hand upstream; their raw captures are not in the repository. 112 GB/s was measured on one two-hop offset and entered for all seven; 149 GB/s was measured on two same-plane offsets and entered for all eight; 149 and 100 GB/s come from runs whose outputs were not checked.',
      'A second 512 B clock exists inside a node: a dependent chain of all_gathers under the profiler (6,943, about 5,817 and about 7,935 cycles for tray partner, same plane and two hops). It reads about 1,800 cycles higher than nccom-test and is shown in the panel as a separate field.',
      'Between chips, every value is for equal core indices. Different core indices were measured only on three chip offsets of node 0; many of those pairings run only as a collective_permute, or do not run at all.',
      'EFA classes describe what the stock runtime does for 2-rank groups, not the wiring: one group over all ranks stays on NeuronLink between nodes in the same slot. Routes depend on the SDK version.',
      'Link budgets (512 GB/s tray link, 512 GB/s to the switch plane, 128 GB/s rack to rack, per chip) are design values from an earlier SemiAnalysis article, not measurements. Rack membership and node numbering come from the driver source. The order of trays, the side of each chip, the place of SEngines on a die and the cable port are not known.',
    ],
    csvNote:
      'Trainium3 UltraServer topology: one row per drawn link, with the measurement of its class',
  },
  zh: {
    aria: 'Trainium3 UltraServer 拓扑：NeuronCore 之间的延迟与带宽',
    colorBy: '链路着色方式',
    colorByTooltip:
      '“链路类别”为每一类链路分配一种颜色。“延迟”和“带宽”按实测值为每条链路着色；芯片内链路与芯片间链路的测量方式不同，因此各用一套色阶。',
    colorModes: {
      class: '链路类别',
      latency: '延迟（512 B，周期）',
      bandwidth: '带宽（GB/s）',
    },
    show: '显示的链路',
    showTooltip: '选择绘制哪些链路类别。场景旁的图例可以单独开关某一类。',
    showModes: {
      all: '全部链路类别',
      core: '仅芯片内',
      chip: '仅芯片间',
      custom: '自定义（图例）',
    },
    view: '视图',
    viewTooltip:
      '3D 模型，或同一结构的平面示意图。浏览器不支持 WebGL 或系统要求减少动态效果时，使用示意图。',
    views: { '3d': '3D 模型', '2d': '2D 示意图' },
    heatmap: '热力图',
    heatmapTooltip:
      '场景下方的矩阵：一颗芯片的 NeuronCore、一个节点的芯片，或 UltraServer 的全部 64 颗芯片。',
    heatmaps: {
      chip: '单颗芯片：8 × 8 个 NeuronCore',
      node: '单个节点：16 × 16 颗芯片',
      ultraserver: 'UltraServer：64 × 64 颗芯片',
    },
    title: 'Trainium3 UltraServer 拓扑：任意两个 NeuronCore 之间的延迟与带宽',
    qualifier:
      'trn3.48xlarge UltraServer，4 个节点，Gen1 交换托盘 · Neuron SDK 2.33，NKI 0.7，runtime 2.35.30 · 2026-11-11 至 2026-11-13',
    autoRotate: '自动旋转',
    autoRotateTooltip:
      '指针不在 3D 模型上时，模型会缓慢转动。系统要求减少动态效果时关闭。“重置视角”会把相机恢复到初始位置。',
    listSeparator: '，',
    sentenceSeparator: '；',
    resetView: '重置视角',
    scene3d:
      'Trainium3 UltraServer 的 3D 模型：512 个 NeuronCore 分布在 2 个机柜、4 个节点、32 个托盘的 64 颗芯片上，并画出它们之间的链路',
    scene2d:
      'Trainium3 UltraServer 的示意图：512 个 NeuronCore 分布在 2 个机柜、4 个节点、32 个托盘的 64 颗芯片上，并画出它们之间的链路',
    instructions3d:
      '拖动旋转，滚轮缩放，右键拖动或按住 Shift 拖动平移。点击一条链路、一颗芯片，或先后点击两个 NeuronCore。',
    instructions2d:
      '点击一条链路、一颗芯片，或先后点击两个 NeuronCore。键盘：方向键在 NeuronCore 间移动，Enter 选中，C 选中所在芯片，Esc 取消。',
    loading3d: '正在加载 3D 模型。加载完成前，示意图展示的是同一结构。',
    noWebgl: '当前浏览器无法绘制 3D 模型（WebGL 不可用），示意图展示的是同一结构。',
    reducedMotion:
      '系统要求减少动态效果，因此显示示意图。在“视图”中选择“3D 模型”可打开不带自动旋转的模型。',
    rack: (rack: number) => `机柜 ${rack}`,
    node: (node: number) => `节点 ${node}`,
    switchGap: '交换托盘（未绘制）',
    coreName: (node: number, index: number, core: number) =>
      `节点 ${node}，芯片 ${index}，NC${core}`,
    chipName: (node: number, index: number) => `节点 ${node}，芯片 ${index}`,
    chipShort: (node: number, index: number) => `节点 ${node} · 芯片 ${index}`,
    sengineName: (first: number) => `SEngine {${first},${first + 1}}`,
    ncName: (core: number) => `NC${core}`,
    panelTitle: '选中项详情',
    panelEmpty: '选中一个元素以查看详情',
    panelHint: '点击一条链路、一颗芯片，或先后点击两个 NeuronCore。',
    clear: '取消选中',
    kinds: {
      link: '链路',
      pair: '一对 NeuronCore',
      chips: '一对芯片',
      core: 'NeuronCore',
      chip: '芯片',
    },
    classes: {
      seng: '同一 SEngine（共用 HBM 堆叠）',
      r: 'R 链路（同一 die）',
      d2d: 'D2D 链路（die 之间）',
      diagonal: '无直连链路：芯片内两跳',
      tray: '托盘链路',
      'plane-node': '交换平面，同一节点',
      'twohop-node': '两跳，同一节点',
      'plane-rack': '交换平面，同机柜另一节点',
      'twohop-rack': '两跳，同机柜另一节点',
      cable: '机柜间线缆',
      'efa-same-slot': 'EFA：另一机柜，相同槽位',
      'efa-other-slot': 'EFA：另一机柜，不同槽位',
    },
    classDescriptions: {
      seng: '同一 SEngine 的两个 NeuronCore。二者共用一个 HBM 堆叠，也是默认的 LNC=2 配对。',
      r: '同一 die 上的两个 SEngine，由 R 链路相连：一跳。',
      d2d: '两个 die 上位置相对的 SEngine，由 D2D 链路相连：一跳。',
      diagonal:
        '位于不同 die 且不同列的 SEngine。二者之间没有链路，数据交换需要两跳。所有原厂集合通信都拒绝这一配对；nisa.sendrecv 只有借助 core-map shim 才能到达。',
      tray: '同一托盘上的两颗芯片，由托盘链路直接相连。',
      'plane-node': '同一节点内奇偶性相同的两颗芯片：经所属交换平面一跳到达。交换机未绘制。',
      'twohop-node':
        '同一节点内位于不同托盘、奇偶性不同的两颗芯片。没有直连路径：先经交换机一跳，再走托盘链路。',
      'plane-rack':
        '同一机柜的两个节点中奇偶性相同的两颗芯片：经所属交换平面一跳到达。交换机未绘制。',
      'twohop-rack':
        '同一机柜的两个节点中奇偶性不同的两颗芯片。没有直连路径：512 B 时走两跳，64 MiB 时原厂 runtime 改走 EFA。',
      cable: '另一机柜相同槽位上编号相同的芯片，每颗芯片由一根机柜间线缆相连。',
      'efa-same-slot':
        '另一机柜、相同槽位、芯片编号不同。作为 2-rank 组时没有 NeuronLink 路径：原厂 runtime 使用 EFA。',
      'efa-other-slot':
        '另一机柜、不同槽位。作为 2-rank 组时没有 NeuronLink 路径：原厂 runtime 使用 EFA。',
    },
    linkNotes: {
      tray: '每个托盘画两条线，每组端口一条。数值是整颗芯片经两条线合计的结果。',
      cable: '线缆接在哪个端口尚不清楚，因此连线画在芯片本体上。',
    },
    latency: '延迟，512 B',
    cycles: (value: string) => `${value} 周期`,
    cyclesWithTime: (value: string, time: string) => `${value} 周期（${time}）`,
    clockCore: 'Profiler 时钟：一串 nisa.sendrecv 交换的设备时间随链长变化的斜率，默认 DMA 引擎。',
    clockChip: (algorithm: string) =>
      `nccom-test 时钟：单次 HBM all_gather 的中位耗时，${algorithm} 算法。`,
    gpsimd: '使用 GPSIMD 引擎',
    gpsimdNote: '仅在同一 SEngine 内可用，最大 128 KiB。',
    otherClock: '另一种时钟（profiler 链）',
    otherClockNote: (clock: string, ranks: number) =>
      `节点 0 内在 profiler 下运行的依赖链（${clock}，${ranks} 个 rank）。不能与 nccom-test 的数值比较。`,
    otherClockMissing: '跨节点未测量。',
    chainClocks: {
      'collectives span': 'collectives 队列',
      'instruction span': 'instruction 队列',
    },
    bandwidth: '带宽',
    bandwidthCore: (value: string) => `每对 NeuronCore、单方向 ${value} GB/s`,
    bandwidthCoreNote: (cycles: string) =>
      `每次交换 2 MiB（${cycles} 周期）。仍受延迟限制，不是链路速率。`,
    bandwidthChip: (value: string) => `每颗芯片、单方向 ${value} GB/s`,
    bandwidthChipNote: '每个 NeuronCore 发送 64 MiB，这对芯片的 8 对 NeuronCore 同时运行。',
    bandwidthSources: {
      steady_chain_ring:
        'Ring 算法。在节点 0 上对链式 all_gather 按主机时钟取斜率，取 16 颗芯片的中位数（上游手工录入）。',
      steady_chain_mesh:
        'Mesh 算法并加大通道缓冲区，因为 Ring 拒绝两跳配对。链斜率只在芯片偏移 3 上测得，其余六个奇数偏移沿用该值（上游手工录入）。',
      steady_500_op_unchecked:
        '跨四个节点运行 500 次操作，未校验输出（上游手工录入）。同机柜另一节点的数值在芯片偏移 0 和 2 上测得，并沿用于全部八个偶数偏移。',
      steady_two_node_ring:
        'Ring 算法。在节点 0 和节点 3 上运行的双节点作业，50 次已校验操作（上游手工录入）。',
      nccom_forced_ring: '强制使用 Ring 算法。取已校验的 nccom-test 运行中最快的一次。',
      nccom_mean: '使用 runtime 默认算法的已校验 nccom-test 运行的平均值。',
    },
    efa: '64 MiB 时走 EFA',
    efaYes: '是',
    efaNote: '原厂 runtime 通过 EFA 而非 NeuronLink 传输这一 2-rank 组。',
    budget: '链路预算',
    budgetValue: (budget: string, share: string) =>
      `每颗芯片 ${budget} GB/s；实测速率为其 ${share}`,
    budgetNote: '该值是 SemiAnalysis 此前文章给出的设计值，并非实测。',
    classRange: '该类别内的范围',
    classRangeValue: (latency: string, bandwidth: string) => `${latency} 周期，${bandwidth} GB/s`,
    classRangeNote: (masks: number) => `覆盖该类别的 ${masks} 个偏移。上方数值对应当前偏移。`,
    range: (min: string, max: string) => (min === max ? min : `${min}–${max}`),
    measuredOn: '测量位置',
    measuredCore: (partner: number, run: string, chains: string) =>
      `节点 3 的芯片 0 上，NC0 与 NC${partner}（运行 ${run}，链长 ${chains} 次交换）。`,
    measuredCoreLarge: (index: number, chains: string) =>
      `2 MiB 的数值：节点 3 的芯片 ${index}，链长 ${chains}。`,
    measuredCoreClass: (first: number, second: number) =>
      `节点 3 的芯片 0 上，NC0 分别与 NC${first} 和 NC${second}；链路显示二者的平均值。`,
    measuredChip: (launches: string) =>
      `512 B：nccom-test 作业 ${launches}。每个作业同时运行该偏移下的全部芯片对。`,
    launch: (scope: string, node: string) => `${scope}（${node}）`,
    classMeasurement: '类别测量',
    sharedCore: (mask: number, pairs: string, inClass: string) =>
      `每个 NeuronCore 偏移（XOR 掩码 ${mask}）只测一次，数值用于该偏移下的全部 ${pairs} 对。该类别共 ${inClass} 对。`,
    sharedChip: (nodeMask: number, chipMask: number, pairs: string, inClass: string) =>
      `每个偏移（节点 XOR ${nodeMask}，芯片 XOR ${chipMask}）只测一次，数值用于该偏移下的全部 ${pairs} 对芯片。该类别共 ${inClass} 对芯片。`,
    sharedSpan: (first: number, second: number, links: string) =>
      `这条链路承载四对 NeuronCore，涉及两个偏移（XOR 掩码 ${first} 和 ${second}）。它显示二者的平均值，该类别的全部 ${links} 条链路同样如此。`,
    otherIndex: '核心编号不同时',
    otherIndexIntro: '以上数值在两颗芯片上核心编号相同的两端之间测得。',
    otherIndexRuns: (min: string, max: string, partner: number) =>
      `这两个核心编号之间只有 HBM collective_permute 可以运行：profiler 时钟下 ${min}–${max} 周期（在节点 0 的芯片 0 与芯片 ${partner} 上测得）。`,
    otherIndexRefused: (partner: number) =>
      `这两个核心编号之间，原厂 runtime 下没有任何方法可以运行（在节点 0 的芯片 0 与芯片 ${partner} 上测得）。`,
    otherIndexMissing: '跨节点且核心编号不同：未测量。',
    coreFields: {
      rack: '机柜',
      tray: '托盘',
      die: 'Die（驱动编号）',
      sengine: 'SEngine 与 HBM 堆叠',
      physical: '物理 NeuronCore',
      port: '所属 SEngine 的端口',
      plane: '交换平面',
      partner: '同托盘芯片',
      cabled: '线缆连接到',
      both: '托盘链路与交换平面同时使用',
    },
    ports: { tray: '托盘链路', plane: '交换平面' },
    planes: ['机柜内的偶数号芯片', '机柜内的奇数号芯片'],
    bothValue: (value: string, budget: string) => `每颗芯片 ${value} GB/s，预算为 ${budget} GB/s`,
    coreHint: '再点击一个 NeuronCore 即可查看这一对的数值。',
    connections: '链路',
    connectionGroups: {
      inside: '芯片内',
      between: '到其他芯片',
      plane: '经交换平面',
    },
    legendTitle: '链路类别',
    legendHint: '勾选某一类别以绘制其链路。',
    legendShort: {
      seng: '同一 SEngine',
      r: 'R 链路',
      d2d: 'D2D 链路',
      tray: '托盘链路',
      'plane-node': '交换平面，同一节点',
      'plane-rack': '交换平面，另一节点',
      cable: '机柜间线缆',
    },
    legendCount: (links: string) => `${links} 条链路`,
    legendSwitched: (links: string) => `${links} 条交换路径`,
    legendRouted: '无直连链路：虚线，选中一对后绘制',
    legendReset: '全部显示',
    scales: {
      core_latency_cycles: '芯片内：每次 512 B 交换的周期数（profiler）',
      chip_latency_cycles: '芯片间：每次 512 B all_gather 的周期数（nccom-test）',
      core_bandwidth_gbps: '芯片内：每对 NeuronCore、单方向的 GB/s，2 MiB',
      chip_bandwidth_gbps: '芯片间：每颗芯片、单方向的 GB/s，每个 NeuronCore 64 MiB',
    },
    lighterLatency: '颜色越浅，周期数越少',
    lighterBandwidth: '颜色越浅，GB/s 越高',
    offScale: (min: string, max: string) => `EFA 配对（${min}–${max} 周期）超出该色阶。`,
    scaleSeparate: '两套色阶：两部分是不同的实验，不能相互比较。',
    heatmapTitles: {
      chip: '单颗芯片内的核心间交换（nisa.sendrecv）',
      node: '单个节点内的芯片间通信（HBM all_gather）',
      ultraserver: '整台 UltraServer 的芯片间通信（HBM all_gather）',
    },
    heatmapCaptions: {
      chip: '对角线上方：每次 512 B 交换的周期数。下方：每次 2 MiB 交换的周期数及单方向 GB/s。两部分共用一套以周期数计的色阶。加框：原厂 runtime 下没有路由。每个 NeuronCore 偏移只测一次（节点 3 的芯片 0 上 NC0 与 NCb；有一个 2 MiB 数值来自芯片 1），数值用于该偏移下的每一对以及每一颗芯片。',
      node: '对角线上方：每次 512 B all_gather 的周期数，由 nccom-test 计时。下方：每个 NeuronCore 发送 64 MiB 时每颗芯片的 GB/s。加框：两跳。两颗芯片上编号相同的 NeuronCore 之间测得。每个芯片偏移只测一次：512 B 在节点 1、3、0 上测得；GB/s 在节点 0 上测得，取 16 颗芯片的中位数。',
      ultraserver:
        '对角线上方：每次 512 B all_gather 的周期数，由 nccom-test 计时并校验输出。下方：每个 NeuronCore 发送 64 MiB 时每颗芯片的 GB/s。斜线填充：runtime 使用了 EFA。加框：两跳。每个节点与芯片偏移只测一次。链路预算（设计值）：托盘链路 512 GB/s，到交换平面 512 GB/s，机柜间 128 GB/s。',
    },
    heatmapContext: {
      chip: (name: string) => `当前显示：${name}。每颗芯片的矩阵都相同。`,
      node: (node: number) => `当前显示：节点 ${node}。每个节点的矩阵都相同。`,
      ultraserver: '芯片编号为 16 × 节点 + 芯片：节点 0、1 属于机柜 0，节点 2、3 属于机柜 1。',
    },
    heatmapAria: {
      chip: '单颗芯片 8 个 NeuronCore 的热力图：每一对的延迟与带宽',
      node: '单个节点 16 颗芯片的热力图：每一对的延迟与带宽',
      ultraserver: 'UltraServer 全部 64 颗芯片的热力图：每一对的延迟与带宽',
    },
    heatmapInstructions:
      '悬停单元格可在场景中高亮对应的一对，点击即可选中。键盘：方向键移动，Enter 选中。',
    axisNode: (node: number) => `节点 ${node}`,
    dieLabel: (die: number) => `die ${die}（驱动编号）`,
    cellLabels: {
      gpsimd: 'GPSIMD',
      oneHop: '1 跳',
      twoHops: '2 跳',
      gbps: 'GB/s',
    },
    heatmapScales: {
      core_latency_cycles: '每次交换的周期数（1.2 GHz NeuronCore 时钟）',
      chip_latency_cycles: '每条 512 B 消息的周期数（1.2 GHz）',
      chip_bandwidth_gbps: '每颗芯片、单方向的 GB/s，每个 NeuronCore 64 MiB',
    },
    cellUpperCore: (cycles: string) => `512 B 交换：${cycles} 周期`,
    cellUpperGpsimd: (cycles: string, dma: string) =>
      `512 B 交换：使用 GPSIMD 引擎为 ${cycles} 周期（默认 DMA 引擎为 ${dma}）`,
    cellLowerCore: (cycles: string, gbps: string) =>
      `2 MiB 交换：${cycles} 周期，单方向 ${gbps} GB/s`,
    cellUpperChip: (cycles: string) => `512 B all_gather：${cycles} 周期`,
    cellLowerChip: (gbps: string) => `每个 NeuronCore 64 MiB：每颗芯片 ${gbps} GB/s`,
    cellEfa: '走 EFA',
    cellFramedCore: '原厂 runtime 下没有路由',
    cellFramedChip: '两跳',
    tooltipLatency: '延迟，512 B',
    tooltipBandwidth: '带宽',
    tooltipClick: '点击查看详情',
    articleNote:
      '文章中的核心间交换图取自一次尚未公开的较新运行。此处的矩阵来自公开文件，与文章相差最多 0.47%。',
    trainium3nNote:
      '文章还给出了 Trainium3n（单交换平面）的节点热力图。其数据未公开，因此此处不显示。',
    notes: {
      classMeasurement:
        '每个数值都是类别测量值，而不是对该条链路本身的测量。上游对两端的每个 XOR 偏移只测量一到两个位置，数值用于偏移相同的每一对；选中项详情会说明测量位置。图中的位置仅为示意，交换托盘未绘制。',
      separate:
        '芯片内与芯片间的数值来自不同的实验。芯片内：在 profiler 下运行一串 nisa.sendrecv 交换，带宽是每对 NeuronCore 在 2 MiB 下的 GB/s。芯片间：nccom-test 的单次 all_gather，带宽是八对 NeuronCore 各发送 64 MiB 时每颗芯片的 GB/s。两者不能相互比较或相减。',
      article:
        '本页显示公开的结果文件。文章中的核心间矩阵来自一次未公开的较新运行，与本页相差最多 0.47%。文章中的 Trainium3n 节点热力图没有公开数据，因此不显示。',
    },
    methodology: [
      '测量在一台 trn3.48xlarge UltraServer 上完成：2 个机柜 × 2 个节点 × 16 颗芯片 × 8 个 NeuronCore，共 512 个 NeuronCore，使用 Gen1 交换托盘，每个机柜有两个交换平面。软件：Neuron SDK 2.33、NKI 0.7、runtime 2.35.30。日期：2026-11-11 至 2026-11-13。周期数按 1.2 GHz 的 NeuronCore 时钟计算，该频率是配置值：所有时间均以纳秒测得，再乘以 1.2。',
      '芯片内：两个 NeuronCore 之间的 nisa.sendrecv，使用默认 DMA 引擎。延迟是一串 512 B 交换的 profiler 设备时间随链长变化的斜率。带宽是每对 NeuronCore、单方向在 2 MiB 下的 GB/s，仍受延迟限制。原厂 runtime 只能把一个 NeuronCore 与同一 SEngine 的另一个 NeuronCore 配对；其余配对通过 LD_PRELOAD shim 交换驱动 core map 中的条目来实现，编译器、runtime 和驱动均未改动。每个偏移只测量一对 NeuronCore，位置是节点 3 的芯片 0。',
      '在同一 SEngine 内，GPSIMD 引擎在 512 B 时更快（858 周期，对比 2,254 周期），但它最大只支持 128 KiB，也不能跨 SEngine 使用。与上游图表一致，芯片热力图在对角线上方的同 SEngine 单元格中显示 GPSIMD 的数值。',
      '芯片间：两颗芯片上编号相同的 NeuronCore 之间以 2-rank 组运行 HBM all_gather。延迟是 nccom-test 报告的单次 512 B 操作的中位耗时（10 次 warmup 操作之后的 50 次操作），使用 runtime 的默认算法：一般为 Mesh，另一机柜相同槽位且芯片编号不同时为 Ring。带宽是每颗芯片、单方向的 GB/s，这对芯片的 8 对 NeuronCore 各发送 64 MiB：使用 Ring 算法，两跳配对使用 Mesh。',
      '稳态速率（385、245、112、149 和 100 GB/s）由上游手工录入，其原始采集数据不在仓库中。112 GB/s 只在一个两跳偏移上测得，并沿用于全部七个两跳偏移；149 GB/s 在两个同平面偏移上测得，并沿用于全部八个；149 和 100 GB/s 来自未校验输出的运行。',
      '节点内还有第二种 512 B 时钟：在 profiler 下运行的 all_gather 依赖链（同托盘、同平面、两跳分别为 6,943、约 5,817 和约 7,935 周期）。它比 nccom-test 的读数高约 1,800 周期，在详情面板中作为单独字段显示。',
      '芯片间的所有数值都在核心编号相同的两端之间测得。核心编号不同的情况只在节点 0 的三个芯片偏移上测量过；其中许多配对只能以 collective_permute 运行，或根本无法运行。',
      'EFA 类别描述的是原厂 runtime 对 2-rank 组的处理方式，而不是布线：覆盖全部 rank 的单个组在相同槽位的节点之间仍走 NeuronLink。路由取决于 SDK 版本。',
      '链路预算（每颗芯片：托盘链路 512 GB/s，到交换平面 512 GB/s，机柜间 128 GB/s）是 SemiAnalysis 此前文章给出的设计值，并非实测。机柜归属和节点编号来自驱动源码。托盘的排列顺序、每颗芯片位于哪一侧、SEngine 在 die 上的位置以及线缆所用端口均未知。',
    ],
    csvNote: 'Trainium3 UltraServer 拓扑：每条绘制的链路一行，附其类别的测量值',
  },
} as const;

export type TopologyStrings = (typeof STRINGS)['en' | 'zh'];
