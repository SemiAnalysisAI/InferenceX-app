// Shared between the console and the lazily loaded Ring Relay: whether a flight is held
// across a close or a route change, and whether the next open should resume it.
export const HALO_FLIGHT = 'halo-flight-held';
let held = false;
let resume = false;

export const flightHeld = () => held;

export function markFlight(next: boolean) {
  if (held === next) return;
  held = next;
  window.dispatchEvent(new Event(HALO_FLIGHT));
}

export function requestResume(next: boolean) {
  resume = next;
}

export const resumeAsked = () => resume;

export function takeResume() {
  const value = resume;
  resume = false;
  return value;
}
