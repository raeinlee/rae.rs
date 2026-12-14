// Which sections the navigation links to (R-CNT-11, ADR-0055): posts, work and about, in that
// order, leaving out posts when no post is published and work when there are no entries. The
// about page always has its bio, a required string, so its link always shows.

import { describe, expect, it } from 'vitest';
import { navSections } from '../../../src/lib/page/nav.ts';

const post = { id: 'p', data: { date: new Date(0) } };
const entry = { id: 'w' };

describe('navSections', () => {
  it('links posts, work and about when each has content', () => {
    expect(navSections([post], [entry])).toEqual(['posts', 'work', 'about']);
  });

  it('leaves out posts when there are none', () => {
    expect(navSections([], [entry])).toEqual(['work', 'about']);
  });

  it('leaves out work when there are no entries', () => {
    expect(navSections([post], [])).toEqual(['posts', 'about']);
  });

  it('always links about', () => {
    expect(navSections([], [])).toEqual(['about']);
  });
});
