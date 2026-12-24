import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ApiError,
  classifyApiError,
  classifyStatus,
  extractFileIds,
  getFileErrorCode,
  getUploadErrorInfo,
  isRetryableApiError,
} from '../src/services/api/errors.js'

test('classifyStatus 按 HTTP 状态码归类', () => {
  assert.equal(classifyStatus(401), 'unauthorized')
  assert.equal(classifyStatus(402), 'insufficientBalance')
  assert.equal(classifyStatus(413), 'tooLarge')
  assert.equal(classifyStatus(429), 'rateLimited')
  assert.equal(classifyStatus(503), 'serverBusy')
  assert.equal(classifyStatus(400), 'other')
})

test('classifyApiError 区分网络/协议/HTTP 状态', () => {
  assert.equal(classifyApiError(new Error('x')), 'other')
  assert.equal(classifyApiError(new ApiError('network', '断网')), 'network')
  assert.equal(classifyApiError(new ApiError('http', '未授权', 401)), 'unauthorized')
  assert.equal(classifyApiError(new ApiError('protocol', '非 SSE')), 'other')
})

test('isRetryableApiError 只对网络/限流/服务繁忙重试', () => {
  assert.equal(isRetryableApiError(new Error('未知')), true)
  assert.equal(isRetryableApiError(new ApiError('network', '断网')), true)
  assert.equal(isRetryableApiError(new ApiError('http', '限流', 429)), true)
  assert.equal(isRetryableApiError(new ApiError('http', '繁忙', 500)), true)
  assert.equal(isRetryableApiError(new ApiError('http', '未授权', 401)), false)
  assert.equal(isRetryableApiError(new ApiError('http', '余额', 402)), false)
})

test('getFileErrorCode 识别三类附件失效 400', () => {
  const missing = new ApiError('http', 'file_ids do not exist or are not created under your account', 400)
  assert.equal(getFileErrorCode(missing), 'fileIdMissing')
  const dataMissing = new ApiError('http', 'file data not found for file_id', 400)
  assert.equal(getFileErrorCode(dataMissing), 'fileDataMissing')
  const invalid = new ApiError('http', 'messages.0.source.file_id: invalid file_id', 400)
  assert.equal(getFileErrorCode(invalid), 'invalidFileId')
  assert.equal(getFileErrorCode(new ApiError('http', '其他 400', 400)), null)
  assert.equal(getFileErrorCode(new ApiError('http', 'file ids', 500)), null)
})

test('extractFileIds 提取并去重 file-api 前缀', () => {
  assert.deepEqual(
    extractFileIds('file-api-aaa 与 file-api-bbb 再 file-api-aaa'),
    ['file-api-aaa', 'file-api-bbb']
  )
})

test('getUploadErrorInfo 识别配额与解析失败', () => {
  const count = new ApiError('http', 'User file count limit exceeded: limit 50', 400)
  assert.deepEqual(getUploadErrorInfo(count), { code: 'fileCountLimit', limit: '50' })
  const storage = new ApiError('http', 'User storage quota exceeded: limit 10.5 GB', 400)
  assert.deepEqual(getUploadErrorInfo(storage), { code: 'storageLimit', limit: '10.5' })
  const parse = new ApiError('http', 'You have uploaded an unsupported file', 400)
  assert.equal(getUploadErrorInfo(parse)?.code, 'parseFailed')
  assert.equal(getUploadErrorInfo(new ApiError('http', '其他', 400)), null)
})
