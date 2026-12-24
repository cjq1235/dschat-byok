import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { ensureKatex } from './services/markdown/katex.js'
import { installCompatPolyfills } from './services/compat.js'
import { attachGlobalListeners } from './services/diagnostics/collector.js'
import { ErrorBoundary } from './components/base/ErrorBoundary.js'
import { DebugPanel } from './components/settings/DebugPanel.js'
import './app/theme.css'
import './app/global.css'

// 旧版 WebView 缺失的运行时方法先补齐，再启动应用。
installCompatPolyfills()
// 全局错误与请求采集（脱敏）；采集器不影响默认关闭时的业务行为。
attachGlobalListeners()

ensureKatex()
setupTheme()

createRoot(document.getElementById('root') as HTMLElement).render(
  <ErrorBoundary level="root">
    <App />
    <DebugPanel />
  </ErrorBoundary>
)
