import { useState } from 'react'
import { useSettings } from '../../services/settings.js'
import {
  formatDiagnostics,
  clearDiagnostics,
  getDiagnosticErrors,
  getDiagnosticRequests,
} from '../../services/diagnostics/collector.js'
import { copyText } from '../../utils/clipboard.js'
import { Modal } from '../base/Modal.js'
import { Button } from '../base/Button.js'
import styles from './DebugPanel.module.css'

/**
 * 调试诊断面板（默认关闭，设置里打开）。
 * 仅展示脱敏的错误记录、请求 origin+pathname 与环境基线；不显示 Key、请求头或正文。
 * 面板开关关闭后不渲染悬浮入口，业务行为不受影响。
 */
export const DebugPanel = () => {
  const enabled = useSettings((state) => state.debugPanel)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [tick, setTick] = useState(0)

  if (!enabled) {
    return null
  }

  const onCopy = async (): Promise<void> => {
    const ok = await copyText(formatDiagnostics())
    if (ok) {
      setCopied(true)
    }
  }

  // tick 触发重渲染以刷新最近记录
  void tick

  return (
    <>
      <button type="button" className={styles.fab} onClick={() => setOpen(true)} aria-label="诊断">
        诊断
      </button>
      {open ? (
        <Modal
          title="调试诊断（脱敏）"
          closable
          className={styles.dialog}
          mainClassName={styles.main}
          onClose={() => setOpen(false)}
          footer={
            <div className={styles.actions}>
              <Button variant="outlined" size="m" onClick={() => void onCopy()}>
                {copied ? '已复制' : '复制诊断'}
              </Button>
              <Button variant="outlined" size="m" onClick={() => setTick((n) => n + 1)}>
                刷新
              </Button>
              <Button
                variant="dangerOutlined"
                size="m"
                onClick={() => {
                  clearDiagnostics()
                  setTick((n) => n + 1)
                }}
              >
                清空记录
              </Button>
            </div>
          }
        >
          <div className={styles.summary}>
            错误 {getDiagnosticErrors().length} 条 · 最近请求 {getDiagnosticRequests().length} 条
          </div>
          <pre className={styles.pre}>{formatDiagnostics()}</pre>
        </Modal>
      ) : null}
    </>
  )
}
