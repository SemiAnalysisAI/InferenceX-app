class MinHeap {
  size = 0;
  private readonly items: Float64Array;

  constructor(capacity: number) {
    this.items = new Float64Array(capacity);
  }

  get top(): number {
    return this.items[0]!;
  }

  push(value: number): void {
    const { items } = this;
    let at = this.size;
    this.size += 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (items[parent]! <= value) break;
      items[at] = items[parent]!;
      at = parent;
    }
    items[at] = value;
  }

  pop(): number {
    const { items } = this;
    const { top } = this;
    this.size -= 1;
    const last = items[this.size]!;
    let at = 0;
    for (let child = 1; child < this.size; child = 2 * at + 1) {
      if (child + 1 < this.size && items[child + 1]! < items[child]!) child += 1;
      if (items[child]! >= last) break;
      items[at] = items[child]!;
      at = child;
    }
    items[at] = last;
    return top;
  }
}

/** Adds a value and returns the `q` quantile of every value added so far. */
export function runningQuantile(q: number, capacity: number): (value: number) => number {
  // Values up to the quantile's rank, negated so the largest of them is on top, and the rest.
  const lower = new MinHeap(capacity);
  const upper = new MinHeap(capacity);
  return (value) => {
    if (lower.size > 0 && value > -lower.top) upper.push(value);
    else lower.push(-value);
    const position = (lower.size + upper.size - 1) * q;
    const rank = Math.floor(position);
    while (lower.size > rank + 1) upper.push(-lower.pop());
    while (lower.size <= rank) lower.push(-upper.pop());
    const low = -lower.top;
    return position === rank ? low : low + (upper.top - low) * (position - rank);
  };
}
