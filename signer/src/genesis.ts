// `vpw-sign genesis` (whitepaper §4.4.6, R-CRY-05): block 0, from the message the owner wrote.

import { checkHeader, ZERO_HASH } from './block.ts';
import { readRegular } from './files.ts';
import { loadHistory } from './history.ts';
import { openKey } from './key.ts';
import { isoTime } from './review.ts';
import { emitAgain, type Folders, type Io, sealOnApproval } from './seal.ts';
import { decodeText, naming, visible } from './text.ts';

/** The most bytes a message may have, so that its record fits a candidate's claims. */
const MESSAGE_LIMIT = 16 * 1024;

/** Shows the message and signs genesis once the owner approves. Returns the exit status. */
export async function genesis(
  { message, ...folders }: Folders & { message: string },
  io: Io,
): Promise<number> {
  const key = openKey(folders.home);
  const history = loadHistory(folders.home, key.publicKey);
  if (history.tip) throw new Error(`This chain already has its genesis, ${history.genesis}`);
  if (history.pending) {
    emitAgain(folders, io, history.pending);
    return 0;
  }
  const time = io.now();
  const fields = naming('the message', () => {
    // Editors end a file with a line feed, which is not part of the message.
    const msg = decodeText(readRegular(message, MESSAGE_LIMIT)).replace(/\n$/, '');
    const own = { v: 1, height: 0, prev: ZERO_HASH, time, msg, key: key.publicKey } as const;
    checkHeader({ ...own, nonce: 0 });
    return own;
  });
  const lines = [
    'This starts a NEW chain. If this key already has one, stop, and run: vpw-sign recover',
    '',
    `Chain      key ${key.publicKey}`,
    'Block      0, genesis',
    `Time       ${isoTime(time)}`,
    'Message    it can never be changed once the block is public:',
    '----',
    ...fields.msg.split('\n').map(visible),
    '----',
    '',
  ];
  for (const line of lines) io.print(line);
  return sealOnApproval(folders, io, key, { history, fields, documents: new Map() });
}
