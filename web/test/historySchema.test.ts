import test from 'node:test'
import assert from 'node:assert/strict'
import { BackupError } from '../src/services/chat/history/errors.js'
import {
  checkManifest,
  readSessionFile,
  readSessionIndex,
} from '../src/services/chat/history/schema.js'

const time = '2026-12-24T00:00:00.000Z'

/** 捕获 BackupError 的 key；非 BackupError 抛回原值便于定位。 */
const catchBackupKey = (fn: () => void): string => {
  try {
    fn()
    return 'NO_THROW'
  } catch (error) {
    if (error instanceof BackupError) {
      return error.key
    }
    throw error
  }
}

test('checkManifest 校验归档版本：v3/v4/v5 可读，更新版本与过旧格式拒绝', () => {
  assert.doesNotThrow(() => checkManifest({ export_format_version: 3 }))
  assert.doesNotThrow(() => checkManifest({ export_format_version: 4 }))
  assert.doesNotThrow(() => checkManifest({ export_format_version: 5 }))
  assert.equal(catchBackupKey(() => checkManifest({ export_format_version: 6 })), 'backupNewerVersion')
  assert.equal(catchBackupKey(() => checkManifest({ export_format_version: 2 })), 'backupInvalidVersion')
})

test('readSessionIndex 接受合法条目，非法结构抛 BackupError', () => {
  const entries = readSessionIndex([
    {
      id: 'sess-1',
      title: '会话',
      message_count: 3,
      inserted_at: time,
      updated_at: time,
    },
  ])
  assert.equal(entries[0].id, 'sess-1')
  assert.equal(entries[0].pinned, false)

  assert.equal(catchBackupKey(() => readSessionIndex('not-an-array')), 'backupIncomplete')
  assert.equal(catchBackupKey(() => readSessionIndex([{ id: '../escape' }])), 'backupIncomplete')
})

test('readSessionFile 校验消息树，非法角色/状态丢弃并抛错', () => {
  const file = readSessionFile({
    id: 'sess-1',
    title: '会话',
    current_message_id: 2,
    inserted_at: time,
    updated_at: time,
    messages: [
      {
        id: 1,
        parent_id: null,
        role: 'USER',
        status: 'FINISHED',
        thinking_enabled: false,
        search_enabled: false,
        accumulated_token_usage: 0,
        inserted_at: time,
        fragments: [{ type: 'REQUEST', content: '问题' }],
      },
      {
        id: 2,
        parent_id: 1,
        role: 'ASSISTANT',
        status: 'FINISHED',
        thinking_enabled: true,
        search_enabled: false,
        accumulated_token_usage: 12,
        inserted_at: time,
        fragments: [{ type: 'RESPONSE', content: '回答' }],
      },
    ],
  })
  assert.equal(file.messages.length, 2)
  assert.equal(file.messages[1].role, 'ASSISTANT')

  assert.equal(
    catchBackupKey(() =>
      readSessionFile({
        id: 'sess-1',
        title: null,
        current_message_id: 1,
        inserted_at: time,
        updated_at: time,
        messages: [
          {
            id: 1,
            parent_id: null,
            role: 'SYSTEM',
            status: 'FINISHED',
            thinking_enabled: false,
            search_enabled: false,
            accumulated_token_usage: 0,
            inserted_at: time,
            fragments: [],
          },
        ],
      })
    ),
    'backupIncomplete'
  )
})
