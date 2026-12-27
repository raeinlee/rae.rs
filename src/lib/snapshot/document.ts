// A document of a state (whitepaper §4.4.3). It has a file of its own so that the verifier, which
// browsers load, names the type without naming the build's projection (G-DEPS follows type imports).

/** A published document: its path (§4.4.3) and its bytes. */
export interface ProjectedDocument {
  path: string;
  bytes: Uint8Array;
}
