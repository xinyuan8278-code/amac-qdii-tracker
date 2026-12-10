# -*- coding: utf-8 -*-
"""基于已抓取的 site/data.json 重新计算口径（公募份额合并 + 时间窗口），不重新联网。"""
import json, os, sys
from datetime import datetime
from qdii_norm import collapse_public

BASE = os.path.dirname(os.path.abspath(__file__))
P = os.path.join(BASE, "site", "data.json")
d = json.load(open(P, encoding="utf-8"))
items = d["items"]

priv = [x for x in items if not x.get("public")]
pub = [x for x in items if x.get("public")]
pub_c = collapse_public(pub)
for _x in pub_c:
    _x["public"] = True

merged = priv + pub_c
for _x in priv:
    _x["public"] = False
today = datetime.now()
for it in merged:
    dt = None
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y%m%d"):
        try:
            dt = datetime.strptime(it.get("date") or "", fmt)
            break
        except Exception:
            continue
    it["dt"] = dt.strftime("%Y-%m-%d") if dt else ""
    it["days"] = (today - dt).days if dt else None
    n = it.get("name") or ""
    it["fof"] = ("FOF" in n.upper()) or ("基金中基金" in n)
    it["public"] = bool(it.get("public"))

windows = {"m1": 30, "m3": 91, "m6": 183}
d["items"] = merged
d["windows"] = {}
d["counts"] = {}
for w, dmax in windows.items():
    d["windows"][w] = [x for x in merged if x["days"] is not None and 0 <= x["days"] <= dmax]
    d["counts"][w] = len(d["windows"][w])
d["generated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M")
d["note"] = "公募 QDII 已按基金主体合并份额类别（A/C/T/人民币/美元等），取最早成立日"

json.dump(d, open(P, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
with open(os.path.join(BASE, "site", "data.js"), "w", encoding="utf-8") as f:
    f.write("window.QDII_DATA = ")
    json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

print("公募 原始 %d -> 合并后 %d" % (len(pub), len(pub_c)))
for w in ("m1", "m3", "m6"):
    wl = d["windows"][w]
    pv = [x for x in wl if not x["public"]]
    pb = [x for x in wl if x["public"]]
    print("%s: 合计 %d | 私募 %d (FOF %d) | 公募 %d (FOF %d)" % (
        w, len(wl), len(pv), len([x for x in pv if x["fof"]]), len(pb), len([x for x in pb if x["fof"]])))
