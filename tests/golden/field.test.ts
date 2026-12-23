import { expect, it } from 'vitest';
import { field } from '../../src/lib/ascii/scenes/field.ts';

it('shows G, a full trail, and the last step into infinity', () => {
  for (const k of [1, 3, 54]) {
    const frame = field(k, { columns: 44, rows: 23, cellAspect: 0.6 });
    expect(frame.map((row) => row.map((c) => c.ch).join(''))).toMatchSnapshot();
  }
});
