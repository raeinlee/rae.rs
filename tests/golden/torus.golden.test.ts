import { expect, it } from 'vitest';
import { renderFrame } from '../../src/lib/ascii/engine.ts';
import { torus } from '../../src/lib/ascii/torus.ts';

it.each([
  ['home', 0.68, -0.44],
  ['edge', Math.PI / 2, 0],
] as const)('torus glyphs and tones at %s', async (name, pitch, yaw) => {
  const frame = renderFrame(torus, { pitch, yaw }, { columns: 64, rows: 32, cellAspect: 0.6 });
  const glyphs = frame
    .map((row) =>
      row
        .map((c) => c.ch)
        .join('')
        .trimEnd(),
    )
    .join('\n');
  const tones = frame.map((row) => row.map((c) => c.tone[0]).join('')).join('\n');
  await expect(`${glyphs}\n\n${tones}\n`).toMatchFileSnapshot(`./__snapshots__/torus/${name}.txt`);
});
