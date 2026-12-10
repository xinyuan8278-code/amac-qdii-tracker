# -*- coding: utf-8 -*-
"""把 data.json 转成 data.js（供 index.html 以 <script> 方式直接加载，免去 fetch/CORS）"""
import json, os

BASE = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(BASE, "site", "data.json")
dst = os.path.join(BASE, "site", "data.js")

with open(src, encoding="utf-8") as f:
    d = json.load(f)

with open(dst, "w", encoding="utf-8") as f:
    f.write("window.QDII_DATA = ")
    json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

print("data.js ok  items=%d  m1=%s m3=%s m6=%s" % (
    len(d.get("items", [])), d["counts"].get("m1"), d["counts"].get("m3"), d["counts"].get("m6")))
