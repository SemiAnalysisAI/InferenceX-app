import { describe, expect, it } from 'bun:test';
import { admissionWindowMismatch } from './agentx-admission-window';
import { parseScrapeCsv } from './agentx-server-metrics/scrape';

const atom = `Endpoint,Type,Metric,total
w,counter,atom:prompt_tokens,64852186
w,counter,atom:prefix_cache_full_tokens,65350146
w,counter,atom:prefix_cache_requests,259
w,counter,atom:requests_finished,258`;

const tokenSpeed = `Endpoint,Type,Metric,total,dp_rank
w,counter,tokenspeed:prompt_tokens,306871064,0
w,counter,tokenspeed:prefix_prompt_tokens,306871064,0
w,counter,tokenspeed:generation_tokens,2146946,0
w,counter,tokenspeed:completion_tokens,2149195,0
Endpoint,Type,Metric,count,sum,dp_rank
w,histogram,tokenspeed:request_completion_tokens,2228,2149195,0
w,histogram,tokenspeed:request_queue_time_seconds,2228,4202.828,0`;

const checkAtom = (csv: string) =>
  admissionWindowMismatch(parseScrapeCsv(csv), 248, 64852186, 61779828);
const checkTokenSpeed = (csv: string) =>
  admissionWindowMismatch(parseScrapeCsv(csv), 2225, 306871064, 306222160);

describe('aggregate admission and completion windows', () => {
  it('requires excess finishes as well as ATOM cache admissions (#442659)', () => {
    expect(checkAtom(atom)).toBe(true);
    expect(checkAtom(atom.replace('258', '248'))).toBe(false);
    expect(checkAtom(atom.replace('259', '257'))).toBe(false);
    expect(checkAtom(atom.replace('65350146', '64852185'))).toBe(false);
    expect(checkAtom(atom.replace('258', '258.1'))).toBe(false);
    expect(checkAtom(atom.replace('w,counter,atom:requests', 'other,counter,atom:requests'))).toBe(
      false,
    );
    expect(checkAtom(`${atom}\nw,counter,atom:requests_finished_total,258`)).toBe(false);
  });

  it('keeps a longer admission queue with the expected ATOM finishes (#446714)', () => {
    const csv = `Endpoint,Type,Metric,total
w,counter,atom:prompt_tokens,210574887
w,counter,atom:prefix_cache_full_tokens,210586426
w,counter,atom:prefix_cache_requests,1446
w,counter,atom:requests_finished,1445`;
    expect(admissionWindowMismatch(parseScrapeCsv(csv), 1445, 210574887, 210481486)).toBe(false);
  });

  it('requires TokenSpeed completion histogram closure, not generation equality (#448508)', () => {
    expect(checkTokenSpeed(tokenSpeed)).toBe(true);
    expect(checkTokenSpeed(tokenSpeed.replace('2228,2149195', '2228,2146946'))).toBe(false);
    expect(checkTokenSpeed(tokenSpeed.replace('2228,4202', '2227,4202'))).toBe(false);
    expect(
      checkTokenSpeed(
        tokenSpeed.replace('prefix_prompt_tokens,306871064', 'prefix_prompt_tokens,306871065'),
      ),
    ).toBe(false);
    expect(checkTokenSpeed(tokenSpeed.replace('4202.828,0', '4202.828,1'))).toBe(false);
    expect(checkTokenSpeed(tokenSpeed.replaceAll('2228', '2225'))).toBe(false);
    expect(checkTokenSpeed(tokenSpeed.replaceAll('w,', '***REDACTED***,'))).toBe(false);
  });

  it('does not infer completions from a longer TokenSpeed queue (#448258)', () => {
    const csv = `Endpoint,Type,Metric,total,dp_rank
w,counter,tokenspeed:prompt_tokens,1187252706,0
w,counter,tokenspeed:prefix_prompt_tokens,1187252706,0
w,counter,tokenspeed:completion_tokens,12594322,0
Endpoint,Type,Metric,count,sum,dp_rank
w,histogram,tokenspeed:request_queue_time_seconds,13444,17561.692,0`;
    expect(admissionWindowMismatch(parseScrapeCsv(csv), 13439, 1187252706, 1186304536)).toBe(false);
  });

  it('rejects a different selected total, missing coverage or only rounding drift', () => {
    const scrape = parseScrapeCsv(atom);
    expect(admissionWindowMismatch(scrape, 248, 64852185, 61779828)).toBe(false);
    expect(admissionWindowMismatch(scrape, 248, 64852186, 64852185.9)).toBe(false);
    expect(admissionWindowMismatch(scrape, 248, 64852186, NaN)).toBe(false);
    expect(admissionWindowMismatch(scrape, 0, 64852186, 61779828)).toBe(false);
  });
});
