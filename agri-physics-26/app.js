(() => {
  'use strict';

  const WORKER_URL = 'https://du-c-math-sync.treytrewq61.workers.dev';
  const STORAGE_KEY = 'agri_phy_26_state_v1';
  const KV_PREFIX = 'agri_phy_26_phone_';
  const BN_DIGITS = ['০','১','২','৩','৪','৫','৬','৭','৮','৯'];
  const OPT_KEYS = ['ক','খ','গ','ঘ'];

  let DATA = { pyq: [], analytics: null, drills: [], srs: [] };
  let CH_MAP = {}, PYQ_MAP = {}, DRILL_MAP = {}, SRS_MAP = {};

  function defaultState() {
    return {
      updatedAt: 0,
      phone: '',
      theme: 'dark',
      examDate: '2027-04-10',
      srs: {},
      mistakes: {},
      mockHistory: [],
      drillSolved: {},
      cardChats: {},
      kvBlockedUntil: 0
    };
  }

  let S = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return Object.assign(defaultState(), JSON.parse(raw));
    } catch (_) {
      return defaultState();
    }
  }

  let dirtyChanges = 0;

  function saveState(markDirty = true) {
    S.updatedAt = Date.now();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); } catch (_) {}
    updateBadges();
    if (markDirty && S.phone) {
      dirtyChanges++;
      if (dirtyChanges >= 20) pushCloud(false);
    }
  }

  const UI = {
    tab: 'mock',
    qbSource: 'pyq',
    hideAns: false,
    pyqYear: 'all', pyqPaper: 'all', pyqCh: 'all', pyqQuery: '', pyqLimit: 20, statsOpen: false,
    dqView: 'concept', dqPyqOnly: false, dqTier: 'all', dqPaper: 'all', dqCh: 'all', dqQuery: '', dqLimit: 20, dqActiveVar: {},
    builderOpen: false, mbSource: 'mixed', mbPaper: 'all', mbTier: 'all', mbCh: 'all', mbCount: 20, mbMins: 12,
    mock: null, mockTimerId: null,
    drill: {
      paper: 'all', ch: 'all', tier: 'all', pyqOnly: false, weakOnly: false,
      untimed: false, queue: [], idx: 0, answered: false, chosen: -1,
      secLeft: 36, timerId: null, stats: { ok: 0, miss: 0 }, optOrder: [0,1,2,3]
    },
    reflex: {
      paper: 'all', ch: 'all', tier: 'all', queueMode: 'due',
      blind: false, revealed: false, queue: [], idx: 0, focusId: null
    },
    weakFilter: 'all',
    aiKey: null, aiCtx: null, aiBusy: false
  };

  function bn(val) { return String(val).replace(/\d/g, (d) => BN_DIGITS[+d]); }
  function toAsciiDigits(str) { return String(str || '').replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch))); }
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function renderSvgBox(svg, cls = 'q-svg') {
    if (!svg || typeof svg !== 'string' || !svg.trim().startsWith('<svg')) return '';
    return `<div class="${cls}">${svg}</div>`;
  }
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  const KATEX_OPTS = {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true }
    ],
    throwOnError: false,
    strict: false
  };

  function renderMathEl(el) {
    if (!el || typeof window.renderMathInElement !== 'function') return;
    try { window.renderMathInElement(el, KATEX_OPTS); } catch (_) {}
  }

  function renderMathChunked(root) {
    if (!root || typeof window.renderMathInElement !== 'function') return;
    const cards = Array.from(root.querySelectorAll('.math-scope'));
    if (!cards.length) { renderMathEl(root); return; }
    let idx = 0;
    function step() {
      const end = Math.min(idx + 6, cards.length);
      for (; idx < end; idx++) {
        const c = cards[idx];
        if (!c.isConnected || c.closest('details:not([open])')) continue;
        if (!c.dataset.mathDone) { renderMathEl(c); c.dataset.mathDone = '1'; }
      }
      if (idx < cards.length) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  document.addEventListener('toggle', (e) => {
    const det = e.target;
    if (det && det.tagName === 'DETAILS' && det.open && !det.dataset.mathDone) {
      renderMathEl(det);
      det.dataset.mathDone = '1';
    }
  }, true);

  // Bulletproof FSRS-4.5 (Exam-date cap, 4AM rollover, fuzz, anti-early, post-lapse preservation)
  function getStudyDay(ts = Date.now()) { return Math.floor((ts - 4 * 3600 * 1000) / 86400000); }
  function getDaysUntilExam() {
    const today = getStudyDay();
    const targetTs = Date.parse((S.examDate || '2027-04-10') + 'T04:00:00');
    if (isNaN(targetTs)) return 180;
    return Math.max(1, Math.floor(targetTs / 86400000) - today);
  }
  function deterministicFuzz(interval, cardId, reps) {
    if (interval < 4) return interval;
    let h = 2166136261;
    const key = cardId + ':' + reps;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    const r = ((h >>> 0) % 1000) / 1000;
    const delta = Math.max(1, Math.round(interval * 0.05));
    return Math.max(1, interval + Math.round((r * 2 - 1) * delta));
  }
  function fsrsNext(rec, rating, cardId) {
    const today = getStudyDay();
    const maxCap = Math.max(1, getDaysUntilExam() - 1);
    const cur = rec || { s: 0, d: 5.0, reps: 0, lapses: 0, dueDay: today, lastDay: today - 1, lastTs: 0 };
    const isNew = cur.reps === 0;
    let s = cur.s || 0, d = cur.d || 5.0, reps = cur.reps || 0, lapses = cur.lapses || 0;
    const scheduledGap = Math.max(1, (cur.dueDay || today) - (cur.lastDay || (today - 1)));
    const elapsed = Math.max(0, today - (cur.lastDay || today));
    const earlyScale = isNew ? 1 : Math.min(1, Math.max(0.15, elapsed / scheduledGap));

    if (rating === 1) {
      lapses++;
      d = Math.min(10, d + 0.85);
      s = isNew ? 0.5 : Math.max(0.8, Math.min(s * 0.42, 4.5));
      return { s: +s.toFixed(2), d: +d.toFixed(2), reps: reps + 1, lapses, dueDay: today, lastDay: today, lastTs: Date.now(), intervalDays: 0 };
    }
    if (isNew) {
      s = rating === 2 ? 1.2 : rating === 3 ? 3.0 : 6.0;
      d = rating === 2 ? 6.2 : rating === 3 ? 5.0 : 3.6;
    } else {
      const rFactor = rating === 2 ? 1.25 : rating === 3 ? 2.15 : 2.95;
      const dMod = Math.max(0.65, 1.35 - (d - 1) * 0.075);
      const gain = (rFactor * dMod - 1) * earlyScale;
      s = Math.max(1, s * (1 + Math.max(0.1, gain)));
      d = Math.min(10, Math.max(1, d + (rating === 2 ? 0.35 : rating === 3 ? -0.1 : -0.45)));
    }
    let ivl = Math.min(deterministicFuzz(Math.max(1, Math.round(s)), cardId, reps + 1), maxCap);
    return { s: +s.toFixed(2), d: +d.toFixed(2), reps: reps + 1, lapses, dueDay: today + ivl, lastDay: today, lastTs: Date.now(), intervalDays: ivl };
  }
  function fmtIvl(days) {
    if (days <= 0) return 'আজই';
    if (days === 1) return '১ দিন';
    if (days < 30) return bn(days) + ' দিন';
    return bn((days / 30).toFixed(1)) + ' মাস';
  }

  // Cloudflare KV Phone Sync
  function normalizePhone(raw) {
    let digits = toAsciiDigits(raw).replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('01')) digits = '88' + digits;
    if (digits.length === 10 && digits.startsWith('1')) digits = '880' + digits;
    return digits.length >= 10 ? digits : '';
  }
  function mergeStates(local, remote) {
    if (!remote || typeof remote !== 'object') return local;
    const out = Object.assign(defaultState(), local);
    out.phone = local.phone || remote.phone || '';
    out.examDate = (remote.updatedAt > local.updatedAt && remote.examDate) ? remote.examDate : local.examDate;
    const mSrs = Object.assign({}, remote.srs || {});
    for (const [k, v] of Object.entries(local.srs || {})) {
      if (!mSrs[k] || (v.lastTs || 0) >= (mSrs[k].lastTs || 0)) mSrs[k] = v;
    }
    out.srs = mSrs;
    const mMis = Object.assign({}, remote.mistakes || {});
    for (const [k, v] of Object.entries(local.mistakes || {})) {
      if (!mMis[k] || (v.lastTs || 0) >= (mMis[k].lastTs || 0)) mMis[k] = v;
    }
    out.mistakes = mMis;
    const mDr = Object.assign({}, remote.drillSolved || {});
    for (const [k, v] of Object.entries(local.drillSolved || {})) {
      const rv = mDr[k];
      mDr[k] = !rv ? v : { ok: Math.max(v.ok||0, rv.ok||0), miss: Math.max(v.miss||0, rv.miss||0), lastTs: Math.max(v.lastTs||0, rv.lastTs||0) };
    }
    out.drillSolved = mDr;
    const seen = new Set();
    out.mockHistory = [...(local.mockHistory || []), ...(remote.mockHistory || [])]
      .filter(h => h && h.ts && !seen.has(h.ts) && seen.add(h.ts))
      .sort((a, b) => b.ts - a.ts).slice(0, 40);
    out.cardChats = Object.assign({}, remote.cardChats || {}, local.cardChats || {});
    out.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
    return out;
  }
  function updateSyncPill() {
    const btn = document.getElementById('syncBtn');
    if (!btn) return;
    btn.classList.remove('synced', 'warn');
    if (!S.phone) btn.textContent = '☁️ সিঙ্ক';
    else if (S.kvBlockedUntil && Date.now() < S.kvBlockedUntil) { btn.textContent = '☁️ লোকাল'; btn.classList.add('warn'); }
    else { btn.textContent = '☁️ ' + S.phone.slice(-4); btn.classList.add('synced'); }
  }
  async function pullCloud() {
    if (!S.phone || (S.kvBlockedUntil && Date.now() < S.kvBlockedUntil)) return;
    try {
      const res = await fetch(`${WORKER_URL}/sync/${KV_PREFIX}${S.phone}`);
      if (res.status === 429) {
        const j = await res.json().catch(() => ({}));
        S.kvBlockedUntil = j.retryAfterUtc ? Date.parse(j.retryAfterUtc) : (Date.now() + 6 * 3600 * 1000);
        saveState(false); updateSyncPill(); return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.found && data.state) { S = mergeStates(S, data.state); saveState(false); updateSyncPill(); render(); }
    } catch (_) {}
  }
  async function pushCloud(useKeepalive = false) {
    if (!S.phone || (S.kvBlockedUntil && Date.now() < S.kvBlockedUntil)) return false;
    try {
      const res = await fetch(`${WORKER_URL}/sync/${KV_PREFIX}${S.phone}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: S, updatedAt: S.updatedAt || Date.now() }), keepalive: useKeepalive
      });
      if (res.status === 429) {
        const j = await res.json().catch(() => ({}));
        S.kvBlockedUntil = j.retryAfterUtc ? Date.parse(j.retryAfterUtc) : (Date.now() + 6 * 3600 * 1000);
        saveState(false); updateSyncPill(); return false;
      }
      if (res.ok) { dirtyChanges = 0; S.kvBlockedUntil = 0; updateSyncPill(); return true; }
    } catch (_) {}
    return false;
  }
  setInterval(() => { if (dirtyChanges > 0) pushCloud(false); }, 180000);
  window.addEventListener('pagehide', () => { if (dirtyChanges > 0) pushCloud(true); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirtyChanges > 0) pushCloud(true); });

  function recordMistake(kind, id, vIdx = 0) {
    const key = kind === 'drill' ? `drill:${id}:${vIdx}` : `pyq:${id}`;
    const prev = S.mistakes[key] || { kind, id, vIdx, wrongCount: 0, lastTs: 0 };
    S.mistakes[key] = { kind, id, vIdx, wrongCount: prev.wrongCount + 1, lastTs: Date.now() };
    saveState(true);
  }
  function clearMistake(kind, id, vIdx = 0) {
    const key = kind === 'drill' ? `drill:${id}:${vIdx}` : `pyq:${id}`;
    if (S.mistakes[key]) { delete S.mistakes[key]; saveState(true); }
  }
  function getDueSrsCount() {
    const today = getStudyDay();
    return DATA.srs.reduce((n, c) => n + (!S.srs[c.id] || (S.srs[c.id].dueDay || 0) <= today ? 1 : 0), 0);
  }
  function getLeechSrsIds() { return DATA.srs.filter(c => (S.srs[c.id]?.lapses || 0) >= 1).map(c => c.id); }
  function updateBadges() {
    const dueEl = document.getElementById('dueBadge');
    const weakEl = document.getElementById('weakBadge');
    const due = getDueSrsCount(), weak = Object.keys(S.mistakes).length + getLeechSrsIds().length;
    if (dueEl) { dueEl.textContent = bn(due); dueEl.classList.toggle('hide', due === 0); }
    if (weakEl) { weakEl.textContent = bn(weak); weakEl.classList.toggle('hide', weak === 0); }
  }

  function matchTier(chTier, filterTier) {
    if (filterTier === 'all') return true;
    if (filterTier === 'S') return chTier === 'S';
    if (filterTier === '12') return chTier === 'S' || chTier === '1' || chTier === '2';
    if (filterTier === '3') return chTier === '3';
    return true;
  }
  function getFilteredPyqs() {
    const q = UI.pyqQuery.trim().toLowerCase();
    return DATA.pyq.filter(item => {
      if (UI.pyqYear !== 'all' && item.yearKey !== UI.pyqYear) return false;
      const ch = CH_MAP[item.chapterId];
      if (UI.pyqPaper !== 'all' && String(ch?.paper) !== UI.pyqPaper) return false;
      if (UI.pyqCh !== 'all' && item.chapterId !== UI.pyqCh) return false;
      if (q) {
        const hay = `${item.q} ${item.subtopic||''} ${item.tag||''} ${item.rule||''} ${ch?.name||''} ${(item.opts||[]).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function getFilteredDrills() {
    const q = UI.dqQuery.trim().toLowerCase();
    return DATA.drills.filter(c => {
      const ch = CH_MAP[c.chapterId];
      if (UI.dqPaper !== 'all' && String(ch?.paper) !== UI.dqPaper) return false;
      if (UI.dqCh !== 'all' && c.chapterId !== UI.dqCh) return false;
      if (!matchTier(ch?.tier || '2', UI.dqTier)) return false;
      if (UI.dqPyqOnly && !c.variants.some(v => Boolean(v.pyq))) return false;
      if (q) {
        const hay = `${c.title} ${c.subtopic||''} ${ch?.name||''} ${c.variants.map(v => v.q).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function chapterOptionsHtml(selectedId, paperFilter = 'all') {
    const chs = DATA.analytics?.chapters || [];
    let html = '<option value="all">সব অধ্যায় (২১টি)</option>';
    for (const p of [1, 2]) {
      if (paperFilter !== 'all' && String(p) !== paperFilter) continue;
      html += `<optgroup label="পদার্থবিজ্ঞান ${p === 1 ? '১ম' : '২য়'} পত্র">`;
      for (const ch of chs.filter(x => x.paper === p)) {
        html += `<option value="${ch.id}"${ch.id === selectedId ? ' selected' : ''}>${esc(ch.name)} [T${ch.tier}]</option>`;
      }
      html += '</optgroup>';
    }
    return html;
  }

  function renderMockTab() {
    if (UI.mock) return UI.mock.finished ? renderMockReport() : renderActiveMock();
    const a = DATA.analytics;
    let html = `
      <div class="seg-row">
        <button class="seg-btn ${UI.qbSource==='pyq'?'active':''}" onclick="app.setQbSource('pyq')">🏛️ Agri PYQ (${bn(DATA.pyq.length)})</button>
        <button class="seg-btn ${UI.qbSource==='drill'?'active':''}" onclick="app.setQbSource('drill')">⚡ Drill ব্যাংক (${bn(DATA.drills.length)})</button>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <div style="font-weight:700;font-size:14.5px;">⏱️ কাস্টম টাইমড মক (৩৬ সে./প্রশ্ন · −০.২৫)</div>
            <div class="muted" style="font-size:12px;">অধ্যায়, পত্র ও Tier বেছে নিয়ে সরাসরি ACAS মক দাও</div>
          </div>
          <button class="btn btn-sm ${UI.builderOpen?'btn-ghost':'btn-primary'}" onclick="app.toggleBuilder()">${UI.builderOpen?'বন্ধ করো':'তৈরি করো'}</button>
        </div>
        ${UI.builderOpen ? renderMockBuilderInner() : ''}
      </div>
    `;
    if (a) html += renderTopicStatsBox(a);
    html += UI.qbSource === 'pyq' ? renderPyqView() : renderDrillQbView();
    return html;
  }

  function renderMockBuilderInner() {
    return `
      <div style="margin-top:11px;padding-top:11px;border-top:1px solid var(--border);">
        <div class="chip-scroll">
          <button class="chip ${UI.mbSource==='mixed'?'active':''}" onclick="app.setMb('mbSource','mixed')">মিশ্র (PYQ + Drill)</button>
          <button class="chip ${UI.mbSource==='pyq'?'active':''}" onclick="app.setMb('mbSource','pyq')">শুধু Agri PYQ</button>
          <button class="chip ${UI.mbSource==='drill'?'active':''}" onclick="app.setMb('mbSource','drill')">শুধু Drill ব্যাংক</button>
        </div>
        <div class="chip-scroll">
          <button class="chip amber ${UI.mbTier==='all'?'active':''}" onclick="app.setMb('mbTier','all')">সব Tier</button>
          <button class="chip amber ${UI.mbTier==='S'?'active':''}" onclick="app.setMb('mbTier','S')">🔥 Tier S</button>
          <button class="chip amber ${UI.mbTier==='12'?'active':''}" onclick="app.setMb('mbTier','12')">⚡ T1+2</button>
        </div>
        <div class="filter-grid">
          <select class="sel" onchange="app.setMb('mbPaper',this.value)">
            <option value="all" ${UI.mbPaper==='all'?'selected':''}>১ম + ২য় পত্র</option>
            <option value="1" ${UI.mbPaper==='1'?'selected':''}>পদার্থ ১ম পত্র</option>
            <option value="2" ${UI.mbPaper==='2'?'selected':''}>পদার্থ ২য় পত্র</option>
          </select>
          <select class="sel" style="flex:1;" onchange="app.setMb('mbCh',this.value)">${chapterOptionsHtml(UI.mbCh, UI.mbPaper)}</select>
        </div>
        <div class="chip-scroll">
          <button class="chip green ${UI.mbCount===10 && UI.mbMins===6?'active':''}" onclick="app.setMbPreset(10,6)">১০ প্রশ্ন · ৬ মি.</button>
          <button class="chip green ${UI.mbCount===20 && UI.mbMins===12?'active':''}" onclick="app.setMbPreset(20,12)">২০ প্রশ্ন · ১২ মি. (ACAS)</button>
          <button class="chip green ${UI.mbCount===40 && UI.mbMins===24?'active':''}" onclick="app.setMbPreset(40,24)">৪০ প্রশ্ন · ২৪ মি.</button>
          <button class="chip green ${UI.mbMins===0?'active':''}" onclick="app.setMbPreset(20,0)">২০ প্রশ্ন · সময়হীন</button>
        </div>
        <button class="btn btn-green btn-block" onclick="app.startCustomMock()">▶️ কাস্টম মক শুরু করো (${bn(UI.mbCount)} প্রশ্ন${UI.mbMins ? ' · ' + bn(UI.mbMins) + ' মি.' : ' · সময়হীন'})</button>
      </div>
    `;
  }

  function renderTopicStatsBox(a) {
    const mustChs = a.chapters.filter(c => c.mustHave);
    const maxSub = Math.max(1, ...a.topSubtopics.map(t => t.count));
    const yrs = a.acasYears;
    return `
      <details class="card stats-box" ${UI.statsOpen ? 'open' : ''} ontoggle="app.onStatsToggle(this.open)">
        <summary>
          <span>📊 টপিক স্ট্যাটস ও হিটম্যাপ (${bn(a.bookExams)} পরীক্ষা · ${bn(a.bookTotalMcqs)} প্রশ্ন)</span>
          <span class="badge cyan">ক্লিক-ফিল্টার</span>
        </summary>
        <div style="margin-top:11px;">
          <div style="font-weight:700;font-size:12.5px;color:var(--amber);margin-bottom:6px;">🔥 প্রতি বছর নিশ্চিত এসেছে (Must-Have অধ্যায়):</div>
          <div class="chip-scroll">
            ${mustChs.map(c => `<button class="chip amber active" onclick="app.jumpChapter('${c.id}')">${esc(c.name)} (${bn(c.bookTotal)})</button>`).join('')}
          </div>
          <div style="font-weight:700;font-size:12.5px;color:var(--accent);margin:10px 0 6px;">⚡ টপ ১৪ হট সাবটপিক (ক্লিক করলে নিচে ফিল্টার হবে):</div>
          <div>
            ${a.topSubtopics.map(t => `
              <button class="sub-bar" onclick="app.jumpSubtopic('${t.chapterId}','${esc(t.keyword)}')">
                <span style="font-size:12.5px;font-weight:600;min-width:145px;max-width:52%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</span>
                <div class="sub-bar-track"><div class="sub-bar-fill" style="width:${Math.round(t.count/maxSub*100)}%"></div></div>
                <span class="badge cyan">${bn(t.count)}</span>
              </button>
            `).join('')}
          </div>
          <div style="font-weight:700;font-size:12.5px;color:var(--green);margin:12px 0 4px;">🗺️ অধ্যায় × বছর হিটম্যাপ (১৯–২০ থেকে ২৫–২৬ + প্রাক-গুচ্ছ):</div>
          <div class="hm-wrap">
            <table class="hm-table">
              <thead><tr><th>অধ্যায়</th>${yrs.map(y => `<th>${a.acasYearsBn[y]}</th>`).join('')}<th>প্রাক</th><th>বই(৪৮)</th></tr></thead>
              <tbody>
                ${a.chapters.map(c => `
                  <tr>
                    <td onclick="app.jumpChapter('${c.id}')">${esc(c.name)} <span class="badge" style="font-size:9.5px;">T${c.tier}</span></td>
                    ${yrs.map(y => {
                      const n = c.heatmap[y] || 0;
                      const cls = n === 0 ? 'hm-0' : n === 1 ? 'hm-1' : n === 2 ? 'hm-2' : 'hm-3';
                      return `<td><span class="hm-cell ${cls}" onclick="app.jumpChapterYear('${c.id}','${y}')">${n ? bn(n) : '·'}</span></td>`;
                    }).join('')}
                    <td><span class="hm-cell ${c.preTotal ? 'hm-2' : 'hm-0'}" onclick="app.jumpChapterYear('${c.id}','pre')">${c.preTotal ? bn(c.preTotal) : '·'}</span></td>
                    <td><strong>${bn(c.bookTotal)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    `;
  }

  function renderPyqView() {
    const yrs = ['25-26','24-25','23-24','22-23','21-22','20-21','19-20'];
    const yrBn = DATA.analytics?.acasYearsBn || {};
    const filtered = getFilteredPyqs();
    const shown = filtered.slice(0, UI.pyqLimit);
    let html = `
      <div class="year-strip">
        <div class="year-card featured">
          <div class="year-title">🔥 সব ACAS PYQ</div>
          <div class="year-meta">১৪০ প্রশ্ন · ৭ বছর</div>
          <div class="year-btns">
            <button class="btn btn-amber btn-sm" onclick="app.startAllAcasMock()">▶️ মক</button>
            <button class="btn btn-ghost btn-sm" onclick="app.setPyqYear('all')">👁️ দেখো</button>
          </div>
        </div>
        ${yrs.map(y => `
          <div class="year-card">
            <div class="year-title">ACAS ${yrBn[y] || y}</div>
            <div class="year-meta">২০ প্রশ্ন · ১২ মি.</div>
            <div class="year-btns">
              <button class="btn btn-primary btn-sm" onclick="app.startYearMock('${y}')">▶️ মক</button>
              <button class="btn btn-ghost btn-sm" onclick="app.setPyqYear('${y}')">👁️ দেখো</button>
            </div>
          </div>
        `).join('')}
        <div class="year-card">
          <div class="year-title">প্রাক-গুচ্ছ কামব্যাক</div>
          <div class="year-meta">৩০ প্রশ্ন · BAU/SAU</div>
          <div class="year-btns">
            <button class="btn btn-green btn-sm" onclick="app.startYearMock('pre')">▶️ মক</button>
            <button class="btn btn-ghost btn-sm" onclick="app.setPyqYear('pre')">👁️ দেখো</button>
          </div>
        </div>
      </div>
      <div id="qbFeedAnchor" class="card" style="padding:10px 11px;">
        <div class="chip-scroll">
          <button class="chip ${UI.pyqYear==='all'?'active':''}" onclick="app.setPyqYear('all')">সব (${bn(DATA.pyq.length)})</button>
          ${yrs.map(y => `<button class="chip ${UI.pyqYear===y?'active':''}" onclick="app.setPyqYear('${y}')">${yrBn[y]||y}</button>`).join('')}
          <button class="chip amber ${UI.pyqYear==='pre'?'active':''}" onclick="app.setPyqYear('pre')">প্রাক-গুচ্ছ (৩০)</button>
        </div>
        <div class="filter-grid">
          <select class="sel" onchange="app.setPyqFilter('pyqPaper',this.value)">
            <option value="all" ${UI.pyqPaper==='all'?'selected':''}>সব পত্র</option>
            <option value="1" ${UI.pyqPaper==='1'?'selected':''}>১ম পত্র</option>
            <option value="2" ${UI.pyqPaper==='2'?'selected':''}>২য় পত্র</option>
          </select>
          <select class="sel" style="flex:1;" onchange="app.setPyqFilter('pyqCh',this.value)">${chapterOptionsHtml(UI.pyqCh, UI.pyqPaper)}</select>
        </div>
        <div class="filter-grid" style="margin-bottom:0;">
          <input id="pyqSearchInp" class="inp" type="search" value="${esc(UI.pyqQuery)}" placeholder="প্রশ্ন, সূত্র বা সাবটপিক খুঁজো..." oninput="app.onPyqSearch(this.value)">
          <button class="btn btn-sm ${UI.hideAns?'btn-amber':'btn-ghost'}" onclick="app.toggleHideAns()">${UI.hideAns?'👁️ উত্তর দেখাও':'🙈 উত্তর লুকাও'}</button>
          <button class="btn btn-sm btn-primary" onclick="app.startFilteredPyqMock()">⚡ মক (${bn(Math.min(20,filtered.length))})</button>
        </div>
      </div>
      <div class="muted" style="margin:0 2px 8px;display:flex;justify-content:space-between;">
        <span>মোট পাওয়া গেছে: <strong>${bn(filtered.length)}</strong>টি PYQ</span>
        ${UI.hideAns ? '<span style="color:var(--amber);">🙈 সেলফ-টেস্ট মোড চালু</span>' : ''}
      </div>
    `;
    if (!shown.length) html += `<div class="card" style="text-align:center;padding:24px;">কোনো প্রশ্ন মেলেনি। ফিল্টার রিসেট করো।</div>`;
    else {
      html += shown.map((q, i) => renderPyqCard(q, i + 1)).join('');
      if (filtered.length > shown.length) html += `<button class="btn btn-ghost btn-block" onclick="app.morePyq()">আরো ২০টি দেখো (${bn(filtered.length - shown.length)}টি বাকি)</button>`;
    }
    return html;
  }

  function renderPyqCard(q, num) {
    const ch = CH_MAP[q.chapterId];
    const hide = UI.hideAns;
    const solHtml = `
      <div class="sol-box">
        ${q.rule ? `<div style="margin-bottom:5px;"><span class="badge cyan">সূত্র</span> ${esc(q.rule)}</div>` : ''}
        ${Array.isArray(q.steps) && q.steps.length ? `<ol class="steps-ol">${q.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
        ${q.trapNote ? `<div class="trap-note"><strong>⚠️ ফাঁদ (${OPT_KEYS[q.trapIdx] || '?'}):</strong> ${esc(q.trapNote)}</div>` : ''}
        ${q.keyConflict ? `<div class="conflict-note"><strong>⚖️ বই-কী নোট:</strong> ${esc(q.keyConflict)}</div>` : ''}
      </div>
    `;
    return `
      <article class="card cv-card math-scope">
        <div class="meta-row">
          <span class="badge cyan">#${bn(num)}</span>
          <span class="badge ${q.isPreCluster ? 'purple' : 'green'}">${esc(q.tag || q.yearBn || q.year)}</span>
          <span class="badge">${esc(ch?.name || q.chapterId)}</span>
          ${q.subtopic ? `<span class="badge">${esc(q.subtopic)}</span>` : ''}
          ${q.keyConflict ? `<span class="badge amber">⚖️ কী-যাচাইকৃত</span>` : ''}
        </div>
        <div class="q-stem">${esc(q.q)}</div>
        ${renderSvgBox(q.svg)}
        <div class="opts-list">
          ${q.opts.map((o, idx) => {
            const cls = !hide && idx === q.ans ? 'is-correct' : (!hide && idx === q.trapIdx ? 'is-trap' : '');
            const tag = !hide && idx === q.ans ? '<span class="badge green" style="margin-left:auto;">✓ উত্তর</span>'
              : (!hide && idx === q.trapIdx ? '<span class="badge amber" style="margin-left:auto;">⚠️ ফাঁদ</span>' : '');
            return `<div class="opt-row ${cls}"><span class="opt-key">${OPT_KEYS[idx]}</span><span style="flex:1;">${esc(o)}</span>${tag}</div>`;
          }).join('')}
        </div>
        <div class="card-foot">
          <button class="btn btn-exp btn-sm" onclick="app.openExp('pyq','${q.id}')">📖 ব্যাখ্যা ও রিফ্লেক্স</button>
          <button class="btn btn-ai btn-sm" onclick="app.openAi('pyq','${q.id}')">🤖 AI টিউটর</button>
          <button class="btn btn-ghost btn-sm" onclick="app.jumpChapterDrills('${q.chapterId}')">⚡ ড্রিল →</button>
        </div>
      </article>
    `;
  }

  function renderDrillQbView() {
    const filtered = getFilteredDrills();
    let html = `
      <div id="qbFeedAnchor" class="card" style="padding:10px 11px;">
        <div class="chip-scroll">
          <button class="chip ${UI.dqView==='concept'?'active':''}" onclick="app.setDq('dqView','concept')">🧩 কনসেপ্ট (V1/V2/V3)</button>
          <button class="chip ${UI.dqView==='flat'?'active':''}" onclick="app.setDq('dqView','flat')">📜 সব ভ্যারিয়েন্ট ফ্ল্যাট</button>
          <button class="chip green ${UI.dqPyqOnly?'active':''}" onclick="app.toggleDqPyq()">🎯 PYQ যুক্ত</button>
        </div>
        <div class="chip-scroll">
          <button class="chip amber ${UI.dqTier==='all'?'active':''}" onclick="app.setDq('dqTier','all')">সব Tier</button>
          <button class="chip amber ${UI.dqTier==='S'?'active':''}" onclick="app.setDq('dqTier','S')">🔥 Tier S</button>
          <button class="chip amber ${UI.dqTier==='12'?'active':''}" onclick="app.setDq('dqTier','12')">⚡ T1+2</button>
          <button class="chip amber ${UI.dqTier==='3'?'active':''}" onclick="app.setDq('dqTier','3')">Tier 3</button>
        </div>
        <div class="filter-grid">
          <select class="sel" onchange="app.setDq('dqPaper',this.value)">
            <option value="all" ${UI.dqPaper==='all'?'selected':''}>সব পত্র</option>
            <option value="1" ${UI.dqPaper==='1'?'selected':''}>১ম পত্র</option>
            <option value="2" ${UI.dqPaper==='2'?'selected':''}>২য় পত্র</option>
          </select>
          <select class="sel" style="flex:1;" onchange="app.setDq('dqCh',this.value)">${chapterOptionsHtml(UI.dqCh, UI.dqPaper)}</select>
        </div>
        <div class="filter-grid" style="margin-bottom:0;">
          <input id="dqSearchInp" class="inp" type="search" value="${esc(UI.dqQuery)}" placeholder="কনসেপ্ট, সূত্র বা প্রশ্ন খুঁজো..." oninput="app.onDqSearch(this.value)">
          <button class="btn btn-sm ${UI.hideAns?'btn-amber':'btn-ghost'}" onclick="app.toggleHideAns()">${UI.hideAns?'👁️ উত্তর দেখাও':'🙈 উত্তর লুকাও'}</button>
          <button class="btn btn-sm btn-green" onclick="app.launchDrillFromFilter()">⚡ এই ফিল্টারে ড্রিল করো</button>
        </div>
      </div>
    `;
    if (UI.dqView === 'concept') {
      const shown = filtered.slice(0, UI.dqLimit);
      html += `<div class="muted" style="margin:0 2px 8px;">মোট <strong>${bn(filtered.length)}</strong>টি কনসেপ্ট (${bn(filtered.reduce((s,c)=>s+c.variants.length,0))}টি ভ্যারিয়েন্ট)</div>`;
      html += !shown.length ? `<div class="card" style="text-align:center;padding:24px;">কোনো ড্রিল কনসেপ্ট মেলেনি।</div>` : shown.map((c, i) => renderConceptCard(c, i + 1)).join('');
      if (filtered.length > shown.length) html += `<button class="btn btn-ghost btn-block" onclick="app.moreDq()">আরো ২০টি দেখো (${bn(filtered.length - shown.length)}টি বাকি)</button>`;
    } else {
      const flat = [];
      for (const c of filtered) c.variants.forEach((v, vi) => flat.push({ c, v, vi }));
      const shown = flat.slice(0, UI.dqLimit);
      html += `<div class="muted" style="margin:0 2px 8px;">ফ্ল্যাট ফিড: মোট <strong>${bn(flat.length)}</strong>টি ৩৬-সেকেন্ড ভ্যারিয়েন্ট</div>`;
      html += !shown.length ? `<div class="card" style="text-align:center;padding:24px;">কোনো ভ্যারিয়েন্ট মেলেনি।</div>` : shown.map((row, i) => renderFlatVariantCard(row.c, row.v, row.vi, i + 1)).join('');
      if (flat.length > shown.length) html += `<button class="btn btn-ghost btn-block" onclick="app.moreDq()">আরো ২০টি দেখো (${bn(flat.length - shown.length)}টি বাকি)</button>`;
    }
    return html;
  }

  function renderReflexDrawerHtml(refId) {
    const s = SRS_MAP[refId];
    if (!s) return '';
    const symsHtml = Array.isArray(s.symbols) && s.symbols.length ? `
      <div class="sym-section" style="margin-top:8px;">
        <div class="ctx-hd">🔤 প্রতীকের মানে ও একক</div>
        <div class="sym-grid">
          ${s.symbols.map(sym => `
            <div class="sym-row">
              <span class="sym-chip">${esc(sym.sym || '')}</span>
              <span class="sym-meaning">${esc(sym.meaning || '')}</span>
              ${sym.unit ? `<span class="sym-unit">${esc(sym.unit)}</span>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';
    const relLine = [s.related, s.note].filter(Boolean).join(' · ');
    return `
      <details class="reflex-details">
        <summary>🧠 রিফ্লেক্স সূত্র ও পূর্ণ ব্যাখ্যা (${esc(s.tag || 'রিফ্লেক্স')})</summary>
        <div style="margin-top:9px;display:flex;flex-direction:column;gap:8px;">
          <div style="font-weight:700;font-size:14px;color:var(--text);">${esc(s.cue)}</div>
          <div class="srs-hero-ans" style="padding:10px 11px;font-size:15px;">
            <span class="srs-hero-lbl">✓ মূল সূত্র / উত্তর</span>
            <div>${esc(s.answer)}</div>
          </div>
          ${renderSvgBox(s.svg, 'srs-svg')}
          ${symsHtml}
          ${s.when ? `<div class="ctx-box when"><strong class="ctx-tag">🎯 কখন বসবে:</strong> ${esc(s.when)}</div>` : ''}
          ${s.example ? `<div class="ctx-box ex"><strong class="ctx-tag">⚡ ৩৬-সে. উদাহরণ:</strong> ${esc(s.example)}</div>` : ''}
          ${relLine ? `<div class="ctx-box rel"><strong class="ctx-tag">🔗 বিকল্প ও নোট:</strong> ${esc(relLine)}</div>` : ''}
          ${s.trap ? `<div class="trap-note" style="margin-top:0;"><strong>⚠️ পরীক্ষার ফাঁদ:</strong> ${esc(s.trap)}</div>` : ''}
          <div>
            <button class="btn btn-primary btn-sm" onclick="app.jumpToReflex('${s.id}')">🧠 রিফ্লেক্স ট্যাবে অনুশীলন করো →</button>
          </div>
        </div>
      </details>
    `;
  }

  function renderVariantBody(c, v, vi) {
    const hide = UI.hideAns;
    const solHtml = `
      <div class="sol-box">
        ${Array.isArray(v.steps) && v.steps.length ? `<ol class="steps-ol">${v.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
        ${v.trapNote ? `<div class="trap-note"><strong>⚠️ ফাঁদ (${OPT_KEYS[v.trapIdx] || '?'}):</strong> ${esc(v.trapNote)}</div>` : ''}
      </div>
    `;
    return `
      <div class="q-stem">${esc(v.q)}</div>
      ${renderSvgBox(v.svg)}
      <div class="opts-list">
        ${v.opts.map((o, idx) => {
          const cls = !hide && idx === v.ans ? 'is-correct' : (!hide && idx === v.trapIdx ? 'is-trap' : '');
          const tag = !hide && idx === v.ans ? '<span class="badge green" style="margin-left:auto;">✓ উত্তর</span>'
            : (!hide && idx === v.trapIdx ? '<span class="badge amber" style="margin-left:auto;">⚠️ ফাঁদ</span>' : '');
          return `<div class="opt-row ${cls}"><span class="opt-key">${OPT_KEYS[idx]}</span><span style="flex:1;">${esc(o)}</span>${tag}</div>`;
        }).join('')}
      </div>
      <div class="card-foot">
        <button class="btn btn-exp btn-sm" onclick="app.openExp('drill','${c.id}',${vi})">📖 ব্যাখ্যা ও রিফ্লেক্স</button>
        <button class="btn btn-ai btn-sm" onclick="app.openAi('drill','${c.id}',${vi})">🤖 AI টিউটর</button>
        <button class="btn btn-ghost btn-sm" onclick="app.startSingleConceptDrill('${c.id}')">⚡ ৩৬ সে. ড্রিল</button>
      </div>
    `;
  }

  function renderConceptCard(c, num) {
    const ch = CH_MAP[c.chapterId];
    const vi = UI.dqActiveVar[c.id] || 0;
    const v = c.variants[vi] || c.variants[0];
    const hasPyq = c.variants.some(x => Boolean(x.pyq));
    return `
      <article id="card_${c.id}" class="card cv-card math-scope">
        <div class="meta-row">
          <span class="badge cyan">#${bn(num)}</span>
          <span class="badge">${esc(ch?.name || c.chapterId)}</span>
          <span class="badge amber">T${ch?.tier || c.tier || '2'}</span>
          ${hasPyq ? `<span class="badge green">🎯 PYQ যুক্ত</span>` : ''}
          ${v.pyq ? `<span class="badge purple">${esc(v.pyq)}</span>` : ''}
        </div>
        <div style="font-weight:700;font-size:14px;color:var(--accent);margin-bottom:7px;">${esc(c.title)}</div>
        <div class="v-tabs">
          ${c.variants.map((vr, idx) => `<button class="v-tab ${idx===vi?'active':''}" onclick="app.switchConceptVar('${c.id}',${idx})">${esc(vr.v || ('V'+(idx+1)))}${vr.pyq ? ' 🎯' : ''}</button>`).join('')}
        </div>
        ${renderVariantBody(c, v, vi)}
      </article>
    `;
  }

  function renderFlatVariantCard(c, v, vi, num) {
    const ch = CH_MAP[c.chapterId];
    return `
      <article class="card cv-card math-scope">
        <div class="meta-row">
          <span class="badge cyan">#${bn(num)} · ${esc(v.v || ('V'+(vi+1)))}</span>
          <span class="badge">${esc(ch?.name || c.chapterId)}</span>
          ${v.pyq ? `<span class="badge green">🎯 ${esc(v.pyq)}</span>` : ''}
        </div>
        <div style="font-weight:700;font-size:13.5px;color:var(--accent);margin-bottom:6px;">${esc(c.title)}</div>
        ${renderVariantBody(c, v, vi)}
      </article>
    `;
  }

  function startMockSession(title, rawItems, mins) {
    if (!rawItems.length) { toast('কোনো প্রশ্ন পাওয়া যায়নি'); return; }
    stopMockTimer();
    const items = rawItems.map(it => {
      const order = shuffle([0, 1, 2, 3]);
      return {
        kind: it.kind, id: it.id, vIdx: it.vIdx || 0, chapterId: it.chapterId, tag: it.tag || '',
        q: it.q, opts: order.map(i => it.opts[i]), ans: order.indexOf(it.ans),
        trapIdx: it.trapIdx != null ? order.indexOf(it.trapIdx) : -1,
        trapNote: it.trapNote || '', steps: it.steps || [], rule: it.rule || '', refId: it.refId || ''
      };
    });
    UI.mock = {
      title, items, idx: 0, answers: new Array(items.length).fill(-1),
      totalSec: mins * 60, secLeft: mins * 60, startedAt: Date.now(), finished: false, reportFilter: 'all'
    };
    UI.tab = 'mock';
    if (mins > 0) {
      UI.mockTimerId = setInterval(() => {
        if (!UI.mock || UI.mock.finished) { stopMockTimer(); return; }
        UI.mock.secLeft--;
        const clk = document.getElementById('mockClock');
        if (clk) clk.textContent = fmtClock(UI.mock.secLeft);
        if (UI.mock.secLeft <= 0) finishMock();
      }, 1000);
    }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function stopMockTimer() { if (UI.mockTimerId) { clearInterval(UI.mockTimerId); UI.mockTimerId = null; } }
  function fmtClock(sec) {
    const s = Math.max(0, sec);
    return bn(String(Math.floor(s / 60)).padStart(2, '0')) + ':' + bn(String(s % 60).padStart(2, '0'));
  }

  function renderActiveMock() {
    const m = UI.mock, item = m.items[m.idx], ch = CH_MAP[item.chapterId], chosen = m.answers[m.idx];
    const ansCount = m.answers.filter(x => x !== -1).length;
    return `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <div>
            <div style="font-weight:700;font-size:14.5px;">${esc(m.title)}</div>
            <div class="muted" style="font-size:12px;">উত্তর দিয়েছ: <span id="mockAnsCnt">${bn(ansCount)}</span>/${bn(m.items.length)} · −০.২৫ নেগেটিভ</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span id="mockClock" class="badge ${m.totalSec && m.secLeft < 120 ? 'red' : 'cyan'}" style="font-size:13.5px;padding:4px 9px;">${m.totalSec ? fmtClock(m.secLeft) : '∞'}</span>
            <button class="btn btn-red btn-sm" onclick="app.finishMock()">সাবমিট</button>
          </div>
        </div>
        <div class="nav-grid" id="mockNavGrid">
          ${m.items.map((_, i) => `<button class="nav-dot ${i===m.idx?'cur':''} ${m.answers[i]!==-1?'ans':''}" data-idx="${i}" onclick="app.mockGoto(${i})">${bn(i+1)}</button>`).join('')}
        </div>
      </div>
      <article class="card math-scope">
        <div class="meta-row">
          <span class="badge cyan">প্রশ্ন ${bn(m.idx+1)} / ${bn(m.items.length)}</span>
          <span class="badge">${esc(ch?.name || item.chapterId)}</span>
          ${item.tag ? `<span class="badge green">${esc(item.tag)}</span>` : ''}
        </div>
        <div class="q-stem">${esc(item.q)}</div>
        ${renderSvgBox(item.svg)}
        <div class="opts-list" id="mockOptsList">
          ${item.opts.map((o, oi) => `<button class="opt-row ${chosen===oi?'is-selected':''}" data-oi="${oi}" onclick="app.selectMockOpt(${oi})"><span class="opt-key">${OPT_KEYS[oi]}</span><span style="flex:1;">${esc(o)}</span></button>`).join('')}
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;">
          <button class="btn btn-ghost" style="flex:1;" ${m.idx===0?'disabled':''} onclick="app.mockGoto(${m.idx-1})">← আগের</button>
          <button class="btn btn-ghost" onclick="app.selectMockOpt(-1)">মুছো</button>
          ${m.idx < m.items.length - 1
            ? `<button class="btn btn-primary" style="flex:1;" onclick="app.mockGoto(${m.idx+1})">পরের →</button>`
            : `<button class="btn btn-green" style="flex:1;" onclick="app.finishMock()">🏁 সাবমিট করো</button>`}
        </div>
      </article>
    `;
  }

  function syncMockTabSelectionInPlace(oi) {
    const m = UI.mock;
    if (!m || m.finished) return;
    m.answers[m.idx] = (m.answers[m.idx] === oi) ? -1 : oi;
    const chosen = m.answers[m.idx];
    const list = document.getElementById('mockOptsList');
    if (list) list.querySelectorAll('.opt-row').forEach(btn => btn.classList.toggle('is-selected', Number(btn.dataset.oi) === chosen));
    const dot = document.querySelector(`#mockNavGrid .nav-dot[data-idx="${m.idx}"]`);
    if (dot) dot.classList.toggle('ans', chosen !== -1);
    const cnt = document.getElementById('mockAnsCnt');
    if (cnt) cnt.textContent = bn(m.answers.filter(x => x !== -1).length);
  }

  function finishMock() {
    const m = UI.mock;
    if (!m || m.finished) return;
    stopMockTimer();
    m.finished = true;
    let right = 0, wrong = 0, skip = 0;
    m.items.forEach((it, i) => {
      const a = m.answers[i];
      if (a === -1) skip++;
      else if (a === it.ans) { right++; clearMistake(it.kind, it.id, it.vIdx); }
      else { wrong++; recordMistake(it.kind, it.id, it.vIdx); }
    });
    const score = +(right - wrong * 0.25).toFixed(2);
    const spent = Math.round((Date.now() - m.startedAt) / 1000);
    m.summary = { right, wrong, skip, score, spent };
    S.mockHistory.unshift({ ts: Date.now(), title: m.title, total: m.items.length, right, wrong, skip, score, sec: spent });
    S.mockHistory = S.mockHistory.slice(0, 40);
    saveState(true);
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderMockReport() {
    const m = UI.mock, s = m.summary;
    const acc = (s.right + s.wrong) ? Math.round((s.right / (s.right + s.wrong)) * 100) : 0;
    const rf = m.reportFilter || 'all';
    const rows = m.items.map((it, i) => {
      const a = m.answers[i];
      return { it, i, a, status: a === -1 ? 'skip' : (a === it.ans ? 'right' : 'wrong') };
    }).filter(r => rf === 'all' || r.status === rf);

    return `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <div style="font-weight:700;font-size:16px;">🏁 মক রিপোর্ট — ${esc(m.title)}</div>
          <button class="btn btn-ghost btn-sm" onclick="app.exitMock()">← ফিরে যাও</button>
        </div>
        <div class="stat-grid">
          <div class="stat-tile"><div class="stat-val" style="color:var(--accent);">${bn(s.score)}/${bn(m.items.length)}</div><div class="stat-lbl">ACAS স্কোর</div></div>
          <div class="stat-tile"><div class="stat-val" style="color:var(--green);">${bn(s.right)} / ${bn(acc)}%</div><div class="stat-lbl">সঠিক · নির্ভুলতা</div></div>
          <div class="stat-tile"><div class="stat-val" style="color:var(--red);">${bn(s.wrong)} ভুল · ${bn(s.skip)} বাদ</div><div class="stat-lbl">সময়: ${fmtClock(s.spent)}</div></div>
        </div>
        <div class="chip-scroll" style="margin-bottom:0;">
          <button class="chip ${rf==='all'?'active':''}" onclick="app.setReportFilter('all')">সব (${bn(m.items.length)})</button>
          <button class="chip red ${rf==='wrong'?'active':''}" onclick="app.setReportFilter('wrong')">ভুল (${bn(s.wrong)})</button>
          <button class="chip amber ${rf==='skip'?'active':''}" onclick="app.setReportFilter('skip')">বাদ (${bn(s.skip)})</button>
        </div>
      </div>
      ${rows.map(({ it, i, a, status }) => `
        <article class="card cv-card math-scope">
          <div class="meta-row">
            <span class="badge cyan">#${bn(i+1)}</span>
            <span class="badge ${status==='right'?'green':status==='wrong'?'red':'amber'}">${status==='right'?'✓ সঠিক':status==='wrong'?'✗ ভুল (−০.২৫)':'⏭️ বাদ'}</span>
            <span class="badge">${esc(CH_MAP[it.chapterId]?.name || it.chapterId)}</span>
          </div>
          <div class="q-stem">${esc(it.q)}</div>
          ${renderSvgBox(it.svg)}
          <div class="opts-list">
            ${it.opts.map((o, oi) => `<div class="opt-row ${oi===it.ans?'is-correct':(oi===a&&a!==it.ans?'is-wrong':'')}"><span class="opt-key">${OPT_KEYS[oi]}</span><span style="flex:1;">${esc(o)}</span></div>`).join('')}
          </div>
          <div class="card-foot">
            <button class="btn btn-exp btn-sm" onclick="app.openExp('${it.kind}','${it.id}'${it.kind==='drill'?','+(it.vIdx||0):''})">📖 ব্যাখ্যা ও রিফ্লেক্স</button>
            <button class="btn btn-ai btn-sm" onclick="app.openAi('${it.kind}','${it.id}'${it.kind==='drill'?','+(it.vIdx||0):''})">🤖 AI টিউটর</button>
          </div>
        </article>
      `).join('')}
    `;
  }

  function buildDrillQueue() {
    const d = UI.drill;
    stopDrillTimer();
    let list = [];
    if (d.weakOnly) {
      for (const m of Object.values(S.mistakes)) {
        if (m.kind === 'drill' && DRILL_MAP[m.id]) list.push({ drillId: m.id, vIdx: m.vIdx || 0, isRetry: true });
      }
    } else {
      const pool = DATA.drills.filter(c => {
        const ch = CH_MAP[c.chapterId];
        if (d.paper !== 'all' && String(ch?.paper) !== d.paper) return false;
        if (d.ch !== 'all' && c.chapterId !== d.ch) return false;
        if (!matchTier(ch?.tier || '2', d.tier)) return false;
        if (d.pyqOnly && !c.variants.some(v => Boolean(v.pyq))) return false;
        return true;
      });
      list = shuffle(pool).map(c => {
        const pyqIdx = c.variants.findIndex(v => Boolean(v.pyq));
        return { drillId: c.id, vIdx: pyqIdx >= 0 ? pyqIdx : 0, isRetry: false };
      });
    }
    d.queue = list; d.idx = 0; d.answered = false; d.chosen = -1; d.stats = { ok: 0, miss: 0 };
    prepCurrentDrillItem();
  }
  function prepCurrentDrillItem() {
    const d = UI.drill;
    stopDrillTimer();
    d.answered = false; d.chosen = -1; d.secLeft = 36; d.optOrder = shuffle([0, 1, 2, 3]);
    if (!d.untimed && d.queue[d.idx]) {
      d.timerId = setInterval(() => {
        if (UI.tab !== 'drill' || d.answered) { stopDrillTimer(); return; }
        d.secLeft--;
        const fill = document.getElementById('drillTimerFill');
        const lbl = document.getElementById('drillTimerLbl');
        if (fill) { fill.style.width = Math.max(0, (d.secLeft / 36) * 100) + '%'; fill.className = 'timer-fill ' + (d.secLeft <= 8 ? 'danger' : d.secLeft <= 15 ? 'warn' : ''); }
        if (lbl) lbl.textContent = bn(Math.max(0, d.secLeft)) + ' সে.';
        if (d.secLeft <= 0) { stopDrillTimer(); answerDrill(-2); }
      }, 1000);
    }
  }
  function stopDrillTimer() { if (UI.drill.timerId) { clearInterval(UI.drill.timerId); UI.drill.timerId = null; } }
  function answerDrill(displayIdx) {
    const d = UI.drill;
    if (d.answered || !d.queue[d.idx]) return;
    stopDrillTimer();
    const cur = d.queue[d.idx], c = DRILL_MAP[cur.drillId], v = c.variants[cur.vIdx] || c.variants[0];
    const realChoice = displayIdx >= 0 ? d.optOrder[displayIdx] : -2;
    d.answered = true; d.chosen = displayIdx;
    const stat = S.drillSolved[c.id] || { ok: 0, miss: 0, lastTs: 0 };
    if (realChoice === v.ans) { d.stats.ok++; stat.ok++; clearMistake('drill', c.id, cur.vIdx); }
    else {
      d.stats.miss++; stat.miss++; recordMistake('drill', c.id, cur.vIdx);
      if (c.variants.length > 1) d.queue.splice(Math.min(d.idx + 3, d.queue.length), 0, { drillId: c.id, vIdx: (cur.vIdx + 1) % c.variants.length, isRetry: true });
    }
    stat.lastTs = Date.now(); S.drillSolved[c.id] = stat;
    saveState(true); render();
  }

  function renderDrillTab() {
    const d = UI.drill;
    let html = `
      <div class="card" style="padding:10px 11px;">
        <div class="chip-scroll">
          <button class="chip green ${d.pyqOnly?'active':''}" onclick="app.toggleDrillFilter('pyqOnly')">🎯 PYQ যুক্ত</button>
          <button class="chip amber ${d.tier==='all'?'active':''}" onclick="app.setDrillFilter('tier','all')">সব Tier</button>
          <button class="chip amber ${d.tier==='S'?'active':''}" onclick="app.setDrillFilter('tier','S')">🔥 Tier S</button>
          <button class="chip amber ${d.tier==='12'?'active':''}" onclick="app.setDrillFilter('tier','12')">⚡ T1+2</button>
          <button class="chip ${d.untimed?'active':''}" onclick="app.toggleDrillFilter('untimed')">${d.untimed?'∞ সময়হীন':'⏱️ ৩৬ সে.'}</button>
        </div>
        <div class="filter-grid" style="margin-bottom:0;">
          <select class="sel" onchange="app.setDrillFilter('paper',this.value)">
            <option value="all" ${d.paper==='all'?'selected':''}>সব পত্র</option>
            <option value="1" ${d.paper==='1'?'selected':''}>১ম পত্র</option>
            <option value="2" ${d.paper==='2'?'selected':''}>২য় পত্র</option>
          </select>
          <select class="sel" style="flex:1;" onchange="app.setDrillFilter('ch',this.value)">${chapterOptionsHtml(d.ch, d.paper)}</select>
        </div>
      </div>
    `;
    if (!d.queue.length || d.idx >= d.queue.length) {
      return html + `
        <div class="card" style="text-align:center;padding:28px 16px;">
          <div style="font-size:28px;margin-bottom:8px;">⚡</div>
          <div style="font-weight:700;font-size:16px;">${d.queue.length ? 'ড্রিল সেশন সম্পন্ন!' : 'এই ফিল্টারে কোনো ড্রিল নেই'}</div>
          ${d.queue.length ? `<div class="muted" style="margin:6px 0 12px;">সঠিক: ${bn(d.stats.ok)} · ভুল: ${bn(d.stats.miss)}</div>` : ''}
          <button class="btn btn-primary" onclick="app.restartDrill()">🔄 নতুন ৩৬ সে. ড্রিল শুরু করো</button>
        </div>
      `;
    }
    const cur = d.queue[d.idx], c = DRILL_MAP[cur.drillId], v = c.variants[cur.vIdx] || c.variants[0], ch = CH_MAP[c.chapterId];
    const correctDispIdx = d.optOrder.indexOf(v.ans), trapDispIdx = d.optOrder.indexOf(v.trapIdx);
    return html + `
      <div class="card math-scope">
        ${!d.untimed ? `
          <div class="timer-wrap">
            <div class="timer-head"><span>⚡ ৩৬ সে. স্প্রিন্ট (${bn(d.idx+1)}/${bn(d.queue.length)})</span><span id="drillTimerLbl" style="color:${d.secLeft<=8?'var(--red)':'var(--accent)'};">${bn(d.secLeft)} সে.</span></div>
            <div class="timer-track"><div id="drillTimerFill" class="timer-fill ${d.secLeft<=8?'danger':d.secLeft<=15?'warn':''}" style="width:${(d.secLeft/36)*100}%"></div></div>
          </div>
        ` : `<div class="muted" style="margin-bottom:8px;">∞ সময়হীন ড্রিল (${bn(d.idx+1)}/${bn(d.queue.length)})</div>`}
        <div class="meta-row">
          <span class="badge">${esc(ch?.name || c.chapterId)}</span>
          <span class="badge cyan">${esc(v.v || ('V'+(cur.vIdx+1)))}</span>
          ${cur.isRetry ? `<span class="badge amber">🔁 রি-অ্যাপ্লাই ভ্যারিয়েন্ট</span>` : ''}
          ${v.pyq ? `<span class="badge green">🎯 ${esc(v.pyq)}</span>` : ''}
          <span class="badge" style="margin-left:auto;">✓ ${bn(d.stats.ok)} · ✗ ${bn(d.stats.miss)}</span>
        </div>
        <div class="q-stem">${esc(v.q)}</div>
        ${renderSvgBox(v.svg)}
        <div class="opts-list">
          ${d.optOrder.map((origIdx, dispIdx) => {
            let cls = '', badge = '';
            if (d.answered) {
              if (dispIdx === correctDispIdx) { cls = 'is-correct'; badge = '<span class="badge green" style="margin-left:auto;">✓ সঠিক</span>'; }
              else if (dispIdx === d.chosen) { cls = 'is-wrong'; badge = '<span class="badge red" style="margin-left:auto;">✗ তোমার উত্তর</span>'; }
              else if (dispIdx === trapDispIdx) { cls = 'is-trap'; badge = '<span class="badge amber" style="margin-left:auto;">⚠️ ফাঁদ</span>'; }
            }
            return `<button class="opt-row ${cls}" ${d.answered?'disabled':''} onclick="app.answerDrill(${dispIdx})"><span class="opt-key">${OPT_KEYS[dispIdx]}</span><span style="flex:1;">${esc(v.opts[origIdx])}</span>${badge}</button>`;
          }).join('')}
        </div>
        ${d.answered ? `
          <div class="sol-box" style="padding:9px 11px;">
            <div style="font-weight:700;color:${d.chosen===correctDispIdx?'var(--green)':'var(--red)'};">
              ${d.chosen === correctDispIdx ? '✓ দারুণ! ৩৬ সেকেন্ডের মধ্যে সঠিক উত্তর!' : (d.chosen === -2 ? '⏱️ সময় শেষ! পরবর্তী ভ্যারিয়েন্ট কিউতে যোগ হয়েছে।' : '✗ ভুল হয়েছে — কনসেপ্ট ধরে রাখতে নতুন ভ্যারিয়েন্ট কিউতে যোগ হলো।')}
            </div>
          </div>
          <div style="display:flex;gap:7px;margin-top:10px;flex-wrap:wrap;">
            <button class="btn btn-exp btn-sm" onclick="app.openExp('drill','${c.id}',${cur.vIdx})">📖 ব্যাখ্যা ও রিফ্লেক্স</button>
            <button class="btn btn-ai btn-sm" onclick="app.openAi('drill','${c.id}',${cur.vIdx})">🤖 AI</button>
            <button class="btn btn-primary" style="flex:1;" onclick="app.nextDrill()">পরের প্রশ্ন (Enter) →</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function buildReflexQueue() {
    const r = UI.reflex, today = getStudyDay();
    if (r.focusId && SRS_MAP[r.focusId]) { r.queue = [SRS_MAP[r.focusId]]; r.idx = 0; r.revealed = false; return; }
    let pool = DATA.srs.filter(c => {
      const ch = CH_MAP[c.chapterId];
      if (r.paper !== 'all' && String(ch?.paper) !== r.paper) return false;
      if (r.ch !== 'all' && c.chapterId !== r.ch) return false;
      if (!matchTier(ch?.tier || '2', r.tier)) return false;
      const rec = S.srs[c.id];
      if (r.queueMode === 'due') return !rec || (rec.dueDay || 0) <= today;
      if (r.queueMode === 'new') return !rec || rec.reps === 0;
      return true;
    });
    const tRank = { S: 0, '1': 1, '2': 2, '3': 3 };
    pool.sort((a, b) => {
      const ta = tRank[CH_MAP[a.chapterId]?.tier || '2'] ?? 2, tb = tRank[CH_MAP[b.chapterId]?.tier || '2'] ?? 2;
      return ta !== tb ? ta - tb : (S.srs[a.id]?.dueDay || 0) - (S.srs[b.id]?.dueDay || 0);
    });
    r.queue = pool; r.idx = 0; r.revealed = false;
  }
  function rateReflex(rating) {
    const r = UI.reflex, card = r.queue[r.idx];
    if (!card) return;
    S.srs[card.id] = fsrsNext(S.srs[card.id], rating, card.id);
    saveState(true);
    if (rating === 1) r.queue.splice(Math.min(r.idx + 3, r.queue.length), 0, card);
    r.focusId = null; r.idx++; r.revealed = false;
    render();
  }
  function renderReflexTab() {
    const r = UI.reflex, card = r.queue[r.idx], daysLeft = getDaysUntilExam();
    let html = `
      <div class="card" style="padding:10px 11px;">
        <div class="chip-scroll">
          <button class="chip ${r.queueMode==='due'?'active':''}" onclick="app.setReflexFilter('queueMode','due')">বাকি (Due)</button>
          <button class="chip ${r.queueMode==='new'?'active':''}" onclick="app.setReflexFilter('queueMode','new')">নতুন</button>
          <button class="chip ${r.queueMode==='all'?'active':''}" onclick="app.setReflexFilter('queueMode','all')">সব (${bn(DATA.srs.length)})</button>
          <button class="chip amber ${r.tier==='S'?'active':''}" onclick="app.setReflexFilter('tier',r.tier==='S'?'all':'S')">🔥 Tier S</button>
          <button class="chip ${r.blind?'active':''}" onclick="app.toggleBlind()" title="শর্টকাট: H">🕶️ ব্লাইন্ড (H)</button>
        </div>
        <div class="filter-grid" style="margin-bottom:0;">
          <select class="sel" onchange="app.setReflexFilter('paper',this.value)">
            <option value="all" ${r.paper==='all'?'selected':''}>সব পত্র</option>
            <option value="1" ${r.paper==='1'?'selected':''}>১ম পত্র</option>
            <option value="2" ${r.paper==='2'?'selected':''}>২য় পত্র</option>
          </select>
          <select class="sel" style="flex:1;" onchange="app.setReflexFilter('ch',this.value)">${chapterOptionsHtml(r.ch, r.paper)}</select>
        </div>
      </div>
    `;
    if (!card) {
      return html + `
        <div class="card" style="text-align:center;padding:28px 16px;">
          <div style="font-size:30px;margin-bottom:8px;">🎉</div>
          <div style="font-weight:700;font-size:16px;">আজকের সব রিফ্লেক্স কার্ড শেষ!</div>
          <div class="muted" style="margin:6px 0 12px;">পরীক্ষার বাকি ${bn(daysLeft)} দিন · FSRS ইন্টারভাল অটো-ক্যাপড</div>
          <button class="btn btn-primary" onclick="app.setReflexFilter('queueMode','all')">সব কার্ড প্র্যাকটিস করো</button>
        </div>
      `;
    }
    const ch = CH_MAP[card.chapterId], rec = S.srs[card.id];
    const p1 = fsrsNext(rec, 1, card.id), p2 = fsrsNext(rec, 2, card.id), p3 = fsrsNext(rec, 3, card.id), p4 = fsrsNext(rec, 4, card.id);
    const pct = Math.round(((r.idx + 1) / Math.max(1, r.queue.length)) * 100);
    const linkedDrill = DRILL_MAP[card.drillId];
    const stateLbl = !rec || rec.reps === 0 ? 'নতুন' : (rec.lapses >= 2 ? `ল্যাপ্স ×${bn(rec.lapses)}` : `রিভিউ ×${bn(rec.reps)}`);
    const stateCls = !rec || rec.reps === 0 ? 'cyan' : (rec.lapses >= 2 ? 'red' : 'green');
    const symsHtml = Array.isArray(card.symbols) && card.symbols.length ? `
      <div class="sym-section">
        <div class="ctx-hd">🔤 প্রতীকের মানে ও একক</div>
        <div class="sym-grid">
          ${card.symbols.map(s => `
            <div class="sym-row">
              <span class="sym-chip">${esc(s.sym || '')}</span>
              <span class="sym-meaning">${esc(s.meaning || '')}</span>
              ${s.unit ? `<span class="sym-unit">${esc(s.unit)}</span>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';
    const relLine = [card.related, card.note].filter(Boolean).join(' · ');
    return html + `
      <div class="srs-card math-scope">
        <div class="srs-prog-track"><div class="srs-prog-fill" style="width:${pct}%"></div></div>
        <div>
          <div class="meta-row" style="margin-top:4px;">
            <span class="badge cyan">${bn(r.idx+1)} / ${bn(r.queue.length)}</span>
            ${!r.blind ? `<span class="badge">${esc(ch?.name || card.chapterId)}</span>` : `<span class="badge purple">🕶️ ব্লাইন্ড মোড</span>`}
            ${!r.blind && card.tag ? `<span class="badge amber">${esc(card.tag)}</span>` : ''}
            <span class="badge ${stateCls}" style="margin-left:auto;">${stateLbl}</span>
          </div>
          <div class="srs-cue-box" ${!r.revealed ? 'onclick="app.revealReflex()"' : ''}>
            <div class="srs-cue-kicker">
              <span>${!r.blind && linkedDrill?.subtopic ? esc(linkedDrill.subtopic) : 'রিফ্লেক্স প্রশ্ন'}</span>
              <span>ক্যাপ: ${bn(daysLeft)} দি.</span>
            </div>
            <div class="srs-cue">${esc(card.cue)}</div>
            ${!r.revealed ? `<div class="srs-tap-hint">👆 মনে মনে উত্তর ভাবো, তারপর ট্যাপ করো বা Space চাপো</div>` : ''}
          </div>
          ${r.revealed ? `
            <div class="srs-ans">
              <div class="srs-hero-ans">
                <span class="srs-hero-lbl">✓ মূল সূত্র / উত্তর</span>
                <div>${esc(card.answer)}</div>
              </div>
              ${renderSvgBox(card.svg, 'srs-svg')}
              ${symsHtml}
              ${card.when ? `<div class="ctx-box when"><strong class="ctx-tag">🎯 কখন বসবে:</strong> ${esc(card.when)}</div>` : ''}
              ${card.example ? `<div class="ctx-box ex"><strong class="ctx-tag">⚡ ৩৬-সে. উদাহরণ:</strong> ${esc(card.example)}</div>` : ''}
              ${relLine ? `<div class="ctx-box rel"><strong class="ctx-tag">🔗 বিকল্প ও নোট:</strong> ${esc(relLine)}</div>` : ''}
              ${card.trap ? `<div class="trap-note" style="margin-top:0;"><strong>⚠️ পরীক্ষার ফাঁদ:</strong> ${esc(card.trap)}</div>` : ''}
            </div>
          ` : ''}
        </div>
        <div style="margin-top:14px;">
          ${!r.revealed ? `<button class="btn btn-primary btn-block" onclick="app.revealReflex()">👁️ উত্তর ও সূত্র-ব্যাখ্যা দেখো (Space)</button>` : `
            <div class="rate-dock">
              <button class="rate-btn r1" onclick="app.rateReflex(1)">১ আবার<span>${fmtIvl(p1.intervalDays)}</span></button>
              <button class="rate-btn r2" onclick="app.rateReflex(2)">২ কঠিন<span>${fmtIvl(p2.intervalDays)}</span></button>
              <button class="rate-btn r3" onclick="app.rateReflex(3)">৩ ভালো<span>${fmtIvl(p3.intervalDays)}</span></button>
              <button class="rate-btn r4" onclick="app.rateReflex(4)">৪ সহজ<span>${fmtIvl(p4.intervalDays)}</span></button>
            </div>
            <div class="card-foot" style="margin-top:10px;">
              <button class="btn btn-ai btn-sm" onclick="app.openAi('srs','${card.id}')">🤖 AI টিউটর</button>
              <button class="btn btn-green btn-sm" onclick="app.jumpToLinkedDrill('${card.drillId}')">⚡ V1/V2/V3 ড্রিল →</button>
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderWeakTab() {
    const pyqM = Object.values(S.mistakes).filter(m => m.kind === 'pyq' && PYQ_MAP[m.id]);
    const drillM = Object.values(S.mistakes).filter(m => m.kind === 'drill' && DRILL_MAP[m.id]);
    const leeches = getLeechSrsIds().map(id => SRS_MAP[id]).filter(Boolean);
    const total = pyqM.length + drillM.length + leeches.length, f = UI.weakFilter;
    let html = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:9px;">
          <div>
            <div style="font-weight:700;font-size:15.5px;">🩸 দুর্বল ও ল্যাপ্স ব্যাংক (${bn(total)})</div>
            <div class="muted" style="font-size:12px;">সঠিক উত্তর দিলেই অটো-ক্লিয়ার হয়ে যাবে</div>
          </div>
          ${drillM.length ? `<button class="btn btn-red btn-sm" onclick="app.startWeakDrill()">⚡ দুর্বল ড্রিল (${bn(drillM.length)})</button>` : ''}
        </div>
        <div class="chip-scroll" style="margin-bottom:0;">
          <button class="chip ${f==='all'?'active':''}" onclick="app.setWeakFilter('all')">সব (${bn(total)})</button>
          <button class="chip red ${f==='pyq'?'active':''}" onclick="app.setWeakFilter('pyq')">PYQ ভুল (${bn(pyqM.length)})</button>
          <button class="chip amber ${f==='drill'?'active':''}" onclick="app.setWeakFilter('drill')">ড্রিল ভুল (${bn(drillM.length)})</button>
          <button class="chip ${f==='srs'?'active':''}" onclick="app.setWeakFilter('srs')">রিফ্লেক্স ল্যাপ্স (${bn(leeches.length)})</button>
        </div>
      </div>
    `;
    if (!total) return html + `<div class="card" style="text-align:center;padding:30px 16px;"><div style="font-size:30px;margin-bottom:8px;">✨</div><div style="font-weight:700;">এখন কোনো দুর্বল আইটেম নেই!</div><div class="muted" style="margin-top:4px;">মক, ৩৬ সে. ড্রিল বা রিফ্লেক্সে ভুল হলে স্বয়ংক্রিয়ভাবে এখানে জমা হবে।</div></div>`;
    if ((f === 'all' || f === 'pyq') && pyqM.length) {
      html += `<div class="muted" style="margin:6px 2px;">🏛️ ভুল হওয়া PYQ (${bn(pyqM.length)})</div>`;
      html += pyqM.map(m => { const q = PYQ_MAP[m.id]; return `<div class="card cv-card math-scope"><div class="meta-row"><span class="badge red">ভুল ${bn(m.wrongCount)} বার</span><span class="badge green">${esc(q.tag || q.year)}</span><span class="badge">${esc(CH_MAP[q.chapterId]?.name || q.chapterId)}</span></div><div class="q-stem">${esc(q.q)}</div><div style="color:var(--green);font-weight:600;margin-bottom:6px;">✓ উত্তর: ${esc(q.opts[q.ans])}</div><div class="card-foot"><button class="btn btn-ghost btn-sm" onclick="app.clearWeakItem('pyq','${q.id}',0)">✓ আয়ত্ত হয়েছে</button><button class="btn btn-ai btn-sm" onclick="app.openAi('pyq','${q.id}')">🤖 AI</button></div></div>`; }).join('');
    }
    if ((f === 'all' || f === 'drill') && drillM.length) {
      html += `<div class="muted" style="margin:6px 2px;">⚡ ভুল হওয়া ড্রিল ভ্যারিয়েন্ট (${bn(drillM.length)})</div>`;
      html += drillM.map(m => { const c = DRILL_MAP[m.id], v = c.variants[m.vIdx] || c.variants[0]; return `<div class="card cv-card math-scope"><div class="meta-row"><span class="badge amber">ভুল ${bn(m.wrongCount)} বার</span><span class="badge cyan">${esc(v.v || 'V1')}</span><span class="badge">${esc(CH_MAP[c.chapterId]?.name || c.chapterId)}</span></div><div class="q-stem">${esc(v.q)}</div>${renderSvgBox(v.svg)}<div style="color:var(--green);font-weight:600;margin-bottom:6px;">✓ উত্তর: ${esc(v.opts[v.ans])}</div><div class="card-foot"><button class="btn btn-ghost btn-sm" onclick="app.clearWeakItem('drill','${c.id}',${m.vIdx})">✓ আয়ত্ত হয়েছে</button><button class="btn btn-primary btn-sm" onclick="app.startSingleConceptDrill('${c.id}')">⚡ আবার ড্রিল</button></div></div>`; }).join('');
    }
    if ((f === 'all' || f === 'srs') && leeches.length) {
      html += `<div class="muted" style="margin:6px 2px;">🧠 রিফ্লেক্স ল্যাপ্স (${bn(leeches.length)})</div>`;
      html += leeches.map(s => `<div class="card cv-card math-scope"><div class="meta-row"><span class="badge red">ল্যাপ্স ${bn(S.srs[s.id]?.lapses || 1)}</span><span class="badge">${esc(CH_MAP[s.chapterId]?.name || s.chapterId)}</span></div><div style="font-weight:700;margin-bottom:4px;">${esc(s.cue)}</div><div style="color:var(--green);font-weight:600;margin-bottom:6px;">➜ ${esc(s.answer)}</div><div class="card-foot"><button class="btn btn-primary btn-sm" onclick="app.jumpToReflex('${s.id}')">🧠 রিফ্লেক্সে রিভিউ</button><button class="btn btn-ghost btn-sm" onclick="app.jumpToLinkedDrill('${s.drillId}')">⚡ লিংকড ড্রিল</button></div></div>`).join('');
    }
    return html;
  }

  function openAi(kind, id, vIdx = 0) {
    let key = `${kind}:${id}:${vIdx}`, preview = '';
    let ctxObj = { subject: 'HSC Physics — Agri Cluster (ACAS 2026-27), 20 MCQ, 36s/Q, no-calculator' };
    if (kind === 'pyq' && PYQ_MAP[id]) {
      const q = PYQ_MAP[id]; preview = q.q;
      ctxObj = { ...ctxObj, type: 'Agri PYQ', tag: q.tag, question: q.q, options: q.opts, correctAnswer: q.opts[q.ans], steps: q.steps, trapNote: q.trapNote };
    } else if (kind === 'drill' && DRILL_MAP[id]) {
      const c = DRILL_MAP[id], v = c.variants[vIdx] || c.variants[0]; preview = `${c.title}: ${v.q}`;
      ctxObj = { ...ctxObj, type: '36s Physics Drill', concept: c.title, question: v.q, options: v.opts, correctAnswer: v.opts[v.ans], steps: v.steps, trapNote: v.trapNote };
    } else if (kind === 'srs' && SRS_MAP[id]) {
      const s = SRS_MAP[id]; preview = s.cue;
      ctxObj = { ...ctxObj, type: 'Reflex Card', cue: s.cue, answer: s.answer, note: s.note, trap: s.trap };
    }
    UI.aiKey = key; UI.aiCtx = ctxObj;
    document.getElementById('aiContextPreview').textContent = preview;
    const prompts = ['৩৬ সেকেন্ডে ক্যালকুলেটর ছাড়া কীভাবে করব?', 'ফাঁদ (Trap) অপশনটা কেন ভুল?', 'এই সূত্রটা মনে রাখার শর্টকাট দাও'];
    document.getElementById('aiQuickRow').innerHTML = prompts.map(p => `<button class="chip" onclick="app.sendAi('${esc(p)}')">${esc(p)}</button>`).join('');
    renderAiLog(); openModal('aiModal'); renderMathEl(document.getElementById('aiModal'));
  }
  function renderAiLog() {
    const log = document.getElementById('aiChatLog'), hist = S.cardChats[UI.aiKey] || [];
    if (!hist.length) { log.innerHTML = `<div class="muted" style="text-align:center;padding:14px;">এই প্রশ্ন বা সূত্র নিয়ে যেকোনো প্রশ্ন করো — বাংলায় ৩৬-সেকেন্ড শর্টকাট ব্যাখ্যা পাবে।</div>`; return; }
    log.innerHTML = hist.map(m => `<div class="chat-msg ${m.role === 'user' ? 'user' : 'ai'}">${esc(m.content).replace(/\n/g, '<br>')}</div>`).join('');
    renderMathEl(log); log.scrollTop = log.scrollHeight;
  }
  async function sendAi(presetText) {
    if (UI.aiBusy || !UI.aiKey) return;
    const inp = document.getElementById('aiInput'), text = (presetText || inp.value || '').trim();
    if (!text) return;
    if (!presetText) inp.value = '';
    const hist = S.cardChats[UI.aiKey] || [];
    hist.push({ role: 'user', content: text }); S.cardChats[UI.aiKey] = hist; UI.aiBusy = true;
    renderAiLog();
    const log = document.getElementById('aiChatLog');
    log.insertAdjacentHTML('beforeend', `<div class="chat-msg ai muted">🤖 ভাবছে (Gemini 3.8 Flash)...</div>`);
    log.scrollTop = log.scrollHeight;
    try {
      const res = await fetch(`${WORKER_URL}/ai/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: UI.aiCtx, messages: hist.slice(-6), forceLesson: false })
      });
      const data = await res.json();
      hist.push({ role: 'assistant', content: data.ok ? (data.reply || 'উত্তর তৈরি হয়নি।') : ('ত্রুটি: ' + (data.error || 'সার্ভার সাড়া দিচ্ছে না')) });
      S.cardChats[UI.aiKey] = hist.slice(-12); saveState(true);
    } catch (_) {
      hist.push({ role: 'assistant', content: 'ইন্টারনেট সংযোগ চেক করো এবং আবার চেষ্টা করো।' });
    } finally { UI.aiBusy = false; renderAiLog(); }
  }

  function openExp(kind, id, vIdx = 0) {
    let qText = '', ansText = '', rule = '', steps = [], trapNote = '', trapKey = '', keyConflict = '', refId = '', title = '📖 সমাধান ও রিফ্লেক্স';
    if (kind === 'pyq' && PYQ_MAP[id]) {
      const q = PYQ_MAP[id];
      qText = q.q;
      ansText = `${OPT_KEYS[q.ans] || ''}) ${q.opts[q.ans] || ''}`;
      rule = q.rule || '';
      steps = Array.isArray(q.steps) ? q.steps : [];
      trapNote = q.trapNote || '';
      trapKey = OPT_KEYS[q.trapIdx] || '';
      keyConflict = q.keyConflict || '';
      refId = q.refId || '';
      title = `📖 সমাধান — ${q.tag || q.yearBn || 'PYQ'}`;
    } else if (kind === 'drill' && DRILL_MAP[id]) {
      const c = DRILL_MAP[id], v = c.variants[vIdx] || c.variants[0];
      qText = v.q;
      ansText = `${OPT_KEYS[v.ans] || ''}) ${v.opts[v.ans] || ''}`;
      steps = Array.isArray(v.steps) ? v.steps : [];
      trapNote = v.trapNote || '';
      trapKey = OPT_KEYS[v.trapIdx] || '';
      refId = c.refId || '';
      title = `📖 সমাধান — ${c.title || v.v || 'ড্রিল'}`;
    } else {
      return;
    }
    const titleEl = document.getElementById('expModalTitle');
    const bodyEl = document.getElementById('expModalBody');
    const footEl = document.getElementById('expModalFoot');
    if (titleEl) titleEl.textContent = title;
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="exp-q-box">${esc(qText)}</div>
        <div class="exp-ans-pill"><span class="badge green">✓ উত্তর</span><span style="flex:1;">${esc(ansText)}</span></div>
        <div class="sol-box" style="margin-top:0;">
          ${rule ? `<div style="margin-bottom:6px;"><span class="badge cyan">সূত্র</span> ${esc(rule)}</div>` : ''}
          ${steps.length ? `<ol class="steps-ol">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : '<div class="muted">ধাপভিত্তিক ব্যাখ্যা নিচের রিফ্লেক্স কার্ডে দেখো।</div>'}
          ${trapNote ? `<div class="trap-note"><strong>⚠️ ফাঁদ${trapKey ? ` (${trapKey})` : ''}:</strong> ${esc(trapNote)}</div>` : ''}
          ${keyConflict ? `<div class="conflict-note"><strong>⚖️ বই-কী নোট:</strong> ${esc(keyConflict)}</div>` : ''}
        </div>
        ${renderReflexDrawerHtml(refId)}
      `;
    }
    if (footEl) {
      const aiArgs = kind === 'drill' ? `'drill','${id}',${vIdx}` : `'pyq','${id}'`;
      footEl.innerHTML = `
        <button class="btn btn-ai btn-sm" onclick="closeModal('expModal');app.openAi(${aiArgs})">🤖 AI টিউটর</button>
        <button class="btn btn-ghost btn-sm" onclick="closeModal('expModal')">বন্ধ করো</button>
      `;
    }
    openModal('expModal');
    renderMathEl(document.getElementById('expModal'));
  }

  function openModal(id) { document.getElementById(id)?.classList.add('open'); }
  window.closeModal = function(id) { document.getElementById(id)?.classList.remove('open'); };

  function openSyncModal() {
    document.getElementById('phoneInput').value = S.phone || '';
    document.getElementById('examDateInput').value = S.examDate || '2027-04-10';
    const box = document.getElementById('syncStatusBox');
    if (S.phone) {
      const blocked = S.kvBlockedUntil && Date.now() < S.kvBlockedUntil;
      box.innerHTML = blocked
        ? `⚠️ আজকের ক্লাউড কোটা শেষ — ডেটা ফোনে নিরাপদ আছে, ভোর ৬টায় (00:00 UTC) অটো-সিঙ্ক হবে।`
        : `✅ যুক্ত নম্বর: <strong>${esc(S.phone)}</strong> (আইসোলেটেড কী: <code>${KV_PREFIX}${S.phone.slice(-4)}</code>)`;
    } else box.textContent = 'এখনো কোনো মোবাইল নম্বর যুক্ত হয়নি। ডেটা শুধু এই ব্রাউজারে সেভ আছে।';
    openModal('syncModal');
  }

  function render() {
    const main = document.getElementById('appMain');
    if (!main) return;
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === UI.tab));
    if (UI.tab !== 'drill') stopDrillTimer();
    main.innerHTML = UI.tab === 'mock' ? renderMockTab() : UI.tab === 'drill' ? renderDrillTab() : UI.tab === 'reflex' ? renderReflexTab() : renderWeakTab();
    renderMathChunked(main); updateBadges();
  }

  const debouncedPyqSearch = debounce((val) => { UI.pyqQuery = val; UI.pyqLimit = 20; render(); const el = document.getElementById('pyqSearchInp'); if (el) { el.focus(); el.setSelectionRange(val.length, val.length); } }, 260);
  const debouncedDqSearch = debounce((val) => { UI.dqQuery = val; UI.dqLimit = 20; render(); const el = document.getElementById('dqSearchInp'); if (el) { el.focus(); el.setSelectionRange(val.length, val.length); } }, 260);

  window.app = {
    setQbSource(src) { UI.qbSource = src; render(); },
    toggleBuilder() { UI.builderOpen = !UI.builderOpen; render(); },
    setMb(k, v) { UI[k] = v; if (k === 'mbPaper') UI.mbCh = 'all'; render(); },
    setMbPreset(cnt, mins) { UI.mbCount = cnt; UI.mbMins = mins; render(); },
    onStatsToggle(open) { UI.statsOpen = open; },
    toggleHideAns() { UI.hideAns = !UI.hideAns; render(); },
    setPyqYear(y) { UI.pyqYear = y; UI.pyqLimit = 20; render(); },
    setPyqFilter(k, v) { UI[k] = v; if (k === 'pyqPaper') UI.pyqCh = 'all'; UI.pyqLimit = 20; render(); },
    onPyqSearch(v) { debouncedPyqSearch(v); },
    morePyq() { UI.pyqLimit += 20; render(); },
    setDq(k, v) { UI[k] = v; if (k === 'dqPaper') UI.dqCh = 'all'; UI.dqLimit = 20; render(); },
    toggleDqPyq() { UI.dqPyqOnly = !UI.dqPyqOnly; UI.dqLimit = 20; render(); },
    onDqSearch(v) { debouncedDqSearch(v); },
    moreDq() { UI.dqLimit += 20; render(); },
    switchConceptVar(cid, vi) { UI.dqActiveVar[cid] = vi; render(); },
    jumpChapter(chId) {
      if (UI.qbSource === 'pyq') { UI.pyqCh = chId; UI.pyqYear = 'all'; UI.pyqQuery = ''; UI.pyqLimit = 20; }
      else { UI.dqCh = chId; UI.dqQuery = ''; UI.dqLimit = 20; }
      render(); document.getElementById('qbFeedAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    jumpChapterYear(chId, yr) {
      UI.qbSource = 'pyq'; UI.pyqCh = chId; UI.pyqYear = yr; UI.pyqQuery = ''; UI.pyqLimit = 20;
      render(); document.getElementById('qbFeedAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    jumpSubtopic(chId, kw) {
      if (UI.qbSource === 'pyq') { UI.pyqCh = chId; UI.pyqYear = 'all'; UI.pyqQuery = kw; UI.pyqLimit = 20; }
      else { UI.dqCh = chId; UI.dqQuery = kw; UI.dqLimit = 20; }
      render(); document.getElementById('qbFeedAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    jumpChapterDrills(chId) {
      UI.qbSource = 'drill'; UI.dqCh = chId; UI.dqPaper = 'all'; UI.dqTier = 'all'; UI.dqQuery = ''; UI.dqLimit = 20;
      render(); document.getElementById('qbFeedAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    launchDrillFromFilter() {
      UI.drill.paper = UI.dqPaper; UI.drill.ch = UI.dqCh; UI.drill.tier = UI.dqTier;
      UI.drill.pyqOnly = UI.dqPyqOnly; UI.drill.weakOnly = false; UI.tab = 'drill';
      buildDrillQueue(); render();
    },
    startSingleConceptDrill(drillId) {
      const c = DRILL_MAP[drillId]; if (!c) return;
      UI.tab = 'drill'; UI.drill.weakOnly = false;
      UI.drill.queue = c.variants.map((_, vi) => ({ drillId: c.id, vIdx: vi, isRetry: false }));
      UI.drill.idx = 0; UI.drill.stats = { ok: 0, miss: 0 }; prepCurrentDrillItem(); render();
    },
    startYearMock(yr) {
      const items = DATA.pyq.filter(q => q.yearKey === yr).map(q => ({ ...q, kind: 'pyq' }));
      const label = yr === 'pre' ? 'প্রাক-গুচ্ছ কামব্যাক PYQ' : `ACAS ${DATA.analytics?.acasYearsBn?.[yr] || yr}`;
      startMockSession(label, items, Math.max(6, Math.round(items.length * 0.6)));
    },
    startAllAcasMock() {
      startMockSession('সব ACAS PYQ র্যান্ডম মক', shuffle(DATA.pyq.filter(q => !q.isPreCluster)).slice(0, 20).map(q => ({ ...q, kind: 'pyq' })), 12);
    },
    startFilteredPyqMock() {
      const items = shuffle(getFilteredPyqs()).slice(0, 20).map(q => ({ ...q, kind: 'pyq' }));
      startMockSession('ফিল্টার্ড PYQ মক', items, Math.max(3, Math.round(items.length * 0.6)));
    },
    startCustomMock() {
      let pool = [];
      if (UI.mbSource === 'pyq' || UI.mbSource === 'mixed') {
        for (const q of DATA.pyq) {
          const ch = CH_MAP[q.chapterId];
          if (UI.mbPaper !== 'all' && String(ch?.paper) !== UI.mbPaper) continue;
          if (UI.mbCh !== 'all' && q.chapterId !== UI.mbCh) continue;
          if (!matchTier(ch?.tier || '2', UI.mbTier)) continue;
          pool.push({ ...q, kind: 'pyq' });
        }
      }
      if (UI.mbSource === 'drill' || UI.mbSource === 'mixed') {
        for (const c of DATA.drills) {
          const ch = CH_MAP[c.chapterId];
          if (UI.mbPaper !== 'all' && String(ch?.paper) !== UI.mbPaper) continue;
          if (UI.mbCh !== 'all' && c.chapterId !== UI.mbCh) continue;
          if (!matchTier(ch?.tier || '2', UI.mbTier)) continue;
          const v = c.variants[Math.floor(Math.random() * c.variants.length)];
          pool.push({ kind: 'drill', id: c.id, vIdx: c.variants.indexOf(v), chapterId: c.chapterId, tag: v.pyq || v.v || 'Drill', q: v.q, svg: v.svg || null, opts: v.opts, ans: v.ans, trapIdx: v.trapIdx, trapNote: v.trapNote, steps: v.steps, refId: c.refId });
        }
      }
      const picked = shuffle(pool).slice(0, UI.mbCount);
      startMockSession(`কাস্টম মক (${bn(picked.length)} প্রশ্ন)`, picked, UI.mbMins);
    },
    mockGoto(i) { if (!UI.mock || i < 0 || i >= UI.mock.items.length) return; UI.mock.idx = i; render(); },
    selectMockOpt(oi) { syncMockTabSelectionInPlace(oi); },
    finishMock,
    setReportFilter(f) { if (UI.mock) { UI.mock.reportFilter = f; render(); } },
    exitMock() { stopMockTimer(); UI.mock = null; render(); },
    setDrillFilter(k, v) { UI.drill[k] = v; if (k === 'paper') UI.drill.ch = 'all'; UI.drill.weakOnly = false; buildDrillQueue(); render(); },
    toggleDrillFilter(k) { UI.drill[k] = !UI.drill[k]; UI.drill.weakOnly = false; buildDrillQueue(); render(); },
    restartDrill() { buildDrillQueue(); render(); },
    answerDrill,
    nextDrill() { UI.drill.idx++; prepCurrentDrillItem(); render(); },
    setReflexFilter(k, v) { UI.reflex[k] = v; if (k === 'paper') UI.reflex.ch = 'all'; UI.reflex.focusId = null; buildReflexQueue(); render(); },
    toggleBlind() { UI.reflex.blind = !UI.reflex.blind; render(); },
    revealReflex() { UI.reflex.revealed = true; render(); },
    rateReflex,
    openExp,
    jumpToReflex(srsId) { closeModal('expModal'); UI.tab = 'reflex'; UI.reflex.focusId = srsId; buildReflexQueue(); render(); },
    jumpToLinkedDrill(drillId) {
      const c = DRILL_MAP[drillId]; if (!c) return;
      UI.tab = 'mock'; UI.qbSource = 'drill'; UI.dqView = 'concept'; UI.dqPaper = 'all';
      UI.dqCh = c.chapterId; UI.dqTier = 'all'; UI.dqPyqOnly = false; UI.dqQuery = c.title; UI.dqLimit = 20;
      render();
      setTimeout(() => document.getElementById('card_' + drillId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    },
    setWeakFilter(f) { UI.weakFilter = f; render(); },
    clearWeakItem(kind, id, vIdx) { clearMistake(kind, id, vIdx); render(); toast('আয়ত্ত তালিকায় সরানো হয়েছে'); },
    startWeakDrill() { UI.drill.weakOnly = true; UI.tab = 'drill'; buildDrillQueue(); render(); },
    openAi,
    sendAi
  };

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (document.querySelector('.modal-backdrop.open')) return;
    if (UI.tab === 'mock' && UI.mock && !UI.mock.finished) {
      if (['1','2','3','4'].includes(e.key)) syncMockTabSelectionInPlace(Number(e.key) - 1);
      else if (e.key === 'ArrowRight') app.mockGoto(UI.mock.idx + 1);
      else if (e.key === 'ArrowLeft') app.mockGoto(UI.mock.idx - 1);
    } else if (UI.tab === 'drill') {
      if (!UI.drill.answered && ['1','2','3','4'].includes(e.key)) answerDrill(Number(e.key) - 1);
      else if (UI.drill.answered && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); app.nextDrill(); }
    } else if (UI.tab === 'reflex') {
      if (e.key.toLowerCase() === 'h') app.toggleBlind();
      else if (!UI.reflex.revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); app.revealReflex(); }
      else if (UI.reflex.revealed && ['1','2','3','4'].includes(e.key)) rateReflex(Number(e.key));
    }
  });

  async function boot() {
    if (S.theme === 'light') document.documentElement.classList.add('light');
    updateSyncPill();
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab;
        if (nextTab === UI.tab) return;
        UI.tab = nextTab;
        if (nextTab === 'drill' && !UI.drill.queue.length) buildDrillQueue();
        if (nextTab === 'reflex' && !UI.reflex.queue.length) buildReflexQueue();
        render(); window.scrollTo({ top: 0 });
      });
    });
    document.getElementById('themeBtn').addEventListener('click', () => {
      document.documentElement.classList.toggle('light');
      S.theme = document.documentElement.classList.contains('light') ? 'light' : 'dark';
      document.getElementById('themeBtn').textContent = S.theme === 'light' ? '🌙' : '☀️';
      saveState(false);
    });
    document.getElementById('themeBtn').textContent = S.theme === 'light' ? '🌙' : '☀️';
    document.getElementById('syncBtn').addEventListener('click', openSyncModal);
    document.getElementById('savePhoneBtn').addEventListener('click', async () => {
      const norm = normalizePhone(document.getElementById('phoneInput').value);
      if (!norm) { toast('সঠিক ১১-অঙ্কের মোবাইল নম্বর দাও'); return; }
      S.phone = norm; saveState(false); updateSyncPill();
      toast('নম্বর যুক্ত হয়েছে, সিঙ্ক হচ্ছে...');
      await pullCloud(); await pushCloud(false); openSyncModal();
    });
    document.getElementById('syncNowBtn').addEventListener('click', async () => {
      if (!S.phone) { toast('আগে মোবাইল নম্বর যুক্ত করো'); return; }
      await pullCloud();
      const ok = await pushCloud(false);
      toast(ok ? '✅ ক্লাউড সিঙ্ক সম্পন্ন' : 'লোকাল সেভ আছে (ক্লাউড পরে সিঙ্ক হবে)');
    });
    document.getElementById('examDateInput').addEventListener('change', (e) => {
      if (e.target.value) { S.examDate = e.target.value; saveState(true); toast('পরীক্ষার তারিখ আপডেট হয়েছে'); }
    });
    document.getElementById('aiSendBtn').addEventListener('click', () => sendAi());
    document.getElementById('aiInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendAi(); });

    try {
      const [pyqRes, drillRes, srsRes] = await Promise.all([fetch('./data/pyq.json'), fetch('./data/drills.json'), fetch('./data/srs.json')]);
      const [pyqJson, drillJson, srsJson] = await Promise.all([pyqRes.json(), drillRes.json(), srsRes.json()]);
      DATA.pyq = pyqJson.items || []; DATA.analytics = pyqJson.analytics || null;
      DATA.drills = drillJson.items || []; DATA.srs = srsJson.items || [];
      for (const ch of (DATA.analytics?.chapters || [])) CH_MAP[ch.id] = ch;
      for (const q of DATA.pyq) PYQ_MAP[q.id] = q;
      for (const c of DATA.drills) DRILL_MAP[c.id] = c;
      for (const s of DATA.srs) SRS_MAP[s.id] = s;
      buildDrillQueue(); buildReflexQueue(); render();
      if (S.phone) pullCloud();
    } catch (err) {
      document.getElementById('appMain').innerHTML = `<div class="card" style="color:var(--red);">ডেটা লোড ব্যর্থ হয়েছে: ${esc(err.message)}</div>`;
    }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  boot();
})();
