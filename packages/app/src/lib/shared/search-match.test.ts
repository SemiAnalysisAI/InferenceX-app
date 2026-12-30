import { expect, it } from 'bun:test';

import { matchesSearch } from './search-match';

it.each([
  ['deepseek flash', 'DeepSeek V4.1 Flash 552B'],
  ['v41', 'DeepSeek V4.1 Flash 552B'],
  ['pro kimi', 'Kimi K3.1 Pro 2.8T'],
  ['qwen 3.8', 'Qwen3.8 Flash Next 176B'],
  ['glm5.4', 'GLM 5.4 754B'],
  ['gptoss', 'gpt-oss 120B'],
  ['gb300 vllm', 'GB300 NVL72 (Dynamo vLLM)'],
  ['dynamo-vllm', 'GB300 NVL72 (Dynamo vLLM)'],
  ['(dynamo', 'GB300 NVL72 (Dynamo vLLM)'],
])('"%s" finds %s', (query, name) => {
  expect(matchesSearch([name], query)).toBe(true);
});

it.each([
  ['v4.1', 'DeepSeek V4 Pro 0813 1.6T'],
  ['gb300 vllm', 'GB300 NVL72 (Dynamo SGLang)'],
  ['kimi flash', 'Kimi K3.1 Pro 2.8T'],
])('"%s" does not find %s', (query, name) => {
  expect(matchesSearch([name], query)).toBe(false);
});

it('looks for each word in all values', () => {
  expect(matchesSearch(['B200 (vLLM)', 'FP4', 256], 'b200 fp4 256')).toBe(true);
  expect(matchesSearch(['B200 (vLLM)', 'FP4', 256], 'b200 fp8')).toBe(false);
});

it('finds a number the way tables print it, but does not join its digits across the point', () => {
  expect(matchesSearch([2984879726.4], '2,984,879,726')).toBe(true);
  expect(matchesSearch([18.1], '18.1')).toBe(true);
  expect(matchesSearch([18.1], '181')).toBe(false);
});
