package com.selfdeep.chat;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebChromeClient;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import com.selfdeep.chat.BuildConfig;

/**
 * 安卓 WebView 薄壳（骨架）。
 *
 * <p>职责边界（ADR-002 / ADR-003）：
 * <ul>
 *   <li>只承载 WebView 容器、生命周期、返回键与最薄加载兜底；对话 / 存储 / 鉴权 / 网络出站
 *       全部留在前端 JS（与桌面同一份产物），原生层不注册原生桥、不写业务规则。</li>
 *   <li>出站请求由 WebView 内 fetch + SSE 直连 API，壳不做代理转发，不引入保活服务。</li>
 * </ul>
 *
 * <p>构建身份按 ADR-005 决策 3 定稿：DeepChat / `com.selfdeep.chat`。包名变更即新应用，
 * 旧占位包本地 IndexedDB/localStorage 不自动迁移（decisions.md ADR-005）。
 *
 * <p>出包现状：系统默认 Java 11 不继承；经 `tools/ensure-jdk17.sh` 取绿色 Temurin JDK17 目录隔离，
 * 本机已出 debug APK（TD-013 部分闭环）。模拟器 / 真机运行时表现待外部设备点验（TD-003/004/004a）。
 */
public class MainActivity extends Activity {
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        // file:// 本地产物读取素材所需；跨域 / 本地存储放行待真机复核（TD-003）。
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        // 未挂 WebChromeClient 时页面 alert/confirm 被静默丢弃；仅保留最薄兜底，不接业务回调。
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient());

        // 仅 debug 包开启 WebView 调试，保证可 chrome://inspect 抓取 console/堆栈；release 不开启。
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.loadUrl("file:///android_asset/web/index.html");
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
