# -*- coding: utf-8 -*-
"""把 site/ 目录打包直传 Netlify（不依赖 Netlify 的 GitHub App 授权）。
用法: python deploy_netlify.py
凭证: 同目录 .netlify.env 中的 NETLIFY_AUTH_TOKEN / NETLIFY_SITE_ID
"""
import io, json, os, sys, time, zipfile, urllib.request, urllib.error

BASE = os.path.dirname(os.path.abspath(__file__))
SITE_DIR = os.path.join(BASE, "site")
ENV = os.path.join(BASE, ".netlify.env")


def load_env():
    tok = os.environ.get("NETLIFY_AUTH_TOKEN")
    sid = os.environ.get("NETLIFY_SITE_ID")
    if (not tok or not sid) and os.path.exists(ENV):
        for line in open(ENV, encoding="utf-8"):
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k == "NETLIFY_AUTH_TOKEN":
                tok = tok or v
            elif k == "NETLIFY_SITE_ID":
                sid = sid or v
    return tok, sid


def build_zip(root):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for dirpath, _, files in os.walk(root):
            for fn in files:
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, root).replace("\\", "/")
                z.write(full, rel)
    return buf.getvalue()


def req(url, tok, data=None, ctype=None, method=None):
    h = {"Authorization": "Bearer " + tok, "User-Agent": "wb-deploy"}
    if ctype:
        h["Content-Type"] = ctype
    r = urllib.request.Request(url, data=data, headers=h, method=method or ("POST" if data else "GET"))
    with urllib.request.urlopen(r, timeout=180) as resp:
        return json.loads(resp.read().decode("utf-8", "ignore"))


def main():
    tok, sid = load_env()
    if not tok or not sid:
        print("缺少 NETLIFY_AUTH_TOKEN / NETLIFY_SITE_ID")
        sys.exit(1)
    payload = build_zip(SITE_DIR)
    print("zip %.1f MB" % (len(payload) / 1048576.0))
    dep = req("https://api.netlify.com/api/v1/sites/%s/deploys" % sid, tok,
              data=payload, ctype="application/zip")
    did = dep.get("id")
    print("deploy", did, dep.get("state"))
    for _ in range(40):
        time.sleep(3)
        d = req("https://api.netlify.com/api/v1/deploys/%s" % did, tok)
        st = d.get("state")
        print("  state:", st)
        if st in ("ready", "current"):
            print("URL:", d.get("ssl_url") or d.get("url") or ("https://%s" % d.get("subdomain")))
            return
        if st in ("error", "rejected", "failed"):
            print("部署失败:", json.dumps(d, ensure_ascii=False)[:600])
            sys.exit(2)
    print("超时：部署未在 2 分钟内完成，请到 Netlify 面板查看")


if __name__ == "__main__":
    main()
