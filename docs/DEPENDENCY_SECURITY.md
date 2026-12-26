# Dependency Security Record

**Last inspected:** 2026-12-26  
**Branch:** `fix/patch-production-dependency-audit`  
**Inspected lockfile blob:** `70eeada0d2b5265f0101a8bfca2c4d96788852be`

This record distinguishes the production dependency gate from the complete development/build-tool dependency tree. A passing `npm audit --omit=dev` does not mean the complete lockfile is free of advisories.

## Findings in the inspected lockfile

The following exact package entries were present:

| Package path | Locked version | Scope | Required action |
|---|---:|---|---|
| `node_modules/vite` | 8.3.5 | development | Update to a patched 8.3.x release; 8.3.8 is available |
| `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch` | 11.0.9 | development | Update to at least 11.0.25 for the Dec 25 compile-time DoS advisory |
| `node_modules/@typescript-eslint/typescript-estree/node_modules/@isaacs/nonrecursive-glob-match` | inspect exact lock entry | development | Ensure patched 1.1.11 or later |
| Three nested `semver` copies | 6.3.1 | development | Update to at least 6.3.2 |
| `node_modules/semver` | 7.8.6 | production | Meets the Dec 15 ReDoS fix |

The Vite 8.3.5 finding is in the development toolchain. The critical remote-code-execution advisory applies when the Vite development server is explicitly exposed to a network; Vite 8.3.7 fixes that advisory and 8.3.8 is a later 8.3 release. Do not expose the development server with `--host 0.0.0.0` or an equivalent network binding while the locked version remains affected.

The minimatch 11.0.9 entry is behind multiple later advisories. The Dec 25 compile-time CPU denial-of-service advisory identifies 11.0.25 as patched. A separate Dec 25 advisory identifies `@isaacs/nonrecursive-glob-match` 1.1.11 as patched and minimatch 11.0.23 as its package-level fix. Use a current patched minimatch release that includes the dependency fix, and verify the complete resolved tree rather than assuming a top-level version updates every nested copy.

The three semver 6.3.1 copies are development-only. The Dec 15 semver advisory fixes the affected 6.x line in 6.3.2. The production semver 7.8.6 entry is already at its patched floor.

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
6. Keep the full dependency audit visible and tracked. The current Foundation workflow marks it `continue-on-error: true`, so its success badge alone is not evidence of a clean development dependency tree.
7. Run lint, type-check, unit tests, build, secret scanning, and the exact-head Preview checks after lockfile regeneration.

## Current verification boundary

At the inspected PR head, Foundation passed locked install, production audit, lint, type-check, unit tests and build; secret scanning passed; authenticated browser acceptance was skipped. Those results predate this documentation commit and must not be carried forward to its new head.

No dependency remediation for the newly identified Vite/minimatch/semver-6 entries is claimed by this document. No hosted service, database, migration history, secret, worker, production configuration, or paid resource is changed by documenting these findings.
