"""Builds the Ascend 950PR die sharing groups dataset from the labels printed in the article's figure.

    python3 packages/app/scripts/ubenchx-huawei/die_sharing_groups.py
    bun run fmt:fix

The figure "Ascend 950PR die sharing groups" is a schematic: every datum in it is a printed label
(a subsystem, its sharing group, one Cube ID and two Vector IDs, or "Unobserved"). The table below
is those labels transcribed cell by cell, in the positions the figure draws them, die 1 mirrored
as drawn. Nothing is measured or inferred here; the script checks the transcription against what
the figure itself states (14 Cube and 28 Vector observed per die, the subsystems of each group in
the legend, one dashed group per die with a single observed subsystem) and refuses to write a
dataset that disagrees. Standard library only.
"""

from common import run, source, write_dataset

FIGURE = "ascend-inferred-resource-groups.png"
SHA256 = "48ae64b7b3a15c2bc1b03f0fba89ea4c47dd53a64b3547da05a3a3fedaa7ebc6"

# The legend of the figure: the within-die subsystems of each sharing group.
GROUPS = {
    "A": (0, 2, 4),
    "B": (1, 3, 5),
    "C": (6, 8, 10),
    "D": (7, 9, 11),
    "E": (12, 14, 16),
    "F": (13, 15, 17),
}
# The groups the figure outlines with a dashed line ("only one observed subsystem"), per die.
DASHED = {0: "E", 1: "F"}
# What the figure prints beside each die's name.
OBSERVED = {"cube": 14, "vector": 28}

CPU = "AI CPU cluster"
U = None  # "Unobserved"

# One entry per cell, row by row as drawn: (subsystem, Cube ID, Vector IDs), `CPU` for an AI CPU
# cluster, and `(subsystem, U)` for a subsystem the figure marks "Unobserved".
DIES = {
    0: [
        [(0, 0, (18, 19)), (2, 2, (22, 23)), (4, 4, (26, 27)), CPU],
        [(1, 1, (20, 21)), (6, 6, (30, 31)), (7, 7, (32, 33)), (12, U)],
        [(3, 3, (24, 25)), (8, 8, (34, 35)), (9, 9, (36, 37)), (14, 14, (46, 47))],
        [(5, U), (10, 10, (38, 39)), (11, 11, (40, 41)), (16, U)],
        [CPU, (13, 13, (44, 45)), (15, 15, (48, 49)), (17, U)],
    ],
    1: [
        [CPU, (4, 58, (80, 81)), (2, 56, (76, 77)), (0, 54, (72, 73))],
        [(12, 66, (96, 97)), (7, 61, (86, 87)), (6, 60, (84, 85)), (1, 55, (74, 75))],
        [(14, 68, (100, 101)), (9, 63, (90, 91)), (8, 62, (88, 89)), (3, 57, (78, 79))],
        [(16, U), (11, U), (10, 64, (92, 93)), (5, 59, (82, 83))],
        [(17, U), (15, U), (13, 67, (98, 99)), CPU],
    ],
}
ROWS, COLUMNS = 5, 4

GROUP_OF = {subsystem: group for group, members in GROUPS.items() for subsystem in members}


def main() -> None:
    subsystems = []
    clusters = []
    group_rows = []
    for die, grid in DIES.items():
        assert len(grid) == ROWS and all(len(row) == COLUMNS for row in grid), die
        seen = set()
        cubes: list[int] = []
        vectors: list[int] = []
        for row, cells in enumerate(grid):
            for column, cell in enumerate(cells):
                if cell == CPU:
                    clusters.append([die, row, column])
                    continue
                subsystem = cell[0]
                assert subsystem not in seen, (die, subsystem)
                seen.add(subsystem)
                observed = cell[1] is not U
                cube = cell[1] if observed else None
                vector_a, vector_b = cell[2] if observed else (None, None)
                if observed:
                    cubes.append(cube)
                    vectors.extend([vector_a, vector_b])
                subsystems.append(
                    [die, subsystem, GROUP_OF[subsystem], row, column, observed, cube, vector_a, vector_b]
                )
        # What the figure itself states, checked against the transcription.
        assert seen == set(range(18)), (die, sorted(seen))
        assert len(cubes) == len(set(cubes)) == OBSERVED["cube"], (die, len(cubes))
        assert len(vectors) == len(set(vectors)) == OBSERVED["vector"], (die, len(vectors))
        for group, members in GROUPS.items():
            observed_count = sum(
                1 for entry in subsystems if entry[0] == die and entry[2] == group and entry[5]
            )
            dashed = DASHED[die] == group
            assert dashed == (observed_count == 1), (die, group, observed_count)
            group_rows.append([die, group, len(members), observed_count, dashed])
    all_cubes = [entry[6] for entry in subsystems if entry[5]]
    all_vectors = [value for entry in subsystems if entry[5] for value in entry[7:9]]
    assert len(set(all_cubes)) == 28 and len(set(all_vectors)) == 56

    dataset = {
        "test": "die-sharing-groups",
        "sources": [source(FIGURE, SHA256)],
        "run": {
            **run("Ascend 950PR die sharing groups"),
            "provenance": "transcribed from the labels printed in the published figure; the raw contention runs are not in a repository",
        },
        "method": (
            "The article times a Vector core's pointer chase while another core runs either memory traffic or register-only work; the extra slowdown under memory traffic shows which within-die subsystems share resources, which gives the sharing groups A to F. "
            "Mixed Cube and Vector launches identify the one Cube core and the two Vector cores of each subsystem. "
            "Table subsystems has one row per subsystem of each of the two AI dies (18 per die): its sharing group, the cell it is drawn in (row and column, counted from the top left of its die; die 1 is drawn mirrored), whether it was observed, and its Cube and Vector core IDs. "
            "Table groups has one row per sharing group of each die: how many subsystems it has, how many were observed, and whether the figure outlines it with a dashed line (one observed subsystem). "
            "Table ai_cpu_clusters gives the cells the figure labels AI CPU cluster. "
            "Every value is a label printed in the figure, transcribed exactly; none is measured anew or inferred."
        ),
        "limitations": [
            "Transcribed from a published figure. The contention measurements behind the groups (slowdowns per pair of cores) were not published and are not here.",
            "Positions are schematic, as the figure says: a row and a column say where a subsystem is drawn, not where it lies on the die. This is not a floorplan.",
            "An unobserved subsystem has no core IDs: 4 of the 18 subsystems on each die were not observed on this SKU, which exposes 14 Cube and 28 Vector cores per die.",
            "A dashed group has a single observed subsystem, so its sharing could not be tested against another member of the group.",
            "The figure does not say which resource a group shares.",
        ],
        "charts": [],
        "tables": [
            {
                "id": "subsystems",
                "columns": [
                    "die",
                    "subsystem",
                    "group",
                    "row",
                    "column",
                    "observed",
                    "cube",
                    "vector_a",
                    "vector_b",
                ],
                "rows": subsystems,
            },
            {
                "id": "groups",
                "columns": ["die", "group", "subsystems", "observed_subsystems", "dashed"],
                "rows": group_rows,
            },
            {"id": "ai_cpu_clusters", "columns": ["die", "row", "column"], "rows": clusters},
        ],
        "extras": {
            "provenance": {"kind": "transcribed", "digitized": False, "figure": FIGURE},
            "layout": {"rows": ROWS, "columns": COLUMNS},
            "observed_per_die": OBSERVED,
        },
    }
    print(f"wrote {write_dataset('die-sharing-groups', dataset)}")


if __name__ == "__main__":
    main()
