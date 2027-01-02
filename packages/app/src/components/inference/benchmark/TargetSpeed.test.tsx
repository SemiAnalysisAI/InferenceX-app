// @test-environment jsdom
import { expect, it, vi } from 'bun:test';
import { useState } from 'react';

import { $, blur, click, dispatch, focus, get, press, render, type } from '@/test/dom';
import { TargetSpeed } from './TargetSpeed';

const ranges = [
  { min: 300, max: 350 },
  { min: 370, max: 400 },
];
const trigger = () => get('button[aria-label^="Set speed"]');
const field = () => get<HTMLInputElement>('input[type="text"]');

function setup() {
  const onSpeed = vi.fn<(speed: number, commit: boolean) => void>();
  const outside = vi.fn();
  function Controlled() {
    const [target, setTarget] = useState(350);
    const [committed, setCommitted] = useState(350);
    return (
      <>
        <TargetSpeed
          target={target}
          committed={committed}
          ranges={ranges}
          paired
          onSpeed={(speed, commit) => {
            onSpeed(speed, commit);
            setTarget(speed);
            if (commit) setCommitted(speed);
          }}
        />
        <button type="button" onClick={outside} aria-label="Table">
          Table
        </button>
      </>
    );
  }
  render(<Controlled />);
  const slider = get<HTMLInputElement>('input[type="range"]');
  const pointer = (name: string, pointerId = 7) =>
    dispatch(slider, new PointerEvent(name, { bubbles: true, pointerId, button: 0 }));
  // jsdom does not advance a native range on ArrowRight. Dispatch the same input
  // event the browser sends after an arrow step or an assistive technology edit.
  function move(value: number) {
    slider.valueAsNumber = value;
    dispatch(slider, new Event('input', { bubbles: true }));
  }
  return { onSpeed, outside, slider, move, pointer };
}

it('snaps a drag to the nearest covered endpoint and saves only on release by its owner', () => {
  const { slider, move, pointer, onSpeed } = setup();
  pointer('pointerdown');
  move(380);
  move(360);
  expect(slider.valueAsNumber).toBe(350);
  move(361);
  expect(slider.valueAsNumber).toBe(370);
  move(362);
  expect(slider.getAttribute('aria-valuetext')).toBe('370 tok/s/user');
  pointer('pointerup', 8);
  const commits = () => onSpeed.mock.calls.filter(([, commit]) => commit);
  expect(commits()).toHaveLength(0);
  pointer('pointerup');
  pointer('lostpointercapture');
  expect(commits()).toEqual([[370, true]]);
});

it('commits native steps immediately, skipping gaps in both directions', () => {
  const { slider, move, onSpeed } = setup();
  move(351);
  expect(slider.valueAsNumber).toBe(370);
  move(369);
  expect(slider.valueAsNumber).toBe(350);
  move(349);
  expect(onSpeed.mock.calls).toEqual([
    [370, true],
    [350, true],
    [349, true],
  ]);
});

for (const reason of ['pointercancel', 'lostpointercapture', 'Escape', 'blur']) {
  it(`restores the last committed target on ${reason} and ignores a late release`, () => {
    const { slider, move, pointer, onSpeed } = setup();
    focus(slider);
    move(330);
    pointer('pointerdown');
    move(390);
    expect(slider.valueAsNumber).toBe(390);
    if (reason === 'Escape') press('Escape');
    else if (reason === 'blur') blur(slider);
    else pointer(reason);
    // Only pointercancel terminates the gesture. The thumb can still move otherwise.
    if (reason !== 'pointercancel') move(395);
    pointer('pointerup');
    expect(slider.valueAsNumber).toBe(330);
    expect(onSpeed.mock.calls).toEqual([
      [330, true],
      [390, false],
      [330, true],
    ]);
    focus(slider);
    move(331);
    expect(onSpeed).toHaveBeenLastCalledWith(331, true);
    expect(slider.valueAsNumber).toBe(331);
  });
}

it('ignores modifier keys after Escape until a deliberate range adjustment', () => {
  const { slider, move, pointer, onSpeed } = setup();
  focus(slider);
  pointer('pointerdown');
  move(380);
  press('Escape');
  press('Shift');
  move(390);
  expect(slider.valueAsNumber).toBe(350);
  press('ArrowRight');
  move(351);
  expect(onSpeed.mock.calls).toEqual([
    [380, false],
    [350, true],
    [370, true],
  ]);
});

const releaseOutside = (pointerId: number) =>
  dispatch(document.body, new PointerEvent('pointerup', { bubbles: true, pointerId }));

it('accepts assistive input after the captured pointer releases outside the slider', () => {
  const { move, pointer, onSpeed } = setup();
  pointer('pointerdown');
  pointer('lostpointercapture', 8);
  move(380);
  pointer('lostpointercapture');
  releaseOutside(8);
  move(390);
  releaseOutside(7);
  move(349);
  expect(onSpeed.mock.calls).toEqual([
    [380, false],
    [350, true],
    [349, true],
  ]);
});

it('keeps Escape effective if closing the editor moves focus away from the dragged slider', () => {
  const { slider, move, pointer, onSpeed } = setup();
  click(trigger());
  focus(slider);
  pointer('pointerdown');
  move(380);
  expect(field().value).toBe('380');
  press('Escape');
  expect(document.activeElement).toBe(trigger());
  move(390);
  pointer('pointerup');
  expect(onSpeed.mock.calls).toEqual([
    [380, false],
    [350, true],
  ]);
});

it('explains unavailable speeds and keeps invalid entries open until corrected', () => {
  const { onSpeed, slider } = setup();
  click(trigger());
  const input = field();
  expect(document.activeElement).toBe(input);
  const hint = get(`[id="${input.getAttribute('aria-describedby')}"]`);
  expect(hint.textContent).toContain('Both accelerators cover 300–350, 370–400');
  for (const invalid of ['299', '355', '388.5', '401']) {
    type(input, `{selectall}${invalid}{enter}`);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(get<HTMLButtonElement>('button[aria-label="Apply"]').disabled).toBe(true);
    expect(document.activeElement).toBe(input);
  }
  expect(onSpeed).not.toHaveBeenCalled();
  type(input, '{selectall}400{enter}');
  expect(onSpeed.mock.calls).toEqual([[400, true]]);
  expect(slider.valueAsNumber).toBe(400);
  expect(document.activeElement).toBe(trigger());
});

it('discards exact entry on Escape and allows a fresh entry via Apply', () => {
  const { onSpeed } = setup();
  click(trigger());
  type(field(), '{selectall}380{esc}');
  expect(document.activeElement).toBe(trigger());
  expect(onSpeed).not.toHaveBeenCalled();
  click(trigger());
  expect(field().value).toBe('350');
  type(field(), '{selectall}370');
  click(get('button[aria-label="Apply"]'));
  expect(onSpeed.mock.calls).toEqual([[370, true]]);
  expect(document.activeElement).toBe(trigger());
});

it('dismisses on the outside click, leaving the new control focused and activated', () => {
  const { onSpeed, outside } = setup();
  click(trigger());
  type(field(), '{selectall}380');
  const table = get('button[aria-label="Table"]');
  focus(table);
  expect(field().value).toBe('380');
  click(table);
  expect($('input[type="text"]')).toBeNull();
  expect(document.activeElement).toBe(table);
  expect(outside).toHaveBeenCalledTimes(1);
  expect(onSpeed).not.toHaveBeenCalled();
});

it('shows a single shared speed as text without an unusable slider or editor', () => {
  const view = render(
    <TargetSpeed
      target={350}
      committed={350}
      ranges={[{ min: 350, max: 350 }]}
      paired
      onSpeed={vi.fn()}
    />,
  );
  expect(view.container.textContent).toContain('P90 350 tok/s/user');
  expect($('input,button', view.container)).toBeNull();
});
