# Notes for human developer

## Terminologies

The milestones, in order:

Milestone What it builds
M0 All the checks and test tooling, around an empty site
M1 The basic site: pages, posts, work entries, RSS
M2 The crypto core: hashing, the blockchain-style ledger, fingerprints
M3 The ASCII hero (torus, field, globe)
M4 Merkle tree, /chain/ and /verify/ pages
M5 Signatures and Bitcoin timestamps
M6 Bloom filter search
M7 Real content and launch

There's also MX, the decrypt-on-read experiment, which runs separately once M3 is done.

Every requirement in the whitepaper has an ID, like R-CRY-09 ("anyone can verify a post with curl | sha256sum").

Prefix	Means	Example
R-	Requirement: something the site must do	R-CRY-09
G-	Gate: an automated check that enforces it	G-TRACE
E	Experiment gate: a pass/fail check for the decrypt-on-read experiment	E4
D-	Decision still open, with a default until you choose	D-5 (hosting)
M	Milestone	M0
S	Slice: one PR's worth of work	S0.3 = slice 3 of M0
P	Principle from §2	P8