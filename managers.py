# -*- coding: utf-8 -*-
"""投资经理信息补全
1) 公募 QDII：东方财富 FundMNBasicInformation 的 JJJL 字段（如「李湘杰,潘中宁,姜征昊」）
2) 私募集合资管（券商资管 / 基金公司专户）：中基协公示无此字段，
   仅少数在售产品在天天基金「高端理财」有披露 → 先按产品名检索取代码，再抓单品页「投资经理」
结果写入 cache/mgr.json（可增量缓存），由 crawler 合并进 site/data.json 的 mgr_person 字段。
"""
import json, os, re, sys, time, urllib.parse, urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, "cache")
os.makedirs(CACHE, exist_ok=True)
MGR_CACHE = os.path.join(CACHE, "mgr.json")
EM_CACHE = os.path.join(CACHE, "em_qdii.json")
UA = {"User-Agent": "Mozilla/5.0"}

SUGGEST = ("https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=%s")
GD_ONE = "https://fund.eastmoney.com/gaoduan/%s.html"
EM_BASIC = ("http://fundmobapi.eastmoney.com/FundMNewApi/FundMNBasicInformation"
            "?appType=ttjj&product=EFund&Version=1&deviceid=1&plat=Android&FCODE=%s")

SPLIT = re.compile(r"[、,，;；/\s]+")


def http(url, retries=3, timeout=20):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception:
            if i == retries - 1:
                return None
            time.sleep(0.8 * (i + 1))
    return None


def names_of(raw):
    if not raw:
        return []
    out = [x.strip() for x in SPLIT.split(raw) if x.strip()]
    out = [x for x in out if x not in ("暂无数据", "暂无", "—", "-")]
    # 去掉「等」结尾
    return [re.sub(r"等$", "", x) for x in out]


def base_priv(name):
    n = re.sub(r"[（(][^）)]*[)）]", "", name or "").strip()
    n = re.sub(r"(集合资产管理计划|集合资管计划|资产管理计划|集合计划)$", "", n).strip()
    return n


def load_mgr_cache():
    if os.path.exists(MGR_CACHE):
        try:
            return json.load(open(MGR_CACHE, encoding="utf-8"))
        except Exception:
            pass
    return {"public": {}, "private": {}}


EXTRA = os.path.join(BASE, "mgr_extra.csv")


def load_extra():
    """手工补录表（可选）：表头「产品名称,产品编码,投资经理」，任一键命中即覆盖自动抓取结果。
    私募经理大多未公开，需要时由人补充在这一张表里，crawler 每次跑都会带上。"""
    out = {"by_name": {}, "by_code": {}}
    if not os.path.exists(EXTRA):
        return out
    import csv
    with open(EXTRA, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            nm = (row.get("产品名称") or "").strip()
            cd = (row.get("产品编码") or "").strip()
            mg = (row.get("投资经理") or "").strip()
            if not mg:
                continue
            if nm:
                out["by_name"][nm] = mg
            if cd:
                out["by_code"][cd] = mg
    return out


def save_mgr_cache(c):
    json.dump(c, open(MGR_CACHE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


# ---------------- 公募 ----------------
def fetch_public(cache, codes, verbose=True):
    pub = cache.setdefault("public", {})
    todo = [c for c in codes if c not in pub]
    if verbose:
        print("  [公募] 待取 %d 只（已缓存 %d）" % (len(todo), len(pub)))
    for i, c in enumerate(todo):
        txt = http(EM_BASIC % c, retries=2, timeout=15)
        val = ""
        if txt:
            try:
                d = json.loads(txt).get("Datas") or {}
                val = d.get("JJJL") or ""
            except Exception:
                val = ""
        pub[c] = val
        if verbose and (i + 1) % 50 == 0:
            print("    公募 %d/%d" % (i + 1, len(todo)))
            save_mgr_cache(cache)
        time.sleep(0.1)
    save_mgr_cache(cache)
    return pub


# ---------------- 私募 ----------------
def gd_manager(code):
    h = http(GD_ONE % code, retries=2, timeout=25)
    if not h:
        return ""
    m = re.search(r"投资经理[:：]\s*</span>\s*<span>\s*<span[^>]*>([^<]+)</span>", h)
    if not m:
        m = re.search(r"投资经理[:：]\s*</td>\s*<td[^>]*>([^<]+)</td>", h)
    if not m:
        m = re.search(r"投资经理[:：]\s*([^<\n]{2,40})", h)
    return (m.group(1).strip() if m else "")


def search_gd(name):
    txt = http(SUGGEST % urllib.parse.quote(name), retries=2, timeout=15)
    if not txt:
        return ""
    try:
        ds = json.loads(txt).get("Datas") or []
    except Exception:
        return ""
    for x in ds:
        if x.get("NAME") == name and (x.get("CATEGORYDESC") or "") == "高端理财":
            return x.get("CODE") or ""
    return ""


def fetch_private(cache, names, verbose=True):
    pv = cache.setdefault("private", {})
    todo = [n for n in names if n not in pv]
    if verbose:
        print("  [私募] 待查 %d 只（已缓存 %d）" % (len(todo), len(pv)))
    hit = 0
    for i, n in enumerate(todo):
        rec = {"q": base_priv(n), "code": "", "mgr": ""}
        code = search_gd(rec["q"])
        if code:
            rec["code"] = code
            rec["mgr"] = gd_manager(code)
            if rec["mgr"]:
                hit += 1
        pv[n] = rec
        if verbose and (i + 1) % 50 == 0:
            print("    私募 %d/%d 命中 %d" % (i + 1, len(todo), hit))
            save_mgr_cache(cache)
        time.sleep(0.22)
    save_mgr_cache(cache)
    if verbose:
        print("  [私募] 本轮命中 %d / %d" % (hit, len(todo)))
    return pv


def enrich(items, force=None):
    """就地补充 mgr_person / mgr_text / mgr_src 字段"""
    cache = load_mgr_cache()
    pub_codes, priv_names = [], []
    for it in items:
        if it.get("public"):
            for c in (it.get("all_codes") or [it.get("code")]):
                if c:
                    pub_codes.append(c)
        else:
            priv_names.append(it.get("name") or "")

    pub_codes = sorted(set(pub_codes))
    fetch_public(cache, pub_codes)
    fetch_private(cache, sorted(set(priv_names)))

    n_pub = n_priv = n_extra = 0
    extra = load_extra()
    for it in items:
        persons, src = [], ""
        if it.get("public"):
            raw = ""
            for c in (it.get("all_codes") or [it.get("code")]):
                v = cache["public"].get(c) or ""
                if v:
                    raw = v
                    break
            persons = names_of(raw)
            src = "天天基金"
            if persons:
                n_pub += 1
        else:
            rec = cache["private"].get(it.get("name") or "") or {}
            persons = names_of(rec.get("mgr"))
            src = "天天基金·高端理财" if persons else ""
            if persons:
                n_priv += 1
        ov = extra["by_name"].get(it.get("name") or "") or extra["by_code"].get(it.get("code") or "")
        if ov:
            persons = names_of(ov)
            src = "人工补录"
            n_extra += 1
        it["mgr_person"] = persons
        it["mgr_src"] = src
    return {"public_with_mgr": n_pub, "private_with_mgr": n_priv, "extra": n_extra,
            "public_total": sum(1 for i in items if i.get("public")),
            "private_total": sum(1 for i in items if not i.get("public"))}


def sync_windows(d):
    """data.json 里 windows 是 items 的独立拷贝，补字段后需按 items 重建，否则排行视图拿不到经理。"""
    if not isinstance(d, dict) or "items" not in d:
        return
    d["windows"] = d.get("windows") or {}
    d["counts"] = d.get("counts") or {}
    for w, dmax in (("m1", 30), ("m3", 91), ("m6", 183)):
        d["windows"][w] = [it for it in d["items"]
                           if it.get("days") is not None and 0 <= it["days"] <= dmax]
        d["counts"][w] = len(d["windows"][w])


if __name__ == "__main__":
    p = os.path.join(BASE, "site", "data.json")
    d = json.load(open(p, encoding="utf-8"))
    st = enrich(d["items"])
    sync_windows(d)
    json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("覆盖：公募 %(public_with_mgr)d/%(public_total)d，私募 %(private_with_mgr)d/%(private_total)d" % st)
