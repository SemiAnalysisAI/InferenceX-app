import { describe, expect, it } from 'bun:test';
import type { CaptureResult } from 'posthog-js';

import { dropNoiseExceptions } from './exception-noise';

const exception = (...values: string[]) =>
  ({
    uuid: 'u',
    event: '$exception',
    properties: { $exception_list: values.map((value) => ({ type: 'Error', value })) },
  }) as CaptureResult;

const ORIGIN = 'https://inferencex.semianalysis.com';

const framed = (type: string, value: string, filenames: string[]) =>
  ({
    uuid: 'u',
    event: '$exception',
    properties: {
      $current_url: `${ORIGIN}/model/kimi-k3`,
      $exception_list: [
        { type, value, stacktrace: { frames: filenames.map((filename) => ({ filename })) } },
      ],
    },
  }) as CaptureResult;

const STACK_OVERFLOW = 'Maximum call stack size exceeded.';

describe('dropNoiseExceptions', () => {
  it('drops the known noise signatures seen in production', () => {
    for (const value of [
      'ResizeObserver loop completed with undelivered notifications.',
      'Non-Error promise rejection captured with value: Object Not Found Matching Id:3, MethodName:update, ParamCount:4',
      'AbortError: Skipping view transition because skipTransition() was called.',
      'AbortError: Transition was skipped. Navigation aborted',
      'InvalidStateError: Transition was aborted because of invalid state. Document hidden',
      'Script error.',
      "undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')",
      'PostHog request timed out after 3000ms',
      "Can't find variable: EmptyRanges",
      'Error invoking postMessage: Java object is gone',
      "undefined is not an object (evaluating 'window.webkit.messageHandlers.scrollEventHandler.postMessage')",
      "Can't find variable: _G",
      'Invalid call to runtime.sendMessage(). Tab not found.',
      'Unexpected end of input',
    ]) {
      expect(dropNoiseExceptions(exception(value))).toBeNull();
    }
  });

  it('drops exceptions whose frames are all in Safari-masked extension scripts', () => {
    const masked = framed('TypeError', "undefined is not an object (evaluating 'e.useCache')", [
      'webkit-masked-url://hidden/',
      'webkit-masked-url://hidden/',
    ]);
    expect(dropNoiseExceptions(masked)).toBeNull();
    const partly = framed('TypeError', 'x', [
      'webkit-masked-url://hidden/',
      `${ORIGIN}/_next/a.js`,
    ]);
    expect(dropNoiseExceptions(partly)).toBe(partly);
  });

  it('drops exceptions from code that browser automation evaluates in the page', () => {
    const script = 'pptr:evaluate;%2FApplications%2FEditor.app%2Fextension.js%3A2%3A5047066';
    const message = "Cannot read properties of null (reading 'document')";
    expect(dropNoiseExceptions(framed('TypeError', message, [script]))).toBeNull();
    const ours = framed('TypeError', message, [`${ORIGIN}/_next/static/chunks/app.js`, script]);
    expect(dropNoiseExceptions(ours)).toBe(ours);
  });

  it('drops stack overflows only when every frame is in the page document', () => {
    const injected = framed('RangeError', STACK_OVERFLOW, [
      `${ORIGIN}/infx/inference/kimi-k3`,
      `${ORIGIN}/`,
    ]);
    expect(dropNoiseExceptions(injected)).toBeNull();
    const ours = framed('RangeError', STACK_OVERFLOW, [
      `${ORIGIN}/model/kimi-k3`,
      `${ORIGIN}/_next/static/chunks/app.js`,
    ]);
    expect(dropNoiseExceptions(ours)).toBe(ours);
    const noFrames = framed('RangeError', STACK_OVERFLOW, []);
    expect(dropNoiseExceptions(noFrames)).toBe(noFrames);
    const otherError = framed('TypeError', 'x', [`${ORIGIN}/model/kimi-k3`]);
    expect(dropNoiseExceptions(otherError)).toBe(otherError);
  });

  it('keeps real errors, mixed lists, and non-exception events', () => {
    for (const value of [
      "Cannot read properties of undefined (reading 'className')",
      'Unexpected end of JSON input',
      "Unexpected token '?'",
      'Failed to load chunk /_next/static/immutable/chunks/3v6-59vdd35ic.js from module 599697',
    ]) {
      const real = exception(value);
      expect(dropNoiseExceptions(real)).toBe(real);
    }
    const mixed = exception('Script error.', 'Failed to fetch');
    expect(dropNoiseExceptions(mixed)).toBe(mixed);
    const pageview = { uuid: 'u', event: '$pageview', properties: {} } as CaptureResult;
    expect(dropNoiseExceptions(pageview)).toBe(pageview);
  });
});
