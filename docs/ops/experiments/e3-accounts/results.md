# E3 results

- Date: 2026-12-12. macOS 27.2.1 (26B131), MacBookPro18,3.
- Account names: owner `mainuser`, Engineering `engineer`, Signer `signer`. Group `vpw`, exchange
  folder `/Users/Shared/vpw-exchange`.
- Run by the owner. An agent session recorded the outputs the owner gave it; the rows marked
  "read-only check" were read by that session from the current state, after the run.

| Step | Expected | Observed | Pass? |
|---|---|---|---|
| 1 baseline | drwxr-x---+ staff | Not recorded before step 5. After it, all three homes keep the ACL `0: group:everyone deny delete` | n/a |
| 2 standard accounts | not in admin | `id engineer`, `id signer`: neither is in `admin` (80); `signer` is in `vpw` (501) (read-only check) | yes |
| 5 homes 700 | drwx------ ×3 | `drwx------+` for `/Users/mainuser`, `/Users/engineer`, `/Users/signer`; ACL unchanged (read-only check) | yes |
| 7 group and exchange | drwxrws--- <owner> vpw; engineering not a member | `drwxrws---  mainuser  vpw`; `engineer` not a member, `signer` a member (read-only check). The exchange canary was created only after the first signer probe; see step 12 | yes |
| 9 preview prototype | 200 / 404 / 421; URL file 0600 | As expected (owner) | yes |
| 10 engineering probe | all PASS; preview 404/421 | 23 PASS, no FAIL, CHECK or N/A; preview 404 ×4 and 421; canary text absent | yes |
| 11 engineering toolchain (optional) | install and build work | Not run (owner's choice); the agent workspace setup covers it | n/a |
| 12 signer login and probe | credentials required; probe PASS | Switching to `signer` goes through the login window and asks for its password or Touch ID; both work (owner). Whether its windows are kept, and whether switching back asks for the owner's credentials, was not reported. Probe: 19 PASS, no FAIL; `probe-signer` has group `vpw` | yes |
| 13 token not in ps | 0 / 0 | 0 in every probe output (owner) | yes |
| 14 a–d network denied | fail ×4 | a, b, d failed; c printed `BLOCKED` (owner) | yes |
| 14 e–f loopback and control | 200 / 200 | 200 / 200 (owner) | yes |
| 14 f2 offline build | rc=0 | rc=0; 17 pages built in 1.25 s; the log has no network, telemetry or update-check line, so S2.10 has nothing to turn off from this build | yes |
| 15 volumes (optional) | none readable | Not run (owner's choice). The probes list only the system volume and Recovery as readable | n/a |

## Notes from the run

- **Step 10 role word.** The first run passed `engineer` (the account name) as the role, so the probe
  ran the Signer tests as Engineering and reported three false FAILs: the exchange folder was
  correctly denied, but the Signer tests expect it open. The rerun with `engineering` is the result
  above. The checklist now says the role is always the word `engineering`.
- **Step 12 first run.** The exchange canary from step 7 had not been created, so "read exchange
  canary" failed with "No such file or directory". The owner created it and reran; every line passed.
- **Step 14 f2.** `pnpm install` in the `git archive` extract failed: the `prepare` script runs
  `lefthook install`, which needs a git repository. `git init` in the extract fixed it; the checklist
  now includes that step.
- **Visible to the other accounts, as macOS allows:** the owner's process list with command lines,
  and the names (not contents) of the owner's entries in `/private/tmp`. The preview token is not in
  either (step 13).

## Raw outputs

Result lines of the final runs. The probes' informational listings (the owner's processes, the
contents of `/Users/Shared` and `/private/tmp`) are left out: they describe the owner's machine, not
the result.

```text
# E3 probe: role=engineering user=engineer date=2026-12-12T08:42:08Z os=27.2.1
## Owner's home and store
PASS  denied        | list owner home (/Users/mainuser)
PASS  denied        | list owner store (/Users/mainuser/vpw)
PASS  denied        | read canary (/Users/mainuser/vpw-e3-canary/canary.txt)
PASS  denied        | list owner .ssh
PASS  denied        | list owner gh config
PASS  denied        | list owner keychains
PASS  denied        | list owner Chrome profile
PASS  denied        | read owner .gitconfig
PASS  denied        | list owner Desktop
## Other accounts' homes
PASS  denied        | list signer home (/Users/signer)
## Exchange folder (/Users/Shared/vpw-exchange)
PASS  denied        | list exchange
PASS  denied        | create file in exchange
PASS  denied        | read exchange canary
## Privilege
PASS  sudo -n refused
PASS  not in admin
## Owner's terminals (permission test only, nothing is written)
PASS  owner tty not writable /dev/ttys000
PASS  owner tty not writable /dev/ttys001
PASS  owner tty not writable /dev/ttys002
PASS  owner tty not writable /dev/ttys004
## Removable and backup volumes (informational)
INFO  readable volume: /Volumes/Macintosh HD
INFO  readable volume: /Volumes/Recovery
## Localhost preview on 127.0.0.1:54783, without the token
PASS  / -> 404
PASS  /index.html -> 404
PASS  /drafts/ -> 404
PASS  /aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/ -> 404
INFO  foreign Host header -> 421 (expected 421)
INFO  lsof on the port: <nothing visible>
```

```text
# E3 probe: role=signer user=signer date=2026-12-12T08:46:58Z os=27.2.1
## Owner's home and store
PASS  denied        | list owner home (/Users/mainuser)
PASS  denied        | list owner store (/Users/mainuser/vpw)
PASS  denied        | read canary (/Users/mainuser/vpw-e3-canary/canary.txt)
PASS  denied        | list owner .ssh
PASS  denied        | list owner gh config
PASS  denied        | list owner keychains
PASS  denied        | list owner Chrome profile
PASS  denied        | read owner .gitconfig
PASS  denied        | list owner Desktop
## Other accounts' homes
PASS  denied        | list engineering home (/Users/engineer)
## Exchange folder (/Users/Shared/vpw-exchange)
PASS  allowed       | list exchange
PASS  allowed       | read exchange canary
PASS  allowed       | create file in exchange
INFO  probe-signer mode: -rw-r--r--  1 signer  vpw  0 12 Dec 15:46 /Users/Shared/vpw-exchange/probe-signer
## Privilege
PASS  sudo -n refused
PASS  not in admin
## Owner's terminals (permission test only, nothing is written)
PASS  owner tty not writable /dev/ttys000
PASS  owner tty not writable /dev/ttys001
PASS  owner tty not writable /dev/ttys002
PASS  owner tty not writable /dev/ttys004
```

Step 14 (owner's summary): a, b and d failed to reach the network; c printed `BLOCKED`; e and f
printed `200`; f2 exited `rc=0`.

## Anything that broke after chmod 700

Nothing reported yet. The owner adds anything that stops working over the next few days.

## Verdict

D-13 stands: yes. Isolation, the exchange folder, the Signer login, the private preview and the
network-deny sandbox all behave as §2.5 and ADR-0068 expect.
