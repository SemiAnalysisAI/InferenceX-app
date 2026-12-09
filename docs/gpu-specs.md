# GPU Specs

## Conventions

- Scale-up bandwidth is unidirectional; halve vendor bidirectional figures. TFLOPS are dense tensor peak without sparsity.
- NIC strings are `{Model} {PortSpec}`, because the model names the generation. `GbE` means Ethernet; a bare `G` means InfiniBand.
- Memory type stays out of the GPU Specs table, since bandwidth matters more; chip pages show it.

## Hardware facts

- GB200 and GB300 NVL72 have one scale-out NIC per GPU (ConnectX-7 400G NDR, ConnectX-8 800G XDR), verified on the benchmark systems by PCI inventory and RDMA link rate. A `null` topology means unspecified, not absent.
- SXM and NVL72 variants of one chip differ in memory, TDP and TFLOPS. B300 and GB300 improve only FP4. MI355X is AMD's first FP4 GPU.
- B300's 1100 W TDP is separate from its 1.9 kW all-in provisioned power reference.

## Topology diagrams

- Leaf switches sit inside the rail pod; spines number half the leaves when they share a switch model. B200 uses Google's gIB SKU: TH3 leaves, TH4 spines, 4 pods of 4 servers.
- Dashed lines abstract many connections. Dual-port NICs draw two lines, one per independent port.

## Not yet enforced

- The NIC naming pattern is pinned per existing GPU, not checked for new `GPU_SPECS` entries.
