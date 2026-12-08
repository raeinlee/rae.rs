# E2: hosting on disposable Cloudflare Workers

**Who:** the owner. Agents never touch Cloudflare.
**Time:** about 60 minutes.
**Decides:** the hosting design and the hosting cutover (S7.2). Production becomes direct upload, and a
Git-connected Worker serves the engineering previews.
**Results go in:** `results.md`. Use the template at the end.

**The production Worker `personal` is never deployed to, reconfigured or deleted in this experiment.** The
only thing done to it is read-only `curl` requests (step 8).

Kit files, all in this folder:

| File | What it is |
|---|---|
| `make-dist.sh` | Builds a tiny synthetic site, with the repository's `_headers` and `_redirects` and no content of any kind |
| `check.sh` | Prints the status and any missing security headers for `/`, `/page/`, `/no-such-page/`, `/404` and `/404.html`, as a plain request and as a browser navigation |
| `wrangler.direct.jsonc` | The disposable Worker `vpw-e2-direct`: direct upload, `preview_urls: false` (the proposed production settings) |
| `wrangler.control.jsonc` | The disposable Worker `vpw-e2-control`, with `preview_urls: true`, as a control |
| `wrangler.cutover.jsonc` | The direct-upload takeover of `vpw-e2-git` (step 10) |
| `git-repo/` | The contents of the disposable GitHub repository behind `vpw-e2-git` |

**The one rule that keeps production safe.** The Cloudflare token can deploy to *any* Worker in the account,
`personal` included, because Workers permissions are account-wide. So:
- run `wrangler` only from `~/vpw-e2/`, never from the repository, where `wrangler.jsonc` names `personal`;
- pass `--config` on every command.

---

## A. Setup

**0. Record production's state.** In the dashboard, open Workers & Pages › `personal` › Deployments, and note
the newest deployment's ID and time. You compare it again in step 11.

**1. Create a scoped API token.**
1. Go to the dashboard › My Profile › API Tokens › Create Token, and use the "Edit Cloudflare Workers"
   template.
2. Account Resources: this account only. Zone Resources: none, or the narrowest the form allows. TTL: 7 days.
3. Record in results.md the permissions the template grants.
4. Copy the account ID from the dashboard home page.

**2. Prepare the working folder,** outside the repository. Replace `<REPO>` with the repository path.
```sh
mkdir -p ~/vpw-e2/secrets && chmod 700 ~/vpw-e2 ~/vpw-e2/secrets
cp -R <REPO>/docs/ops/experiments/e2-hosting/. ~/vpw-e2/
pbpaste > ~/vpw-e2/secrets/token && chmod 600 ~/vpw-e2/secrets/token   # paste the token first
cd ~/vpw-e2
export REPO=<REPO> W=<REPO>/node_modules/.bin/wrangler
export CLOUDFLARE_API_TOKEN="$(cat secrets/token)" CLOUDFLARE_ACCOUNT_ID=<account id>
$W --version && $W whoami
grep -h '"name"' wrangler.*.jsonc
```
Expect:
- wrangler `4.169.1`;
- `whoami` shows the account and the token's permissions;
- the three names are `vpw-e2-direct`, `vpw-e2-control` and `vpw-e2-git`.

Fail: any name is `personal`. Stop and fix the file.

## B. Direct upload, and old versions

**3. Deploy v1 to the direct Worker.**
```sh
sh make-dist.sh v1 dist-current "$REPO/public" && $W deploy --config wrangler.direct.jsonc
```
Expect: it prints `https://vpw-e2-direct.<subdomain>.workers.dev`, and that page says "version **v1**". Record
the subdomain.

**4. Deploy v2.**
```sh
sh make-dist.sh v2 dist-current "$REPO/public" && $W deploy --config wrangler.direct.jsonc
$W versions list --config wrangler.direct.jsonc
```
Expect: the page now says v2, and the list shows two versions. Record v1's version ID.

**5. Try to reach v1 again,** with preview URLs off. A version preview URL has the form
`https://<first 8 characters of the version ID>-<worker>.<subdomain>.workers.dev`.
```sh
curl -s -m 15 -w '\n%{http_code}\n' https://<v1-prefix>-vpw-e2-direct.<subdomain>.workers.dev/
sh make-dist.sh v3 dist-current "$REPO/public" && $W versions upload --config wrangler.direct.jsonc
$W versions upload --config wrangler.direct.jsonc --preview-alias e2test
curl -s -m 15 -w '\n%{http_code}\n' https://e2test-vpw-e2-direct.<subdomain>.workers.dev/
curl -s https://vpw-e2-direct.<subdomain>.workers.dev/ | grep -o 'version <b>v[0-9]'
```
Expect:
- the v1 URL does **not** serve v1 (an error page, 404 or a DNS failure);
- `versions upload` prints no preview URL, or says previews are disabled;
- the alias is refused or unreachable;
- the live site still says v2, because an upload alone doesn't deploy.

**Fail, and the result changes the cutover design (S7.2):**
- v1, or the uploaded v3, is reachable at any URL;
- an alias works with `preview_urls: false`.

**6. Run the control: the same steps with preview URLs on.**
```sh
sh make-dist.sh v1 dist-current "$REPO/public" && $W deploy --config wrangler.control.jsonc
sh make-dist.sh v2 dist-current "$REPO/public" && $W deploy --config wrangler.control.jsonc
$W versions list --config wrangler.control.jsonc
curl -s -m 15 https://<v1-prefix>-vpw-e2-control.<subdomain>.workers.dev/ | grep -o 'version <b>v[0-9]'
```
Expect: `version <b>v1`. This shows that step 5 would have caught a reachable old version.

Inconclusive: v1 can't be reached here either. Take the version's preview URL from the dashboard (the Worker ›
Deployments › the version), redo step 5 with that URL form, and record it.

## C. Headers and not-found behaviour

**7. Check the direct Worker.**
```sh
sh check.sh https://vpw-e2-direct.<subdomain>.workers.dev | tee check-direct.txt
```

**8. Check production (read-only).**
```sh
sh check.sh https://personal.r-lee-intl.workers.dev | tee check-production.txt
diff <(tail -n +2 check-direct.txt | sed 's/ [Ll]ocation:.*//') <(tail -n +2 check-production.txt | sed 's/ [Ll]ocation:.*//')
```
Expect, for both plain requests and navigations:
- `/` and `/page/` answer `200`;
- `/no-such-page/` answers `404`;
- `/404` and `/404.html` answer `302` to `/no-page-lives-here/`;
- `missing:[]` on every line;
- no difference between the two files in status or missing headers.

Fail:
- any missing header on the direct Worker;
- any status or header difference from production.

## D. A Git-connected Worker gets previews

**9. Set up the Git-connected Worker.**
1. On GitHub, create a **disposable** repository `vpw-e2-git`. Private is fine. Push the contents of
   `~/vpw-e2/git-repo/` to its `main`:
   ```sh
   cd ~/vpw-e2/git-repo && git init -b main && git add -A && git commit -m "E2 disposable" && git remote add origin <url> && git push -u origin main
   ```
2. Give the Cloudflare GitHub app access to that repository only (GitHub › Settings › Applications ›
   Cloudflare Workers & Pages › Configure).
3. In Cloudflare, go to Workers & Pages › Create › Import a repository › `vpw-e2-git`, and set:
   - name `vpw-e2-git`;
   - build command `sh build.sh`;
   - the default deploy command (`npx wrangler deploy`);
   - preview builds for non-production branches enabled, as `docs/ops/hosting.md` describes for `personal`.

   Expect: the first build deploys, and `https://vpw-e2-git.<subdomain>.workers.dev/` says
   `version git:main@<sha>`.
4. Open a pull request with a trivial change:
   ```sh
   git switch -c e2-pr && echo "change" >> README.md && git commit -am "E2 PR" && git push -u origin e2-pr
   ```
   Open a PR on GitHub.

   Expect: Cloudflare builds it and comments a preview URL, and the preview page says `version git:e2-pr@<sha>`.
5. Check the preview's headers:
   ```sh
   cd ~/vpw-e2 && sh check.sh <preview-url> | tee check-git-preview.txt
   ```
   Expect: the same as step 8. The one known exception is that a *plain* request to `/no-such-page/` on a
   preview may get a bare 404 without headers (the documented preview exemption). Navigations must have
   every header.

Fail:
- no preview URL is produced;
- a navigation lacks a header.

## E. Cutover rehearsal (what S7.2 will do to `personal`)

**10. Take over the Git-connected Worker by direct upload.**
1. In Cloudflare, go to `vpw-e2-git` › Settings › Build, and disconnect the repository.
2. Then:
   ```sh
   cd ~/vpw-e2
   sh make-dist.sh cutover dist-current "$REPO/public" && $W deploy --config wrangler.cutover.jsonc
   curl -s https://vpw-e2-git.<subdomain>.workers.dev/ | grep -o 'version <b>[^<]*'
   curl -s -m 15 -w '\n%{http_code}\n' <the PR preview URL from step 9>
   ```
3. Then push one more commit to `main` of `vpw-e2-git`, wait 5 minutes, and fetch the live page again.

Expect:
- the live page says `cutover`;
- the old PR preview URL no longer serves the Git build;
- the push triggers no build, and the live page still says `cutover`.

**Fail, and the result changes the cutover design (S7.2):**
- the old Git preview is still reachable after `preview_urls: false`;
- a push still deploys after disconnecting.

The first matters most, because today's `personal` has preview versions built from the old `site.yml`.

## F. Clean up

**11. Remove everything the experiment created.**
1. Delete the Workers:
   ```sh
   cd ~/vpw-e2
   $W delete --config wrangler.direct.jsonc
   $W delete --config wrangler.control.jsonc
   $W delete --config wrangler.cutover.jsonc
   ```
   Or delete the three Workers in the dashboard.
2. Revoke the API token. Delete the GitHub repository `vpw-e2-git`, and remove it from the Cloudflare app's
   repository access.
3. Remove the working folder:
   ```sh
   rm -rf ~/vpw-e2
   ```
4. Open `personal` › Deployments.

Expect: the newest deployment is the one from step 0, or only Git deployments from merges you made in the
meantime.

---

## Results template (copy it into `results.md`)

```md
# E2 results

- Date; wrangler version; workers.dev subdomain:
- Token template permissions:
- Production newest deployment before (step 0) and after (step 11):

| Step | Expected | Observed | Pass? |
|---|---|---|---|
| 3–4 direct deploy v1, v2 | live page changes v1 → v2 | | |
| 5 old version, preview_urls false | v1 / v3 / alias unreachable; live stays v2 | | |
| 6 control, preview_urls true | v1 reachable | | |
| 7–8 headers vs production | identical; missing:[] everywhere | | |
| 9 Git-connected previews | preview URL; navigations have all headers | | |
| 10 cutover | live = cutover; old Git preview unreachable; push doesn't deploy | | |
| 11 clean-up | production untouched | | |

## Raw outputs
(check-direct.txt, check-production.txt, check-git-preview.txt, and the curl outputs from steps 5, 6 and 10)

## Surprises (dashboard wording, URL forms, anything that differed from the checklist)

## Verdict
Direct-upload production with preview_urls false is viable: yes / no (why)
```
