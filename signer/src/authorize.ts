// `vpw-sign authorize` (whitepaper §4.4.9, R-PUB-02, R-PUB-03, R-CRY-13). Height, `prev` and time
// come from the signer's history and clock. The candidate's claims are compared with them.

import type { Block } from './block.ts';
import { readClaims, readDocuments } from './candidate.ts';
import { acceptPending, type History, loadHistory } from './history.ts';
import { openKey } from './key.ts';
import { isoTime, reviewLines } from './review.ts';
import { emitAgain, type Folders, type Io, sealOnApproval } from './seal.ts';
import { keepStates, loadState } from './states.ts';
import { rootOf } from './tree.ts';

const nameOf = ({ header, H }: Block) => `${header.height}, ${H}`;

/** Whether the claimed block is this one. Throws if only its signature differs. */
function isSame(claimed: Block, own: Block): boolean {
  if (claimed.H !== own.H) return false;
  if (claimed.record !== own.record) {
    throw new Error(
      `The candidate’s record of block ${own.header.height} is not the one this signer made`,
    );
  }
  return true;
}

/** Throws unless the candidate follows the last accepted block, which it returns. */
function checkTip(claimed: Block, { tip, pending }: History): Block {
  if (tip && isSame(claimed, tip)) return tip;
  const rest = tip
    ? `The last block this signer knows as accepted is another. Block ${nameOf(tip)}`
    : `Block ${nameOf(pending as Block)}, is still waiting to be accepted`;
  throw new Error(`The candidate follows block ${nameOf(claimed)}. ${rest}`);
}

/** Shows the candidate in the exchange folder and signs its block once the owner approves. */
export async function authorize(folders: Folders, io: Io): Promise<number> {
  const { home, exchange } = folders;
  const key = openKey(home);
  let history = loadHistory(home, key.publicKey);
  if (!history.tip && !history.pending) {
    throw new Error(
      'This history has no genesis. For a new chain: vpw-sign genesis. If the key already has one: vpw-sign recover',
    );
  }
  const { tip: claimed, height, code } = readClaims(exchange);
  if (history.pending && isSame(claimed, history.pending)) {
    history = acceptPending(home, key.publicKey, history, io.now());
    io.print(`Block ${claimed.header.height} is in the ledger: it is accepted.`);
  }
  const tip = checkTip(claimed, history);
  const next = tip.header.height + 1;
  if (height !== next) {
    throw new Error(`The candidate is for block ${height}, and the next block is ${next}`);
  }
  if (history.pending) {
    emitAgain(folders, io, history.pending);
    return 0;
  }
  keepStates(home, [tip]);

  const documents = readDocuments(exchange);
  const time = io.now();
  if (time < tip.header.time) {
    throw new Error(
      `This Mac’s clock says ${isoTime(time)}, earlier than block ${tip.header.height} (${isoTime(tip.header.time)}). Set the clock first`,
    );
  }
  const before = loadState(home, tip);
  const { publicKey } = key;
  const { genesis } = history;
  const review = reviewLines({ key: publicKey, genesis, tip, time, code, documents, before });
  for (const line of review) io.print(line);
  const root = rootOf(documents);
  const fields = { v: 1, height, prev: tip.H, time, root, code } as const;
  return sealOnApproval(folders, io, key, { history, fields, documents });
}
