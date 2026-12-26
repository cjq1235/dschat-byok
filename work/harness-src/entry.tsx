/**
 * ErrorBoundary 真实 Chromium 压测夹具（非产品代码，仅 work/ 测试使用）。
 *
 * 场景：
 * 1. 根边界包裹一个首渲染即抛错的子组件，断言兜底显示「应用出现错误」且 root 非空；
 * 2. 消息边界包裹一个抛错子组件，断言兜底显示「消息渲染出错」，且兄弟内容仍在；
 * 3. 预埋假凭据，采集器脱敏后诊断文本不得包含这些值（假 Key/Authorization/Cookie/正文/查询串）。
 *
 * 产物编译到 work/.tmp/，不进入正式 web/dist。
 */
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from '../../web/src/components/base/ErrorBoundary.js'
import {
  recordRequest,
  recordError,
  formatDiagnostics,
} from '../../web/src/services/diagnostics/collector.js'

// 预埋假凭据（测试夹具，非真实 Key）：URL 查询串、Bearer、Cookie、正文片段都必须被脱敏。
recordRequest('https://api.example.com/messages?api_key=sk-test-fake-1234567890')
recordError(
  'other',
  'Authorization: Bearer gho_fake1234567890abcdef; Cookie: session=secret-body-9f2'
)

function Boom({ label }: { label: string }) {
  throw new Error(`${label}Method is not a function`)
}

function RootSection() {
  return (
    <ErrorBoundary level="root">
      <Boom label="RootBoom" />
    </ErrorBoundary>
  )
}

function MessageSection() {
  return (
    <>
      <div data-testid="sibling">兄弟内容仍在</div>
      <ErrorBoundary level="message">
        <Boom label="MsgBoom" />
      </ErrorBoundary>
    </>
  )
}

const root = createRoot(document.getElementById('root') as HTMLElement)
root.render(
  <>
    <div data-testid="root-section">
      <RootSection />
    </div>
    <div data-testid="message-section">
      <MessageSection />
    </div>
  </>
)

// 测试通道：直接读取脱敏后诊断文本（不依赖剪贴板）。
;(window as unknown as { __getDiagnostics: () => string }).__getDiagnostics = formatDiagnostics
