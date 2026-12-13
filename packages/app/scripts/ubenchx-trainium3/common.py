"""Shared helpers for the uBenchX Trainium3 data generators (Python 3.10+, stdlib only).

Each generator reads result files from a local clone of SemiAnalysisAI/InferenceX, checks that the
clone is at the pinned commit and that every file has the pinned sha256, and writes one compact
dataset under packages/app/src/components/ubenchx/trainium3/<test>/data.json.
"""

import csv
import hashlib
import json
import subprocess
from pathlib import Path

REPOSITORY = "SemiAnalysisAI/InferenceX"
COMMIT = "4998be6aaa5d45258471178082ee7935ceb4fa60"
APP_DATA_ROOT = Path(__file__).resolve().parents[2] / "src" / "components" / "ubenchx" / "trainium3"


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


def write_dataset(test: str, dataset: dict) -> Path:
    """Writes the dataset; the repository formatter (`bun run fmt:fix`) settles the layout."""
    target = APP_DATA_ROOT / test / "data.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(dataset, indent=2, ensure_ascii=False) + "\n")
    return target
