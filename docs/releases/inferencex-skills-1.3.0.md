# InferenceX skills 1.3.0

Fixes `inferencex discover models` and `inferencex discover dates`. Both have failed in
1.2.0 since December 28, 2026, when the API began to return preview results whose
deployment is not published. `discover configs` now lists these results too, with
`topology: null` and a note that says why. Upgrade to use these commands again.

`inferencex collectivex compare` can select one EP model with `--workload`. Without
the option it compares Kimi K3.1 Pro when the selected runs include it, plus the
archived KV rows. Earlier versions compared the rows of all EP models at once.
Evidence saved by those versions still verifies offline.

`waterfall.mjs` in `inferencex-pr-improvements` accepts `--scenario`, the current API
name of the workload. `--sequence` keeps working, and so do saved responses.

The packaged references now cover public site pages and news, model architectures,
the charts of a single AgentX point, and how a result was launched. The examples of
`powerx export`, `result inspect` and `releases compare` use published results and run
as printed.

Existing commands, options and evidence formats remain compatible.

## 中文说明

修复 `inferencex discover models` 和 `inferencex discover dates`。自 2026 年 12 月 28 日
API 开始返回未公开部署信息的预览结果后，这两条命令在 1.2.0 中一直报错。
`discover configs` 现在也会列出这些结果，其 `topology` 为 `null`，并注明原因。
需要使用这些命令时，请升级到本版本。

`inferencex collectivex compare` 新增 `--workload`，用于选定一个 EP 模型。不指定时，
如果所选运行包含 Kimi K3.1 Pro，则比较该模型，并包括已归档的 KV 数据；此前的版本会同时
比较所有 EP 模型的数据。旧版本保存的证据仍可离线核验。

`inferencex-pr-improvements` 中的 `waterfall.mjs` 支持 `--scenario`，与 API 目前使用的
工作负载参数名一致。`--sequence` 和已保存的响应仍可使用。

随包参考文档新增以下内容：公开站点页面与动态、模型架构、单个 AgentX 数据点的图表，
以及测试结果的启动方式。`powerx export`、`result inspect` 和 `releases compare`
的示例改用已发布的结果，可以直接照抄运行。

现有命令、选项和证据格式保持兼容。
