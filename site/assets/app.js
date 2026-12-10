(function () {
  var DATA = window.QDII_DATA || { windows: { m1: [], m3: [], m6: [] }, counts: {}, generated_at: "" };
  var state = { win: 'm1', q: '', collapsed: {} };
  var WLABEL = { m1: '近一月', m3: '近三月', m6: '近半年' };
  var SRC_SHORT = {
    '证券公司集合资管': '券商资管',
    '基金公司及子公司集合资管': '基金公司专户',
    '公募基金 QDII': '公募'
  };

  var elTabs = document.getElementById('tabs');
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

  function matches(it, q) {
    return (it.name || '').toLowerCase().indexOf(q) >= 0 ||
      (it.mgr || '').toLowerCase().indexOf(q) >= 0 ||
      (it.code || '').toLowerCase().indexOf(q) >= 0;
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

  function render() {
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
        '</b> 条 · 范围：全部备案记录（不限时间窗）</div>';
    }
    h += blockHead((state.q.trim() ? '' : '一、') + '私募 · 集合资产管理计划', priv, '中基协公示');
    h += subBlock('新增 QDII 集合资产管理计划', priv.filter(function (i) { return !i.fof; }),
      '券商资管 / 基金公司专户',
      '本板块为<b>非公开募集</b>的资产管理计划：券商资管集合计划，以及基金公司专户 / 子公司集合资管。' +
      '基金公司同样会发这类产品（如「天弘基金招银1号」），属专户，不计入公募；公募 QDII 基金见板块二。');
    h += subBlock('新增 QDII-FOF 集合资产管理计划', priv.filter(function (i) { return i.fof; }),
      '名称含 FOF / 基金中基金');
    h += '</div>';

    h += blockHead((state.q.trim() ? '' : '二、') + '公募 · QDII 基金', pub, '按基金成立日');
    h += subBlock('新增 QDII 基金', pub.filter(function (i) { return !i.fof; }),
      '公开募集，已合并 A/C/人民币等份额',
      '此处为公开募集的 QDII 基金，按基金<b>成立日</b>归属；同一只基金的 A/C/T/人民币/美元等份额已合并为一条。');
    h += subBlock('新增 QDII-FOF 基金', pub.filter(function (i) { return i.fof; }),
      '名称含 FOF 的 QDII 公募基金');
    h += '</div>';

    elContent.innerHTML = h;
    layoutMasonry();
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

  function setWin(w) {
    state.win = w;
    [].forEach.call(elTabs.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-window') === w);
    });
    try { history.replaceState(null, '', '#' + w); } catch (err) { /* file:// 下不可用，忽略 */ }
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

  elContent.addEventListener('click', function (e) {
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
    if (['m1', 'm3', 'm6'].indexOf(h) >= 0) state.win = h;
    [].forEach.call(elTabs.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-window') === state.win);
    });
  })();

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(render, 160);
  });

  paintCounts();
  render();
})();
