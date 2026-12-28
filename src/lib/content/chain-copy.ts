// The words of /chain/ and /key/ (R-CNT-02, R-CRY-10, §2.3), which site.yml holds under `chain` and
// `key`.

export interface ChainCopy {
  title: string;
  heading: string;
  intro: string;
  /** Marks a TEST chain, on this page and the key's (R-CRY-03). */
  testLabel: string;
  /** A block's heading, with {height}. */
  block: string;
  /** Says that genesis is the chain's identity and commits to no content (§4.4.6). */
  genesis: string;
  /** A fingerprint's accessible label, with {height} and {hash}, the hash's first 16 characters. */
  fingerprint: string;
  /** Explains the fingerprints, and why their first row is empty (R-CRY-10). */
  fingerprintNote: string;
  hashLabel: string;
  timeLabel: string;
  codeLabel: string;
  messageLabel: string;
  keyLabel: string;
}

export interface KeyCopy {
  title: string;
  heading: string;
  intro: string;
  keyLabel: string;
  /** Names the SHA-256 of the key (ADR-0139). */
  hashLabel: string;
}

/** Every string above, as dotted paths in site.yml. */
export const CHAIN_STRINGS: string[] = [
  'chain.title',
  'chain.heading',
  'chain.intro',
  'chain.testLabel',
  'chain.block',
  'chain.genesis',
  'chain.fingerprint',
  'chain.fingerprintNote',
  'chain.hashLabel',
  'chain.timeLabel',
  'chain.codeLabel',
  'chain.messageLabel',
  'chain.keyLabel',
  'key.title',
  'key.heading',
  'key.intro',
  'key.keyLabel',
  'key.hashLabel',
];
