import { describe, expect, it } from 'bun:test';
import { parseScrapeCsv } from './agentx-server-metrics/scrape';
import { longerAggregateWindow } from './agentx-worker-population';

const unified = `Endpoint,Type,Metric,total,count,engine_type,is_streaming
w,counter,sglang:num_requests,11,,unified,true
w,counter,sglang:prompt_tokens,1010,,unified,true
w,counter,sglang:generation_tokens,101,,unified,true
w,histogram,sglang:e2e_request_latency_seconds,,11,unified,true
w,counter,sglang:num_requests,0,,unified,false
w,counter,sglang:prompt_tokens,0,,unified,false
w,counter,sglang:generation_tokens,0,,unified,false
w,histogram,sglang:e2e_request_latency_seconds,,0,unified,false
w,histogram,sglang:prompt_tokens_histogram,,15,unified,`;

const workers = `Endpoint,Type,Metric,total,count,sum,engine
w,counter,vllm:prompt_tokens,500,,,0
w,counter,vllm:generation_tokens,50,,,0
w,histogram,vllm:e2e_request_latency_seconds,,5,,0
w,histogram,vllm:request_prompt_tokens,,5,500,0
w,histogram,vllm:request_generation_tokens,,5,49,0
w,counter,vllm:prompt_tokens,510,,,1
w,counter,vllm:generation_tokens,51,,,1
w,histogram,vllm:e2e_request_latency_seconds,,6,,1
w,histogram,vllm:request_prompt_tokens,,6,510,1
w,histogram,vllm:request_generation_tokens,,6,50,1`;

function witness(csv: string, completed = 10, p = 1010, g = 101) {
  return longerAggregateWindow(parseScrapeCsv(csv), completed, p, g, 1000, 100);
}

describe('aggregate worker populations', () => {
  it('binds a single unlabelled histogram across the same worker streams only', () => {
    const split = unified
      .split('w,histogram,sglang:prompt_tokens_histogram')[0]!
      .replace('requests,11,', 'requests,9,')
      .replace('seconds,,11,', 'seconds,,9,')
      .replace('prompt_tokens,1010,', 'prompt_tokens,810,')
      .replace('generation_tokens,101,', 'generation_tokens,81,')
      .replace('requests,0,', 'requests,2,')
      .replace('seconds,,0,', 'seconds,,2,')
      .replace('prompt_tokens,0,', 'prompt_tokens,200,')
      .replace('generation_tokens,0,', 'generation_tokens,20,');
    const header = 'Endpoint,Type,Metric,count,sum,engine_type,is_streaming,engine';
    const summary = 'w,histogram,sglang:prompt_tokens_histogram,11,1010,unified,';
    const csv = `${split}${header}\n${summary}`;
    expect(witness(csv)).toBe(11);
    expect(
      witness(csv.replace('prompt_tokens_histogram,11,1010', 'generation_tokens_histogram,11,101')),
    ).toBe(11);
    for (const bad of [
      `${csv}true`,
      `${csv},1`,
      csv.replace(summary, summary.replace('w,', 'other,')),
      `${csv}\n${summary}true`,
      csv.replace('11,1010,', '11,1009,'),
      csv.replace('11,1010,', '10,1010,'),
    ]) {
      const review = {};
      expect(
        longerAggregateWindow(parseScrapeCsv(bad), 10, 1010, 101, 1000, 100, review),
      ).toBeUndefined();
      expect(review).toEqual({ coverageOnly: true });
    }
    const mismatch = split
      .replace('seconds,,9,', 'seconds,,8,')
      .replace('seconds,,2,', 'seconds,,3,');
    const review = {};
    expect(
      longerAggregateWindow(
        parseScrapeCsv(csv.replace(split, mismatch)),
        10,
        1010,
        101,
        1000,
        100,
        review,
      ),
    ).toBeUndefined();
    expect(review).toEqual({});
  });

  it('does not bind a separate attempt histogram to completed streaming counters', () => {
    expect(witness(unified)).toBeUndefined();
    const matching = unified
      .replace('count,engine_type', 'count,sum,engine_type')
      .replaceAll(',unified,', ',,unified,')
      .replace('15,,unified,', '11,1010,unified,true');
    expect(witness(matching)).toBe(11);
    expect(witness(unified.replace(',,11,', ',,12,'))).toBeUndefined();
    expect(witness(unified.replace('11,unified,true', '11,unified,false'))).toBeUndefined();
    expect(
      longerAggregateWindow(parseScrapeCsv(unified), 10, 1010, 101, 1010, 101),
    ).toBeUndefined();
  });

  it('accepts an exact common prompt or generation axis with both request counts and E2E', () => {
    expect(witness(workers)).toBe(11);
    const outputOnly = workers
      .replace('5,500,0', '5,499,0')
      .replace('5,49,0', '5,50,0')
      .replace('6,50,1', '6,51,1');
    expect(witness(outputOnly)).toBe(11);
  });

  it('rejects cancellation across engines, different bound axes and count or identity drift', () => {
    for (const bad of [
      workers.replace('5,500,0', '5,499,0').replace('6,510,1', '6,511,1'),
      workers.replace('5,500,0', '5,499,0').replace('5,49,0', '5,50,0'),
      workers.replace(',,5,,0', ',,6,,0').replace(',,6,,1', ',,5,,1'),
      workers.replace('6,50,1', '6,50,2'),
      workers.replace('6,510,1', '5,510,1'),
      workers.replace('6,50,1', '6,,1'),
    ])
      expect(witness(bad)).toBeUndefined();
  });

  it('requires the same measured pair, unique workers and a strictly larger population', () => {
    for (const csv of [workers, unified]) {
      expect(witness(csv, 11)).toBeUndefined();
      expect(witness(csv, 10, 1009)).toBeUndefined();
      expect(witness(csv, 10, 1010, 102)).toBeUndefined();
      expect(witness(`${csv}\n${csv}`)).toBeUndefined();
    }
  });
});
