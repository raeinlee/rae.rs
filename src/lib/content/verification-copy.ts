// The words of a post's verification section (R-CNT-03, §2.3), which site.yml holds under
// `posts.verification`. The link to the block is worded as on the chain page, by `chain.block`.

export interface VerificationCopy {
  heading: string;
  hashLabel: string;
  documentLabel: string;
  blockLabel: string;
  commandLabel: string;
  /** Opens the root and the inclusion proof. */
  proof: string;
  rootLabel: string;
  /** Names the proof's hashes, with {index}, the document's place from 0, and {size}, the count. */
  stepsLabel: string;
}

/** Every string above, as dotted paths in site.yml. */
export const VERIFICATION_STRINGS: string[] = [
  'posts.verification.heading',
  'posts.verification.hashLabel',
  'posts.verification.documentLabel',
  'posts.verification.blockLabel',
  'posts.verification.commandLabel',
  'posts.verification.proof',
  'posts.verification.rootLabel',
  'posts.verification.stepsLabel',
];
