# Chinese Copy Editorial Guide

User-visible Simplified Chinese is written for ML infrastructure engineers who already know the models, hardware, frameworks and metrics. It is precise, restrained, and readable without the English source.

## Writing

- Lead with the user action, result or claim. Do not reproduce English modifier chains, slogans, literal metaphors or stacked nouns.
- Keep facts, qualifications, modality, numbers, units, product names and attribution. Add no confidence, causality or endorsement the English does not state.
- Keep in English what Chinese practitioners keep in English: product and model names, hardware SKUs, framework names, flags, identifiers, units, and established terms such as `warmup`, `seed` and `offload`. Decide from real usage and the surface, not from a closed list. DB-stored content (benchmark rows, conversation text, logs) is data and is not translated.
- Two independent gates must both pass. Fidelity: a fluent mistranslation fails. Naturalness: an accurate sentence shaped like English fails.
- To rewrite, state the intended meaning in one plain sentence, hide the old Chinese, write from the meaning, then compare with the English and read the Chinese alone. Check desktop and mobile when width or hierarchy affects the copy.
- `您` is contextual: controls and tooltips omit the pronoun, a respectful call to action may use it. Never replace or reject it mechanically.

## Register by surface

| Surface                           | Register                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Buttons, navigation, short labels | Brief and action-led; omit a subject the UI makes obvious.                                                   |
| Tooltips, dashboard explanations  | What the metric or control means and what using it changes, in one to three sentences.                       |
| Empty, loading and error states   | The current condition, then the next useful action. Do not blame the user.                                   |
| Metadata                          | Standalone, factual and search-readable; no keyword stuffing or repeated title.                              |
| Technical prose                   | Keep definitions and causal structure, reorder clauses for Chinese; define an uncommon acronym on first use. |
| Landing and marketing copy        | Evidence-led and restrained; capabilities and provenance over superlatives.                                  |
| Attributed quotations             | Keep the speaker's claim, certainty and voice; never polish into house copy.                                 |

## Terminology

Defaults, not blind substitutions. Note an exception's surface and reason in the PR.

| English                  | Rendering                   | Context and exceptions                                                                                                    |
| ------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| benchmark                | 基准测试                    | A short label may use 测试 when the heading already says benchmark.                                                       |
| dashboard                | 仪表板                      | As an action: 查看完整仪表板.                                                                                             |
| chart                    | 图表                        | 图 only for a fixed form such as a scatter plot.                                                                          |
| configuration / config   | 配置                        | 测试配置 when it could be read as deployment configuration.                                                               |
| inference                | 推理                        |                                                                                                                           |
| throughput               | 吞吐量                      | Keep the token type, denominator and scope.                                                                               |
| latency                  | 延迟                        | Keep percentile and stage qualifiers (TTFT, TPOT).                                                                        |
| evaluation / eval        | 评估                        | `eval` stays in identifiers, flags and filenames.                                                                         |
| artifact                 | 产物                        | 文件 only for a file the user downloads.                                                                                  |
| warmup, seed, offload    | `warmup`, `seed`, `offload` | Explanatory copy for a broader audience may write 预热（warmup）, 随机种子（seed）, 卸载（offload）. Never `warmup 预热`. |
| chip                     | 芯片                        | English inside units and identifiers: `tok/s/chip`, `$/chip-hour`.                                                        |
| framework                | 框架                        |                                                                                                                           |
| agent / agentic          | 智能体 / 智能体相关         | `AgentX` is a product name. Translate by role, not by replacement.                                                        |
| workload                 | 工作负载                    | Not 场景 when the source means the request distribution or task mix.                                                      |
| single-node / multi-node | 单节点 / 多节点             |                                                                                                                           |
| disaggregated serving    | 分离式推理                  | 分离式部署 when the sentence is about architecture.                                                                       |
| speculative decoding     | 投机解码                    | The ordinary verb 推测 is unaffected.                                                                                     |
| recipe                   | 测试配置 / 配置方案         | Never left as `recipe` in user-facing prose.                                                                              |
| methodology              | 测试方法 / 方法说明         | 方法论 only for a system of principles.                                                                                   |
| industry testimonials    | 业界评价                    | Navigation and section labels.                                                                                            |
| Land Acknowledgement     | 原住民传统领地声明          | Keep community, nation and place names exact.                                                                             |

## Review

- The author gives the English source, intended meaning and rendered context for each changed passage.
- `review-zh-copy` judges the two gates separately and proposes complete replacements. Its findings never block another contributor's merge: no `BLOCKING` label, no request-changes review.
- Mention `@edwingao28` only for a high-confidence semantic or factual error, a changed attribution or speaker voice, or an unresolved high-impact ambiguity, labeled `Needs Chinese maintainer confirmation`. Clean reviews and ordinary wording suggestions mention no one.
- The Chinese maintainer reads every changed sentence and makes the final decision.
- Deterministic checks may enforce only context-independent rules: punctuation, protected identifiers, dictionary completeness, a term with one correct rendering. They must not decide fluency, sentence structure, register or pronoun choice, and a bulk rewrite is never automatic ground truth.

## Not yet enforced

- 仪表盘 → 仪表板 and 推测解码 → 投机解码 everywhere; a `packages/app/src/lib/i18n/zh-copy.test.ts` rule needs current hits fixed first.
- No script lists a diff's changed Chinese lines; `chineseLinesFromSource` in `packages/app/src/lib/i18n/zh-copy.test.ts` is the extractor to reuse.
