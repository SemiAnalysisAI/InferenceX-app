---
name: review-zh-copy
description: Use when reviewing PRs or diffs that add or modify user-visible Simplified Chinese in InferenceX, including refactors and files whose names do not contain zh.
---

# Review Simplified Chinese copy

Read [docs/chinese-copy.md](../../../docs/chinese-copy.md) first: it holds the audience, registers, terminology, the two gates (fidelity, naturalness) and who is mentioned when. Every finding is advisory.

## Scope

Review every added or modified user-visible Chinese passage in the diff against its real base, whatever the filename: `zh:` dictionaries in English TypeScript or TSX files, locale ternaries and registry labels, `/zh` routes, Chinese MDX, JSON, metadata, schema.org content, alt text, captions, tooltips, option labels, empty, loading and error states, and feature-gated UI. Take the whole UI element or paragraph, and both siblings of a changed dictionary entry. Leave out identifiers, unrendered test data, DB-stored content and logs, and Chinese the diff did not touch.

## For each passage

1. Collect the complete English source, the route and surface, the surrounding heading or control, and what cannot change: facts, qualifications, modality, metrics, links, names, attribution. With no English source, say so and lower confidence.
2. State the intent without copying the English structure, then judge fidelity: additions, omissions, changed scope, stronger certainty, altered metric definitions or a changed speaker voice fail.
3. Hide the old Chinese, draft from the intent, and judge naturalness without the English: information order, sentence structure, register, established usage.
4. Check the rendered element at desktop and mobile width when width or hierarchy affects wording.

Sentence length alone is not translationese, and technical English is not wrong because a Chinese equivalent exists.

## Report

Per finding: `file:line` and surface, the exact English source and its intent in one sentence, the gate that failed, the defect and its user impact, one complete replacement, and confidence. Say nothing when the wording is accurate, natural and right for its surface. End with the surfaces reviewed and any that could not be rendered or had no identifiable source.
