import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type LockPackage = { version?: string };
type Lockfile = { packages?: Record<string, LockPackage> };
type Manifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function isPatchedCrossSpawn(version: string | undefined) {
  if (!version) return false;
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  return major > 7
    || (major === 7 && (minor > 1 || (minor === 1 && patch >= 2)))
    || (major === 6 && (minor > 0 || (minor === 0 && patch >= 10)));
}

describe("dependency security floors", () => {
  const lockfile = JSON.parse(
    readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8"),
  ) as Lockfile;
  const manifest = JSON.parse(
    readFileSync(resolve(process.cwd(), "package.json"), "utf8"),
  ) as Manifest;
  const installed = Object.entries(lockfile.packages ?? {})
    .filter(([path]) => /(^|\/)node_modules\/cross-spawn$/.test(path))
    .map(([path, entry]) => ({ path, version: entry.version }));

  it("keeps every installed cross-spawn copy on a release containing the November 2026 Windows fixes", () => {
    expect(installed.length).toBeGreaterThan(0);
    expect(installed.filter((entry) => !isPatchedCrossSpawn(entry.version))).toEqual([]);
  });

  it("keeps the production semver dependency on the patched ReDoS release", () => {
    const productionSemver = lockfile.packages?.["node_modules/semver"]?.version;
    expect(productionSemver).toBe("7.8.6");
  });

  it("pins the framework and lint integration to the December 2026 security release", () => {
    expect(lockfile.packages?.["node_modules/next"]?.version).toBe("15.5.31");
    expect(lockfile.packages?.["node_modules/eslint-config-next"]?.version).toBe("15.5.31");
    expect(manifest.dependencies?.next).toBe("15.5.31");
    expect(manifest.devDependencies?.["eslint-config-next"]).toBe("15.5.31");
    expect(lockfile.packages?.[""]?.version).toBe("0.1.0");
    const nextArtifacts = Object.entries(lockfile.packages ?? {})
      .filter(([path]) => path.startsWith("node_modules/@next/"));
    expect(nextArtifacts.length).toBeGreaterThan(0);
    expect(nextArtifacts.filter(([, entry]) => entry.version !== "15.5.31")).toEqual([]);
  });
});
