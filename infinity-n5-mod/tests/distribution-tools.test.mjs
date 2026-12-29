import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MOD_VERSION,
  MOD_IDENTITY,
  REQUIRED_CAPABILITIES,
  createManifest,
  computeManifestChecksum,
  verifyManifest,
  checkForUpdate,
  compareManifests,
  verifyArchives,
  generateReleaseSummary,
  buildVersionComparison,
  checkRequirements,
  createDistributionDescriptor,
  parseManifest,
  serializeManifest,
  getVersionHistory,
} from '../src/rules/distribution-tools.js';

// --- Test fixtures ---

const TEST_PARTS = [
  { sha256: 'aaa111', bytes: 1024 },
  { sha256: 'bbb222', bytes: 2048 },
  { sha256: 'ccc333', bytes: 4096 },
];

function makeManifest(version = '1.0.0', parts = TEST_PARTS) {
  return createManifest(version, parts, {
    repo: 'test/infinity-n5',
    changelog: 'Test release',
  });
}

// ============================================================================
// G3. Distribution
// ============================================================================

test('distribution: MOD_VERSION is defined', () => {
  assert.equal(MOD_VERSION, '0.1.0');
});

test('distribution: MOD_IDENTITY matches game.json', () => {
  assert.equal(MOD_IDENTITY.id, 'infinity-n5');
  assert.equal(MOD_IDENTITY.title, 'Infinity N5');
  assert.equal(MOD_IDENTITY.format, 'ironfield.extension/1');
});

test('distribution: REQUIRED_CAPABILITIES covers all four', () => {
  assert.equal(REQUIRED_CAPABILITIES.length, 4);
  assert.ok(REQUIRED_CAPABILITIES.includes('isolated-view'));
  assert.ok(REQUIRED_CAPABILITIES.includes('local-collections'));
  assert.ok(REQUIRED_CAPABILITIES.includes('scoped-storage'));
  assert.ok(REQUIRED_CAPABILITIES.includes('room-network'));
});

test('distribution: createManifest produces valid manifest', () => {
  const manifest = makeManifest();
  assert.equal(manifest.version, '1.0.0');
  assert.equal(manifest.id, 'infinity-n5');
  assert.equal(manifest.tag, 'v1.0.0');
  assert.equal(manifest.repo, 'test/infinity-n5');
  assert.equal(manifest.parts.length, 3);
  assert.equal(manifest.totalBytes, 7168); // 1024+2048+4096
  assert.ok(manifest.checksum);
});

test('distribution: createManifest uses default tag', () => {
  const manifest = createManifest('2.0.0', TEST_PARTS);
  assert.equal(manifest.tag, 'v2.0.0');
  assert.equal(manifest.repo, null);
});

test('distribution: computeManifestChecksum is deterministic', () => {
  const a = computeManifestChecksum('1.0.0', TEST_PARTS);
  const b = computeManifestChecksum('1.0.0', TEST_PARTS);
  assert.equal(a, b);
});

test('distribution: computeManifestChecksum differs for different versions', () => {
  const a = computeManifestChecksum('1.0.0', TEST_PARTS);
  const b = computeManifestChecksum('1.0.1', TEST_PARTS);
  assert.notEqual(a, b);
});

test('distribution: verifyManifest accepts valid manifest', () => {
  const manifest = makeManifest();
  const result = verifyManifest(manifest);
  assert.equal(result.valid, true);
});

test('distribution: verifyManifest rejects missing checksum', () => {
  const manifest = makeManifest();
  delete manifest.checksum;
  const result = verifyManifest(manifest);
  assert.equal(result.valid, false);
});

test('distribution: verifyManifest rejects tampered checksum', () => {
  const manifest = makeManifest();
  manifest.checksum = 'deadbeef';
  const result = verifyManifest(manifest);
  assert.equal(result.valid, false);
  assert.match(result.error, /mismatch/);
});

test('distribution: verifyManifest rejects empty parts', () => {
  const manifest = createManifest('1.0.0', []);
  const result = verifyManifest(manifest);
  assert.equal(result.valid, false);
});

test('distribution: verifyManifest rejects missing version', () => {
  const manifest = { parts: TEST_PARTS, checksum: 'x' };
  const result = verifyManifest(manifest);
  assert.equal(result.valid, false);
  assert.match(result.error, /version/);
});

test('distribution: checkForUpdate detects newer version', () => {
  const result = checkForUpdate('1.0.0', '1.1.0');
  assert.equal(result.updateAvailable, true);
  assert.equal(result.direction, 'up');
});

test('distribution: checkForUpdate detects same version', () => {
  const result = checkForUpdate('1.0.0', '1.0.0');
  assert.equal(result.updateAvailable, false);
  assert.equal(result.direction, 'same');
});

test('distribution: checkForUpdate detects newer local', () => {
  const result = checkForUpdate('2.0.0', '1.0.0');
  assert.equal(result.updateAvailable, true);
  assert.equal(result.direction, 'down');
});

test('distribution: compareManifests returns update action', () => {
  const local = makeManifest('1.0.0');
  const remote = makeManifest('1.1.0');
  const result = compareManifests(local, remote);
  assert.equal(result.action, 'update');
  assert.equal(result.localVersion, '1.0.0');
  assert.equal(result.remoteVersion, '1.1.0');
});

test('distribution: compareManifests returns none action for same version', () => {
  const local = makeManifest('1.0.0');
  const remote = makeManifest('1.0.0');
  const result = compareManifests(local, remote);
  assert.equal(result.action, 'none');
});

test('distribution: compareManifests returns corrupt for bad remote', () => {
  const local = makeManifest('1.0.0');
  const remote = makeManifest('1.1.0');
  remote.checksum = 'tampered';
  const result = compareManifests(local, remote);
  assert.equal(result.action, 'corrupt');
});

test('distribution: compareManifests returns rollback for newer local', () => {
  const local = makeManifest('2.0.0');
  const remote = makeManifest('1.0.0');
  const result = compareManifests(local, remote);
  assert.equal(result.action, 'rollback');
});

test('distribution: verifyArchives checks all parts', () => {
  const manifest = makeManifest();
  const downloaded = [
    { name: 'part-0', sha256: 'aaa111', bytes: 1024 },
    { name: 'part-1', sha256: 'bbb222', bytes: 2048 },
    { name: 'part-2', sha256: 'ccc333', bytes: 4096 },
  ];
  const result = verifyArchives(downloaded, manifest);
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test('distribution: verifyArchives detects checksum mismatch', () => {
  const manifest = makeManifest();
  const downloaded = [
    { name: 'part-0', sha256: 'WRONG', bytes: 1024 },
    { name: 'part-1', sha256: 'bbb222', bytes: 2048 },
    { name: 'part-2', sha256: 'ccc333', bytes: 4096 },
  ];
  const result = verifyArchives(downloaded, manifest);
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /checksum mismatch/);
});

test('distribution: verifyArchives detects size mismatch', () => {
  const manifest = makeManifest();
  const downloaded = [
    { name: 'part-0', sha256: 'aaa111', bytes: 9999 },
    { name: 'part-1', sha256: 'bbb222', bytes: 2048 },
    { name: 'part-2', sha256: 'ccc333', bytes: 4096 },
  ];
  const result = verifyArchives(downloaded, manifest);
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /size mismatch/);
});

test('distribution: verifyArchives detects missing parts', () => {
  const manifest = makeManifest();
  const downloaded = [
    { name: 'part-0', sha256: 'aaa111', bytes: 1024 },
  ];
  const result = verifyArchives(downloaded, manifest);
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /Part count mismatch/);
});

test('distribution: generateReleaseSummary produces GitHub release body', () => {
  const manifest = makeManifest();
  const summary = generateReleaseSummary(manifest);
  assert.equal(summary.tag, 'v1.0.0');
  assert.equal(summary.version, '1.0.0');
  assert.match(summary.body, /Infinity N5 1.0.0/);
  assert.match(summary.body, /Test release/);
  assert.equal(summary.repo, 'test/infinity-n5');
  assert.equal(summary.parts.length, 3);
  assert.equal(summary.minIronfield, '1.0.0');
});

test('distribution: generateReleaseSummary works without changelog', () => {
  const manifest = createManifest('1.0.0', TEST_PARTS);
  const summary = generateReleaseSummary(manifest);
  assert.match(summary.body, /Release 1.0.0/);
});

test('distribution: buildVersionComparison reports changes', () => {
  const report = buildVersionComparison('1.0.0', '1.1.0');
  assert.equal(report.from, '1.0.0');
  assert.equal(report.to, '1.1.0');
  assert.equal(report.direction, 'a_older');
  assert.equal(report.majorChange, false);
  assert.equal(report.minorChange, true);
  assert.equal(report.patchChange, false);
  assert.equal(report.isBreaking, false);
});

test('distribution: buildVersionComparison detects major breaking change', () => {
  const report = buildVersionComparison('1.0.0', '2.0.0');
  assert.equal(report.majorChange, true);
  assert.equal(report.isBreaking, true);
});

test('distribution: checkRequirements passes with valid environment', () => {
  const result = checkRequirements({
    clientVersion: '1.0.0',
    availableCapabilities: REQUIRED_CAPABILITIES,
  });
  assert.equal(result.satisfied, true);
  assert.equal(result.errors.length, 0);
});

test('distribution: checkRequirements fails with old client', () => {
  const result = checkRequirements({
    clientVersion: '0.5.0',
    availableCapabilities: REQUIRED_CAPABILITIES,
  });
  assert.equal(result.satisfied, false);
  assert.match(result.errors[0], /older than required/);
});

test('distribution: checkRequirements fails with missing capabilities', () => {
  const result = checkRequirements({
    clientVersion: '1.0.0',
    availableCapabilities: ['isolated-view', 'local-collections'],
  });
  assert.equal(result.satisfied, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /scoped-storage/);
  assert.match(result.errors[1], /room-network/);
});

test('distribution: createDistributionDescriptor produces valid descriptor', () => {
  const descriptor = createDistributionDescriptor(TEST_PARTS, 'New features');
  assert.equal(descriptor.version, MOD_VERSION);
  assert.equal(descriptor.id, 'infinity-n5');
  assert.equal(descriptor.tag, `v${MOD_VERSION}`);
  assert.equal(descriptor.parts.length, 3);
  assert.ok(descriptor.checksum);
  assert.equal(descriptor.changelog, 'New features');
});

test('distribution: parseManifest accepts valid JSON', () => {
  const manifest = makeManifest();
  const json = serializeManifest(manifest);
  const result = parseManifest(json);
  assert.equal(result.ok, true);
  assert.equal(result.manifest.version, '1.0.0');
});

test('distribution: parseManifest rejects invalid JSON', () => {
  const result = parseManifest('not json');
  assert.equal(result.ok, false);
  assert.match(result.error, /Invalid manifest JSON/);
});

test('distribution: parseManifest rejects corrupt manifest', () => {
  const manifest = makeManifest();
  manifest.checksum = 'bad';
  const json = serializeManifest(manifest);
  const result = parseManifest(json);
  assert.equal(result.ok, false);
  assert.match(result.error, /checksum/);
});

test('distribution: serializeManifest produces valid JSON', () => {
  const manifest = makeManifest();
  const json = serializeManifest(manifest);
  assert.ok(typeof json === 'string');
  const parsed = JSON.parse(json);
  assert.equal(parsed.version, '1.0.0');
});

test('distribution: getVersionHistory sorts and marks current', () => {
  const history = [
    { version: '1.0.0', date: '2026-01-01', changelog: 'First release' },
    { version: '1.1.0', date: '2026-02-01', changelog: 'Added scenarios' },
    { version: '1.2.0', date: '2026-03-01', changelog: 'Bug fixes' },
  ];
  const result = getVersionHistory(history, '1.1.0');
  assert.equal(result.current, '1.1.0');
  assert.equal(result.history.length, 3);
  // Sorted newest first
  assert.equal(result.history[0].version, '1.2.0');
  assert.equal(result.history[0].isCurrent, false);
  assert.equal(result.history[1].version, '1.1.0');
  assert.equal(result.history[1].isCurrent, true);
  assert.equal(result.history[2].version, '1.0.0');
});
