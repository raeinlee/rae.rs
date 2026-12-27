// The command-line procedure /verify/ shows without JavaScript (R-CRY-12, R-CNT-09): §4.4.7 for one
// document, with curl, jq, xxd, sha256sum and openssl 3. Commands are the protocol's, so code
// writes them; the prose around them is site.yml's (§2.3). They run in bash and zsh,
// where `path` can't name a variable: it is the shell's own search path.

/** Rebuilds the root from the document and its proof, then prints the newest block's. */
const PROOF = `sha() { xxd -r -p | sha256sum | cut -c1-64; }
manifest=$(curl -s "$site"manifest.json)
m=$(echo "$entry" | jq .index)
n=$(($(echo "$manifest" | jq '.documents | length') - 1))
root=$(printf '00%s%s' "$hash" "$(printf %s "$doc" | xxd -p | tr -d '\\n')" | sha)
for p in $(echo "$entry" | jq -r '.proof[]'); do
  if [ $((m % 2)) = 1 ] || [ $m = $n ]; then
    root=$(printf '01%s%s' "$p" "$root" | sha)
    while [ $((m % 2)) = 0 ]; do m=$((m / 2)); n=$((n / 2)); done
  else
    root=$(printf '01%s%s' "$root" "$p" | sha)
  fi
  m=$((m / 2)); n=$((n / 2))
done
echo "$root"
curl -s "$site"chain/$(echo "$manifest" | jq .height).json | jq -r .header.root`;

/** Every block from genesis: its `prev`, its hash, and its signature under genesis's key. */
const CHAIN = `h=0
while curl -sf "$site"chain/$h.json -o block.json; do
  jq -r .header.prev block.json
  hash=$(jq -cjS .header block.json | sha256sum | cut -c1-64)
  echo "$h $hash"
  [ $h = 0 ] && key=$(jq -r .header.key block.json)
  printf '302a300506032b6570032100%s' "$key" | xxd -r -p > key.der
  { printf 'vpw-block-v1\\n'; printf %s "$hash" | xxd -r -p; } > message
  jq -r .sig block.json | xxd -r -p > signature
  openssl pkeyutl -verify -pubin -keyform DER -inkey key.der -rawin -in message -sigfile signature
  h=$((h + 1))
done`;

/** The commands for each part of the procedure, for the site at `address` (which ends in `/`). */
export const commandLines = (address: string) => ({
  document: `site=${address}
doc=site.json

entry=$(curl -s "$site"manifest.json | jq -c --arg p "$doc" '.documents[] | select(.path == $p)')
hash=$(curl -s "$site$doc" | sha256sum | cut -c1-64)
echo "$hash"
echo "$entry" | jq -r .hash`,
  proof: PROOF,
  chain: CHAIN,
});
