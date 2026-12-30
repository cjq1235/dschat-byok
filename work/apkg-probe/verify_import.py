#!/usr/bin/env python3
"""
R3/R5 硬门禁：官方 Anki 后端消费端导入核验（执行计划 §12.2）。

仅测试工具，不进入前端运行时。用法：
  python3 verify_import.py --apkg <path.apkg> --expect <expect.json>

expect.json 结构（均可选填，给什么核什么）：
{
  "notesCount": 2,
  "cardsCount": 3,
  "leakTokens": ["card-secret-001", "session-secret-9"],
  "cards": [
    {"ord": 0, "type": 0, "queue": 0, "due": 1, "fields": ["正面", "背面"], "tags": ["deepchat:group:g1"]}
  ]
}

断言：
  - 导入前原始 sqlite 全列文本 + col 各 JSON 不含 leakTokens；
  - 官方后端无 BackendError 导入；
  - 笔记 / 卡片数与期望一致；
  - 逐卡核对 ord / type / queue / due / 字段 / 标签。
通过退出码 0，否则非 0 并打印失败原因。
"""

import argparse
import json
import os
import re
import sqlite3
import sys
import tempfile
import zipfile

from anki.collection import (
    Collection,
    ImportAnkiPackageRequest,
    ImportAnkiPackageOptions,
)

# legacy1 media 文件名契约：仅允许 media_<序号>.<安全扩展名>，不带原始文件名 / 路径 / 内部 ID。
MEDIA_NAME_RE = re.compile(r"^media_\d+\.(png|jpg|jpeg|webp|gif|svg)$")
IMG_SRC_RE = re.compile(r'<img\s+src="([^"]+)"')


def read_apkg_sqlite(apkg_path: str) -> sqlite3.Connection:
    """解包 apkg，把 collection.anki2 落到临时文件并打开 sqlite 连接。"""
    tmp = tempfile.mkdtemp(prefix="apkg-verify-")
    db_path = os.path.join(tmp, "collection.anki2")
    with zipfile.ZipFile(apkg_path) as zf:
        names = zf.namelist()
        target = next((n for n in names if n.startswith("collection.anki2")), None)
        if target is None:
            raise SystemExit(f"apkg 内未找到 collection.anki2：{names}")
        with zf.open(target) as src, open(db_path, "wb") as dst:
            dst.write(src.read())
    return sqlite3.connect(db_path)


def validate_media(apkg_path: str, expect: dict) -> tuple[int, str]:
    """
    校验 legacy1 media 契约（R5）：
    - `media` 条目缺省或为 `{}` 视为无媒体（R3 兼容）；
    - 非空时必须是 JSON dict，key 为 zip 数字条目名，value 严格匹配
      `^media_[0-9]+.(png|jpg|jpeg|webp|gif|svg)$`；
    - 每个 key 在 zip namelist 中存在且内容非空；
    - notes.flds 中 `<img src="...">` 引用的文件名必须在 manifest value 集合内。
    返回 (退出码, 说明)；0 表示通过。
    """
    with zipfile.ZipFile(apkg_path) as zf:
        names = set(zf.namelist())
        media_raw = None
        if "media" in names:
            media_raw = zf.read("media").decode("utf-8", errors="replace")
        if media_raw is None or media_raw.strip() == "{}":
            return 0, "无媒体（media={}）"
        try:
            manifest = json.loads(media_raw)
        except json.JSONDecodeError as exc:
            return 8, f"media 清单不是合法 JSON：{exc}"
        if not isinstance(manifest, dict):
            return 8, "media 清单必须是 dict"

        values = set()
        raw_by_name: dict[str, bytes] = {}
        for entry_name, fname in manifest.items():
            if not isinstance(fname, str) or not MEDIA_NAME_RE.match(fname):
                return 8, f"媒体文件名不合规：{fname!r}"
            if entry_name not in names:
                return 8, f"媒体条目 {entry_name!r} 不在 zip 中"
            payload = zf.read(entry_name)
            if len(payload) == 0:
                return 8, f"媒体条目 {entry_name!r} 为空"
            values.add(fname)
            raw_by_name[fname] = payload

        # 读取原始 notes.flds，核对 img src 引用都在媒体清单内。
        conn = read_apkg_sqlite(apkg_path)
        try:
            flds = [row[0] for row in conn.execute("SELECT flds FROM notes")]
        finally:
            conn.close()
        for fld in flds:
            for src in IMG_SRC_RE.findall(fld or ""):
                if src not in values:
                    return 8, f"flds 引用了未入包的媒体：{src}"

    if "mediaCount" in expect and len(manifest) != expect["mediaCount"]:
        return 8, f"media 数量期望 {expect['mediaCount']}，实际 {len(manifest)}"

    # 媒体字节级比对：expect.mediaFiles 为 { fileName: base64 或纯文本 }。
    import base64
    media_files = expect.get("mediaFiles", {})
    for fname, expected in media_files.items():
        if fname not in raw_by_name:
            return 8, f"期望媒体 {fname} 未在包内"
        raw = raw_by_name[fname]
        if fname.endswith(".svg"):
            match = raw.decode("utf-8", errors="replace") == expected
        else:
            match = raw == base64.b64decode(expected)
        if not match:
            return 8, f"媒体 {fname} 字节与期望不一致"
    return 0, f"media 清单合法，{len(manifest)} 个媒体"


def check_revlog(apkg_path: str, expect: dict) -> tuple[int, str]:
    """校验原始 sqlite revlog：行数、ease 1-4、usn=-1、cid 关联到真实卡。"""
    conn = read_apkg_sqlite(apkg_path)
    try:
        revlogs = conn.execute("SELECT cid, usn, ease, type, ivl, lastIvl, factor FROM revlog").fetchall()
        if "revlogCount" in expect and len(revlogs) != expect["revlogCount"]:
            return 8, f"revlog 行数期望 {expect['revlogCount']}，实际 {len(revlogs)}"
        card_ids = {row[0] for row in conn.execute("SELECT id FROM cards")}
        for cid, usn, ease, _type, _ivl, _last, _factor in revlogs:
            if usn != -1:
                return 8, f"revlog usn 非 -1：{usn}"
            if not (1 <= ease <= 4):
                return 8, f"revlog ease 不在 1-4：{ease}"
            if cid not in card_ids:
                return 8, f"revlog cid {cid} 未关联到任何卡片"
        return 0, f"revlog {len(revlogs)} 行，ease/usn/cid 已核验"
    finally:
        conn.close()


def read_zip_text_entries(apkg_path: str) -> dict[str, str]:
    """读取 apkg 内非 sqlite 的文本条目（R3 为 `media`），供脱敏扫描与 media 契约核对。"""
    entries: dict[str, str] = {}
    with zipfile.ZipFile(apkg_path) as zf:
        for name in zf.namelist():
            if name.startswith("collection.anki2"):
                continue
            try:
                entries[name] = zf.read(name).decode("utf-8", errors="replace")
            except UnicodeDecodeError:
                continue
    return entries


def scan_raw_leaks(apkg_path: str, leak_tokens: list[str]) -> list[str]:
    """扫描原始 sqlite 全列文本、col JSON 与 zip 文本条目，返回命中的泄漏 token 列表。"""
    if not leak_tokens:
        return []
    conn = read_apkg_sqlite(apkg_path)
    try:
        parts: list[str] = []
        for table in ("col", "notes", "cards", "revlog", "graves"):
            try:
                rows = conn.execute(f"SELECT * FROM {table}").fetchall()
            except sqlite3.OperationalError:
                continue
            for row in rows:
                for cell in row:
                    if isinstance(cell, str):
                        parts.append(cell)
        parts.extend(read_zip_text_entries(apkg_path).values())
        blob = "\n".join(parts)
        return [tok for tok in leak_tokens if tok and tok in blob]
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apkg", required=True)
    parser.add_argument("--expect", required=True)
    args = parser.parse_args()

    with open(args.expect, encoding="utf-8") as f:
        expect = json.load(f)

    # 1) 导入前脱敏扫描 + R5 media 契约核对（无媒体时允许 media={}）。
    leaks = scan_raw_leaks(args.apkg, expect.get("leakTokens", []))
    if leaks:
        print(f"FAIL: 原始包包含内部标识 {leaks}")
        return 2

    media_code, media_msg = validate_media(args.apkg, expect)
    if media_code != 0:
        print(f"FAIL: media 契约不合规：{media_msg}")
        return media_code
    print(f"media: {media_msg}")

    rev_code, rev_msg = check_revlog(args.apkg, expect)
    if rev_code != 0:
        print(f"FAIL: revlog 核验不合规：{rev_msg}")
        return rev_code
    print(f"revlog: {rev_msg}")

    # 2) 官方后端导入。
    tmp = tempfile.mkdtemp(prefix="anki-verify-")
    col = Collection(os.path.join(tmp, "verify.anki2"))
    try:
        req = ImportAnkiPackageRequest()
        req.package_path = os.path.abspath(args.apkg)
        req.options.with_scheduling = True
        req.options.with_deck_configs = True
        log = col.import_anki_package(req)

        notes_count = col.note_count()
        cards_count = col.card_count()

        # found_notes 非空断言（新库场景与 note_count 交叉核对，防止计数谎报）。
        found_notes = getattr(getattr(log, "log", None), "found_notes", None)
        if "notesCount" in expect and found_notes is not None:
            if found_notes != expect["notesCount"]:
                print(f"FAIL: 导入 found_notes={found_notes}，期望 {expect['notesCount']}")
                return 9
        if "notesCount" in expect and notes_count != expect["notesCount"]:
            print(f"FAIL: notes 期望 {expect['notesCount']}，实际 {notes_count}")
            return 3
        if "cardsCount" in expect and cards_count != expect["cardsCount"]:
            print(f"FAIL: cards 期望 {expect['cardsCount']}，实际 {cards_count}")
            return 4

        # 3) 逐卡核对。
        expected_cards = expect.get("cards", [])
        if expected_cards:
            actual = []
            for cid in col.find_cards(""):
                card = col.get_card(cid)
                note = col.get_note(card.nid)
                actual.append(
                    {
                        "ord": card.ord,
                        "type": card.type,
                        "queue": card.queue,
                        "due": card.due,
                        "fields": list(note.fields),
                        "tags": list(note.tags),
                    }
                )

            used: set[int] = set()
            for idx, want in enumerate(expected_cards):
                if "fields" not in want and "tags" not in want:
                    print(f"FAIL: 第 {idx + 1} 张卡期望至少提供 fields 或 tags 作为匹配键")
                    return 7
                match = None
                match_idx = None
                for ai, cand in enumerate(actual):
                    if ai in used:
                        continue
                    if "fields" in want and cand["fields"] != want["fields"]:
                        continue
                    if "tags" in want and set(cand["tags"]) != set(want["tags"]):
                        continue
                    match, match_idx = cand, ai
                    break
                if match is None:
                    print(f"FAIL: 第 {idx + 1} 张卡未匹配到字段/标签 {want}")
                    print(f"  实际卡片：{json.dumps(actual, ensure_ascii=False)}")
                    return 5
                used.add(match_idx)
                for field in ("ord", "type", "queue", "due"):
                    if field in want and match[field] != want[field]:
                        print(
                            f"FAIL: 第 {idx + 1} 张卡 {field} 期望 {want[field]}，实际 {match[field]}"
                        )
                        return 6

        # 3) 到期集合实证（M1）：官方 `is:due` 检索口径，核对逾期卡今日到期、未来卡不到期。
        due_check = expect.get("dueCheck")
        if due_check:
            due_fronts = set()
            for cid in col.find_cards("is:due"):
                due_note = col.get_note(col.get_card(cid).nid)
                due_fronts.add(due_note.fields[0])
            for want_front in due_check.get("isDueFronts", []):
                if want_front not in due_fronts:
                    print(f"FAIL: 到期集合未含逾期卡 {want_front!r}；实际 {sorted(due_fronts)}")
                    return 10
            for not_front in due_check.get("notDueFronts", []):
                if not_front in due_fronts:
                    print(f"FAIL: 未来卡 {not_front!r} 不应进入到期集合；实际 {sorted(due_fronts)}")
                    return 10
            print(f"dueCheck: is:due={sorted(due_fronts)} 已核对")

        print(
            f"PASS: notes={notes_count} cards={cards_count} "
            f"leakTokens={len(expect.get('leakTokens', []))} 已核验"
        )
        return 0
    finally:
        col.close()


if __name__ == "__main__":
    sys.exit(main())
