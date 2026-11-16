// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { findSong } from '../../core/curriculum';
import { patternPicture } from '../../core/patternPicture';
import { arrange, STYLES } from '../../core/patterns';
import { countLabels, PatternGrid } from './PatternGrid';

afterEach(cleanup);

const pictureFor = (songId: string, styleId: string) => patternPicture(arrange(findSong(songId)!.chart, styleId));

describe('PatternGrid', () => {
  it('is one labelled image with the summary, lanes per row and the 8 counts of a 4/4 bar', () => {
    const picture = pictureFor('jam-pop-axis--G--cascade', 'cascade');
    const { container, getByRole } = render(<PatternGrid picture={picture} />);
    const img = getByRole('img');
    expect(img.getAttribute('aria-label')).toBe(picture.summary);
    expect(img.getAttribute('viewBox')).toBe(`0 0 320 ${14 * (picture.rhRows.length + picture.lhRows.length) + 30}`);
    expect([...container.querySelectorAll('.pg-count')].map((t) => t.textContent)).toEqual(['1', '&', '2', '&', '3', '&', '4', '&']);
    expect([...container.querySelectorAll('.pg-row-label')].map((t) => t.textContent)).toEqual([...picture.rhRows, ...picture.lhRows]);
    expect(container.querySelectorAll('.pg-note')).toHaveLength(picture.notes.length);
    expect(container.querySelectorAll('.pg-note-r')).toHaveLength(picture.notes.filter((n) => n.hand === 'R').length);
    expect(container.querySelectorAll('.pg-divider')).toHaveLength(1);
    for (const r of container.querySelectorAll('rect.pg-note')) expect(r.getAttribute('rx')).toBe('3');
  });

  it('accented notes are full strength, the rest softer', () => {
    const picture = pictureFor('jam-pop-axis--G--cascade', 'cascade');
    const { container } = render(<PatternGrid picture={picture} />);
    const notes = [...container.querySelectorAll('.pg-note')];
    picture.notes.forEach((n, i) => {
      expect(notes[i].getAttribute('opacity')).toBe(n.accent ? '1' : '0.7');
      expect(notes[i].classList.contains('pg-accent')).toBe(n.accent);
    });
    expect(picture.notes.some((n) => n.accent)).toBe(true);
    expect(picture.notes.some((n) => !n.accent)).toBe(true);
  });

  it('a waltz bar has 6 counts', () => {
    const { container } = render(<PatternGrid picture={pictureFor('jam-pop-axis--G--waltz', 'waltz')} />);
    expect([...container.querySelectorAll('.pg-count')].map((t) => t.textContent)).toEqual(['1', '&', '2', '&', '3', '&']);
  });

  it('never animates: no animation/transition styles, no SMIL, no keyboard and no lights layers', () => {
    for (const s of STYLES) {
      const { container, unmount } = render(<PatternGrid picture={pictureFor(`jam-pop-axis--G--${s.id}`, s.id)} />);
      expect(container.querySelectorAll('animate, animateTransform, animateMotion, set')).toHaveLength(0);
      for (const el of container.querySelectorAll('*')) {
        const style = el.getAttribute('style') ?? '';
        expect(style).not.toMatch(/animation|transition/);
        expect(el.className && typeof el.className === 'string' ? el.className : el.getAttribute('class') ?? '').not.toMatch(/pk-|next|flash/);
      }
      // Notes stay inside the drawing.
      for (const r of container.querySelectorAll('rect.pg-note')) {
        const x = Number(r.getAttribute('x'));
        const w = Number(r.getAttribute('width'));
        expect(x).toBeGreaterThanOrEqual(28);
        expect(x + w).toBeLessThanOrEqual(316 + 1e-6);
      }
      unmount();
    }
  });

  it('countLabels', () => {
    expect(countLabels(8)).toEqual(['1', '&', '2', '&', '3', '&', '4', '&']);
    expect(countLabels(0)).toEqual([]);
  });
});
