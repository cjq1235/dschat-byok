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
import sqlite3
import sys
import tempfile
import zipfile

from anki.collection import (
    Collection,
    ImportAnkiPackageRequest,
    ImportAnkiPackageOptions,
)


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

    # 1) 导入前脱敏扫描 + R3 media 契约核对（media 条目内容应为 {}）。
    leaks = scan_raw_leaks(args.apkg, expect.get("leakTokens", []))
    if leaks:
        print(f"FAIL: 原始包包含内部标识 {leaks}")
        return 2

    zip_entries = read_zip_text_entries(args.apkg)
    media = zip_entries.get("media")
    if media is not None and media.strip() != "{}":
        print(f"FAIL: R3 media 契约应为 {{}}，实际：{media[:80]!r}")
        return 8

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

        print(
            f"PASS: notes={notes_count} cards={cards_count} "
            f"leakTokens={len(expect.get('leakTokens', []))} 已核验"
        )
        return 0
    finally:
        col.close()


if __name__ == "__main__":
    sys.exit(main())
