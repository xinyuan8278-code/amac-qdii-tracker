# -*- coding: utf-8 -*-
"""
QDII 新增产品监测 —— 数据抓取脚本
数据源:
  1) 中国证券投资基金业协会 公示系统 (gs.amac.org.cn)
     - 证券公司集合资管产品公示      /api/pof/securities
     - 基金公司及子公司集合资管产品  /api/fund/account
  2) 天天基金(东方财富) 公募基金列表  /FundMNewApi/FundMNRank + FundMNBasicInformation
输出: site/data.json
"""
import json, os, sys, time, urllib.request, urllib.error
from datetime import datetime, timedelta

from qdii_norm import collapse_public

BASE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, "cache")
OUT = os.path.join(BASE, "site", "data.json")
os.makedirs(CACHE, exist_ok=True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)

UA = {"User-Agent": "Mozilla/5.0"}


def http(url, data=None, headers=None, retries=4):
    h = dict(UA)
    if headers:
        h.update(headers)
    body = None
    if data is not None:
        body = data.encode("utf-8") if isinstance(data, str) else data
        h["Content-Type"] = "application/json"
    for i in range(retries):
        try:
            req = urllib.request.Request(url, data=body, headers=h)
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception as e:
            if i == retries - 1:
                print("  ! fail", url, e)
                return None
            time.sleep(1.2 * (i + 1))
    return None


# ---------------- AMAC 集合资管 ----------------
AMAC_MODULES = [
    {
        "key": "sec",
        "api": "pof/securities",
        "page": "pof/securities",
        "label": "证券公司集合资管",
    },
    {
        "key": "fundco",
        "api": "fund/account",
        "page": "fund/account",
        "label": "基金公司及子公司集合资管",
    },
]


def crawl_amac(mod):
    api = "https://gs.amac.org.cn/amac-infodisc/api/%s?rand=%s&page=%d&size=20" % (mod["api"], time.time(), 0)
    ref = "https://gs.amac.org.cn/amac-infodisc/res/%s/index.html" % mod["page"]
    headers = {
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": ref,
    }
    rows, page, total = [], 0, None
    while True:
        url = "https://gs.amac.org.cn/amac-infodisc/api/%s?rand=%s&page=%d&size=20" % (
            mod["api"], time.time(), page)
        txt = http(url, data='{"productName":"QDII"}', headers=headers)
        if not txt:
            break
        try:
            d = json.loads(txt)
        except Exception:
            print("  ! bad json", mod["key"], page)
            break
        total = d.get("totalElements", 0)
        content = d.get("content") or []
        rows.extend(content)
        page += 1
        print("  %s page %d -> %d/%d" % (mod["key"], page, len(rows), total))
        if len(rows) >= total or not content:
            break
        time.sleep(0.6)
    return rows, total


def norm_amac(rows, mod):
    out = []
    for r in rows:
        if mod["key"] == "sec":
            name = r.get("cpmc") or ""
            mgr = r.get("gljg") or ""
            code = r.get("cpbm") or ""
            date = r.get("barq") or r.get("slrq") or ""
            extra = {
                "投资类型": r.get("tzlx") or "",
                "托管机构": r.get("tgjg") or "",
                "运作状态": r.get("yzzt") or "",
                "成立日期": r.get("slrq") or "",
            }
        else:
            name = r.get("name") or ""
            mgr = r.get("manager") or ""
            code = r.get("registerCode") or ""
            ts = r.get("registerDate")
            date = ""
            if ts:
                date = datetime.fromtimestamp(ts / 1000).strftime("%Y-%m-%d")
            extra = {"备案日期": date, "成立日期": ""}
        out.append({
            "name": name,
            "mgr": mgr,
            "code": code,
            "date": date,
            "url": "https://gs.amac.org.cn/amac-infodisc/res/%s/detail.html?id=%s" % (mod["page"], r.get("id")),
            "source": mod["label"],
            "extra": extra,
        })
    return out


# ---------------- 东财 公募 QDII ----------------
EM_BASE = ("http://fundmobapi.eastmoney.com/FundMNewApi/FundMNRank?appType=ttjj"
           "&product=EFund&Version=1&deviceid=1&plat=Android")
EM_CACHE = os.path.join(CACHE, "em_qdii.json")


def crawl_public(force=False):
    """扫描全量基金列表, 取 FUNDTYPE=007(QDII), 再逐只取成立日期"""
    cache = {}
    if os.path.exists(EM_CACHE) and not force:
        try:
            cache = json.load(open(EM_CACHE, encoding="utf-8"))
        except Exception:
            cache = {}
    codes = cache.get("codes", {})
    if not codes:
        print("  scan eastmoney fund list ...")
        page, total = 1, None
        while True:
            url = EM_BASE + "&pageIndex=%d&pageSize=30&Fields=FCODE,SHORTNAME,FUNDTYPE" % page
            txt = http(url, retries=3)
            if not txt:
                break
            try:
                d = json.loads(txt)
            except Exception:
                break
            total = d.get("TotalCount") or total
            for x in d.get("Datas") or []:
                if x.get("FUNDTYPE") == "007":
                    codes[x["FCODE"]] = x.get("SHORTNAME") or ""
            if total and page * 30 >= total:
                break
            page += 1
            if page > 1000:
                break
            time.sleep(0.12)
        print("  found %d QDII funds (total %s)" % (len(codes), total))
        cache["codes"] = codes
        cache["scanned_at"] = datetime.now().strftime("%Y-%m-%d")
        json.dump(cache, open(EM_CACHE, "w", encoding="utf-8"), ensure_ascii=False)

    info = cache.get("info", {})
    new_codes = [c for c in codes if c not in info]
    print("  fetch basic info for %d new funds" % len(new_codes))
    for i, c in enumerate(new_codes):
        url = ("http://fundmobapi.eastmoney.com/FundMNewApi/FundMNBasicInformation"
               "?appType=ttjj&product=EFund&Version=1&deviceid=1&plat=Android&FCODE=%s" % c)
        txt = http(url, retries=2)
        if txt:
            try:
                d = json.loads(txt).get("Datas") or {}
                info[c] = {
                    "name": d.get("SHORTNAME") or codes[c],
                    "mgr": d.get("JJGS") or d.get("JJGSID") or "",
                    "estab": d.get("ESTABDATE") or "",
                    "type": d.get("FTYPE") or d.get("FUNDTYPE") or "",
                }
            except Exception:
                pass
        if (i + 1) % 50 == 0:
            print("    info %d/%d" % (i + 1, len(new_codes)))
            cache["info"] = info
            json.dump(cache, open(EM_CACHE, "w", encoding="utf-8"), ensure_ascii=False)
        time.sleep(0.1)
    cache["info"] = info
    json.dump(cache, open(EM_CACHE, "w", encoding="utf-8"), ensure_ascii=False)

    out = []
    for c, v in info.items():
        if not v.get("estab"):
            continue
        out.append({
            "name": v["name"],
            "mgr": v["mgr"],
            "code": c,
            "date": v["estab"],
            "url": "http://fund.eastmoney.com/%s.html" % c,
            "source": "公募基金 QDII",
            "extra": {"基金类型": v.get("type") or "", "基金代码": c},
        })
    return out


def is_fof(name):
    n = name.upper()
    return ("FOF" in n) or ("基金中基金" in name)


def main():
    force = "--force" in sys.argv
    all_items = []

    for mod in AMAC_MODULES:
        print("[AMAC] %s" % mod["label"])
        rows, total = crawl_amac(mod)
        all_items.extend(norm_amac(rows, mod))
        print("  got %d" % len(rows))
        time.sleep(1.0)

    print("[EM] 公募 QDII")
    try:
        pub_raw = crawl_public(force=force)
    except Exception as e:
        print("  ! public failed", e)
        pub_raw = []
    # 份额类别合并：同一基金 A/C/T/人民币/美元 等只算一只，取最早成立日
    pub_items = collapse_public(pub_raw)
    for x in pub_items:
        x["public"] = True
    all_items.extend(pub_items)
    print("  公募份额合并 %d -> %d" % (len(pub_raw), len(pub_items)))

    today = datetime.now()
    for it in all_items:
        d = None
        for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y%m%d"):
            try:
                d = datetime.strptime(it["date"], fmt)
                break
            except Exception:
                continue
        it["dt"] = d.strftime("%Y-%m-%d") if d else ""
        it["days"] = (today - d).days if d else None
        it["fof"] = is_fof(it["name"]) or bool(it.get("fof_hint"))
        it["public"] = it["source"].startswith("公募")

    # 去重
    seen, items = set(), []
    for it in all_items:
        k = (it["name"], it["mgr"])
        if k in seen:
            continue
        seen.add(k)
        items.append(it)

    # 时间窗口
    windows = {"m1": 30, "m3": 91, "m6": 183}
    payload = {
        "generated_at": today.strftime("%Y-%m-%d %H:%M"),
        "counts": {},
        "windows": {},
        "items": items,
    }
    for w, dmax in windows.items():
        payload["windows"][w] = [it for it in items if it["days"] is not None and 0 <= it["days"] <= dmax]
        payload["counts"][w] = len(payload["windows"][w])

    json.dump(payload, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("OK -> %s  items=%d  m1=%d m3=%d m6=%d" % (
        OUT, len(items), payload["counts"]["m1"], payload["counts"]["m3"], payload["counts"]["m6"]))

    # 投资经理补全（增量缓存，只抓新出现的产品）
    try:
        import managers
        st = managers.enrich(items)
        json.dump(payload, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("经理覆盖：公募 %(public_with_mgr)d/%(public_total)d，私募 %(private_with_mgr)d/%(private_total)d" % st)
    except Exception as e:
        print("  ! 投资经理补全失败（不影响主数据）:", e)


if __name__ == "__main__":
    main()
