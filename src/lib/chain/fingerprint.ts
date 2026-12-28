// The fingerprint (whitepaper §4.4.4, R-CRY-10): a block hash's 256 bits as a 16 by 16 drawing.
// The same hash and label always give the same bytes (P6).

import { bitGrid, SET, UNSET } from '../crypto/bits.ts';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

const escapeAttribute = (text: string) => text.replace(/[&<>"]/g, (c) => ESCAPES[c] as string);

/** A row's set cells as path commands, one closed box for each run of neighbours. */
function rowRuns(row: string, y: number): string {
  // The two-character cells of the text form, as one character each.
  const cells = row.replaceAll(SET, '1').replaceAll(UNSET, '0');
  return [...cells.matchAll(/1+/g)]
    .map(({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`)
    .join('');
}

/** The hash's fingerprint as inline SVG, in the colour of the text around it. */
export function fingerprintSvg(hash: Uint8Array, label: string): string {
  const path = bitGrid(hash).split('\n').map(rowRuns).join('');
  return (
    '<svg viewBox="0 0 16 16" fill="currentColor" shape-rendering="crispEdges" role="img" ' +
    `aria-label="${escapeAttribute(label)}"><path d="${path}"/></svg>`
  );
}
