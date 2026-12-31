package com.selfdeep.chat;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebChromeClient;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.util.Base64;
import com.selfdeep.chat.BuildConfig;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 安卓 WebView 薄壳（骨架）。
 *
 * <p>职责边界（ADR-002 / ADR-003）：
 * <ul>
 *   <li>只承载 WebView 容器、生命周期、返回键与最薄加载兜底；对话 / 存储 / 鉴权 / 网络出站
 *       全部留在前端 JS（与桌面同一份产物），原生层只桥接系统文件选择、文本导出和 Web 权限。</li>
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
    private static final int REQUEST_FILE_CHOOSER = 1001;
    private static final int REQUEST_RECORD_AUDIO = 1002;
    /** 二进制导出上限：base64 文本 ≤70MB（约 52MB 解码）、解码后 ≤50MB，与 Web 侧同口径。 */
    private static final int MAX_BINARY_BASE64_LENGTH = 70_000_000;
    private static final int MAX_BINARY_BYTES = 50 * 1024 * 1024;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingPermissionRequest;
    private volatile boolean localPage = true;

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

        // 仅本地页面可调用文本导出；文件名与 MIME 白名单防止任意写入。
        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void saveTextFile(String fileName, String mimeType, String content) {
                if (!localPage || content == null || !isAllowedTextDownload(fileName, mimeType)) {
                    return;
                }
                boolean saved = saveTextDownload(fileName, mimeType, content);
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        saved ? "导出已保存" : "导出失败", Toast.LENGTH_SHORT).show());
            }

            /**
             * 二进制导出桥（TD-034）：`.apkg` / `.zip` 走 base64 入参，MediaStore 落盘并弹 Toast。
             * 返回值供 Web 侧感知失败；落盘结果以原生 Toast 为准，不在 Web 侧重复提示。
             */
            @JavascriptInterface
            public boolean saveBinaryFile(String fileName, String mimeType, String base64) {
                if (!localPage || base64 == null || base64.isEmpty()
                        || base64.length() > MAX_BINARY_BASE64_LENGTH
                        || !isAllowedBinaryDownload(fileName, mimeType)) {
                    return false;
                }
                final byte[] bytes;
                try {
                    bytes = Base64.decode(base64, Base64.DEFAULT);
                } catch (IllegalArgumentException error) {
                    return false;
                }
                if (bytes.length > MAX_BINARY_BYTES) {
                    return false;
                }
                boolean saved = saveDownload(fileName, mimeType, bytes);
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        saved ? "导出已保存" : "导出失败", Toast.LENGTH_SHORT).show());
                return saved;
            }
        }, "DeepChatDownload");

        // 只桥接系统文件选择、文本导出和 Web 权限；业务数据仍由前端处理。
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    // 旧 WebView 会把扩展名列表误写成无效 MIME；类型白名单仍由前端校验。
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                            params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                    startActivityForResult(intent, REQUEST_FILE_CHOOSER);
                    return true;
                } catch (ActivityNotFoundException | SecurityException error) {
                    filePathCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                handlePermissionRequest(request);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingPermissionRequest == request) {
                    pendingPermissionRequest = null;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                localPage = url != null && url.startsWith("file:///android_asset/web/");
                super.onPageStarted(view, url, favicon);
            }
        });

        // 仅 debug 包开启 WebView 调试，保证可 chrome://inspect 抓取 console/堆栈；release 不开启。
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.loadUrl("file:///android_asset/web/index.html");
    }

    private boolean isAllowedTextDownload(String fileName, String mimeType) {
        if (fileName == null || !fileName.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,127}")) {
            return false;
        }
        return "application/json;charset=utf-8".equals(mimeType)
                || "text/markdown;charset=utf-8".equals(mimeType)
                || "text/csv;charset=utf-8".equals(mimeType);
    }

    /** 二进制白名单：文件名同一正则，扩展名与 MIME 必须配对（防任意二进制写入）。 */
    private boolean isAllowedBinaryDownload(String fileName, String mimeType) {
        if (fileName == null || !fileName.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,127}")) {
            return false;
        }
        return (fileName.endsWith(".apkg") && "application/octet-stream".equals(mimeType))
                || (fileName.endsWith(".zip") && "application/zip".equals(mimeType));
    }

    private boolean saveTextDownload(String fileName, String mimeType, String content) {
        return saveDownload(fileName, mimeType, content.getBytes(StandardCharsets.UTF_8));
    }

    /** MediaStore Downloads 写盘公共实现（API 29+ IS_PENDING 原子发布；旧版落 app 私有目录）。 */
    private boolean saveDownload(String fileName, String mimeType, byte[] data) {
        ContentResolver resolver = getContentResolver();
        Uri pendingUri = null;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                pendingUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (pendingUri == null) {
                    return false;
                }
                try (OutputStream stream = resolver.openOutputStream(pendingUri, "w")) {
                    if (stream == null) {
                        throw new IOException("Unable to open download destination");
                    }
                    stream.write(data);
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                if (resolver.update(pendingUri, values, null, null) != 1) {
                    throw new IOException("Unable to publish download");
                }
            } else {
                File directory = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (directory == null || (!directory.exists() && !directory.mkdirs())) {
                    return false;
                }
                try (OutputStream stream = new FileOutputStream(new File(directory, fileName))) {
                    stream.write(data);
                }
            }
            return true;
        } catch (IOException | SecurityException error) {
            if (pendingUri != null) {
                resolver.delete(pendingUri, null, null);
            }
            return false;
        }
    }

    private void handlePermissionRequest(PermissionRequest request) {
        String[] resources = request.getResources();
        boolean audioOnly = resources.length == 1
                && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]);
        if (!"file".equals(request.getOrigin().getScheme()) || !audioOnly) {
            request.deny();
            return;
        }
        if (pendingPermissionRequest != null) {
            request.deny();
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            return;
        }
        pendingPermissionRequest = request;
        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_RECORD_AUDIO);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_FILE_CHOOSER || filePathCallback == null) {
            return;
        }
        Uri[] result = null;
        try {
            result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        } catch (RuntimeException ignored) {
            // 外部选择器返回异常时按取消处理，保证后续选择不被旧回调阻塞。
        }
        filePathCallback.onReceiveValue(result);
        filePathCallback = null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_RECORD_AUDIO || pendingPermissionRequest == null) {
            return;
        }
        PermissionRequest request = pendingPermissionRequest;
        pendingPermissionRequest = null;
        if (grantResults.length == 1 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            request.deny();
        }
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
        if (pendingPermissionRequest != null) {
            pendingPermissionRequest.deny();
            pendingPermissionRequest = null;
        }
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
