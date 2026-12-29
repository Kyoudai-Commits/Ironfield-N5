// Distribution and Update Tools — Phase G3 (P0)
//
// Ironfield controller layer for mod distribution and version management.
// Provides:
//
//   G3. Distribution   — GitHub-release flow, version manifests, update checking
//                       Same-version enforcement for online play
//                       Checksum verification for archive parts
//
// This controller manages the mod's version identity, checks for updates
// against a remote manifest, validates downloaded archives, and produces
// release metadata for GitHub-style distribution.

import { compareVersions, parseVersion } from './online-rooms.js';

// ============================================================================
// G3. Distribution and Updates
// ============================================================================

/**
 * Current mod version (matches game.json).
 */
export const MOD_VERSION = '0.1.0';

/**
 * Mod identity metadata.
 */
export const MOD_IDENTITY = {
  id: 'infinity-n5',
  title: 'Infinity N5',
  author: 'Ironfield',
  format: 'ironfield.extension/1',
};

/**
 * Required Ironfield platform capabilities (from game.json `requires`).
 */
export const REQUIRED_CAPABILITIES = [
  'isolated-view',
  'local-collections',
  'scoped-storage',
  'room-network',
];

/**
 * Create a version manifest for a release.
 * The manifest describes all archive parts, their checksums, and the
 * release metadata — the canonical reference for update checking.
 *
 * @param {string} version - release version
 * @param {Array<{sha256: string, bytes: number}>} parts - archive part checksums
 * @param {object} [options]
 * @param {string} [options.repo] - GitHub repo slug (e.g. "user/repo")
 * @param {string} [options.tag] - Git tag name (defaults to "v{version}")
 * @param {string} [options.changelog] - release notes
 * @param {string} [options.minIronfield] - minimum Ironfield client version
 * @returns {object} manifest
 */
export function createManifest(version, parts, options = {}) {
  const manifest = {
    version,
    format: MOD_IDENTITY.format,
    id: MOD_IDENTITY.id,
    title: MOD_IDENTITY.title,
    author: MOD_IDENTITY.author,
    tag: options.tag || `v${version}`,
    repo: options.repo || null,
    minIronfield: options.minIronfield || '1.0.0',
    releasedAt: new Date().toISOString(),
    parts: parts.map(p => ({ ...p })),
    totalBytes: parts.reduce((sum, p) => sum + p.bytes, 0),
    changelog: options.changelog || null,
    checksum: computeManifestChecksum(version, parts),
  };
  return manifest;
}

/**
 * Compute a checksum for a manifest (without the checksum field).
 * Uses a simple deterministic hash over the version + parts data.
 *
 * @param {string} version
 * @param {Array<{sha256: string, bytes: number}>} parts
 * @returns {string} hex checksum
 */
export function computeManifestChecksum(version, parts) {
  const data = version + parts.map(p => `${p.sha256}:${p.bytes}`).join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Verify a manifest's checksum.
 *
 * @param {object} manifest
 * @returns {{valid: boolean, error?: string}}
 */
export function verifyManifest(manifest) {
  if (!manifest.version) return { valid: false, error: 'Manifest has no version' };
  if (!Array.isArray(manifest.parts) || manifest.parts.length === 0) {
    return { valid: false, error: 'Manifest has no parts' };
  }
  const expected = computeManifestChecksum(manifest.version, manifest.parts);
  if (manifest.checksum !== expected) {
    return { valid: false, error: `Manifest checksum mismatch: expected ${expected}, got ${manifest.checksum}` };
  }
  return { valid: true };
}

/**
 * Check if a local version is behind a remote version.
 *
 * @param {string} localVersion
 * @param {string} remoteVersion
 * @returns {{updateAvailable: boolean, direction: 'up'|'same'|'down'}}
 */
export function checkForUpdate(localVersion, remoteVersion) {
  const cmp = compareVersions(localVersion, remoteVersion);
  if (cmp === 'a_older') return { updateAvailable: true, direction: 'up' };
  if (cmp === 'a_newer') return { updateAvailable: true, direction: 'down' };
  return { updateAvailable: false, direction: 'same' };
}

/**
 * Compare a local manifest against a remote manifest and determine
 * the update action needed.
 *
 * @param {object} localManifest
 * @param {object} remoteManifest
 * @returns {{action: 'none'|'update'|'rollback'|'corrupt', localVersion: string, remoteVersion: string, reason: string}}
 */
export function compareManifests(localManifest, remoteManifest) {
  const localVer = localManifest.version;
  const remoteVer = remoteManifest.version;

  // Verify remote manifest integrity
  const remoteCheck = verifyManifest(remoteManifest);
  if (!remoteCheck.valid) {
    return { action: 'corrupt', localVersion: localVer, remoteVersion: remoteVer, reason: remoteCheck.error };
  }

  const update = checkForUpdate(localVer, remoteVer);
  if (update.direction === 'same') {
    return { action: 'none', localVersion: localVer, remoteVersion: remoteVer, reason: 'Already at latest version' };
  }
  if (update.direction === 'up') {
    return { action: 'update', localVersion: localVer, remoteVersion: remoteVer, reason: `Update available: ${localVer} → ${remoteVer}` };
  }
  return { action: 'rollback', localVersion: localVer, remoteVersion: remoteVer, reason: `Local version is newer than remote: ${localVer} → ${remoteVer}` };
}

/**
 * Verify downloaded archive parts against a manifest.
 *
 * @param {Array<{name: string, sha256: string, bytes: number}>} downloaded - downloaded archives
 * @param {object} manifest - expected manifest
 * @returns {{valid: boolean, errors: Array<string>}}
 */
export function verifyArchives(downloaded, manifest) {
  const errors = [];

  // Check part count
  if (downloaded.length !== manifest.parts.length) {
    errors.push(`Part count mismatch: got ${downloaded.length}, expected ${manifest.parts.length}`);
  }

  // Check each part
  for (let i = 0; i < Math.min(downloaded.length, manifest.parts.length); i++) {
    const dl = downloaded[i];
    const expected = manifest.parts[i];
    if (dl.sha256 !== expected.sha256) {
      errors.push(`Part ${i} checksum mismatch: got ${dl.sha256}, expected ${expected.sha256}`);
    }
    if (dl.bytes !== expected.bytes) {
      errors.push(`Part ${i} size mismatch: got ${dl.bytes}, expected ${expected.bytes}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Generate a release summary for GitHub release distribution.
 *
 * @param {object} manifest - release manifest
 * @returns {object} release summary
 */
export function generateReleaseSummary(manifest) {
  return {
    tag: manifest.tag,
    version: manifest.version,
    title: `${manifest.title} ${manifest.version}`,
    body: manifest.changelog
      ? `## ${manifest.title} ${manifest.version}\n\n${manifest.changelog}`
      : `## ${manifest.title} ${manifest.version}\n\nRelease ${manifest.version}.`,
    repo: manifest.repo,
    parts: manifest.parts.map(p => ({
      sha256: p.sha256,
      bytes: p.bytes,
    })),
    totalBytes: manifest.totalBytes,
    minIronfield: manifest.minIronfield,
    checksum: manifest.checksum,
    requires: REQUIRED_CAPABILITIES,
  };
}

/**
 * Build a version comparison report between two versions.
 * Shows what changed at a high level.
 *
 * @param {string} fromVersion
 * @param {string} toVersion
 * @returns {object} comparison report
 */
export function buildVersionComparison(fromVersion, toVersion) {
  const from = parseVersion(fromVersion);
  const to = parseVersion(toVersion);
  const cmp = compareVersions(fromVersion, toVersion);

  return {
    from: fromVersion,
    to: toVersion,
    direction: cmp,
    majorChange: from.major !== to.major,
    minorChange: from.minor !== to.minor,
    patchChange: from.patch !== to.patch,
    isBreaking: from.major !== to.major,
  };
}

/**
 * Check if the current environment satisfies the mod's requirements.
 *
 * @param {object} params
 * @param {string} params.clientVersion - Ironfield client version
 * @param {Array<string>} params.availableCapabilities - capabilities the client has
 * @param {string} [params.modVersion] - mod version to check
 * @returns {{satisfied: boolean, errors: Array<string>}}
 */
export function checkRequirements({ clientVersion, availableCapabilities, modVersion }) {
  const errors = [];

  // Check Ironfield client version requirement
  if (clientVersion) {
    // Mod requires Ironfield 1.0.0+ (baseline)
    const clientCheck = compareVersions(clientVersion, '1.0.0');
    if (clientCheck === 'a_older') {
      errors.push(`Ironfield client ${clientVersion} is older than required 1.0.0`);
    }
  }

  // Check required capabilities
  for (const cap of REQUIRED_CAPABILITIES) {
    if (!availableCapabilities.includes(cap)) {
      errors.push(`Missing required capability: ${cap}`);
    }
  }

  return { satisfied: errors.length === 0, errors };
}

/**
 * Generate a distribution descriptor for the Ironfield update flow.
 * This is the JSON payload the extension uses to describe itself
 * for update checking and validation.
 *
 * @param {Array<{sha256: string, bytes: number}>} parts - current build parts
 * @param {string} [changelog]
 * @returns {object} distribution descriptor
 */
export function createDistributionDescriptor(parts, changelog) {
  const manifest = createManifest(MOD_VERSION, parts, { changelog });
  return {
    format: MOD_IDENTITY.format,
    id: MOD_IDENTITY.id,
    title: MOD_IDENTITY.title,
    author: MOD_IDENTITY.author,
    version: manifest.version,
    tag: manifest.tag,
    minIronfield: manifest.minIronfield,
    requires: REQUIRED_CAPABILITIES,
    parts: manifest.parts,
    totalBytes: manifest.totalBytes,
    checksum: manifest.checksum,
    changelog: manifest.changelog,
  };
}

/**
 * Parse a release manifest from JSON.
 *
 * @param {string} json - manifest JSON string
 * @returns {{ok: boolean, manifest?: object, error?: string}}
 */
export function parseManifest(json) {
  try {
    const manifest = JSON.parse(json);
    const check = verifyManifest(manifest);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    return { ok: true, manifest };
  } catch (e) {
    return { ok: false, error: `Invalid manifest JSON: ${e.message}` };
  }
}

/**
 * Serialize a manifest to JSON.
 *
 * @param {object} manifest
 * @returns {string}
 */
export function serializeManifest(manifest) {
  return JSON.stringify(manifest, null, 2);
}

/**
 * Get the list of known versions and their release dates.
 * This is the local version history maintained by the controller.
 *
 * @param {Array<{version: string, date: string, changelog: string}>} history
 * @param {string} currentVersion
 * @returns {object} version history with current marker
 */
export function getVersionHistory(history, currentVersion) {
  const sorted = [...history].sort((a, b) => {
    const cmp = compareVersions(b.version, a.version);
    // If b is newer than a, put b first (positive → b before a)
    return cmp === 'equal' ? 0 : cmp === 'a_newer' ? 1 : -1;
  });

  return {
    current: currentVersion,
    history: sorted.map(v => ({
      version: v.version,
      date: v.date,
      changelog: v.changelog,
      isCurrent: v.version === currentVersion,
    })),
  };
}
