# Dependency Security Record

**Last inspected:** 2026-12-29  
**Branch:** `fix/patch-production-dependency-audit`  
**Inspected lockfile blob:** `70eeada0d2b5265f0101a8bfca2c4d96788852be`

This record distinguishes the production dependency gate from the complete development/build-tool dependency tree. A passing `npm audit --omit=dev` does not mean the complete lockfile is free of advisories.

## Findings in the inspected lockfile

The following exact package entries were present:

| Package path | Locked version | Scope | Required action |
|---|---:|---|---|
| `node_modules/vite` | 8.3.5 | development | Update to a patched 8.3.x release (8.3.7 fixes the cited advisory); Vite 8.4.6 is the current stable release observed on Dec 29, 2026; Vite 8.3.8 is the patched release in the existing 8.3 line |
| `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch` | 11.0.9 | development | Update to at least 11.0.25 for the Dec 25 compile-time DoS advisory |
| `node_modules/@isaacs/nonrecursive-glob-match` | 1.1.0 | development | Update to patched 1.1.11 or later |
| Three nested `semver` copies | 6.3.1 | development | Update to at least 6.3.2 |
| `node_modules/semver` | 7.8.6 | production | Meets the Dec 15 ReDoS fix |

The Vite 8.3.5 finding is in the development toolchain. The critical remote-code-execution advisory applies when the Vite development server is explicitly exposed to a network; Vite 8.3.7 fixes that advisory and 8.3.8 is a later 8.3 release. Do not expose the development server with `--host 0.0.0.0` or an equivalent network binding while the locked version remains affected.

The minimatch 11.0.9 entry is behind multiple later advisories. The Dec 25 compile-time CPU denial-of-service advisory identifies 11.0.25 as patched. The public npm registry currently lists minimatch 11.0.28 and `@isaacs/nonrecursive-glob-match` 1.1.13; these are newer than the advisory fix floors. A separate Dec 25 advisory identifies `@isaacs/nonrecursive-glob-match` 1.1.11 as patched and minimatch 11.0.23 as its package-level fix. Use current compatible patched releases and verify the complete resolved tree rather than assuming a top-level version updates every nested copy.

The three semver 6.3.1 copies are development-only. The Dec 15 semver advisory fixes the affected 6.x line in 6.3.2. The production semver 7.8.6 entry is already at its patched floor.

## Fresh inspection — 2026-12-29

The live PR #10 head remains `c5cc40d80d70fc9713e36af954e1ca79bf0d22ad`; no dependency lockfile change has been made since the inspected blob `70eeada0d2b5265f0101a8bfca2c4d96788852be`.

The current npm registry lookup shows:
- Vite latest stable: 8.4.6 (published Dec 25); the maintained 8.3 line has a patched 8.3.8 release. Prefer evaluating 8.3.8 first to minimize toolchain drift, then verify Vitest compatibility.
- minimatch latest: 11.0.28 (published Dec 27); this is newer than the Dec 25 advisory fix floor 11.0.25.
- `@isaacs/nonrecursive-glob-match` latest: 1.1.13 (published Dec 25); newer than the 1.1.11 fix floor.
- semver 6.3.2 is the patched 6.x release; semver 7.8.6 remains the patched 7.x release.

Lockfile dependency ownership was inspected directly:
- Vite 8.3.5 is selected under Vitest 4.1.12's declared Vite peer range `^6.0.0 || ^7.0.0 || ^8.0.0`.
- minimatch 11.0.9 is selected under `@typescript-eslint/typescript-estree` 8.73.0 (range `^11.0.1`).
- semver 6.3.1 copies are selected by `eslint-plugin-import`, `eslint-plugin-react`, and `node-exports-info`; each declares `^6.3.1`, so 6.3.2 satisfies those ranges without a major-version change.

This ownership evidence suggests a narrow, compatible resolution path, but it does not replace npm lockfile regeneration and test execution. The current runtime package graph is unchanged.

## Exact-head CI evidence — 2026-12-27

Immediately before this documentation-only refresh, PR #10 head was `502aeec9f5e7562a38ab0ca592ce92019f4ddc34`. The lockfile itself is unchanged from the inspected blob above; this record refresh does not change dependency files.

- Foundation run [52045298569](https://github.com/barshan94/ai-academic-assistant/actions/runs/52045298569) for the current head completed successfully. Locked install, production-only audit, lint, type-check, 32 unit tests, and production build all completed successfully.
- Secret scanning run [52045298669](https://github.com/barshan94/ai-academic-assistant/actions/runs/52045298669) for the current head completed successfully.
- Authenticated two-account acceptance run [52045298585](https://github.com/barshan94/ai-academic-assistant/actions/runs/52045298585) was skipped; it is not a pass.
- Vercel Preview for this exact SHA is READY: [deployment details](https://vercel.com/barshan-s-team/ai-academic-assistant/CvLEc4oeQ58v59NfwXHu6PHe4L4W).

**Important CI interpretation:** The full `npm audit` step returned exit code 1 and reported 3 development dependency vulnerabilities: minimatch 11.0.9 (GHSA-3924-r96c-gp9w), three semver 6.3.1 copies (GHSA-rfgr-cjwv-66j6), and Vite 8.3.5 (GHSA-p4f5-76q4-ffq7). The workflow marks this audit step `continue-on-error`, so the overall Foundation job is green even though the full-tree audit is not clean. The production-only audit found 0 vulnerabilities. Do not describe this commit as having a clean full dependency audit or as release-ready.

The same logs show a non-fatal unused `_headers` lint warning in `lib/supabase/server.ts` and a CSS Autoprefixer warning for `end`; neither caused the build to fail. They are cleanup items, not substitutes for the dependency remediation.

## Primary advisory references

- Next.js December 15, 2026 security release: https://nextjs.org/blog/december-2026-security-release
- Vite CVE-2026-140097 / GHSA-p4f5-76q4-ffq7: https://github.com/advisories/GHSA-p4f5-76q4-ffq7
- Vite releases: https://github.com/vitejs/vite/releases
- Minimatch Dec 25 compile-time DoS, GHSA-p9q2-3w37-w9wr: https://github.com/isaacs/minimatch/security/advisories/GHSA-p9q2-3w37-w9wr
- Minimatch Dec 25 DFA retention, GHSA-69rp-mmxg-f33g: https://github.com/isaacs/minimatch/security/advisories/GHSA-69rp-mmxg-f33g
- Minimatch Dec 17 cache-weight issue, GHSA-x3pc-7mcg-p4r2: https://github.com/isaacs/minimatch/security/advisories/GHSA-x3pc-7mcg-p4r2
- Semver ReDoS, GHSA-rfgr-cjwv-66j6: https://github.com/advisories/GHSA-rfgr-cjwv-66j6

## Required remediation and verification

1. Use the repository's pinned npm CLI and Node version to update the affected dependency graph. Prefer updating the owning development-tool packages when practical; use narrowly scoped npm overrides only when compatibility is confirmed.
2. Regenerate `package-lock.json` with npm. Do not hand-edit package versions, tarball URLs, integrity hashes, or transitive dependency records.
3. Confirm `npm ci` succeeds from a clean checkout.
4. Inspect the resolved tree with `npm ls vite minimatch @isaacs/nonrecursive-glob-match semver`.
5. Run `npm audit --omit=dev` and the complete `npm audit`; preserve the JSON report as CI evidence.
6. Keep the full dependency audit visible and make it a blocking release gate only after the currently reported development dependency advisories are resolved. Until then, the current `continue-on-error` behavior must be stated clearly.
7. Run lint, type-check, unit tests, build, secret scanning, and the exact-head Preview checks after lockfile regeneration.

## Current verification boundary

The exact PR #10 head listed above passed the Foundation job and secret scan, and its Preview status is successful. The full development dependency audit nevertheless failed as described above; authenticated two-account acceptance was skipped. These are distinct results and must not be collapsed into a single "all checks passed" statement.

No dependency remediation for the newly identified Vite/minimatch/semver-6 entries is claimed by this document. No hosted service, database, migration history, secret, worker, production configuration, or paid resource is changed by documenting these findings.


## Superseding live verification — 2026-12-30

This section supersedes earlier statements in this document that identify `c5cc40d` as the live PR #10 head or describe its Preview as queued. A fresh GitHub connector inspection on Dec 30 confirmed:

- PR #10 remains open and draft, targets `main`, is not merged, and GitHub currently reports `mergeable: true`.
- Current PR #10 head is `f05feba818def4470c09f5284cea7608f3e7b90f`.
- Current `package.json` blob is `23c3aa5b0e649a7ffc12cebab1be9d90b50ed672`.
- Current `package-lock.json` blob remains `70eeada0d2b5265f0101a8bfca2c4d96788852be`; no dependency resolution change has been made on this head.
- Current Foundation workflow run [52435273626](https://github.com/barshan94/ai-academic-assistant/actions/runs/52435273626) completed successfully.
- Current secret scan [52435273584](https://github.com/barshan94/ai-academic-assistant/actions/runs/52435273584) completed successfully.
- Authenticated browser acceptance [52435273654](https://github.com/barshan94/ai-academic-assistant/actions/runs/52435273654) was skipped, not passed.
- Vercel Preview for exact SHA `f05feba818def4470c09f5284cea7608f3e7b90f` is READY: [deployment details](https://vercel.com/barshan-s-team/ai-academic-assistant/F7WuYaGSVzGzDv5tWmV4aqcj89up).

The exact current lockfile entries were re-parsed:
- `node_modules/vite`: 8.3.5, development-only.
- `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch`: 11.0.9, development-only.
- `node_modules/@isaacs/nonrecursive-glob-match`: 1.1.0, development-only.
- Three nested development copies of semver: 6.3.1.
- Root production semver: 7.8.6.
- The root `node_modules/minimatch` entry is 3.1.5; it is not the affected 11.x entry described above.

The latest public Vite advisory lookup on Dec 30 confirms CVE-2026-140097 is fixed in Vite 8.3.7 (and later supported releases); the current 8.3.5 lock entry is below that fix. This critical advisory requires the Vite dev server to be explicitly network-exposed for the described RCE path. See [GitHub advisory GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) and [Vite's published advisories](https://github.com/vitejs/vite/security/advisories?state=published). Do not claim the full development dependency tree is clean: the lockfile has not changed and the prior exact-head audit reported three findings.

Fresh PR state for the related security changes:
- PR #7: open, not merged, Foundation passed, secret scanning passed; authenticated browser acceptance skipped.
- PR #8: open, draft, not merged, Foundation failed, secret scanning passed; authenticated browser acceptance skipped.
- PR #9: open, draft, not merged, Foundation failed, secret scanning passed; authenticated browser acceptance skipped.
- PR #10: open, draft, not merged, Foundation and secret scanning passed on its current head; authenticated browser acceptance skipped.

No dependency remediation, merge, hosted service operation, migration, worker dispatch, secret change, production configuration change, or Production deployment occurred in this verification update. The Vite/minimatch/semver-6 dependency fixes still require npm-generated lockfile regeneration and a clean install/audit/test run.

## Exact-head verification — 2026-12-31

Fresh GitHub inspection confirms PR #10 is open, draft, unmerged, and targets `main`. Its head is `4826da2a20e58a09e5f8de9e025585701f0fc2cc`. The branch currently reports mergeable.

Exact-head workflow runs:
- Foundation checks [52665166729](https://github.com/barshan94/ai-academic-assistant/actions/runs/52665166729): completed successfully.
- Secret scanning [52665166665](https://github.com/barshan94/ai-academic-assistant/actions/runs/52665166665): completed successfully.
- Authenticated browser acceptance [52665166669](https://github.com/barshan94/ai-academic-assistant/actions/runs/52665166669): skipped, not passed.

The Foundation job log was inspected directly. It confirms:
- `npm ci`: passed.
- `npm audit --omit=dev`: found 0 vulnerabilities.
- Complete `npm audit`: returned exit code 1 and reported 3 vulnerabilities (1 low, 1 moderate, 1 critical).
- ESLint, TypeScript, tests, and production build: passed.
- The complete audit step is marked `continue-on-error: true`; therefore the overall Foundation success does not mean the full dependency tree is clean.

Exact full-audit findings in this run:
- minimatch 11.0.6–11.0.9: GHSA-3924-r96c-gp9w, under `@typescript-eslint/typescript-estree`.
- semver 6.0.0–6.3.1: GHSA-rfgr-cjwv-66j6, three nested copies under eslint-plugin-import, eslint-plugin-react, and node-exports-info.
- Vite 8.3.0–8.3.6: GHSA-p4f5-76q4-ffq7, under node_modules/vite.

Current branch files were fetched again:
- `package.json` blob: `23c3aa5b0e649a7ffc12cebab1be9d90b50ed672`.
- `package-lock.json` blob: `70eeada0d2b5265f0101a8bfca2c4d96788852be` (237,319 bytes).
- The lockfile still contains Vite 8.3.5, nested minimatch 11.0.9, and three semver 6.3.1 copies. No dependency remediation is present.

Vercel's GitHub deployment comment confirms the Preview for exact head `4826da2` is READY: [deployment](https://vercel.com/barshan-s-team/ai-academic-assistant/6BeScao9sHSgHGZDcJvteDnhaD54). This is a Preview only.

Related security PRs were checked again:
- PR #7 head `4a400117628700b744fbdfe3f3863b06b2d022d8`: open, not merged.
- PR #8 head `0095131d21ef600c1ae9577bbf77041720a136df`: open draft, not merged; Foundation run [49960814221](https://github.com/barshan94/ai-academic-assistant/actions/runs/49960814221) failed at the production dependency audit; secret scanning passed; authenticated acceptance skipped.
- PR #9 head `6a7be7383969616cd0d59408dbbc4bb0915bf7f8`: open draft, not merged; Foundation run [50211095674](https://github.com/barshan94/ai-academic-assistant/actions/runs/50211095674) failed at the production dependency audit; secret scanning passed; authenticated acceptance skipped.

No source or lockfile change was made in this verification update. Do not transfer checks between commit SHAs. No PR was merged, no workflow was dispatched, and no hosted database, migration ledger, worker, secret, production configuration, or paid resource was changed.


## Exact-head verification — 2027-01-01

Fresh GitHub inspection on Jan 1 confirms PR #10 remains open, draft, unmerged, and targets `main`. Its exact head is `3b2be01920d2bcc17bd03edd399aa1c02a3bca9f`. GitHub reports this PR head as mergeable; earlier mergeability-false statements are superseded.

Exact-head workflow runs for `3b2be01`:
- Foundation checks [52883762400](https://github.com/barshan94/ai-academic-assistant/actions/runs/52883762400): completed successfully. Its steps confirm pinned npm setup, `npm ci`, production audit, full-audit reporting step, ESLint, type-check, unit tests, and build all completed. The full audit step is configured `continue-on-error: true`; its green step conclusion must not be interpreted as a clean full audit. The prior exact lockfile audit evidence remains three development-tree advisories; no lockfile remediation is present.
- Secret scanning [52883762343](https://github.com/barshan94/ai-academic-assistant/actions/runs/52883762343): completed successfully.
- Two-account Supabase acceptance [52883762384](https://github.com/barshan94/ai-academic-assistant/actions/runs/52883762384): skipped, not passed.
- Vercel Preview for exact SHA `3b2be01920d2bcc17bd03edd399aa1c02a3bca9f` is READY: [deployment details](https://vercel.com/barshan-s-team/ai-academic-assistant/3j1eaoYCwMotrHZxb5vFuWsvFWxz).

Current PR #10 source files were fetched from the branch:
- `package.json` blob: `23c3aa5b0e649a7ffc12cebab1be9d90b50ed672`.
- `package-lock.json` blob: `70eeada0d2b5265f0101a8bfca2c4d96788852be`.
- `docs/DEPENDENCY_SECURITY.md` before this append: `7828201876e025b2d8aa5150e8615398c46cc278`.
The dependency manifest and lockfile remain unchanged. The lockfile still has Vite 8.3.5, nested minimatch 11.0.9, and three nested semver 6.3.1 copies. No dependency remediation is claimed.

A more precise review of the historical Foundation job steps for PR #8 and PR #9 confirms both failures occurred at step 6, **Audit production dependencies**. All later lint, type-check, test, and build steps were skipped. Therefore those failures are production-audit blockers, not merely the development-only full-audit findings on PR #10:
- PR #8 head `0095131d21ef600c1ae9577bbf77041720a136df`, run [49960814221](https://github.com/barshan94/ai-academic-assistant/actions/runs/49960814221).
- PR #9 head `6a7be7383969616cd0d59408dbbc4bb0915bf7f8`, run [50211095674](https://github.com/barshan94/ai-academic-assistant/actions/runs/50211095674).
Both PRs remain open and draft; no workflow was rerun.

The latest Vite release policy says Vite 8.4 receives regular patches and Vite 8.3 remains a supported line for important fixes/security backports. The security target should be a patched release within a supported line, with the exact resolved dependency tree and compatibility verified after npm lockfile regeneration. See [Vite release policy](https://vite.dev/releases) and the [Next.js Dec 15, 2026 security release](https://nextjs.org/blog/december-2026-security-release).

No PR was merged, no workflow was manually dispatched, and no hosted database, migration ledger, worker, secret, production configuration, user data, or paid resource was changed by this verification update.

## Exact-head verification — 2027-01-02

Fresh GitHub inspection on Jan 2 confirms PR #10 remains open, unmerged, and targets `main`. The live head is still `409fe3893e543ca1e51739786fd1c51a42afa221`; the PR page currently reports its draft state as open. Do not rely on historical head references above.

Current branch file identities:
- `package.json`: `23c3aa5b0e649a7ffc12cebab1be9d90b50ed672`.
- `package-lock.json`: `70eeada0d2b5265f0101a8bfca2c4d96788852be` (237,319 bytes).
- `docs/DEPENDENCY_SECURITY.md` before this section: `0831a779ba74e4153498bfce917775f61e576456`.
- `.github/workflows/ci.yml`: `5740edf3c6c1abc783e359c189eba6c6bf1794eb`.

The manifest and lockfile are unchanged. The previously identified Vite 8.3.5, nested minimatch 11.0.9, three nested semver 6.3.1 copies and nonrecursive glob matcher 1.1.0 remain in the lockfile. No npm-generated remediation is present.

Exact-head GitHub Actions for `409fe3893e543ca1e51739786fd1c51a42afa221`:
- Foundation run [53074899079](https://github.com/barshan94/ai-academic-assistant/actions/runs/53074899079): completed successfully at 2027-01-01 02:19:32 UTC. The job steps confirm `npm ci`, production audit, full-audit reporting step, ESLint, TypeScript, tests and build all concluded successfully. **The full audit step is configured `continue-on-error: true`; a successful step conclusion is not proof of zero full-tree advisories.** Because the lockfile is unchanged, prior full-audit findings remain unresolved until a fresh audit JSON report proves otherwise.
- Secret scanning [53074899138](https://github.com/barshan94/ai-academic-assistant/actions/runs/53074899138): completed successfully at 2027-01-01 02:19:03 UTC.
- Authenticated two-account acceptance [53074899125](https://github.com/barshan94/ai-academic-assistant/actions/runs/53074899125): skipped; not a pass.
- No current exact-SHA Preview readiness evidence was available from the GitHub deployment lookup in this run. Do not infer Preview readiness from an earlier SHA.

The CI workflow currently uses Node.js 22 and installs npm 11.21.1 before `npm ci`. The full dependency audit remains non-blocking by design (comment references ERR-124). The production audit is blocking. Do not change the full audit to blocking until the complete lockfile is remediated and the clean full audit is demonstrated.

The public Vite release policy checked Jan 2 confirms Vite 8.4 receives regular patches while 8.3 remains supported for important fixes and security backports: https://vite.dev/releases. The 8.3.7 fix floor for CVE-2026-140097 remains documented above. Prefer a compatible patched 8.3 release for the smallest toolchain change, then verify Vitest and the complete resolved graph. Source: https://github.com/advisories/GHSA-p4f5-76q4-ffq7.

No dependency files were changed in this verification update. No PR was merged, no workflow was manually dispatched, and no hosted database, migration ledger, worker, secret, production configuration, user data or paid resource was changed.

## Exact-head verification — 2027-01-02

Fresh GitHub inspection on Jan 2 confirms PR #10 remains open, unmerged, and targets `main`. Its live head is `409fe3893e543ca1e51739786fd1c51a42afa221`.

Current branch file identities:
- `package.json`: `23c3aa5b0e649a7ffc12cebab1be9d90b50ed672`.
- `package-lock.json`: `70eeada0d2b5265f0101a8bfca2c4d96788852be` (237,319 bytes).
- `docs/DEPENDENCY_SECURITY.md` before this section: `fb76891ed2ba9b416bc590d69854f2f169401c56`.
- `.github/workflows/ci.yml`: `5740edf3c6c1abc783e359c189eba6c6bf1794eb`.

The manifest and lockfile are unchanged. The previously identified Vite 8.3.5, nested minimatch 11.0.9, three nested semver 6.3.1 copies and nonrecursive glob matcher 1.1.0 remain in the lockfile. No npm-generated remediation is present.

Exact-head GitHub Actions for `409fe3893e543ca1e51739786fd1c51a42afa221`:
- Foundation run [53074899079](https://github.com/barshan94/ai-academic-assistant/actions/runs/53074899079): completed successfully at 2027-01-01 02:19:32 UTC. The job steps confirm `npm ci`, production audit, full-audit reporting step, ESLint, TypeScript, tests and build all concluded successfully. **The full audit step is configured `continue-on-error: true`; a successful step conclusion is not proof of zero full-tree advisories.** Because the lockfile is unchanged, prior full-audit findings remain unresolved until a fresh audit JSON report proves otherwise.
- Secret scanning [53074899138](https://github.com/barshan94/ai-academic-assistant/actions/runs/53074899138): completed successfully at 2027-01-01 02:19:03 UTC.
- Authenticated two-account acceptance [53074899125](https://github.com/barshan94/ai-academic-assistant/actions/runs/53074899125): skipped; not a pass.
- Exact-SHA Preview readiness was not independently confirmed during this run; do not infer it from an earlier SHA.

The CI workflow currently uses Node.js 22 and installs npm 11.21.1 before `npm ci`. The full dependency audit remains non-blocking by design (comment references ERR-124). The production audit is blocking. Do not change the full audit to blocking until the complete lockfile is remediated and a clean full audit is demonstrated.

The public Vite release policy checked Jan 2 confirms Vite 8.4 receives regular patches while 8.3 remains supported for important fixes and security backports: https://vite.dev/releases. The 8.3.7 fix floor for CVE-2026-140097 remains documented above. Prefer a compatible patched 8.3 release for the smallest toolchain change, then verify Vitest and the complete resolved graph. Source: https://github.com/advisories/GHSA-p4f5-76q4-ffq7.

No dependency files were changed in this verification update. No PR was merged, no workflow was manually dispatched, and no hosted database, migration ledger, worker, secret, production configuration, user data or paid resource was changed.
