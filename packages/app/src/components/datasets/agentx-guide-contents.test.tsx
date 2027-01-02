// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { click, dispatch, eventually, focus, get, press, render } from '@/test/dom';

import { AgentXGuideContents } from './agentx-guide-contents';

describe('AgentX guide contents', () => {
  it('marks the section being read when scrolling forward and back past its heading', async () => {
    const sections = [
      { id: 'collection', heading: 'Collection' },
      { id: 'timing', heading: 'Timing' },
    ];
    render(
      <>
        <AgentXGuideContents locale="en" sections={sections} />
        <h2 id="collection">Collection</h2>
        <h2 id="timing">Timing</h2>
      </>,
    );
    const heading = get('#timing');
    for (const [y, id] of [
      [900, 'collection'],
      [80, 'timing'],
      [900, 'collection'],
    ] as const) {
      heading.getBoundingClientRect = () => new DOMRect(0, y, 200, 32);
      dispatch(window, new Event('scroll'));
      await eventually(() =>
        expect(get('nav [aria-current="location"]').getAttribute('href')).toBe(`#${id}`),
      );
    }
  });

  for (const locale of ['en', 'zh'] as const) {
    it(`supports section links and keyboard dismissal in ${locale}`, () => {
      const heading = locale === 'zh' ? '数据采集' : 'Dataset Collection';
      render(<AgentXGuideContents locale={locale} sections={[{ id: 'collection', heading }]} />);
      const trigger = get('nav button');
      const anchor = get('nav a[href="#collection"]');
      expect(trigger.textContent).toBe(locale === 'zh' ? '本页目录' : 'On this page');
      expect(trigger.getAttribute('aria-controls')).toBe(get('nav ol').id);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      click(trigger);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(anchor.textContent).toContain(heading);
      focus(anchor);
      press('Escape', anchor);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);
      click(trigger);
      click(anchor);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });
  }
});
