// @test-environment jsdom
import { act } from 'react';
import { afterEach, expect, it, mock } from 'bun:test';
import { click, get, render, tick } from '@/test/dom';
import { stubGlobal, unstubAllGlobals, useFakeTimers, useRealTimers } from '@/test/helpers';
import VideoDeploymentConfig from './VideoDeploymentConfig';
import type { DeploymentSetting } from './settings';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

const button = () => get<HTMLButtonElement>('[data-setting="image_digest"] button');

afterEach(() => {
  useRealTimers();
  unstubAllGlobals();
});

it('keeps a second hash copy confirmed for its full 2 s', async () => {
  useFakeTimers();
  stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.resolve() } });
  const settings = [
    {
      id: 'image_digest',
      value: { state: 'recorded', value: 'sha256:0123456789abcdef0123456789abcdef' },
    },
  ] as unknown as DeploymentSetting[];
  render(<VideoDeploymentConfig status="ready" cell={null} settings={settings} />);

  click(button());
  await act(async () => {});
  tick(1500);
  click(button());
  await act(async () => {});
  tick(1900);
  expect(button().textContent).toBe('Copied');
  tick(200);
  expect(button().textContent).toBe('0123456789ab');
});
