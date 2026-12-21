import { mmaInFlightTests } from '../support/ubenchx-blackwell/mma-in-flight';
import { mmaTests } from '../support/ubenchx-blackwell/mma';
import { tpcSkylineTests } from '../support/ubenchx-blackwell/tpc-skyline';

describe('Blackwell microbenchmark set', () => {
  mmaTests();
  mmaInFlightTests();
  tpcSkylineTests();
});
