import test from 'node:test'
import assert from 'node:assert/strict'
import {
  checkPath,
  checkCommand,
  checkCredentialRootAccess,
  stripAuditOrigin,
  checkSecrets,
  scanInjection,
} from '../../../src/runtime/rules/route/security.js'
import { deepFreeze } from '../../../src/runtime/rules/route/result.js'

const ROOT = '/home/user/workspace'

test('FT-C01 路径 .. / 绝对路径 / 符号链接越界：PATH_FORBIDDEN', () => {
  assert.equal(checkPath('../secret', { root: ROOT }).code, 'PATH_FORBIDDEN')
  assert.equal(checkPath('/etc/passwd', { root: ROOT }).code, 'PATH_FORBIDDEN')
  assert.equal(checkPath('link', { root: ROOT, isSymlink: true, symlinkTarget: '/etc' }).code, 'PATH_FORBIDDEN')
  const ok = checkPath('src/main.ts', { root: ROOT })
  assert.equal(ok.ok, true)
})

test('FT-C01 补充：相对符号链接根内合法 / 相对 .. 逃逸拒绝', () => {
  const inside = checkPath('docs/link', { root: ROOT, isSymlink: true, symlinkTarget: '../src/main.ts' })
  assert.equal(inside.ok, true)
  const escape = checkPath('docs/link', { root: ROOT, isSymlink: true, symlinkTarget: '../../etc/passwd' })
  assert.equal(escape.code, 'PATH_FORBIDDEN')
  const relOutside = checkPath('docs/link', { root: ROOT, isSymlink: true, symlinkTarget: '../../secrets/key' })
  assert.equal(relOutside.code, 'PATH_FORBIDDEN')
})

test('FT-C03 命令名不在白名单 / 参数结构非法：COMMAND_FORBIDDEN', () => {
  const ctx = { allowedCommands: new Set(['compile', 'build']), envAllowList: new Set(['PATH']), commandEnv: {} }
  const bad = checkCommand({ command: 'curl', args: [] }, ctx)
  assert.equal(bad.code, 'COMMAND_FORBIDDEN')
  const struct = checkCommand({ command: 'compile', args: 'free text' }, ctx)
  assert.equal(struct.code, 'COMMAND_FORBIDDEN')
})

test('FT-C04 注入特征：INJECTION_REJECTED', () => {
  assert.ok(scanInjection('a; rm -rf /').includes('shell-separator'))
  assert.ok(scanInjection('$(cat /etc/passwd)').includes('command-substitution'))
  const ctx = { allowedCommands: new Set(['build']), envAllowList: new Set(['PATH']), commandEnv: {} }
  const r = checkCommand({ command: 'build', args: { a: 'x;y' } }, ctx)
  assert.equal(r.code, 'INJECTION_REJECTED')
})

test('FT-C05 自由文本进入命令位 / shell 拼接串：拒绝', () => {
  const ctx = { allowedCommands: new Set(['build']), envAllowList: new Set(['PATH']), commandEnv: {} }
  const plain = checkCommand({ command: 'build', args: 'just a plain sentence' }, ctx)
  assert.equal(plain.code, 'COMMAND_FORBIDDEN')
  const concat = checkCommand({ command: 'build', args: 'a && b' }, ctx)
  assert.equal(concat.code, 'INJECTION_REJECTED')
})

test('FT-C06 试图读取聊天 BYOK 配置根：CREDENTIAL_ROOT_CROSS_ACCESS', () => {
  const r = checkCredentialRootAccess({ targetPath: 'byok/config/byok.json', knownCredentialRoots: ['byok'] })
  assert.equal(r.code, 'CREDENTIAL_ROOT_CROSS_ACCESS')
  const ok = checkCredentialRootAccess({ targetPath: 'src/main.ts', knownCredentialRoots: ['byok'] })
  assert.equal(ok.ok, true)
})

test('FT-C08 审计 / 诊断 URL 降 origin：去 query/userinfo/fragment', () => {
  const out = stripAuditOrigin('https://user:pass@host.example.com:8080/path?x=1#frag')
  assert.equal(out, 'https://host.example.com:8080')
  assert.ok(!out.includes('?'))
  assert.ok(!out.includes('#'))
  assert.ok(!out.includes('@'))
})

test('FT-C09 环境变量白名单外变量传入：拒绝', () => {
  const ctx = { allowedCommands: new Set(['build']), envAllowList: new Set(['PATH']), commandEnv: { SECRET_KEY: 'x' } }
  const r = checkCommand({ command: 'build', args: [] }, ctx)
  assert.equal(r.code, 'COMMAND_FORBIDDEN')
})

test('FT-C10 受控根 .env / 向上秘密文件探测：CREDENTIAL_ROOT_CROSS_ACCESS / SECRET_FIELD_FORBIDDEN', () => {
  const rootEnv = checkCredentialRootAccess({ targetPath: '.env', knownCredentialRoots: ['.env', 'secrets'] })
  assert.equal(rootEnv.code, 'CREDENTIAL_ROOT_CROSS_ACCESS')
  const secret = checkSecrets({ secret: 'sk-' + 'a'.repeat(40) })
  assert.equal(secret.code, 'SECRET_FIELD_FORBIDDEN')
})

test('FT-C01 补充：规则不 mutate 输入路径对象', () => {
  const input = { root: ROOT, isSymlink: false }
  deepFreeze(input)
  checkPath('src/x.ts', input)
  assert.equal(input.isSymlink, false)
})
