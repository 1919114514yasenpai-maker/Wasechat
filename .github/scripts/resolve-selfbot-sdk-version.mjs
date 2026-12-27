import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Parses a X.Y.Z(-prerelease) semver string into sortable components.
 */
export function parseSemver(input) {
  const cleaned = String(input ?? '').trim().replace(/^v/i, '');
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(cleaned);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
    raw: `${match[1]}.${match[2]}.${match[3]}${match[4] ? `-${match[4]}` : ''}`,
  };
}

export function compareSemver(a, b) {
  const pa = typeof a === 'string' ? parseSemver(a) : a;
  const pb = typeof b === 'string' ? parseSemver(b) : b;
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  // Stable release sorts higher than prerelease of the same core tuple.
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  if (pa.prerelease === pb.prerelease) return 0;
  return pa.prerelease < pb.prerelease ? -1 : 1;
}

/**
 * Resolves the next publishable version without manual package.json bumps.
 */
export function pickNextVersion({ baseVersion, publishedVersions = [], explicitVersion = '' }) {
  const trimmedExplicit = String(explicitVersion ?? '').trim().replace(/^v/i, '');
  if (trimmedExplicit) {
    const parsedExplicit = parseSemver(trimmedExplicit);
    if (!parsedExplicit) {
      throw new Error(`Invalid explicit version: ${explicitVersion}`);
    }
    return parsedExplicit.raw;
  }

  const parsedBase = parseSemver(baseVersion);
  if (!parsedBase) {
    throw new Error(`Invalid base version: ${baseVersion}`);
  }

  const parsedPublished = publishedVersions
    .map((v) => parseSemver(v))
    .filter((v) => v !== null)
    .sort(compareSemver);

  if (parsedPublished.length === 0) {
    return parsedBase.raw;
  }

  const publishedSet = new Set(parsedPublished.map((v) => v.raw));
  const highestPublished = parsedPublished[parsedPublished.length - 1];

  // If package.json was manually bumped above all published versions, keep it.
  if (!publishedSet.has(parsedBase.raw) && compareSemver(parsedBase, highestPublished) > 0) {
    return parsedBase.raw;
  }

  // Otherwise auto-increment the patch number on top of the highest published version
  // matching base major.minor (or overall highest if higher major.minor already exists).
  const sameLine = parsedPublished.filter(
    (v) => v.major === parsedBase.major && v.minor === parsedBase.minor && !v.prerelease
  );

  let anchor = highestPublished;
  if (
    sameLine.length > 0 &&
    compareSemver(
      { major: parsedBase.major, minor: parsedBase.minor, patch: Number.MAX_SAFE_INTEGER, prerelease: '' },
      highestPublished
    ) >= 0
  ) {
    anchor = sameLine[sameLine.length - 1];
  }

  let candidatePatch = anchor.patch + 1;
  let candidate = `${anchor.major}.${anchor.minor}.${candidatePatch}`;
  while (publishedSet.has(candidate)) {
    candidatePatch += 1;
    candidate = `${anchor.major}.${anchor.minor}.${candidatePatch}`;
  }
  return candidate;
}

export function fetchPublishedVersions(packageName, registryUrl) {
  try {
    const stdout = execFileSync(
      'npm',
      ['view', packageName, 'versions', '--json', '--registry', registryUrl],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim();
    if (!stdout) return [];
    const parsed = JSON.parse(stdout);
    if (Array.isArray(parsed)) return parsed.map(String);
    if (typeof parsed === 'string') return [parsed];
    return [];
  } catch (error) {
    const errObj = error;
    const stderr = String(errObj?.stderr ?? '');
    const stdout = String(errObj?.stdout ?? '');
    const combined = `${stderr}\n${stdout}`;
    if (
      combined.includes('E404') ||
      combined.includes('404 Not Found') ||
      combined.includes('is not in this registry')
    ) {
      return [];
    }
    throw new Error(`Failed to query registry ${registryUrl} for ${packageName}: ${combined || errObj?.message}`);
  }
}

function main() {
  const packageName = process.env.PACKAGE_NAME ?? '';
  const baseVersion = process.env.BASE_VERSION ?? '';
  const explicitVersion = process.env.EXPLICIT_VERSION ?? '';
  const registryUrl = process.env.REGISTRY_URL ?? 'https://npm.pkg.github.com';

  if (!packageName || !baseVersion) {
    throw new Error('PACKAGE_NAME and BASE_VERSION environment variables are required.');
  }

  const publishedVersions = explicitVersion ? [] : fetchPublishedVersions(packageName, registryUrl);
  const resolved = pickNextVersion({
    baseVersion,
    publishedVersions,
    explicitVersion,
  });

  console.log(`Resolved version for ${packageName} on ${registryUrl}: ${resolved}`);
  console.log(`Published count found: ${publishedVersions.length}`);

  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    appendFileSync(githubOutput, `version=${resolved}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
