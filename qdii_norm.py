# -*- coding: utf-8 -*-
"""公募 QDII 份额类别归一化：
东方财富 007(QDII) 列表把同一只基金的 A/C/T/E/人民币/美元 等份额当作独立代码，
若直接统计会把「存量基金新增份额」误判为「新基金」。
处理：剥离份额后缀与 (QDII) 等类别标记 → 以（管理人, 基金主名）为唯一键 → 只保留最早成立日。
"""
import re
from datetime import datetime

_PAREN_TAG = re.compile(r"[（(]\s*(?:QDII-FOF|QDII-LOF|QDII|LOF|FOF|ETF联接|人民币份额|美元份额|美元现汇|美元现钞|人民币|美元|港币|现汇|现钞)\s*[)）]")
_TAIL_WORD = re.compile(r"(?:人民币份额|美元份额|美元现汇|美元现钞|人民币|美元|港币|现汇|现钞|份额|类)\s*$")
_TAIL_LETTER = re.compile(r"(?<![A-Za-z])[A-Z]\s*$")


def base_name(name):
    n = (name or "").strip()
    for _ in range(6):
        before = n
        n = _PAREN_TAG.sub("", n)
        n = _TAIL_LETTER.sub("", n)
        n = _TAIL_WORD.sub("", n)
        n = n.strip()
        if n == before:
            break
    return n or (name or "").strip()


def _dt(s):
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y%m%d"):
        try:
            return datetime.strptime(s, fmt)
        except Exception:
            continue
    return None


def collapse_public(items):
    """输入公募记录列表，返回按基金主体合并后的记录（带 shares 份额数、fof_hint）。"""
    groups = {}
    for it in items:
        k = (it.get("mgr") or "", base_name(it.get("name")))
        g = groups.setdefault(k, {"mgr": it.get("mgr"), "base": k[1], "rows": []})
        g["rows"].append(it)

    # 同名近似合并：同一管理人下，若某主名是另一主名的前缀/包含关系（如「XX亚太精选」与
    # 「XX亚太精选股票」），视为同一只基金（历史更名），归入成立较早的一组。
    keys = list(groups.keys())
    for i in range(len(keys)):
        for j in range(len(keys)):
            if i == j or keys[i] not in groups or keys[j] not in groups:
                continue
            (m1, b1), (m2, b2) = keys[i], keys[j]
            if m1 != m2 or min(len(b1), len(b2)) < 6:
                continue
            if b1 != b2 and (b1.startswith(b2) or b2.startswith(b1)):
                d1 = min([r.get("date") or "9999" for r in groups[keys[i]]["rows"]])
                d2 = min([r.get("date") or "9999" for r in groups[keys[j]]["rows"]])
                older, newer = (keys[i], keys[j]) if d1 <= d2 else (keys[j], keys[i])
                groups[older]["rows"].extend(groups[newer]["rows"])
                del groups[newer]

    out = []
    for g in groups.values():
        rows = sorted(g["rows"], key=lambda r: (r.get("date") or "9999"))
        first = rows[0]
        codes = [r.get("code") for r in rows if r.get("code")]
        names = " ".join((r.get("name") or "") for r in rows).upper()
        out.append({
            "name": first.get("name"),
            "mgr": first.get("mgr"),
            "code": first.get("code") or "",
            "date": first.get("date") or "",
            "url": first.get("url"),
            "source": first.get("source"),
            "extra": dict(first.get("extra") or {}),
            "shares": len(rows),
            "all_codes": codes,
            "base": g["base"],
            "fof_hint": ("FOF" in names) or ("基金中基金" in names),
        })
    return out
