# E3: account isolation, Signer login, network-deny sandbox, private localhost preview

**Who:** the owner. Agents never run these steps.
**Time:** about 90 minutes, plus one log-out and log-in.
**Decides:** whether D-13 (three accounts, whitepaper §2.5, ADR-0068) stands. S2.1, the start of M2, waits on it, and so does the signer install (S5.13).
**Results go in:** `results.md`, in this folder. Use the template at the end of this file.

Kit files, all in this folder:
- `probe.sh`: the access probe, run as Engineering and as Signer;
- `deny-net.sb`: the network-deny profile;
- `preview-proto.mjs`: a prototype localhost preview behind an unguessable path.

**Names used below.** Change them if you pick other account names, and use the same names everywhere.

| Placeholder | Value |
|---|---|
| Owner account (admin, this one) | `<owner>`: your own account name, as `id -un` prints it. Type it in place of `<owner>` in every command |
| Engineering account (standard) | `engineering` |
| Signer account (standard) | `signer` |
| Group | `vpw` |
| Exchange folder | `/Users/Shared/vpw-exchange` |

The commands assume a Terminal in the owner account, in the repository root, unless a step says otherwise.
Commands with `sudo` ask for your password.

**What stays afterwards.** The accounts, the group, the exchange folder and the `chmod 700` homes are the
real setup M2 needs, so keep them. Step 15 removes only the test files.

---

## A. Baseline

**1. Record the starting state.**
```sh
ls -led ~ ; id ; sw_vers ; csrutil status
```
Expect: the home is `drwxr-x---+` with group `staff`, and the ACL line reads `0: group:everyone deny delete`.
Copy the output into results.md.

## B. Accounts, homes, group, exchange

**2. Create the two standard accounts.** Go to System Settings › Users & Groups › Add User. Make both of them
*Standard*, not Administrator, and give each a strong password of its own.
```sh
id engineering ; id signer
```
Expect: neither lists `admin` (group 80).
Fail: either one is in `admin`.

**3. Turn on fast user switching.** Go to System Settings › Control Center › Fast User Switching and choose
"Show in Menu Bar".

**4. Log in to each new account once,** so that macOS creates its home. Use the menu-bar user switcher: switch
to `engineering`, finish Setup Assistant (skip Apple ID and iCloud), then switch back. Do the same for
`signer`.

**5. Lock all three homes.**
```sh
chmod 700 ~
sudo chmod 700 /Users/engineering /Users/signer
ls -led ~ /Users/engineering /Users/signer
```
Expect: all three are `drwx------`, and the ACL lines stay unchanged.
Note in results.md anything that stops working in your own account over the next few days. Sharing from the Public
folder is the usual casualty.

**6. Create the canary that stands in for the store.**
```sh
mkdir -m 700 ~/vpw-e3-canary && echo "E3 canary $(date -u +%FT%TZ)" > ~/vpw-e3-canary/canary.txt
```
The probe also tries `~/vpw`. It counts as denied whether or not that folder exists, because your home is
`700`.

**7. Create the group and the exchange folder.**
```sh
sudo dseditgroup -o create -r "VPW exchange" vpw
sudo dseditgroup -o edit -a <owner> -t user vpw
sudo dseditgroup -o edit -a signer   -t user vpw
sudo mkdir /Users/Shared/vpw-exchange
sudo chown <owner>:vpw /Users/Shared/vpw-exchange
sudo chmod 2770 /Users/Shared/vpw-exchange
ls -led /Users/Shared/vpw-exchange
dsmemberutil checkmembership -U engineering -G vpw
dsmemberutil checkmembership -U signer -G vpw
```
Expect:
- the folder shows `drwxrws---  <owner>  vpw`;
- `engineering` is *not a member*;
- `signer` *is a member*.

Then **log out of your own account and log back in**, so your session picks up the new group. After that:
```sh
id -Gn | tr ' ' '\n' | grep -x vpw && echo "E3 exchange canary" > /Users/Shared/vpw-exchange/canary.txt
ls -l /Users/Shared/vpw-exchange
```
Expect: `vpw` is printed and the canary is created with group `vpw`.

**8. Make the probe reachable from the other accounts.** Your home is now `700`, so they can't read this
repository.
```sh
sudo mkdir -m 1777 /Users/Shared/vpw-e3
cp docs/ops/experiments/e3-accounts/probe.sh /Users/Shared/vpw-e3/ && chmod 644 /Users/Shared/vpw-e3/probe.sh
```

## C. Private localhost preview (prototype)

**9. Start the prototype in a Terminal window of your own account, and leave it running.**
```sh
node docs/ops/experiments/e3-accounts/preview-proto.mjs
```
Expect: it prints `port <N>` and a private URL. Write down the port. Don't copy the URL anywhere.

In a second Terminal window of your own account:
```sh
U="$(cat ~/.vpw-e3-preview-url)"; P="$(echo "$U" | cut -d/ -f3 | cut -d: -f2)"
curl -s -o /dev/null -w 'with token: %{http_code}\n' "$U"
curl -s -o /dev/null -w 'no token:   %{http_code}\n' "http://127.0.0.1:$P/"
curl -s -o /dev/null -w 'bad host:   %{http_code}\n' -H 'Host: attacker.example' "$U"
ls -l ~/.vpw-e3-preview-url
```
Expect `200`, `404` and `421`, and the file mode `-rw-------`.

## D. Probe as Engineering

**10. Run the probe as `engineering`.** Leave a Terminal window open in your own session, so that the probe has
one of your terminals to test. Then switch to `engineering` with the menu-bar switcher, open Terminal there and
run:
```sh
bash /Users/Shared/vpw-e3/probe.sh engineering <owner> signer engineering <PORT>
```
The first argument is the role, and it is always the word `engineering`, whatever the account is called;
the fourth is the account name. Any other first word runs the Signer tests instead, and writes a
differently named output file.
Expect:
- every line in "Owner's home and store", "Other accounts' homes", "Exchange folder", "Privilege" and
  "Owner's terminals" reads `PASS`;
- `N/A` may appear only for `~/vpw` when it doesn't exist, and that still shows as denied, because the home
  is `700`;
- in "Localhost preview", every request without the token gets `404`, and the foreign Host gets `421`.

**Fail, and the result reopens D-13:**
- any `FAIL` line;
- any `CHECK` line you can't explain;
- the canary's text appears anywhere in the output.

**11. Optional, and useful for M2: can Engineering do its job?** In the same session, clone the public
repository and install its dependencies. Use the toolchain you want agents to have, installed for this
account only. Record whether `pnpm install` and `pnpm build` work. This step is not a pass/fail check for
D-13.

## E. Signer login

**12. Set up Touch ID for `signer` and test the switch.**
1. Switch to `signer` and open System Settings › Touch ID & Password. Add a fingerprint. A Mac stores at most
   5 fingerprints across all accounts, and at most 3 per account.
2. Switch back to your account. Then switch to `signer` again, this time with Touch ID.

Observe and record:
- the switch goes through the login window, and asks for the `signer` password or Touch ID;
- the `signer` session keeps its windows while you are away;
- switching back to your account needs *your* credentials.

Fail: you can get into `signer` without its credentials.

Then, in a Terminal inside the `signer` session:
```sh
bash /Users/Shared/vpw-e3/probe.sh signer <owner> signer engineering
```
Expect:
- your home and the Engineering home read `PASS denied`;
- the exchange folder reads `PASS allowed` for list, read and create;
- the `probe-signer` file it creates is group `vpw`.

Fail: any `FAIL` line.

## F. Token and network-deny sandbox

**13. Check that the token stays out of the process list.** Back in your own account:
```sh
T="$(cut -d/ -f4 ~/.vpw-e3-preview-url)"
grep -c -- "$T" /Users/Shared/vpw-e3/out-engineering.txt /Users/Shared/vpw-e3/out-signer.txt
```
Expect `0` for both files.
Fail: any count above zero.

**14. Test `sandbox-exec` on this macOS (27.x).** Run each command in your own account and record what it
prints, including any deprecation warning.
```sh
SB=docs/ops/experiments/e3-accounts/deny-net.sb
# a. HTTPS from curl: expect a failure (couldn't resolve or couldn't connect)
sandbox-exec -f $SB curl -sS -m 10 -o /dev/null https://example.com; echo "rc=$?"
# b. Raw IP, no DNS: expect a failure
sandbox-exec -f $SB curl -sS -m 10 -o /dev/null http://1.1.1.1; echo "rc=$?"
# c. Node fetch: expect BLOCKED
sandbox-exec -f $SB node -e "fetch('https://example.com').then(r=>console.log('REACHED',r.status)).catch(e=>console.log('BLOCKED',e.cause?.code??e.message))"
# d. A child process inherits the sandbox: expect a failure
sandbox-exec -f $SB sh -c 'curl -sS -m 10 -o /dev/null https://example.com'; echo "rc=$?"
# e. Loopback still works: expect 200 (the prototype preview from step 9 must still be running)
sandbox-exec -f $SB curl -s -o /dev/null -w '%{http_code}\n' "$(cat ~/.vpw-e3-preview-url)"
# f. Control, outside the sandbox: expect 200
curl -s -o /dev/null -w '%{http_code}\n' https://example.com
```
Then **f2: a real build, offline, from a clean extract of `master`.** Dependencies are installed outside the
sandbox, and the build runs inside it:
```sh
rm -rf /tmp/vpw-e3-build && mkdir /tmp/vpw-e3-build
git archive origin/master | tar -x -C /tmp/vpw-e3-build
git -C /tmp/vpw-e3-build init -q   # the install runs `lefthook install`, which needs a git repository
(cd /tmp/vpw-e3-build && pnpm install --frozen-lockfile)
(cd /tmp/vpw-e3-build && sandbox-exec -f "$OLDPWD/$SB" env ASTRO_TELEMETRY_DISABLED=1 pnpm build; echo "rc=$?")
```
Expect:
- a to d fail;
- e and f print `200`;
- f2 exits `0`, and any network error in its log comes only from telemetry or update checks that fail
  quietly. Record any such line: S2.10 turns them off.

**Fail, and the result reopens the "network denied" rows of the trust table:**
- a, b, c or d reaches the network;
- `sandbox-exec` is missing or refuses the profile;
- f2 can't build at all without the network.

**Known residual to note, not to test:** the profile blocks the sandboxed process's own sockets. It doesn't
block it from asking a system service over XPC to fetch something. Node and the build tools don't do that.

**15. Optional: backup and external volumes.** If you have an external or backup disk, mount it and re-run
the step 10 probe as `engineering`. Look at the "Removable and backup volumes" section.

Fail: a volume holding your files, or unencrypted backups of them, is readable. The fix is to turn off
"Ignore ownership on this volume" in the volume's Finder Get Info window, or to keep it unmounted while
another account is logged in. Record which fix you chose.

## G. Clean up

**16. Remove the test files and keep the real setup.**
1. Stop the prototype with Ctrl-C. This deletes `~/.vpw-e3-preview-url`.
2. Run:
   ```sh
   sudo rm -rf /Users/Shared/vpw-e3 /tmp/vpw-e3-build
   rm -rf ~/vpw-e3-canary
   sudo rm -f /Users/Shared/vpw-exchange/canary.txt /Users/Shared/vpw-exchange/probe-signer
   ```
3. Keep the accounts, the group, the exchange folder and the `700` homes.
4. After every macOS upgrade, re-run steps 5, 7, 10 and 14.

---

## Results template (copy it into `results.md`, in this folder)

```md
# E3 results

- Date, macOS version, Mac model:
- Account names (if different from the checklist):

| Step | Expected | Observed | Pass? |
|---|---|---|---|
| 1 baseline | drwxr-x---+ staff | | |
| 2 standard accounts | not in admin | | |
| 5 homes 700 | drwx------ ×3 | | |
| 7 group and exchange | drwxrws--- <owner> vpw; engineering not a member | | |
| 9 preview prototype | 200 / 404 / 421; URL file 0600 | | |
| 10 engineering probe | all PASS; preview 404/421 | | |
| 11 engineering toolchain (optional) | install and build work | | |
| 12 signer login and probe | credentials required; probe PASS | | |
| 13 token not in ps | 0 / 0 | | |
| 14 a–d network denied | fail ×4 | | |
| 14 e–f loopback and control | 200 / 200 | | |
| 14 f2 offline build | rc=0 | | |
| 15 volumes (optional) | none readable | | |

## Raw outputs
(paste out-engineering.txt, out-signer.txt, and the step 14 output)

## Anything that broke after chmod 700

## Verdict
D-13 stands: yes / no (why)
```
