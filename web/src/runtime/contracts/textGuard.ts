/**
 * 空文本契约判定（规格 §5.8 / EMPTY_TEXT）：null/undefined 交给 Schema 必填校验；
 * 这里只判定空串或全空白文本。具体业务 Error 信封映射由规则层（PR2）完成。
 */
export function isBlankText(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false
  }
  return value.trim().length === 0
}

/** 检查草稿正反文本是否存在空/全空白字段；返回首个命中的字段名，未命中返回 null。 */
export function blankTextField(draft: { front?: unknown; backText?: unknown }): string | null {
  if (isBlankText(draft.front)) {
    return 'front'
  }
  if (isBlankText(draft.backText)) {
    return 'backText'
  }
  return null
}
