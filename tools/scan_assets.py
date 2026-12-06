# -*- coding: utf-8 -*-
"""全量递归扫描 7 个历史资源目录，生成结构化资产台账与冲突检测报告。"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
from collections import Counter, defaultdict

ROOTS = [
    r"C:\Users\XS\Documents\Trae-CN\temp_20261028_01",
    r"C:\Users\XS\Documents\Trae-CN\temp_20261028_02",
    r"C:\Users\XS\Documents\Trae-CN\temp_20261029_01",
    r"C:\Users\XS\Documents\Trae-CN\temp_20261029_02",
    r"C:\Users\XS\Documents\Trae-CN\temp_20261029_03",
    r"C:\Users\XS\Documents\Trae-CN\temp_20261030_01",
    r"C:\Users\XS\Documents\Trae-CN\temp_20261113_03",
]

OUT_JSON = r"E:\01_开发项目\fdsj\docs\资源资产台账.json"
OUT_MD = r"E:\01_开发项目\fdsj\docs\资源资产台账.md"

CODE_EXT = {".js", ".mjs", ".css", ".html", ".json", ".ts", ".tsx", ".vue"}
DOC_EXT = {".md", ".txt"}
ASSET_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2", ".ttf", ".mp3", ".wav"}
CACHE_PARTS = {".build", ".screenshots", ".trae-html-share-packages", "node_modules", "__pycache__"}
CACHE_EXT = {".log", ".db", ".db-journal", ".db-wal", ".binarypb", ".dat", ".pma", ".old", ".journal", ".bdic", ".baj", ".baf"}


def classify(rel: str, ext: str) -> str:
    parts = set(rel.replace("\\", "/").split("/"))
    if parts & CACHE_PARTS or ext in CACHE_EXT:
        return "缓存/临时"
    if ext in CODE_EXT:
        return "代码/配置"
    if ext in DOC_EXT:
        return "文档"
    if ext in ASSET_EXT:
        return "资源素材"
    return "其他"


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    records = []
    for root in ROOTS:
        folder = os.path.basename(root)
        if not os.path.isdir(root):
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = sorted(dirnames)
            for name in sorted(filenames):
                path = os.path.join(dirpath, name)
                try:
                    st = os.stat(path)
                except OSError:
                    continue
                rel = os.path.relpath(path, root)
                ext = os.path.splitext(name)[1].lower()
                records.append({
                    "folder": folder,
                    "path": rel.replace("\\", "/"),
                    "absolutePath": path,
                    "fileName": name,
                    "extension": ext or "(无)",
                    "category": classify(rel, ext),
                    "sizeBytes": st.st_size,
                    "modifiedAt": dt.datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds"),
                    "sha256": sha256(path),
                })

    # 冲突检测：同名文件、完全重复文件、跨目录同名代码文件
    by_name = defaultdict(list)
    by_hash = defaultdict(list)
    for r in records:
        by_name[r["fileName"]].append(r)
        by_hash[r["sha256"]].append(r)

    name_conflicts = []
    for name, items in by_name.items():
        folders = {i["folder"] for i in items}
        if len(folders) > 1 and len(items) > 1:
            name_conflicts.append({
                "fileName": name,
                "folders": sorted(folders),
                "paths": [f'{i["folder"]}/{i["path"]}' for i in items],
                "identical": len({i["sha256"] for i in items}) == 1,
            })

    duplicate_hashes = []
    for digest, items in by_hash.items():
        if len(items) > 1 and items[0]["sizeBytes"] > 0:
            duplicate_hashes.append({
                "sha256": digest,
                "count": len(items),
                "sizeBytes": items[0]["sizeBytes"],
                "paths": [f'{i["folder"]}/{i["path"]}' for i in items][:8],
            })

    result = {
        "generatedAt": dt.datetime.now().isoformat(timespec="seconds"),
        "roots": ROOTS,
        "totalFiles": len(records),
        "totalBytes": sum(r["sizeBytes"] for r in records),
        "records": records,
        "nameConflicts": name_conflicts,
        "duplicateContent": duplicate_hashes,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)

    lines = [
        "# 《方的世界》历史资源资产台账",
        "",
        f"- 扫描时间：{result['generatedAt']}",
        f"- 扫描目录：{len(ROOTS)} 个",
        f"- 文件总数：{len(records)}，总大小：{result['totalBytes'] / 1024 / 1024:.1f} MB",
        "",
        "完整逐文件元数据（路径 / 类型 / 大小 / 修改时间 / SHA256）见同目录 `资源资产台账.json`。",
        "",
        "## 分目录概览",
        "",
        "| 目录 | 文件数 | 大小 | 代码/配置 | 资源素材 | 文档 | 缓存/临时 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for folder in [os.path.basename(r) for r in ROOTS]:
        items = [r for r in records if r["folder"] == folder]
        c = Counter(r["category"] for r in items)
        total = sum(r["sizeBytes"] for r in items)
        lines.append(
            f"| {folder} | {len(items)} | {total / 1024:.1f} KB | {c['代码/配置']} | "
            f"{c['资源素材']} | {c['文档']} | {c['缓存/临时']} |"
        )

    lines += ["", "## 有效代码与文档清单（排除缓存）", ""]
    for folder in [os.path.basename(r) for r in ROOTS]:
        items = [r for r in records if r["folder"] == folder and r["category"] in ("代码/配置", "文档", "资源素材")]
        if not items:
            lines += [f"### {folder}", "", "_（无有效资源）_", ""]
            continue
        lines += [f"### {folder}", "", "| 路径 | 类型 | 大小 | 修改时间 |", "| --- | --- | ---: | --- |"]
        for r in items:
            lines.append(
                f"| `{r['path']}` | {r['category']} | {r['sizeBytes']:,} B | {r['modifiedAt']} |"
            )
        lines.append("")

    lines += [
        "## 命名冲突（跨目录同名文件）",
        "",
        f"共 {len(name_conflicts)} 组。完整清单见 JSON 的 `nameConflicts` 字段。",
        "",
    ]
    for c in name_conflicts[:40]:
        lines.append(f"- `{c['fileName']}`：{', '.join(c['folders'])}；内容一致：{c['identical']}")
    lines += [
        "",
        "## 完全重复内容（按 SHA256）",
        "",
        f"共 {len(duplicate_hashes)} 组（不含空文件）。完整清单见 JSON 的 `duplicateContent` 字段。",
        "",
    ]
    for d in duplicate_hashes[:20]:
        lines.append(f"- {d['count']} 份 × {d['sizeBytes']:,} B：{', '.join(d['paths'][:4])}")
    lines.append("")

    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    print(f"扫描完成：{len(records)} 文件，{len(name_conflicts)} 组命名冲突，{len(duplicate_hashes)} 组重复内容")
    print(OUT_JSON)
    print(OUT_MD)


if __name__ == "__main__":
    main()
