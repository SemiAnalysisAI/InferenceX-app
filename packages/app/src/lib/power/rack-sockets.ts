/** `power_audit.cpu.sensor_kind` of the socket meter each unit's model takes as its CPU input. */
export type CpuSocketSensorKind = 'grace_socket' | 'vera_socket' | 'rapl_package';

/**
 * The whole-socket ACPI meter on a rack (InferenceX `cpu_side.ACPI_SOCKET_KINDS`). Kept apart
 * from the power model so UI code can ask about a rack's CPU without loading the model.
 */
export const RACK_SOCKET_KINDS = {
  gb200: 'grace_socket',
  gb300: 'grace_socket',
  vr200: 'vera_socket',
} as const satisfies Record<string, CpuSocketSensorKind>;

/** Whether a lowercase hardware key is a rack whose trays carry Vera, not Grace, sockets. */
export const isVeraRack = (hardware: string): boolean =>
  Object.hasOwn(RACK_SOCKET_KINDS, hardware) &&
  RACK_SOCKET_KINDS[hardware as keyof typeof RACK_SOCKET_KINDS] === 'vera_socket';
