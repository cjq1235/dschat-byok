import { ApiError, classifyApiError } from '../api/errors.js'
import { verifyEnteredApiKey } from '../providers/index.js'
import { setApiKey } from '../settings.js'

/**
 * Key 校验与保存的领域编排：先按当前活动通道校验，通过后才写入本机存储。
 * 展示层（设置表单）经此模块调用，不直接 import 协议层 client/errors。
 * 通道切换、凭据读写由设置层与 Provider 门面处理，不自动跨通道重试或换 Key。
 */
export const verifyAndSaveApiKey = async (apiKey: string): Promise<void> => {
  await verifyEnteredApiKey(apiKey)
  setApiKey(apiKey)
}

/** 协议错误分类透传，供表单选择对应提示文案。 */
export const classifyApiKeyError = classifyApiError

/** 供表单做 instanceof 判断与本地文案取值；错误类型定义归属协议错误模块。 */
export { ApiError }
