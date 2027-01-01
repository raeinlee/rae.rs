// `vpw-sign void` (whitepaper §4.4.9 S4 and S5, §4.6.3, R-PUB-03): the pending block's record is
// erased, and its height can be used again.

import { loadHistory, voidPending } from './history.ts';
import { openKey } from './key.ts';
import { isoTime } from './review.ts';
import { type Folders, type Io, withdraw } from './seal.ts';
import { keepStates } from './states.ts';

/** Voids the pending block once the owner types so. Returns the exit status. */
export async function voidBlock({ home, exchange }: Folders, io: Io): Promise<number> {
  const { publicKey } = openKey(home);
  const history = loadHistory(home, publicKey);
  const { pending, tip } = history;
  if (!pending) throw new Error('No block is pending. An accepted block can never be voided');
  const { height, time } = pending.header;
  io.print(
    `Block ${height}, ${pending.H}, made at ${isoTime(time)}, is authorized and not known to be accepted.`,
  );
  io.print(
    'A block in the public ledger can never be voided. Look there first, on another device.',
  );
  const words = `void ${height}`;
  if ((await io.ask(`Type "${words}" to void it. Anything else keeps it: `)) !== words) {
    io.print('Kept. Nothing was voided.');
    return 1;
  }
  // The exchange folder first: after a crash in between, the block is still pending, and the
  // signer can write its record again or void it.
  withdraw(exchange, pending);
  voidPending(home, publicKey, history, io.now());
  keepStates(home, [tip]);
  io.print(
    `Block ${height} is void, and the height can be used again. Delete every other copy of its record.`,
  );
  return 0;
}
