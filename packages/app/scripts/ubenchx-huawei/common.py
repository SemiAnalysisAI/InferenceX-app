"""Shared helpers for the uBenchX Huawei data generators (Python 3.10+).

The views of the Huawei set read the figures of the SemiAnalysis article "The Huawei-DeepSeek
Symbiosis" (packages/app/content/blog/huawei-deepseek.mdx), because the raw result files of those
microbenchmarks are not in a repository. A generator pins its figure by SHA-256 and writes one
compact dataset under packages/app/src/components/ubenchx/huawei/<test>/data.json. A dataset says
under `extras.provenance` how its values were obtained: `transcribed` (printed in the figure and
copied exactly) or `digitized` (read back from plotted marks, with the stated precision).
"""

import hashlib
import json
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[2]
APP_DATA_ROOT = APP_ROOT / "src" / "components" / "ubenchx" / "huawei"
FIGURE_DIRECTORY = "packages/app/public/images/huawei-deepseek"

# The figures are files of this repository; the commit is the one that added them.
REPOSITORY = "SemiAnalysisAI/InferenceX-app"
COMMIT = "6297b9689692ec18052d6fb9bb24ac1a527b7d31"

ARTICLE = "The Huawei-DeepSeek Symbiosis (SemiAnalysis, 2026-10-21)"
ARTICLE_URL = "https://newsletter.semianalysis.com/p/huawei-deepseek"
DEVICE = "Ascend 950PR_9579: 28 Cube cores, 56 Vector cores, 128 GiB HBM"


def source(name: str, sha256: str) -> dict:
    """A source record for a figure, after checking the file against its pinned sha256."""
    actual = hashlib.sha256((APP_ROOT / "public" / "images" / "huawei-deepseek" / name).read_bytes()).hexdigest()
    if actual != sha256:
        raise SystemExit(f"{name}: sha256 {actual}, expected {sha256}")
    return {
        "repository": REPOSITORY,
        "commit": COMMIT,
        "path": f"{FIGURE_DIRECTORY}/{name}",
        "sha256": sha256,
    }


def run(figure_title: str) -> dict:
    return {
        "device": DEVICE,
        "article": ARTICLE,
        "article_url": ARTICLE_URL,
        "figure": figure_title,
    }


def write_dataset(test: str, dataset: dict) -> Path:
    """Writes the dataset; the repository formatter (`bun run fmt:fix`) settles the layout."""
    target = APP_DATA_ROOT / test / "data.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(dataset, indent=2, ensure_ascii=False) + "\n")
    return target
