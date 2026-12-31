# 第 4 项（TD-032）已核到的官方源码片段（防上下文丢失）

> 来源：`C:/Users/cjq/AppData/Local/Temp/anki-src-fd8bcb4/.../rslib/src/text.rs`、`template.rs` 与 AD18 `CardBrowserColumn.kt`、`HtmlUtils.kt`（原始抓取在 `work/research/verify-out1.txt`）。本地 `backText` 生成来源核对仍待做。

## 1. Anki `text.rs` 剥 HTML 正则与实体解码（已直接核对源码输出）
```rust
static HTML: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        "(?si)",
        r"(<!--.*?-->)|(<style.*?>.*?</style>)|(<script.*?>.*?</script>)",
        r"|(<.*?>)",   // 非贪婪匹配任意 < ... >，不要求标签名合法！
    )).unwrap()
});
pub fn strip_html(html: &str) -> Cow<'_, str> {
    strip_html_preserving_entities(html).map_cow(decode_entities)
}
pub fn strip_html_preserving_entities(html: &str) -> Cow<'_, str> {
    HTML.replace_all(html, "")
}
pub fn decode_entities(html: &str) -> Cow<'_, str> {
    // htmlescape::decode_html；\u{a0} 替换为空格 ' '
}
pub fn strip_html_for_tts(html: &str) -> Cow<'_, str> {
    // 先把 br/p/div/li/tr 等块级标签换空格，再 strip_html
}
```
- **解释 A-17 `a < b & c > d` 摘要变没**：`< b & c >` 被 `HTML` 正则里的 `<.*?>` 直接当成「标签」整段删掉了！不是浏览器 HTML 解析器独有行为，Anki 服务端/后端 `strip_html`（用于搜索摘要/字段纯文本）同样删。若我方先转义为 `a &lt; b &amp; c &gt; d`，`strip_html` 不会删 `&lt; b &amp; c &gt;`，随后 `decode_entities` 还原成 `a < b & c > d` 字面显示（摘要和卡片渲染都对）。
- `strip_html_preserving_media_filenames`：`HTML_MEDIA_TAGS.replace_all(html, r" ${1}${2}${3} ").map_cow(strip_html)`（去标签但把媒体 src 文件名保留为文本，供 `csum` 使用）。

## 2. 待第 4 项收尾时从 `verify-out1.txt` / 源码补充核对的点
- `template.rs` 字段插入是否默认 escape（Anki 官方模板 `{{Field}}` **不转义**直接插入 HTML，`{{text:Field}}` 才走 strip_html）——已抓 `template.rs escape lines` 在 `verify-out1.txt`。
- AD18 `CardBrowserColumn.kt` 摘要列实现（是否调 Rust `stripHtml` 或 Java `Html.fromHtml` / `HtmlUtils`）——文件全文已在 `verify-out1.txt`（`CardBrowserColumn.kt` 与 `HtmlUtils.kt` 段）。
- `HtmlUtils.kt` 已核实：`escape(html) = TextUtils.htmlEncode(html)`，`convertNewlinesToHtml` 把 `\n` → `<br/>`。

## 3. sql.js 与 `.apkg` 本地核对关键文件路径备查
- `web/src/learning/storage/sqlJsAdapter.ts`（fetch wasm 唯一入口）
- `web/src/learning/services/apkg/`（apkgSchedule / apkgAssembler / apkgMapping / apkgExport / apkgHash / apkgMedia）
- `web/src/components/learning/CardsPanel.tsx:140-201`（文本导出用 `DeepChatDownload.saveTextFile`；`.apkg` 用 `<a download>` blob）
- `shell-android/app/src/main/java/com/selfdeep/chat/MainActivity.java:84-180`（`saveTextFile` / `isAllowedTextDownload` / `saveTextDownload` MediaStore）
- `web/src/services/chat/backup.ts:19-23`（`exportHistory` → `deepseek_data-日期.zip`，MIME `application/zip`）
