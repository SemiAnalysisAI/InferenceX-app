// When the visitor last pressed on a chart point, shared by the theme modules so their DOM scans
// can wait out the stock pin transition.
let pinAt = Number.NEGATIVE_INFINITY;

export const markPin = () => {
  pinAt = performance.now();
};

/** Milliseconds since the last chart press; Infinity before the first one. */
export const msSincePin = () => performance.now() - pinAt;
