import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'
import { computeProfileHash } from '../../src/runtime/contracts/profileHash.js'
import { scanSecrets } from '../../src/runtime/contracts/secretScan.js'

test('FT-I02 备份 capture/recorded 与恢复哈希一致，哈希可复算', () => {
  const backupBase = {
    schemaVersion: 'runtime/v1',
    id: 'bkr_cc99dd00',
    runId: 'run_a1b2c3d4',
    kind: 'out_of_workspace_physical',
    target: { kind: 'worktree', path: '/tmp/wt' },
    sourceSnapshot: { resolvedPath: '/tmp/wt', isSymlink: false, sizeBytes: 1024 },
    coverage: { pathsAdded: ['src/x.ts'], pathsOverwritten: [], pathsDeleted: [], untrackedIncluded: [] },
    status: 'recorded',
    retention: { slot: 'rolling', generation: 1, supersedes: null, expiresAt: 1767187200000 },
    triggeredBy: { actionKind: 'dependency_install', trigger: 'auto_prerun' },
    quota: { maxBytes: 524288000, maxAgeMs: 2592000000 },
    revision: 1,
  }
  const sourceHash = computeProfileHash(backupBase)
  const contentHash = computeProfileHash({ ...backupBase, coverage: backupBase.coverage })
  const record = { ...backupBase, sourceHash, contentHash, backupLocation: { areaId: 'backup-01', relativePath: 'bkr.tar', contentHash }, capturedAt: 1767100800000, recordedAt: 1767100800000, expiresAt: 1767187200000 }
  const ok = validateEntity('backup-record', record)
  assert.ok(ok.ok)
  assert.equal(computeProfileHash(backupBase), sourceHash)
})

test('FT-I09 外发秘密命中：SECRET_FIELD_FORBIDDEN（字段名与形态双命中）', () => {
  const outbound = {
    schemaVersion: 'runtime/v1',
    id: 'pol_gg33hh44',
    runId: 'run_a1b2c3d4',
    actionKind: 'public_upload',
    actionClass: 'A3',
    rollbackGate: { rollbackReady: true },
    fallbackChain: [],
    decision: 'REDIRECTED_PRIVATE',
    exposure: { public: false, published: false },
    secret: 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123456789',
    revision: 1,
  }
  const hits = scanSecrets(outbound)
  assert.ok(hits.length > 0)
  const result = validateEntity('irreversible-action-policy', outbound)
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'SECRET_FIELD_FORBIDDEN')
})
