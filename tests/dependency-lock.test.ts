import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type LockPackage = { version?: string };
type Lockfile = { packages?: Record<string, LockPackage> };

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

describe("cross-spawn security floor", () => {
  const lockfile = JSON.parse(
    readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8"),
  ) as Lockfile;
  const installed = Object.entries(lockfile.packages ?? {})
    .filter(([path]) => /(^|\/)node_modules\/cross-spawn$/.test(path))
    .map(([path, entry]) => ({ path, version: entry.version }));

  it("keeps every installed copy on a release containing the November 2026 Windows fixes", () => {
    expect(installed.length).toBeGreaterThan(0);
    expect(installed.filter((entry) => !isPatchedCrossSpawn(entry.version))).toEqual([]);
  });
});

function atLeastVersion(actual: string | undefined, minimum: string) {
  if (!actual) return false;
  const parse = (value: string) => {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
    return match ? match.slice(1).map(Number) : null;
  };
  const current = parse(actual);
  const required = parse(minimum);
  if (!current || !required) return false;
  for (let index = 0; index < 3; index += 1) {
    if (current[index] !== required[index]) return current[index] > required[index];
  }
  return true;
}

describe("Next.js security floor", () => {
  const lockfile = JSON.parse(
    readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8"),
  ) as Lockfile;
  const installed = Object.entries(lockfile.packages ?? {})
    .filter(([path]) => /(^|\/)node_modules\/(next|eslint-config-next)$/.test(path))
    .map(([path, entry]) => ({ path, version: entry.version }));

  it("keeps every installed Next.js runtime and lint integration at 15.5.29 or newer", () => {
    const hasPackage = (name: string) => installed.some(
      (entry) => entry.path === `node_modules/${name}`
        || entry.path.endsWith(`/node_modules/${name}`),
    );
    expect(hasPackage("next")).toBe(true);
    expect(hasPackage("eslint-config-next")).toBe(true);
    expect(installed.filter((entry) => !atLeastVersion(entry.version, "15.5.29"))).toEqual([]);
  });
});

describe("minimatch security floor", () => {
  const lockfile = JSON.parse(
    readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8"),
  ) as Lockfile;
  const installed = Object.entries(lockfile.packages ?? {})
    .filter(([path]) => /(^|\\/)node_modules\\/minimatch$/.test(path))
    .map(([path, entry]) => ({ path, version: entry.version }));

  it("keeps every installed minimatch 11.x copy at 11.0.10 or newer", () => {
    const isSafe = (version: string | undefined) => {
      if (!version) return false;
      const major = Number(version.split(".")[0]);
      return major < 11 || atLeastVersion(version, "11.0.10");
    };
    expect(installed.length).toBeGreaterThan(0);
    expect(installed.filter((entry) => !isSafe(entry.version))).toEqual([]);
  });
});
