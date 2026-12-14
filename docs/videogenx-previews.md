# VideoGenX vendor previews

A vendor preview is a VideoGenX result a hardware vendor measured on its own systems, such as Huawei's Ascend 950PR runs. No InferenceX CI run, sealed artifact or media stands behind it, so it never enters History. After an owner approves it, `/vgx` labels it as an Official Preview beside official cells of the same workload.

Official results still come only from an InferenceX PR label sweep, `/use` and the publication pipeline ([video-history.md](./video-history.md)). Comparing an unpublished InferenceX run against official cells is the named-run overlay, not a preview.

## Submission

The vendor hands in one folder per submission, named by its `id`. The InferenceX repo's `video-generation/previews/` has a synthetic example and the vendor checklist. Raw `run.json` files carry endpoint hosts, absolute paths and job IDs, so real bundles are handed in privately and never committed to either repo.

```text
<id>/
  manifest.json
  <chips>/run.json        one per chip count
  <chips>/server_command.txt
  <evidence files>        each listed in manifest.evidence
```

| Field                         | Rule                                                                                                                                                                                                                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema_version`              | `1`                                                                                                                                                                                                                                                                                                                         |
| `preview`                     | `true`                                                                                                                                                                                                                                                                                                                      |
| `id`                          | lowercase slug `<vendor>-<hw>-<yyyymmdd>`, the folder name                                                                                                                                                                                                                                                                  |
| `vendor`                      | display name                                                                                                                                                                                                                                                                                                                |
| `hardware.sku`                | an `HW_REGISTRY` key that is also in `RESULTS_HARDWARE`                                                                                                                                                                                                                                                                     |
| `hardware.interconnect`       | nonempty string                                                                                                                                                                                                                                                                                                             |
| `precision`                   | lowercase, must match every `hardware_label` (`<name> x<chips> / <PRECISION>`)                                                                                                                                                                                                                                              |
| `engine`                      | `name`, `repo`, `revision` (40-hex commit, equals every `runtime_revision`)                                                                                                                                                                                                                                                 |
| `model`                       | `id` and `revision`, equal to each plan's `model_id`, `model_revision` and any `configuration.model`                                                                                                                                                                                                                        |
| `workload.id`                 | `<spec file>/<release set>` listed in `known_workloads` (`manifest-rules.json`), e.g. `h3-v2.yaml/release-v2`                                                                                                                                                                                                               |
| `workload.frozen_spec_sha256` | that set's `plan_sha256` in `known_workloads`, equal to each run's `plan_sha256`                                                                                                                                                                                                                                            |
| `runs[]`                      | `chip_count` (unique, ≥ 1), `run_json` = `<chip_count>/run.json`, `run_json_sha256`, `server_command` = `<chip_count>/server_command.txt` (the complete engine launch command, nonempty UTF-8, ≤ 64 KiB; hash-checked, never published; private hosts or addresses in it are reported as warnings), `server_command_sha256` |
| `evidence[]`                  | `path` and `sha256` of each extra file; may be empty                                                                                                                                                                                                                                                                        |
| `contact`                     | a team name or GitHub handle such as `@SemiAnalysisAI`, never an email; never published                                                                                                                                                                                                                                     |
| `submitted_at`                | ISO 8601 with a UTC offset; orders resubmissions                                                                                                                                                                                                                                                                            |

The shape rules (key sets, patterns, path templates, the command size limit and the frozen sets) live in `previews/manifest-rules.json`, a byte-identical copy of InferenceX `video-generation/previews/manifest-rules.json` whose sha256 `manifest-rules.test.ts` pins. `vgbench preview-check` reads the same file, and both run its conformance cases against the example bundle. To change a rule, change it in InferenceX, then copy the file and update the digest. Any other manifest key is rejected. Every file must be a regular file (no symlinks), and no JSON object may repeat a key. Each run must be `status: complete`, closed loop, measured `submit_to_downloaded_media`, at concurrency 1, with every scheduled clip valid and timed, and all runs must share one complete workload.

## Import

From `packages/app`, with the folder at any local path:

```bash
bun run vgx:preview <folder> --dry-run   # validate and print the per-chip report
bun run vgx:preview <folder>             # also write src/components/video-benchmark/previews/<id>.json
bunx oxfmt --write src/components/video-benchmark/previews/<id>.json
```

`importPreview` (`vendor-preview.ts`) re-hashes every file, rejects unlisted files, projects each run the way the original Ascend 950PR import did and lists every problem in one error (exit code 1). The snapshot holds only History fields and public identity: no contact, hosts, paths or raw records. A final check refuses a snapshot that still contains an absolute path, IPv4 address, email, internal hostname, credentialed URL or the contact.

The script never edits the registry and never publishes. Nothing reads a database or writes Blob storage.

## Review and display

1. Open an InferenceX-app PR with the snapshot and an entry in `previews/registry.ts`: `fromSnapshot(snapshot as PreviewSnapshot, null)`.
2. Attach the dry-run report and before/after `/vgx` screenshots.
3. An InferenceX core member (`@SemiAnalysisAI/core`, the CODEOWNERS of `previews/` and `preview-ascend950pr.json`) must approve before the entry is enabled. The approval is recorded on the entry as `approval: { approvedBy: '<GitHub login>', approvalUrl: '<link to that PR review or comment>' }`, and the PR is merged only after that approval.

`dashboardPoints` (`preview-points.ts`) adds preview points to the `/vgx` page and `GET /api/v1/views/video` only when:

- the entry carries an approval record (`approvedBy` login and a SemiAnalysisAI GitHub `approvalUrl`);
- approved History holds a point of the same workload, so a preview never adds a workload or an empty legend row of its own;
- it is the newest submission (`submittedAt`) for its workload, hardware, runtime (engine, optimizations, precision) and chip count;
- no qualified official cell measures that same cell, since an official run supersedes the preview.

Preview points carry `preview: true`, run label `preview-<id>` and artifact `0`. They have no clips, artifact or media links. History and its pages stay CI publications only.

The original Ascend 950PR snapshot, `preview-ascend950pr.json`, predates the manifest and is kept byte for byte as registry entry `ascend950pr`. Its points are pinned by a hash in `preview-points.test.ts`, and `vendor-preview.test.ts` rebuilds it from a synthetic manifest submission as the importer's regression case.

---

# VideoGenX 厂商预览

厂商预览是硬件厂商在自有系统上测得的 VideoGenX 结果，例如华为 Ascend 950PR 的运行。它没有 InferenceX CI 运行、封存产物或视频，因此不会进入 History。经负责人批准后，`/vgx` 在同一工作负载的官方结果旁将其标为"官方预览"。

官方结果仍只来自 InferenceX PR 标签扫描、`/use` 和发布流程（见 [video-history.md](./video-history.md)）。把未发布的 InferenceX 运行与官方结果对比属于具名运行叠加，不是预览。

## 提交

厂商每次提交一个以 `id` 命名的文件夹。InferenceX 仓库的 `video-generation/previews/` 提供合成示例和厂商检查清单。原始 `run.json` 含有端点主机、绝对路径和作业 ID，因此真实数据包私下提交，不提交到任一仓库。

```text
<id>/
  manifest.json
  <chips>/run.json        每个芯片数一个
  <chips>/server_command.txt
  <证据文件>               均列在 manifest.evidence 中
```

| 字段                          | 规则                                                                                                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema_version`              | `1`                                                                                                                                                                                                                                                               |
| `preview`                     | `true`                                                                                                                                                                                                                                                            |
| `id`                          | 小写 `<vendor>-<hw>-<yyyymmdd>`，与文件夹同名                                                                                                                                                                                                                     |
| `vendor`                      | 显示名称                                                                                                                                                                                                                                                          |
| `hardware.sku`                | `HW_REGISTRY` 中且在 `RESULTS_HARDWARE` 中的键                                                                                                                                                                                                                    |
| `hardware.interconnect`       | 非空字符串                                                                                                                                                                                                                                                        |
| `precision`                   | 小写，须与每个 `hardware_label`（`<name> x<chips> / <PRECISION>`）一致                                                                                                                                                                                            |
| `engine`                      | `name`、`repo`、`revision`（40 位提交哈希，等于每个 `runtime_revision`）                                                                                                                                                                                          |
| `model`                       | `id` 和 `revision`，等于每个计划的 `model_id`、`model_revision` 及 `configuration.model`（如有）                                                                                                                                                                  |
| `workload.id`                 | `known_workloads`（`manifest-rules.json`）中列出的 `<规格文件>/<发布集>`，例如 `h3-v2.yaml/release-v2`                                                                                                                                                            |
| `workload.frozen_spec_sha256` | `known_workloads` 中该发布集的 `plan_sha256`，等于每个运行的 `plan_sha256`                                                                                                                                                                                        |
| `runs[]`                      | `chip_count`（唯一，≥ 1）、`run_json` = `<chip_count>/run.json`、`run_json_sha256`、`server_command` = `<chip_count>/server_command.txt`（完整引擎启动命令，非空 UTF-8，≤ 64 KiB；校验哈希，不公开；其中的私有主机或地址会作为警告报告）、`server_command_sha256` |
| `evidence[]`                  | 每个附加文件的 `path` 和 `sha256`，可为空                                                                                                                                                                                                                         |
| `contact`                     | 团队名称或 GitHub 账号（如 `@SemiAnalysisAI`），不得为邮箱，不会公开                                                                                                                                                                                              |
| `submitted_at`                | 带 UTC 偏移的 ISO 8601，用于排序重新提交                                                                                                                                                                                                                          |

结构规则（字段集合、格式、路径模板、命令大小上限和冻结发布集）保存在 `previews/manifest-rules.json`，它与 InferenceX 的 `video-generation/previews/manifest-rules.json` 逐字节相同，`manifest-rules.test.ts` 固定其 sha256。`vgbench preview-check` 读取同一文件，两边都对示例数据包运行其中的一致性用例。修改规则须先改 InferenceX，再复制文件并更新摘要。不接受其他 manifest 字段。所有文件须为普通文件（不接受符号链接），JSON 对象内不得有重复键。每个运行须为 `status: complete`、闭环、按 `submit_to_downloaded_media` 计时、并发 1，所有计划视频均有效且有计时，且所有运行属于同一完整工作负载。

## 导入

在 `packages/app` 下，文件夹可位于任意本地路径：

```bash
bun run vgx:preview <folder> --dry-run   # 校验并输出各芯片数报告
bun run vgx:preview <folder>             # 另写入 src/components/video-benchmark/previews/<id>.json
bunx oxfmt --write src/components/video-benchmark/previews/<id>.json
```

`importPreview`（`vendor-preview.ts`）重新计算每个文件的哈希，拒绝未列出的文件，按原 Ascend 950PR 导入的方式投影每个运行，并在一个错误中列出全部问题（退出码 1）。快照只保留 History 字段和公开身份信息，不含联系人、主机、路径或原始记录。最后一步检查会拒绝仍含绝对路径、IPv4 地址、邮箱、内部主机名、带凭据 URL 或联系人的快照。

脚本从不修改登记表，也从不发布；不读数据库，不写 Blob 存储。

## 审核与展示

1. 在 InferenceX-app 提交 PR，包含快照和 `previews/registry.ts` 中的条目：`fromSnapshot(snapshot as PreviewSnapshot, null)`。
2. 附上 dry-run 报告和 `/vgx` 前后截图。
3. 条目启用前须经 InferenceX 核心成员（`@SemiAnalysisAI/core`，即 `previews/` 和 `preview-ascend950pr.json` 的 CODEOWNERS）批准。批准记录写在条目上：`approval: { approvedBy: '<GitHub 账号>', approvalUrl: '<该 PR 审核或评论链接>' }`，获批后才能合并。

`dashboardPoints`（`preview-points.ts`）仅在以下条件均满足时，才把预览点加入 `/vgx` 页面和 `GET /api/v1/views/video`：

- 条目带有批准记录（`approvedBy` 账号和 SemiAnalysisAI GitHub 上的 `approvalUrl`）；
- 已批准的 History 含同一工作负载的点，因此预览不会单独新增工作负载或空图例行；
- 它是同一工作负载、硬件、运行时（引擎、优化项、精度）和芯片数下最新的提交（`submittedAt`）；
- 没有合格的官方结果测量同一单元，官方运行会取代预览。

预览点带 `preview: true`、运行标签 `preview-<id>` 和产物 `0`，没有视频、产物或媒体链接。History 及其分页只含 CI 发布结果。

原 Ascend 950PR 快照 `preview-ascend950pr.json` 早于 manifest 格式，作为登记表条目 `ascend950pr` 逐字节保留。`preview-points.test.ts` 用哈希固定其数据点，`vendor-preview.test.ts` 从合成 manifest 提交重建它，作为导入器的回归用例。
