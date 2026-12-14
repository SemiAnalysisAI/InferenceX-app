"""Shared helpers for the uBenchX Blackwell data generators (Python 3.10+, stdlib only).

Each generator reads result files from a local clone of SemiAnalysisAI/microbench-blackwell, checks
that the clone is at the pinned commit and that every file has the pinned sha256, and writes one
compact dataset under packages/app/src/components/ubenchx/blackwell/<test>/data.json.
"""

import csv
import hashlib
import json
import subprocess
from pathlib import Path

REPOSITORY = "SemiAnalysisAI/microbench-blackwell"
COMMIT = "9a068d853d5c3676939eb46fe21ff6d6a2a4133b"
APP_DATA_ROOT = Path(__file__).resolve().parents[2] / "src" / "components" / "ubenchx" / "blackwell"

# The SM clock the repository's plot scripts convert cycles to nanoseconds with (GPU_CLOCK_MHZ).
CLOCK_MHZ = 1965
# The "Theoretical Max (8 TB/s)" line of the repository's throughput plots.
HBM_PEAK_TBPS = 8.0

RUN = {
    "gpu": "NVIDIA B200 (SM100), 148 SMs",
    "providers": "B200 nodes from Nebius and Verda",
    "repository_commit_date": "2026-05-10",
}


def check_clone(clone: Path) -> None:
    """Fails unless the clone's HEAD is the pinned commit."""
    head = subprocess.run(
        ["git", "-C", str(clone), "rev-parse", "HEAD"], check=True, capture_output=True, text=True
    ).stdout.strip()
    if head != COMMIT:
        raise SystemExit(f"{clone} is at {head}, expected {COMMIT}")


def source(clone: Path, path: str, sha256: str) -> dict:
    """A source record for the dataset, after checking the file against its pinned sha256."""
    actual = hashlib.sha256((clone / path).read_bytes()).hexdigest()
    if actual != sha256:
        raise SystemExit(f"{path}: sha256 {actual}, expected {sha256}")
    return {"repository": REPOSITORY, "commit": COMMIT, "path": path, "sha256": sha256}


def read_csv(clone: Path, path: str) -> list[dict]:
    with open(clone / path, newline="") as handle:
        return list(csv.DictReader(handle))


def number(text: str) -> int | float:
    """A CSV cell as an int when it is one (`148.0` included), else as a float."""
    value = float(text)
    return int(value) if value.is_integer() else value


def mark_best(rows: list[dict], group: str, metric: str, highest: bool) -> None:
    """Sets `best` on the row with the highest (or lowest) metric of each `group` value.

    The repository's plots draw this envelope: the best configuration at each bytes-in-flight.
    The first row wins a tie, as pandas' idxmax and idxmin do.
    """
    winners: dict = {}
    for row in rows:
        current = winners.get(row[group])
        better = current is None or (
            row[metric] > current[metric] if highest else row[metric] < current[metric]
        )
        if better:
            winners[row[group]] = row
    for row in rows:
        row["best"] = winners[row[group]] is row


def tuples(rows: list[dict], columns: list[str]) -> list[list]:
    return [[row[column] for column in columns] for row in rows]


def write_dataset(test: str, dataset: dict) -> Path:
    """Writes the dataset; the repository formatter (`bun run fmt:fix`) settles the layout."""
    target = APP_DATA_ROOT / test / "data.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(dataset, indent=2, ensure_ascii=False) + "\n")
    return target
