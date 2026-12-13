(function () {
  var DATA = window.QDII_DATA || { windows: { m1: [], m3: [], m6: [] }, counts: {}, generated_at: "", items: [] };
  var state = { win: 'm1', q: '', view: 'list', rankScope: 'win', rankDim: 'mgr', collapsed: {} };
  var WLABEL = { m1: '近一月', m3: '近三月', m6: '近半年' };
  var SRC_SHORT = {
    '证券公司集合资管': '券商资管',
    '基金公司及子公司集合资管': '基金公司专户',
    '公募基金 QDII': '公募'
  };

  var elTabs = document.getElementById('tabs');
  var elViews = document.getElementById('views');
  var elContent = document.getElementById('content');
  var elOverview = document.getElementById('overview');
  var elUpdated = document.getElementById('updated');
  var elQ = document.getElementById('q');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmt(d) { return d ? d : '—'; }

  function managersOf(it) { return (it && it.mgr_person) || []; }

  function matches(it, q) {
    if ((it.name || '').toLowerCase().indexOf(q) >= 0) return true;
    if ((it.mgr || '').toLowerCase().indexOf(q) >= 0) return true;
    if ((it.code || '').toLowerCase().indexOf(q) >= 0) return true;
    var ms = managersOf(it);
    for (var i = 0; i < ms.length; i++) {
      if (String(ms[i]).toLowerCase().indexOf(q) >= 0) return true;
    }
    return false;
  }

  function searchAll(q) {
    return (DATA.items || []).filter(function (it) { return matches(it, q); })
      .sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
  }

  function items() {
    var q = state.q.trim().toLowerCase();
    if (q) return searchAll(q);
    return (DATA.windows && DATA.windows[state.win]) || [];
  }

  function hl(text) {
    var q = state.q.trim();
    var t = esc(text);
    if (!q) return t;
    var safe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return t.replace(new RegExp('(' + safe + ')', 'gi'), '<mark>$1</mark>');
  }

  function groupBy(list) {
    var map = {};
    list.forEach(function (it) {
      var k = it.mgr || '未标注机构';
      (map[k] = map[k] || []).push(it);
    });
    return Object.keys(map).map(function (k) {
      var ps = map[k].sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
      return { mgr: k, products: ps };
    }).sort(function (a, b) {
      if (b.products.length !== a.products.length) return b.products.length - a.products.length;
      return a.mgr.localeCompare(b.mgr, 'zh');
    });
  }

  /* ---------- 产品卡片 ---------- */
  function jlChip(p) {
    var ms = managersOf(p);
    if (ms.length) {
      return '<span class="c jl" title="投资经理">经理 ' + hl(ms.join('、')) + '</span>';
    }
    return '<span class="c jl none" title="该产品未公开披露投资经理">经理未公示</span>';
  }

  function card(g) {
    var h = '<div class="card">';
    h += '<div class="card-head" role="button" tabindex="0" title="点击折叠 / 展开">';
    h += '<span class="nm" title="' + esc(g.mgr) + '">' + hl(g.mgr) + '</span>';
    h += '<span class="n">' + g.products.length + '</span><span class="caret">▾</span></div>';
    h += '<div class="card-body">';
    g.products.forEach(function (p) {
      h += '<a class="item" href="' + esc(p.url) + '" target="_blank" rel="noopener" title="打开公示详情">';
      h += '<div class="row1"><span class="name">' + hl(p.name) + '</span><span class="arrow">↗</span></div>';
      h += '<div class="row2"><span class="d">' + esc(fmt(p.date)) + '</span>';
      if (p.code) h += '<span class="c">编码 ' + esc(p.code) + '</span>';
      var note = p.extra && (p.extra['投资类型'] || p.extra['基金类型']);
      if (note) h += '<span class="c">' + esc(note) + '</span>';
      if (p.source) h += '<span class="c src">' + esc(SRC_SHORT[p.source] || p.source) + '</span>';
      h += jlChip(p);
      h += '</div></a>';
    });
    h += '</div></div>';
    return h;
  }

  function subBlock(title, list, hint, note) {
    var key = state.win + '|' + title;
    var closed = !!state.collapsed[key];
    var groups = groupBy(list);
    var h = '<div class="sub' + (closed ? ' collapsed' : '') + '" data-key="' + esc(key) + '">';
    h += '<div class="sub-head" role="button" tabindex="0" title="点击折叠 / 展开">';
    h += '<span class="caret2">▾</span><h3>' + esc(title) + '</h3>';
    h += '<span class="pill">' + list.length + ' 只</span>';
    h += '<span class="hint">' + esc(hint) + '</span></div>';
    if (note) h += '<div class="note">' + note + '</div>';
    if (!groups.length) {
      h += '<div class="empty">' + (state.q.trim() ? '没有匹配到相关产品' : '该周期内暂无新增记录') + '</div>';
    } else {
      h += '<div class="grid">';
      groups.forEach(function (g) { h += card(g); });
      h += '</div>';
    }
    h += '</div>';
    return h;
  }

  function blockHead(title, list, note) {
    var orgs = {};
    list.forEach(function (i) { orgs[i.mgr] = 1; });
    return '<div class="block"><div class="block-head"><h2>' + esc(title) + '</h2>' +
      '<span class="tag">合计 <em>' + list.length + '</em> 只 · 涉及 <em>' + Object.keys(orgs).length +
      '</em> 家机构' + (note ? ' · ' + esc(note) : '') + '</span></div>';
  }

  /* ---------- 投资经理排行 ---------- */
  function ranking(list) {
    var map = {};
    list.forEach(function (it) {
      managersOf(it).forEach(function (p) {
        var k = p + '|' + (it.mgr || '');
        var g = map[k];
        if (!g) { g = map[k] = { name: p, org: it.mgr || '', items: [] }; }
        g.items.push(it);
      });
    });
    var arr = Object.keys(map).map(function (k) { return map[k]; });
    arr.forEach(function (g) {
      g.items.sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
    });
    arr.sort(function (a, b) {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return a.name.localeCompare(b.name, 'zh');
    });
    var rank = 0, prev = null;
    arr.forEach(function (g, i) {
      if (g.items.length !== prev) { rank = i + 1; prev = g.items.length; }
      g.rank = rank;
    });
    return arr;
  }

  function tier(b) { return b >= 3 ? 't3' : (b === 2 ? 't2' : 't1'); }

  function rankRow(g) {
    var h = '<div class="rrow">';
    h += '<span class="rk ' + tier(g.items.length) + '">' + g.rank + '</span>';
    h += '<span class="rwho"><b class="rname" data-name="' + esc(g.name) + '" title="点击检索该经理">' +
      hl(g.name) + '</b><i>' + esc(g.org) + '</i></span>';
    h += '<span class="rnum"><em>' + g.items.length + '</em>只</span>';
    h += '<span class="rprod">';
    g.items.forEach(function (it) {
      h += '<a href="' + esc(it.url) + '" target="_blank" rel="noopener" title="' +
        esc(it.date + ' · ' + (SRC_SHORT[it.source] || it.source)) + '">' + esc(it.name) + '</a>';
    });
    h += '</span></div>';
    return h;
  }

  function renderRank() {
    if ((state.rankDim || 'mgr') === 'org') { renderRankOrg(); return; }
    var scope = state.rankScope || 'win';
    var list = items();
    if (scope === 'all' && !state.q.trim()) {
      list = (DATA.items || []).slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
    }
    var arr = ranking(list);
    var withMgr = list.filter(function (i) { return managersOf(i).length; });
    var allPub = (DATA.items || []).filter(function (i) { return i.public; });
    var pubCov = allPub.filter(function (i) { return managersOf(i).length; }).length;

    elOverview.innerHTML =
      '<div class="stat"><div class="k">' + (state.q.trim() ? '命中的投资经理' : (scope === 'all' ? '全库' : WLABEL[state.win]) + '上榜经理') + '</div><div class="v">' + arr.length + '<small>位</small></div></div>' +
      '<div class="stat"><div class="k">关联产品</div><div class="v">' + withMgr.length + '<small>只</small></div></div>' +
      '<div class="stat"><div class="k">' + (scope === 'all' ? '全库产品总数' : '本期新增总数') + '</div><div class="v">' + list.length + '<small>只</small></div></div>' +
      '<div class="stat"><div class="k">经理已披露占比</div><div class="v">' + (list.length ? Math.round(withMgr.length / list.length * 100) : 0) + '<small>%</small></div></div>' +
      '<div class="stat"><div class="k">公募经理覆盖</div><div class="v">' + pubCov + '<small>/ ' + allPub.length + ' 只</small></div></div>';

    var h = '';
    if (state.q.trim()) {
      h += '<div class="searchmeta">检索「<b>' + esc(state.q.trim()) + '</b>」命中 <b>' + list.length +
        '</b> 条记录 · 范围：全部备案记录（不限时间窗）</div>';
    }
    var title = state.q.trim() ? '检索结果 · 投资经理'
      : (scope === 'all' ? '全库 · QDII 产品最多的投资经理'
        : WLABEL[state.win] + ' · 新增产品最多的投资经理');
    h += '<div class="block"><div class="block-head"><h2>' + esc(title) +
      '</h2><span class="tag">按管理的产品只数排序 · 同数并列</span>' + togglesHTML('mgr', scope) + '</div>';
    h += '<div class="note">口径：一只产品有多位经理时每位各计 1 次；同一经理在不同机构分别统计。' +
      '公募 QDII 的经理信息来自天天基金，<b>基本全覆盖</b>；私募集合资管（券商资管 / 基金公司专户）的投资经理中基协公示不含该字段，' +
      '仅少数在售产品由天天基金高端理财披露，故多数私募产品显示「经理未公示」。' +
      '「全库累计」按全部已备案 QDII 产品统计，样本更厚，用于判断谁长期在这些产品上。' +
      '本排行为<b>公开信息汇编</b>，用于锁定拜访对象，联系方式需另行核实。</div>';
    if (!arr.length) {
      h += '<div class="empty">' + (state.q.trim() ? '没有匹配到投资经理' : '该周期内暂无可统计的经理信息') + '</div>';
    } else {
      h += '<div class="ranklist">';
      h += '<div class="rrow rhead"><span class="rk">#</span><span class="rwho">投资经理 / 机构</span>' +
        '<span class="rnum">新增</span><span class="rprod">对应产品（点击跳转公示详情）</span></div>';
      arr.forEach(function (g) { h += rankRow(g); });
      h += '</div>';
    }
    h += '</div>';
    elContent.innerHTML = h;
  }

  /* ---------- 管理人维度：按机构统计投资经理数 ---------- */
  function togglesHTML(dim, scope) {
    if (state.q.trim()) return '';
    return '<span class="toggles">' +
      '<span class="scope"><button class="sbtn' + (dim === 'mgr' ? ' active' : '') + '" data-dim="mgr">按投资经理</button>' +
      '<button class="sbtn' + (dim === 'org' ? ' active' : '') + '" data-dim="org">按管理人</button></span>' +
      '<span class="scope"><button class="sbtn' + (scope === 'win' ? ' active' : '') + '" data-scope="win">当期新增</button>' +
      '<button class="sbtn' + (scope === 'all' ? ' active' : '') + '" data-scope="all">全库累计</button></span>' +
      '</span>';
  }

  function orgRanking(list) {
    var map = {};
    list.forEach(function (it) {
      var org = it.mgr || '未标注机构';
      var g = map[org] || (map[org] = { org: org, managers: {}, items: [] });
      g.items.push(it);
      managersOf(it).forEach(function (p) { g.managers[p] = 1; });
    });
    var arr = Object.keys(map).map(function (k) { return map[k]; });
    arr.forEach(function (g) {
      g.mgrNames = Object.keys(g.managers).sort(function (a, b) { return a.localeCompare(b, 'zh'); });
    });
    arr.sort(function (a, b) {
      if (b.mgrNames.length !== a.mgrNames.length) return b.mgrNames.length - a.mgrNames.length;
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return a.org.localeCompare(b.org, 'zh');
    });
    var rank = 0, prev = null;
    arr.forEach(function (g, i) {
      if (g.mgrNames.length !== prev) { rank = i + 1; prev = g.mgrNames.length; }
      g.rank = rank;
    });
    return arr;
  }

  function orgRow(g) {
    var h = '<div class="rrow">';
    h += '<span class="rk ' + tier(g.mgrNames.length) + '">' + g.rank + '</span>';
    h += '<span class="rwho"><b class="rname" data-name="' + esc(g.org) + '" title="点击检索该机构">' +
      hl(g.org) + '</b><i>关联产品 ' + g.items.length + ' 只</i></span>';
    h += '<span class="rnum"><em>' + g.mgrNames.length + '</em>位</span>';
    h += '<span class="rprod">';
    if (g.mgrNames.length) {
      g.mgrNames.forEach(function (nm, idx) {
        if (idx) h += '、';
        h += '<a class="mgrchip" data-name="' + esc(nm) + '" title="点击检索该经理">' + hl(nm) + '</a>';
      });
    } else {
      h += '<span class="none">经理未公示</span>';
    }
    h += '</span></div>';
    return h;
  }

  function renderRankOrg() {
    var scope = state.rankScope || 'win';
    var list = items();
    if (scope === 'all' && !state.q.trim()) {
      list = (DATA.items || []).slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
    }
    var arr = orgRanking(list);
    var withMgr = list.filter(function (i) { return managersOf(i).length; });
    var allNames = {};
    list.forEach(function (i) { managersOf(i).forEach(function (p) { allNames[p] = 1; }); });
    var uniqMgr = Object.keys(allNames).length;
    var orgWithMgr = arr.filter(function (g) { return g.mgrNames.length; }).length;

    elOverview.innerHTML =
      '<div class="stat"><div class="k">' + (state.q.trim() ? '命中的管理人' : (scope === 'all' ? '全库' : WLABEL[state.win]) + '管理人') + '</div><div class="v">' + arr.length + '<small>家</small></div></div>' +
      '<div class="stat"><div class="k">投资经理（去重）</div><div class="v">' + uniqMgr + '<small>位</small></div></div>' +
      '<div class="stat"><div class="k">' + (scope === 'all' ? '全库产品总数' : '本期新增总数') + '</div><div class="v">' + list.length + '<small>只</small></div></div>' +
      '<div class="stat"><div class="k">有经理披露的管理人</div><div class="v">' + orgWithMgr + '<small>家</small></div></div>' +
      '<div class="stat"><div class="k">经理已披露产品</div><div class="v">' + withMgr.length + '<small>只</small></div></div>';

    var h = '';
    if (state.q.trim()) {
      h += '<div class="searchmeta">检索「<b>' + esc(state.q.trim()) + '</b>」命中 <b>' + list.length +
        '</b> 条记录 · 范围：全部备案记录（不限时间窗）</div>';
    }
    var title = state.q.trim() ? '检索结果 · 管理人'
      : (scope === 'all' ? '全库 · 管理人旗下投资经理数排行'
        : WLABEL[state.win] + ' · 管理人旗下投资经理数排行');
    h += '<div class="block"><div class="block-head"><h2>' + esc(title) +
      '</h2><span class="tag">按管理人旗下投资经理人数排序 · 同数并列</span>' + togglesHTML('org', scope) + '</div>';
    h += '<div class="note">口径：按<b>管理人（机构）</b>聚合其旗下已披露的投资经理，同一经理在同一机构内只计 1 次（跨机构则分别计）。' +
      '人数从多到少排列、同数并列，并列后再按关联产品只数排序。投资经理未公示的机构显示「经理未公示」、人数计 0，排在末尾。' +
      '用于判断哪些管理人拥有较多 QDII 投资经理，便于锁定拜访机构。</div>';
    if (!arr.length) {
      h += '<div class="empty">' + (state.q.trim() ? '没有匹配到的管理人' : '该周期内暂无可统计的管理人') + '</div>';
    } else {
      h += '<div class="ranklist">';
      h += '<div class="rrow rhead"><span class="rk">#</span><span class="rwho">管理人</span>' +
        '<span class="rnum">经理数</span><span class="rprod">投资经理名单（点击可检索）</span></div>';
      arr.forEach(function (g) { h += orgRow(g); });
      h += '</div>';
    }
    h += '</div>';
    elContent.innerHTML = h;
  }

  /* ---------- 产品视图 ---------- */
  function renderList() {
    var list = items();
    var priv = list.filter(function (i) { return !i.public; });
    var pub = list.filter(function (i) { return i.public; });

    var orgs = {};
    list.forEach(function (i) { orgs[i.mgr] = 1; });
    elOverview.innerHTML =
      '<div class="stat"><div class="k">' + (state.q.trim() ? '检索命中' : WLABEL[state.win] + '新增总数') + '</div><div class="v">' + list.length + '<small>只</small></div></div>' +
      '<div class="stat"><div class="k">私募 · 集合资管计划</div><div class="v">' + priv.length + '<small>只</small></div></div>' +
      '<div class="stat"><div class="k">公募 · QDII 基金</div><div class="v">' + pub.length + '<small>只</small></div></div>' +
      '<div class="stat"><div class="k">涉及机构</div><div class="v">' + Object.keys(orgs).length + '<small>家</small></div></div>' +
      '<div class="stat"><div class="k">其中 QDII-FOF</div><div class="v">' + list.filter(function (i) { return i.fof; }).length + '<small>只</small></div></div>';

    var h = '';
    if (state.q.trim()) {
      h += '<div class="searchmeta">检索「<b>' + esc(state.q.trim()) + '</b>」命中 <b>' + list.length +
        '</b> 条 · 范围：全部备案记录（不限时间窗）· 支持产品 / 机构 / 编码 / 投资经理</div>';
    }
    h += blockHead((state.q.trim() ? '' : '一、') + '私募 · 集合资产管理计划', priv, '中基协公示');
    h += subBlock('新增 QDII 集合资产管理计划', priv.filter(function (i) { return !i.fof; }),
      '券商资管 / 基金公司专户',
      '本板块为<b>非公开募集</b>的资产管理计划：券商资管集合计划，以及基金公司专户 / 子公司集合资管。' +
      '基金公司同样会发这类产品（如「天弘基金招银1号」），属专户，不计入公募；公募 QDII 基金见板块二。' +
      '这类产品的投资经理<b>中基协公示不含该字段</b>，仅少数在售产品有公开披露，故多数标注「经理未公示」。');
    h += subBlock('新增 QDII-FOF 集合资产管理计划', priv.filter(function (i) { return i.fof; }),
      '名称含 FOF / 基金中基金');
    h += '</div>';

    h += blockHead((state.q.trim() ? '' : '二、') + '公募 · QDII 基金', pub, '按基金成立日');
    h += subBlock('新增 QDII 基金', pub.filter(function (i) { return !i.fof; }),
      '公开募集，已合并 A/C/人民币等份额',
      '此处为公开募集的 QDII 基金，按基金<b>成立日</b>归属；同一只基金的 A/C/T/人民币/美元等份额已合并为一条。' +
      '投资经理取自天天基金公开资料。');
    h += subBlock('新增 QDII-FOF 基金', pub.filter(function (i) { return i.fof; }),
      '名称含 FOF 的 QDII 公募基金');
    h += '</div>';

    elContent.innerHTML = h;
    layoutMasonry();
  }

  function render() {
    if (state.view === 'mgr') { renderRank(); return; }
    renderList();
  }

  function colCount() {
    var w = window.innerWidth;
    if (w > 1120) return 3;
    if (w > 780) return 2;
    return 1;
  }

  function layoutMasonry() {
    [].forEach.call(document.querySelectorAll('.grid'), function (grid) {
      if (grid.parentNode.classList.contains('collapsed')) return;
      var cards = [].slice.call(grid.querySelectorAll(':scope > .card'));
      if (!cards.length) return;
      grid.innerHTML = '';
      var n = colCount();
      var cols = [];
      for (var i = 0; i < n; i++) {
        var c = document.createElement('div');
        c.className = 'gcol';
        grid.appendChild(c);
        cols.push(c);
      }
      var heights = new Array(n).fill(0);
      cards.forEach(function (cd) {
        var idx = 0;
        for (var k = 1; k < n; k++) { if (heights[k] < heights[idx]) idx = k; }
        cols[idx].appendChild(cd);
        heights[idx] += cd.offsetHeight + 14;
      });
    });
  }

  function paintCounts() {
    ['m1', 'm3', 'm6'].forEach(function (w) {
      var b = document.getElementById('cnt-' + w);
      if (b) b.textContent = (DATA.counts && DATA.counts[w] != null) ? DATA.counts[w] : 0;
    });
    elUpdated.textContent = DATA.generated_at ? ('数据更新 ' + DATA.generated_at) : '';
  }

  function paintTabs() {
    [].forEach.call(elTabs.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-window') === state.win);
    });
    if (elViews) {
      [].forEach.call(elViews.querySelectorAll('.vbtn'), function (b) {
        b.classList.toggle('active', b.getAttribute('data-view') === state.view);
      });
    }
  }

  function setWin(w) {
    state.win = w;
    paintTabs();
    try { history.replaceState(null, '', '#' + w); } catch (err) { /* file:// 下不可用，忽略 */ }
    render();
  }

  function setView(v) {
    state.view = v;
    paintTabs();
    render();
  }

  elTabs.addEventListener('click', function (e) {
    var btn = e.target.closest('.tab');
    if (!btn) return;
    setWin(btn.getAttribute('data-window'));
  });

  elTabs.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var btn = e.target.closest('.tab');
    if (!btn) return;
    e.preventDefault();
    setWin(btn.getAttribute('data-window'));
  });

  if (elViews) {
    elViews.addEventListener('click', function (e) {
      var btn = e.target.closest('.vbtn');
      if (!btn) return;
      setView(btn.getAttribute('data-view'));
    });
  }

  elContent.addEventListener('click', function (e) {
    var sb = e.target.closest('.sbtn');
    if (sb) {
      if (sb.hasAttribute('data-dim')) {
        state.rankDim = sb.getAttribute('data-dim');
      } else if (sb.hasAttribute('data-scope')) {
        state.rankScope = sb.getAttribute('data-scope');
      }
      render();
      return;
    }

    var mc = e.target.closest('.mgrchip');
    if (mc) {
      var mn = mc.getAttribute('data-name') || '';
      if (mn) {
        state.q = mn;
        elQ.value = mn;
        render();
      }
      return;
    }

    var rn = e.target.closest('.rname');
    if (rn) {
      var nm = rn.getAttribute('data-name') || '';
      if (nm) {
        state.q = nm;
        elQ.value = nm;
        render();
      }
      return;
    }

    var head = e.target.closest('.card-head');
    if (head) { head.parentNode.classList.toggle('closed'); return; }

    var shead = e.target.closest('.sub-head');
    if (shead) {
      var sub = shead.parentNode;
      var key = sub.getAttribute('data-key');
      sub.classList.toggle('collapsed');
      state.collapsed[key] = sub.classList.contains('collapsed');
      if (!state.collapsed[key]) layoutMasonry();
    }
  });

  elContent.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target;
    if (t.classList.contains('card-head') || t.classList.contains('sub-head')) {
      e.preventDefault();
      t.click();
    }
  });

  elQ.addEventListener('input', function (e) {
    state.q = e.target.value || '';
    render();
  });

  elQ.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      elQ.value = '';
      state.q = '';
      render();
    }
  });

  (function initWin() {
    var h = (location.hash || '').replace('#', '');
    if (h === 'mgr') state.view = 'mgr';
    else if (h === 'mgr-all') { state.view = 'mgr'; state.rankScope = 'all'; }
    else if (['m1', 'm3', 'm6'].indexOf(h) >= 0) state.win = h;
    paintTabs();
  })();

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(render, 160);
  });

  paintCounts();
  render();
})();
