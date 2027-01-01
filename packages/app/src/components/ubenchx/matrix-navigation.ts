export interface MatrixCell {
  i: number;
  j: number;
}

/** Coordinates follow the displayed matrix order, which can differ from numeric SM IDs. */
export function moveMatrixCell(key: string, cell: MatrixCell | null, size: number) {
  if (size < 1) return null;
  const { i, j } = cell ?? { i: 0, j: 0 };
  switch (key) {
    case 'ArrowRight': {
      return { i, j: Math.min(size - 1, j + 1) };
    }
    case 'ArrowLeft': {
      return { i, j: Math.max(0, j - 1) };
    }
    case 'ArrowDown': {
      return { i: Math.min(size - 1, i + 1), j };
    }
    case 'ArrowUp': {
      return { i: Math.max(0, i - 1), j };
    }
    case 'Home': {
      return { i, j: 0 };
    }
    case 'End': {
      return { i, j: size - 1 };
    }
    default: {
      return null;
    }
  }
}
