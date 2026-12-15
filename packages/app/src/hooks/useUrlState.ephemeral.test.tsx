// @test-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const mocks = {
  writeUrlParams: vi.fn(),
  refreshUrlParamsOnNavigation: vi.fn(() => true),
  readUrlParams: vi.fn(() => ({}) as Record<string, string>),
};

mock.module('next/navigation', () => ({
  usePathname: () => '/model/test-model',
}));

mock.module('@/lib/routing/url-state', () => ({
  readUrlParams: mocks.readUrlParams,
  refreshUrlParamsOnNavigation: mocks.refreshUrlParamsOnNavigation,
  writeUrlParams: mocks.writeUrlParams,
}));

import {
  EphemeralUrlStateContext,
  SavedUrlStateContext,
  useEphemeralUrlState,
  useUrlState,
} from './useUrlState';

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let hookValue: ReturnType<typeof useUrlState> | undefined;
let ephemeralValue: boolean | undefined;

function Probe() {
  hookValue = useUrlState();
  ephemeralValue = useEphemeralUrlState();
  return null;
}

function mount(ui: React.ReactElement): void {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(ui));
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.writeUrlParams.mockClear();
  mocks.readUrlParams.mockClear();
  mocks.refreshUrlParamsOnNavigation.mockClear();
  mocks.readUrlParams.mockReturnValue({});
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  hookValue = undefined;
  ephemeralValue = undefined;
});

describe('useUrlState outside an ephemeral scope', () => {
  it('writes params to the shared store', () => {
    mount(<Probe />);
    expect(ephemeralValue).toBe(false);

    act(() => hookValue?.setUrlParam('i_gpus', 'B200_vllm'));
    expect(mocks.writeUrlParams).toHaveBeenCalledWith({ i_gpus: 'B200_vllm' });

    act(() => hookValue?.setUrlParams({ g_model: 'Kimi-K3', i_seq: 'agentic-traces' }));
    expect(mocks.writeUrlParams).toHaveBeenCalledWith({
      g_model: 'Kimi-K3',
      i_seq: 'agentic-traces',
    });
  });
});

describe('useUrlState inside an ephemeral scope', () => {
  it('reads only the saved link and never refreshes or edits the shared state', () => {
    mocks.readUrlParams.mockReturnValue({ i_gpus: 'b300_vllm' });
    mount(
      <SavedUrlStateContext.Provider value={{ i_focus: 'h200_vllm' }}>
        <Probe />
      </SavedUrlStateContext.Provider>,
    );
    expect(ephemeralValue).toBe(true);
    expect(hookValue?.getUrlParam('i_focus')).toBe('h200_vllm');
    expect(hookValue?.hasUrlParam('i_gpus')).toBe(false);
    expect(mocks.refreshUrlParamsOnNavigation).not.toHaveBeenCalled();
    expect(mocks.readUrlParams).not.toHaveBeenCalled();
    act(() => hookValue?.setUrlParams({ g_model: 'Kimi-K3' }));
    expect(mocks.writeUrlParams).not.toHaveBeenCalled();
  });

  it('drops writes so embed state cannot leak into the dashboard', () => {
    mount(
      <EphemeralUrlStateContext.Provider value={true}>
        <Probe />
      </EphemeralUrlStateContext.Provider>,
    );
    expect(ephemeralValue).toBe(true);

    act(() => hookValue?.setUrlParam('i_gpus', 'B200_vllm,GB200_dynamo'));
    act(() => hookValue?.setUrlParams({ g_model: 'Kimi-K3' }));
    expect(mocks.writeUrlParams).not.toHaveBeenCalled();
  });

  it('still reads params (share links into the embed keep working)', () => {
    mocks.readUrlParams.mockReturnValue({ i_gpus: 'MI355X_atom' });
    mount(
      <EphemeralUrlStateContext.Provider value={true}>
        <Probe />
      </EphemeralUrlStateContext.Provider>,
    );

    expect(hookValue?.getUrlParam('i_gpus')).toBe('MI355X_atom');
    expect(hookValue?.hasUrlParam('i_gpus')).toBe(true);
  });
});
