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
  it('binds unified counters to the completed streaming population, not attempt histograms', () => {
    expect(witness(unified)).toBe(11);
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
