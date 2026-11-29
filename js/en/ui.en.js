/* ============================================================
   ui.js · 渲染层（各视图的纯渲染函数，不绑定事件）
   事件统一在 main.js 里委托绑定。
   ============================================================ */
window.RT = window.RT || {};
(function (RT) {
  'use strict';
  var $ = RT.util.$, esc = RT.util.esc, fmtWhen = RT.util.fmtWhen, pct = RT.util.pct;

  /* ---------------- 会话列表 ---------------- */
  function renderSessions() {
    var list = RT.store.listSessions();
    var box = $('#sessList');
    $('#sessCount').textContent = list.length ? ('Total ' + list.length + '') : '';
    renderHeroKpis();

    if (!list.length) {
      box.innerHTML = '<div class="empty"><b>No sessions yet</b>Press “+ New session” in the top right, import a file or paste text, and you can start reciting in seconds.</div>';
      return;
    }
    box.innerHTML = list.map(function (s) {
      var reps = s.reps || [];
      var last = reps[reps.length - 1];
      var blanks = reps.reduce(function (a, r) { return a + r.blankCount; }, 0);
      var rate = reps.length ? Math.round(reps.reduce(function (a, r) { return a + r.blankCount * r.rate; }, 0) / Math.max(1, blanks)) : 0;
      var wrongN = Object.keys(s.wrong || {}).length;
      var preview = (s.text || '').replace(/\s+/g, ' ').slice(0, 80);
      return '' +
        '<div class="scard" data-sid="' + s.id + '">' +
          '<button class="icon-btn" data-del="' + s.id + '" title="Delete session">🗑</button>' +
          '<h3>' + esc(s.title || 'Untitled session') + '</h3>' +
          '<div class="prev">' + esc(preview) + '</div>' +
          '<div class="chips">' +
            '<span class="chip pri">Practiced ' + reps.length + '</span>' +
            '<span class="chip">Blanks ' + blanks + '</span>' +
            (rate ? '<span class="chip ' + (rate >= 80 ? 'ok' : 'warm') + '">avg accuracy ' + rate + '%</span>' : '') +
            (wrongN ? '<span class="chip bad">Missed ' + wrongN + '</span>' : '') +
          '</div>' +
          '<div class="muted sm">Updated ' + fmtWhen(s.updatedAt || s.createdAt) + '</div>' +
        '</div>';
    }).join('');
  }

  function renderHeroKpis() {
    var t = RT.store.totalLearned();
    var wrongs = RT.store.raw().wrongs || [];
    var open = wrongs.filter(function (w) { return (w.corrects || 0) < 5; }).length;
    $('#heroKpis').innerHTML = '' +
      '<div class="kpi"><div class="kpi-n grad">' + t.sessions + '</div><div class="kpi-l">Sessions</div></div>' +
      '<div class="kpi"><div class="kpi-n">' + t.blanks + '</div><div class="kpi-l">Blanks reviewed</div></div>' +
      '<div class="kpi"><div class="kpi-n warm">' + t.days + '</div><div class="kpi-l">Study days</div></div>' +
      '<div class="kpi"><div class="kpi-n ' + (open ? 'warm' : '') + '">' + open + '</div><div class="kpi-l">Missed blanks to fix</div></div>';
  }

  /* ---------------- 练习视图 ---------------- */
  function renderPractice(s, toks, blanks, mode) {
    $('#pTitle').textContent = s.title || 'Untitled session';
    var meta = (s.reps || []).length ? ('Practised ' + (s.reps.length) + '') : 'Not practised yet';
    if (Object.keys(s.wrong || {}).length) meta += ' · misses ' + Object.keys(s.wrong).length + '';
    $('#pMeta').textContent = meta;

    var html = '', bi = 0;
    var paper = $('#paper');
    paper.className = 'txt' + (mode === 'design' ? ' mode-design' : '');
    // 触屏划词模式：re-render 后保留 touch-sel 类（touchSelectMode 由 main 维护，
    // 这里仅按标志回写 class，保证划词模式在重试/重渲染后不丢失）
    if (RT.app && RT.app.isTouchSelect && RT.app.isTouchSelect()) {
      paper.classList.add('touch-sel');
    }
    var i = 0;
    while (i < toks.length) {
      var t = toks[i];
      if (t.t === 'br') { html += '\n'; i++; continue; }
      if (t.t === 'sp') { html += ' '; i++; continue; }
      var isBlank = blanks.indexOf(i) >= 0;
      if (isBlank) {
        // 合并相邻空白成"一整块"
        var block = [i];
        var j = i + 1;
        while (j < toks.length && blanks.indexOf(j) >= 0) { block.push(j); j++; }
        bi++;
        var segText = block.map(function (k) { return toks[k].s; }).join('');
        var forced = block.some(function (k) { return toks[k] && toks[k].forced; });
        if (mode === 'design') {
          // 块内每个 token 包一层独立内层 span(.seg)，使浏览器原生双击/拖选能精确落在
          // 单个 token 上，避免选中整块时把前一个词一起带上（选词边界 off-by-one）。
          var inners = block.map(function (k) {
            return '<span class="seg" data-i="' + k + '">' + esc(toks[k].s) + '</span>';
          }).join('');
          html += '<span class="tk on' + (forced ? ' forced' : '') + '" data-i="' + i + '" data-block="' + block.join(',') + '" title="' + (forced ? 'Missed blanks return until reviewed 5×' : 'Blanked · tap to undo') + '">' + inners + '</span>';
        } else if (mode === 'practice') {
          // 练习模式：输入作答（合并块共享一个输入框，提交时整块判分）
          var longCls = segText.length >= 4 ? ' long' : '';
          var sz = Math.max(3, segText.length);
          html += '<span class="bk' + (forced ? ' forced' : '') + '" data-i="' + i + '" data-block="' + block.join(',') + '"><input type="text" class="' + longCls.trim() + '" data-i="' + i + '" data-block="' + block.join(',') + '" size="' + sz + '" autocomplete="off" placeholder="' + bi + '"' + (forced ? ' title="Missed blank · each correct answer adds 1 to progress"' : '') + '></span>';
        } else if (mode === 'fill') {
          // 展示模式：直接显示正确答案；强制空amber并附错答历史与进度 N/5（答对才计数）
          var w = findWrong(s.id, segText, toks, i);
          var tries = (w && Array.isArray(w.tries) ? w.tries.slice() : []).sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
          var missHtml = tries.length
            ? tries.slice(0, 2).map(function (tr) {
                return '<span class="bk-miss" title="Previous wrong answers (' + (tr.count || 1) + '×)">✗ ' + esc(tr.v) + '</span>';
              }).join('') + (tries.length > 2 ? '<span class="bk-miss" title="' + esc(tries.slice(2).map(function (tr) { return tr.v + '×' + (tr.count || 1); }).join('、')) + '">…</span>' : '')
            : '';
          html += '<span class="bk show' + (forced ? ' forced' : '') + '" data-i="' + i + '" data-block="' + block.join(',') + '">' +
            '<span class="bk-ans">' + esc(segText) + '</span>' +
            (forced && w ? '<span class="bk-cnt">' + Math.min(5, w.corrects || 0) + '/5</span>' : '') +
            missHtml +
            '</span>';
        }
        i = j; continue;
      }
      if (mode === 'design' && t.suggest && t.ck) {
        // 系统建议挖空的关键词（名词/动词/术语）：dotted underline，点一下即挖
        html += '<span class="tk suggest" data-i="' + i + '" title="Noun / verb / term · tap to blank">' + esc(t.s) + '</span>';
      } else {
        html += esc(t.s);
      }
      i++;
    }
    paper.innerHTML = html;
  }

  // 用 (会话, 答案文本, 所在句) 在Mistake bank里反查该空的错题记录（展示模式用）
  function findWrong(sessionId, gold, toks, i) {
    var wrongs = RT.store.raw().wrongs || [];
    var rng = RT.cloze.sentenceRange(toks, i);
    var sentence = toks.slice(rng[0], rng[1] + 1).map(function (t) { return t.s; }).join('');
    var hit = null;
    wrongs.forEach(function (w) {
      if (w.sessionId === sessionId && w.token === gold && (w.sentence || '') === sentence) hit = w;
    });
    return hit;
  }

  /* ---------------- 批改结果面板（练习模式） ---------------- */
  function showResult(s, result) {
    var ok = result.correct, bad = result.wrong;
    var ring = '' +
      '<div class="ring"><svg viewBox="0 0 96 96" width="96" height="96">' +
        '<circle cx="48" cy="48" r="42" fill="none" stroke="#E7EAF0" stroke-width="9"/>' +
        '<circle cx="48" cy="48" r="42" fill="none" stroke="' + (result.rate >= 80 ? '#16A34A' : '#FB923C') + '" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (2 * Math.PI * 42) + '" stroke-dashoffset="' + (2 * Math.PI * 42 * (1 - result.rate / 100)) + '"/></svg>' +
        '<div class="ring-t">' + result.rate + '%<small>accuracy</small></div></div>';
    var summary = '<div class="score">' + ring +
      '<div><div>Total <b>' + result.total + '</b> blanks</div>' +
      '<div class="muted sm">Correct ' + ok.length + ' · wrong ' + bad.length + (result.skipped ? ' · skipped ' + result.skipped : '') + '</div></div></div>';

    var rows = result.details.map(function (d, n) {
      var cls = d.ok ? 't-ok' : 't-bad';
      var mark = d.ok ? '✓' : '✗';
      var mine = d.filled && d.filled.trim() ? esc(d.filled) : '<i class="muted">(skipped)</i>';
      return '<tr><td>' + (n + 1) + '</td><td class="' + cls + '">' + mark + '</td><td>' + esc(d.gold) + '</td><td>' + mine + '</td></tr>';
    }).join('');
    var table = '<table class="wtable"><thead><tr><th>#</th><th>Result</th><th>Answer</th><th>You wrote</th></tr></thead><tbody>' + rows + '</tbody></table>';

    var notes = '';
    if (result.wrongsAdded) notes += '<div class="tip err" style="margin-top:12px">Added ' + result.wrongsAdded + ' missed blanks to the mistake bank (error count and full wrong-answer history kept). They will come back highlighted in amber.</div>';
    if (result.graduated) notes += '<div class="tip ok" style="margin-top:8px">🎉 ' + result.graduated + ' missed blanks reached five correct answers — cleared, they stop coming back.</div>';

    $('#resultBox').hidden = false;
    $('#resultBox').innerHTML = '<div class="card" style="margin-top:14px">' + summary + notes + table + '</div>';
  }

  /* ---------------- Daily progress ---------------- */
  function renderStats() {
    var days = RT.store.lastNDays(14);
    var max = Math.max(1, days.reduce(function (a, d) { return Math.max(a, d.blankTotal); }, 0));
    var t = RT.store.totalLearned();
    var bars = days.map(function (d) {
      var h = Math.round(d.blankTotal / max * 100);
      return '<div><i style="height:' + h + '%" title="' + d.key + '：' + d.blankTotal + ' blanks / ' + d.rate + '%"></i><span>' + RT.util.shortDay(d.key) + '</span></div>';
    }).join('');
    var avg = days.reduce(function (a, d) { return a + d.rate; }, 0) / Math.max(1, days.filter(function (d) { return d.rounds; }).length || 1);

    $('#statsBox').innerHTML = '' +
      '<div class="card"><div class="kpis" style="margin-top:0">' +
        '<div class="kpi"><div class="kpi-n grad">' + t.sessions + '</div><div class="kpi-l">Sessions</div></div>' +
        '<div class="kpi"><div class="kpi-n">' + t.blanks + '</div><div class="kpi-l">Blanks practised</div></div>' +
        '<div class="kpi"><div class="kpi-n warm">' + t.days + '</div><div class="kpi-l">Study days</div></div>' +
        '<div class="kpi"><div class="kpi-n">' + Math.round(avg) + '%</div><div class="kpi-l">Average accuracy</div></div>' +
      '</div></div>' +
      '<div class="card"><div class="lb">Practice over the last 14 days</div><div class="stage-bars">' + bars + '</div>' +
      '<div class="hint" style="margin:10px 0 0">Higher bar = more blanks practised that day; hover for accuracy.</div></div>';
  }

  /* ---------------- Mistake bank（两级：会话列表 → 会话详情） ---------------- */
  var wrongDetailSid = null; // 当前查看详情的Session id（null = 会话列表）

  function escapeRe(s) { return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function openWrongSession(sid) { wrongDetailSid = sid; renderWrong(); }
  function backWrongList() { wrongDetailSid = null; renderWrong(); }

  function renderWrong() {
    if (wrongDetailSid) renderWrongDetail(wrongDetailSid);
    else renderWrongList();
  }

  /* 一级：会话列表 —— 按会话累计错误次数降序 */
  function renderWrongList() {
    var wrongs = RT.store.raw().wrongs || [];
    $('#wMeta').textContent = wrongs.length ? ('Total ' + wrongs.length + ' missed blanks') : '';
    var box = $('#wrongBox');
    if (!wrongs.length) {
      box.innerHTML = '<div class="empty"><b>No mistakes recorded yet</b>Every blank you get wrong lands here, merged by sentence and sorted by how often you missed it.</div>';
      return;
    }
    var bySess = {};
    wrongs.forEach(function (w) { (bySess[w.sessionId] = bySess[w.sessionId] || []).push(w); });
    var rows = Object.keys(bySess).map(function (sid) {
      var items = bySess[sid];
      var s = RT.store.getSession(sid);
      var misTot = items.reduce(function (a, w) { return a + (w.mistakes || 0); }, 0);
      var open = items.filter(function (w) { return (w.corrects || 0) < 5; }).length;
      return { sid: sid, title: s ? s.title : (items[0].sessionTitle || 'Session deleted'), items: items, misTot: misTot, open: open,
        sents: Object.keys(items.reduce(function (m, w) { m[w.sentence || w.token] = 1; return m; }, {})).length };
    }).sort(function (a, b) { return b.misTot - a.misTot; });

    box.innerHTML = '<div class="hint">Sessions are sorted by total misses. Open one to see sentences merged, with each blank sorted by how often you missed it.</div>' +
      rows.map(function (r) {
        return '<div class="scard ws-card" data-wsid="' + r.sid + '">' +
          '<div class="ws-go" aria-hidden="true">›</div>' +
          '<h3>' + esc(r.title || 'Untitled session') + '</h3>' +
          '<div class="chips">' +
            '<span class="chip bad">Total misses ' + r.misTot + '</span>' +
            '<span class="chip">Missed blanks ' + r.items.length + ' · across ' + r.sents + ' sentences</span>' +
            (r.open ? '<span class="chip warm">Still open ' + r.open + '</span>' : '<span class="chip ok">All cleared</span>') +
          '</div></div>';
      }).join('');
  }

  /* 二级：会话详情 —— sentences子归并卡片；句间按累计错误次数降序，句内各空也按错误次数降序 */
  function renderWrongDetail(sid) {
    var s = RT.store.getSession(sid);
    var wrongs = (RT.store.raw().wrongs || []).filter(function (w) { return w.sessionId === sid; });
    var box = $('#wrongBox');
    if (!wrongs.length) { backWrongList(); return; }

    // 按句子归并
    var sentMap = {};
    wrongs.forEach(function (w) {
      var key = w.sentence || ('…' + w.token + '…');
      if (!sentMap[key]) sentMap[key] = { sentence: key, items: [], misTot: 0 };
      sentMap[key].items.push(w);
      sentMap[key].misTot += (w.mistakes || 0);
    });
    var sents = Object.keys(sentMap).map(function (k) { return sentMap[k]; })
      .sort(function (a, b) { return b.misTot - a.misTot; });

    var misTotal = wrongs.reduce(function (a, w) { return a + (w.mistakes || 0); }, 0);
    $('#wMeta').textContent = 'Total misses ' + misTotal + ' · ' + wrongs.length + ' missed blanks · ' + sents.length + ' sentences';

    var html = '<div class="sec-head"><button class="btn btn-ghost btn-sm" data-wback>← All sessions</button>' +
      '<h2 class="h2">' + esc(s ? (s.title || 'Untitled session') : 'Session deleted') + '</h2></div>' +
      '<div class="hint">Missed blanks from the same sentence share one card; both sentences and blanks are sorted by miss count. Amber means the blank still comes back (<b>correct answers in Practice</b> clear it at five). Once you have it, use “Delete”. Past wrong answers are listed with their counts.</div>';

    sents.forEach(function (g, n) {
      var items = g.items.slice().sort(function (a, b) { return (b.mistakes || 0) - (a.mistakes || 0); });
      var rows = items.map(function (w) {
        var open = (w.corrects || 0) < 5;
        // 全部错答历史：按次数降序展示（去重合并过），一眼看出易混淆答案
        var tries = (Array.isArray(w.tries) ? w.tries.slice() : [])
          .sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
        var mine = tries.length
          ? tries.map(function (tr, k) {
              return '<span class="wd-v bad' + (k ? ' wd-v2' : '') + '">' + esc(tr.v) +
                (tr.count > 1 ? '<i class="muted sm">×' + tr.count + '</i>' : '') + '</span>';
            }).join('<span class="muted">、</span>')
          : ((w.lastWrong && String(w.lastWrong).trim()) ? '<span class="wd-v bad">' + esc(w.lastWrong) + '</span>' : '<i class="muted">(none yet)</i>');
        return '<div class="wrow">' +
          '<span class="wblank' + (open ? ' forced' : '') + '">' + esc(w.token) + '</span>' +
          '<div class="wrow-body">' +
            '<div class="wd-row"><span class="wd-k">Wrong answers</span>' + mine +
            '<span class="wd-k">Correct</span><span class="wd-v ok">' + esc(w.gold || w.token) + '</span></div>' +
            '<div class="chips">' +
              '<span class="chip bad">Missed ' + (w.mistakes || 0) + '</span>' +
              '<span class="chip' + (open ? ' warm' : ' ok') + '">correct ' + Math.min(5, w.corrects || 0) + '/5</span>' +
              '<button class="btn btn-ghost btn-sm wdel" data-wdel="' + w.id + '">Delete</button>' +
            '</div>' +
          '</div></div>';
      }).join('');
      html += '<div class="card scard2">' +
        '<div class="scard2-h"><span class="chip bad">Misses in this sentence ' + g.misTot + '</span>' +
        '<span class="muted sm">#' + (n + 1) + ' · ' + g.items.length + '</span></div>' +
        '<div class="sent">' + markSentence(g.sentence, items) + '</div>' +
        rows + '</div>';
    });
    box.innerHTML = html;
  }

  // 在句子里高亮所有错空位置：先在原文上打占位标记，再统一转义、替换为高亮 span，
  // 避免"先转义再替换"时把已插入的 HTML 里的词再替换一遍。
  function markSentence(sentence, items) {
    var str = sentence;
    items.forEach(function (w) {
      if (!w.token) return;
      var re = new RegExp('(' + escapeRe(w.token) + ')', 'g');
      str = str.replace(re, '\u0002$1\u0003');
    });
    var escd = esc(str)
      .replace(/\u0002/g, '<span class="on blank-mark">')
      .replace(/\u0003/g, '</span>');
    return escd;
  }

  RT.ui = {
    renderSessions: renderSessions, renderPractice: renderPractice, showResult: showResult,
    renderStats: renderStats, renderWrong: renderWrong,
    openWrongSession: openWrongSession, backWrongList: backWrongList,
    renderHeroKpis: renderHeroKpis,
    showParseTip: function (m, ok) {
      var el = $('#parseTip'); if (!el) return;
      el.hidden = false; el.textContent = m;
      el.className = 'tip' + (ok === false ? ' err' : ok === true ? ' ok' : '');
    }
  };
})(window.RT);
