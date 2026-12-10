# 基金业协会QD新增追踪（月更）

抓取中国证券投资基金业协会（AMAC）公示系统中与 QDII 相关的产品备案信息，按月归集新增产品，静态页面展示。

## 页面口径
- 时间分档：近一月 / 近三月 / 近半年（按产品备案日或基金成立日）
- 分类：私募（券商资管集合计划 + 基金公司专户集合资管）/ 公募（QDII 基金），各有 QDII 与 QDII-FOF 两小类
- 同一管理人的多只产品合并为一张机构卡片，点击产品名跳转对应公示详情页

## 数据来源
1. 中基协公示系统：`证券公司集合资管产品`、`基金公司及子公司集合资管产品`（产品名含 QDII）
2. 公募 QDII：天天基金公开数据（基金类型 = QDII），已按基金主体合并 A/C/人民币等份额

## 更新方式
```
python crawler.py        # 抓取并生成 site/data.json
python make_data_js.py   # 转成 site/data.js
```
每月 1 日自动执行；首次全量扫描约 10 分钟，之后走 cache 增量。

## 部署
GitHub Pages（`.github/workflows/pages.yml`，发布 `site/` 目录）。push 到 main 即自动重建：
https://xinyuan8278-code.github.io/amac-qdii-tracker/

Netlify 已停用（账户额度耗尽，新部署返回 403），相关脚本已移除。
