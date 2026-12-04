// Which sections the navigation links to (R-CNT-11, ADR-0055): posts, work and about, in that
// order, leaving out posts when no post is published and work when there are no entries. The
// about page always has its bio, a required string, so its link always shows.

import { describe, expect, it } from 'vitest';
import { navSections } from '../../../src/lib/page/nav.ts';

const post = (draft: boolean) => ({ id: 'p', data: { date: new Date(0), draft } });
const entry = { id: 'w' };

describe('navSections', () => {
  it('links posts, work and about when each has content', () => {
    expect(navSections([post(false)], [entry])).toEqual(['posts', 'work', 'about']);
  });

  it('leaves out posts when every post is a draft, or there are none', () => {
    expect(navSections([post(true)], [entry])).toEqual(['work', 'about']);
    expect(navSections([], [entry])).toEqual(['work', 'about']);
  });

  it('leaves out work when there are no entries', () => {
    expect(navSections([post(false)], [])).toEqual(['posts', 'about']);
  });

  it('always links about', () => {
    expect(navSections([], [])).toEqual(['about']);
  });
});
