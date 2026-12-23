import { expect, it } from 'vitest';
import { landBitmask } from '../../scripts/globe-bitmask.ts';
import { globe } from '../../src/lib/ascii/scenes/globe.ts';

it('renders the same coastlines and ocean checker at fixed rotations', () => {
  const draw = globe(landBitmask());
  for (const state of [
    { pitch: 0, yaw: 0 },
    { pitch: 0.4, yaw: -1.8 },
  ]) {
    const frame = draw(state, { columns: 60, rows: 32, cellAspect: 0.6 });
    expect(frame.map((row) => row.map((c) => c.ch).join(''))).toMatchSnapshot();
  }
});
