import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportBoundaryError, formatDiagnostics, clearDiagnostics } from '../../services/diagnostics/collector.js'
import { copyText } from '../../utils/clipboard.js'
import { Button } from './Button.js'
import styles from './ErrorBoundary.module.css'

type BoundaryState = {
  hasError: boolean
  message: string
  copied: boolean
}

/**
 * React 错误边界：子树任一渲染抛出异常时兜底为可见提示，避免整棵树卸载成纯白屏。
 * 错误信息与脱敏诊断可一键复制；不持久化正文或凭据。
 *
 * 根边界包裹整个应用；消息区边界包裹单会话列表，单条消息渲染失败不拖垮全局。
 */
export class ErrorBoundary extends Component<
  { children: ReactNode; level?: 'root' | 'message' },
  BoundaryState
> {
  override state: BoundaryState = { hasError: false, message: '', copied: false }

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    }
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    reportBoundaryError(error, info.componentStack)
  }

  private onCopy = async (): Promise<void> => {
    const ok = await copyText(formatDiagnostics())
    if (ok) {
      this.setState({ copied: true })
    }
  }

  private onReload = (): void => {
    clearDiagnostics()
    if (typeof location !== 'undefined') {
      location.reload()
    }
  }

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }
    const title = this.props.level === 'message' ? '消息渲染出错' : '应用出现错误'
    return (
      <div className={styles.fallback} role="alert">
        <div className={styles.title}>{title}</div>
        <div className={styles.message}>{this.state.message || '<未知错误>'}</div>
        <div className={styles.actions}>
          <Button variant="outlined" size="m" onClick={() => void this.onCopy()}>
            {this.state.copied ? '已复制诊断' : '复制诊断信息'}
          </Button>
          <Button variant="primary" size="m" onClick={this.onReload}>
            刷新重试
          </Button>
        </div>
        <div className={styles.hint}>诊断文本不含 API Key、请求头或正文，可安全回传。</div>
      </div>
    )
  }
}
