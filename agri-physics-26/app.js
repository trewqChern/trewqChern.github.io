(() => {
  'use strict';

  const WORKER_URL = 'https://du-c-math-sync.treytrewq61.workers.dev';
  const STORAGE_KEY = 'agri_phy_26_state_v1';
  const KV_PREFIX = 'agri_phy_26_phone_';
  const BN_DIGITS = ['০','১','২','৩','৪','৫','৬','৭','৮','৯'];
  const OPT_KEYS = ['ক','খ','গ','ঘ'];

  let DATA = { pyq: [], analytics: null, drills: [], srs: [], learn: [], learnById: {}, learnByChapter: {}, learnByDrill: {}, learnByRef: {}, drillsById: {}, srsById: {} };
  let CH_MAP = {}, PYQ_MAP = {}, DRILL_MAP = {}, SRS_MAP = {};

  function defaultState() {
    return {
      updatedAt: 0,
      phone: '',
      theme: 'dark',
      fontScale: 1,
      examDate: '2027-04-10',
      srs: {},
      mistakes: {},
      mockHistory: [],
      drillSolved: {},
      readCardIds: [],
      cardBookmarks: [],
      learnProgress: {},
      strictMode: false,
      cardChats: {},
      kvBlockedUntil: 0
    };
  }

  let S = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = Object.assign(defaultState(), parsed && typeof parsed === 'object' ? parsed : {});
      if (!Array.isArray(base.readCardIds)) base.readCardIds = [];
      if (!Array.isArray(base.cardBookmarks)) base.cardBookmarks = [];
      if (!base.learnProgress || typeof base.learnProgress !== 'object' || Array.isArray(base.learnProgress)) base.learnProgress = {};
      if (typeof base.strictMode !== 'boolean') base.strictMode = false;
      if (!base.cardChats || typeof base.cardChats !== 'object' || Array.isArray(base.cardChats)) base.cardChats = {};
      return base;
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
    tab: 'learn',
    learnPaper: 'all',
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
  function mergeStringUnion(a, b) {
    const seen = new Set(), out = [];
    for (const id of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      if (typeof id === 'string' && id && !seen.has(id)) { seen.add(id); out.push(id); }
    }
    return out;
  }

  function mergeChatArrays(localArr, remoteArr) {
    const l = Array.isArray(localArr) ? localArr : [];
    const r = Array.isArray(remoteArr) ? remoteArr : [];
    if (!r.length) return l;
    if (!l.length) return r;
    const base = l.length >= r.length ? l : r;
    const other = l.length >= r.length ? r : l;
    const keyOf = (m) => (m && typeof m === 'object') ? `${m.role || ''}|${m.content ?? m.text ?? ''}` : String(m);
    const seen = new Set(base.map(keyOf));
    const merged = base.slice();
    for (const msg of other) {
      const k = keyOf(msg);
      if (!seen.has(k)) { seen.add(k); merged.push(msg); }
    }
    return merged.slice(-12);
  }

  function mergeStates(local, remote) {
    if (!remote || typeof remote !== 'object') return local;
    const out = Object.assign(defaultState(), local);
    out.phone = local.phone || remote.phone || '';
    out.theme = (remote.updatedAt > local.updatedAt && remote.theme) ? remote.theme : (local.theme || 'dark');
    out.fontScale = (remote.updatedAt > local.updatedAt && typeof remote.fontScale === 'number') ? remote.fontScale : (typeof local.fontScale === 'number' ? local.fontScale : 1);
    out.examDate = (remote.updatedAt > local.updatedAt && remote.examDate) ? remote.examDate : local.examDate;
    out.kvBlockedUntil = Math.max(local.kvBlockedUntil || 0, remote.kvBlockedUntil || 0);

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
      mDr[k] = !rv ? v : { ok: Math.max(v.ok || 0, rv.ok || 0), miss: Math.max(v.miss || 0, rv.miss || 0), lastTs: Math.max(v.lastTs || 0, rv.lastTs || 0) };
    }
    out.drillSolved = mDr;

    const seen = new Set();
    out.mockHistory = [...(local.mockHistory || []), ...(remote.mockHistory || [])]
      .filter(h => h && h.ts && !seen.has(h.ts) && seen.add(h.ts))
      .sort((a, b) => b.ts - a.ts).slice(0, 40);

    out.readCardIds = mergeStringUnion(local.readCardIds, remote.readCardIds);
    out.cardBookmarks = mergeStringUnion(local.cardBookmarks, remote.cardBookmarks);

    const mLearn = Object.assign({}, remote.learnProgress || {});
    for (const [chId, lv] of Object.entries(local.learnProgress || {})) {
      if (!lv || typeof lv !== 'object') continue;
      const rv = mLearn[chId];
      if (!rv || typeof rv !== 'object' || (lv.savedAt || 0) >= (rv.savedAt || 0)) mLearn[chId] = lv;
    }
    out.learnProgress = mLearn;

    if ((remote.updatedAt || 0) > (local.updatedAt || 0) && typeof remote.strictMode === 'boolean') {
      out.strictMode = remote.strictMode;
    } else {
      out.strictMode = typeof local.strictMode === 'boolean' ? local.strictMode : false;
    }

    const mChats = {};
    for (const k of new Set([...Object.keys(remote.cardChats || {}), ...Object.keys(local.cardChats || {})])) {
      const lv = (local.cardChats || {})[k], rv = (remote.cardChats || {})[k];
      mChats[k] = (Array.isArray(lv) || Array.isArray(rv)) ? mergeChatArrays(lv, rv) : (lv !== undefined ? lv : rv);
    }
    out.cardChats = mChats;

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
        <div class="card-foot" style="margin-top:8px;">${microCardBtnHtml(c.chapterId, c.id)}</div>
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
        <div class="card-foot" style="margin-top:8px;">${microCardBtnHtml(c.chapterId, c.id)}</div>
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
            ${microCardBtnHtml(c.chapterId, c.id)}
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
              ${microCardBtnHtml(card.chapterId, card.drillId || card.id)}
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
      html += pyqM.map(m => { const q = PYQ_MAP[m.id]; return `<div class="card cv-card math-scope"><div class="meta-row"><span class="badge red">ভুল ${bn(m.wrongCount)} বার</span><span class="badge green">${esc(q.tag || q.year)}</span><span class="badge">${esc(CH_MAP[q.chapterId]?.name || q.chapterId)}</span></div><div class="q-stem">${esc(q.q)}</div><div style="color:var(--green);font-weight:600;margin-bottom:6px;">✓ উত্তর: ${esc(q.opts[q.ans])}</div><div class="card-foot"><button class="btn btn-ghost btn-sm" onclick="app.clearWeakItem('pyq','${q.id}',0)">✓ আয়ত্ত হয়েছে</button>${q.refId ? microCardBtnHtml(q.chapterId, q.refId) : ''}<button class="btn btn-ai btn-sm" onclick="app.openAi('pyq','${q.id}')">🤖 AI</button></div></div>`; }).join('');
    }
    if ((f === 'all' || f === 'drill') && drillM.length) {
      html += `<div class="muted" style="margin:6px 2px;">⚡ ভুল হওয়া ড্রিল ভ্যারিয়েন্ট (${bn(drillM.length)})</div>`;
      html += drillM.map(m => { const c = DRILL_MAP[m.id], v = c.variants[m.vIdx] || c.variants[0]; return `<div class="card cv-card math-scope"><div class="meta-row"><span class="badge amber">ভুল ${bn(m.wrongCount)} বার</span><span class="badge cyan">${esc(v.v || 'V1')}</span><span class="badge">${esc(CH_MAP[c.chapterId]?.name || c.chapterId)}</span></div><div class="q-stem">${esc(v.q)}</div>${renderSvgBox(v.svg)}<div style="color:var(--green);font-weight:600;margin-bottom:6px;">✓ উত্তর: ${esc(v.opts[v.ans])}</div><div class="card-foot"><button class="btn btn-ghost btn-sm" onclick="app.clearWeakItem('drill','${c.id}',${m.vIdx})">✓ আয়ত্ত হয়েছে</button>${microCardBtnHtml(c.chapterId, c.id)}<button class="btn btn-primary btn-sm" onclick="app.startSingleConceptDrill('${c.id}')">⚡ আবার ড্রিল</button></div></div>`; }).join('');
    }
    if ((f === 'all' || f === 'srs') && leeches.length) {
      html += `<div class="muted" style="margin:6px 2px;">🧠 রিফ্লেক্স ল্যাপ্স (${bn(leeches.length)})</div>`;
      html += leeches.map(s => `<div class="card cv-card math-scope"><div class="meta-row"><span class="badge red">ল্যাপ্স ${bn(S.srs[s.id]?.lapses || 1)}</span><span class="badge">${esc(CH_MAP[s.chapterId]?.name || s.chapterId)}</span></div><div style="font-weight:700;margin-bottom:4px;">${esc(s.cue)}</div><div style="color:var(--green);font-weight:600;margin-bottom:6px;">➜ ${esc(s.answer)}</div><div class="card-foot"><button class="btn btn-primary btn-sm" onclick="app.jumpToReflex('${s.id}')">🧠 রিফ্লেক্সে রিভিউ</button>${microCardBtnHtml(s.chapterId, s.drillId || s.id)}<button class="btn btn-ghost btn-sm" onclick="app.jumpToLinkedDrill('${s.drillId}')">⚡ লিংকড ড্রিল</button></div></div>`).join('');
    }
    return html;
  }

  function openAi(kind, id, vIdx = 0) {
    if (kind === 'learn') { openCardAi(id); return; }
    UI.aiCardId = null;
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
    } finally { UI.aiBusy = false; renderAiLog(); if (UI.aiCardId) renderCardSavedAiNotes(UI.aiCardId); }
  }

  function openExp(kind, id, vIdx = 0) {
    const em = document.getElementById('expModal'); if (em) delete em.dataset.indexChId;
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
  window.closeModal = function(id) { const el = document.getElementById(id); if (el) { el.classList.remove('open'); if (id === 'expModal') delete el.dataset.indexChId; } };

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


  /* =========================================================================
   * LEARN PATH, MICRO-CARDS, INTERLEAVED PLAYER, BRIDGES & PER-CARD AI NOTES
   * ========================================================================= */
  const CARD_AI_PROMPTS = ['সহজ উদাহরণ দাও', 'একক ও মাত্রা ভাঙো', 'ACAS ফাঁদ কী?'];
  const STRICT_COUNTDOWN_SEC = 5;

  const LP = {
    active: false, chId: null, queue: [], idx: 0, returnIdx: null,
    isPeeking: false, isPreview: false, strictTimerId: null, strictSecLeft: 0,
    strictChecked: false, answered: false, selectedOpt: -1, mythAnswered: false, mythChoice: null,
    stats: { cardsRead: 0, mcqRight: 0, mcqMiss: 0, mythRight: 0, mythMiss: 0 }
  };

  const CARD_PREVIEW = {
    active: false, chId: null, cards: [], idx: 0, prevFocusEl: null
  };

  function getChapterLearnCards(chId) {
    return DATA.learnByChapter[chId] || DATA.learn.filter(c => c.chapterId === chId);
  }

  function resolveCardId(rawId) {
    if (!rawId) return null;
    const s = String(rawId);
    if (DATA.learnById[s]) return s;
    if (DATA.learnByDrill[s]) return DATA.learnByDrill[s].id;
    if (DATA.learnByRef[s]) return DATA.learnByRef[s].id;
    if (s.startsWith('d_') && DATA.learnById['mc_' + s.slice(2)]) return 'mc_' + s.slice(2);
    if (s.startsWith('ref_') && DATA.learnById['mc_' + s.slice(4)]) return 'mc_' + s.slice(4);
    return null;
  }

  function isCardBookmarked(cardId) {
    return Array.isArray(S.cardBookmarks) && S.cardBookmarks.includes(cardId);
  }

  function isCardRead(cardId) {
    return Array.isArray(S.readCardIds) && S.readCardIds.includes(cardId);
  }

  function markCardRead(cardId) {
    if (!cardId) return false;
    if (!Array.isArray(S.readCardIds)) S.readCardIds = [];
    if (!S.readCardIds.includes(cardId)) {
      S.readCardIds.push(cardId);
      return true;
    }
    return false;
  }

  function learnTierMeta(tier) {
    const t = String(tier || '1').toUpperCase();
    if (t === 'S') return { label: 'S-টিয়ার', cls: 'amber' };
    if (t === '1') return { label: 'টিয়ার ১', cls: 'cyan' };
    if (t === '2') return { label: 'টিয়ার ২', cls: 'purple' };
    return { label: 'টিয়ার ' + bn(t), cls: '' };
  }

  function setLearnPaperFilter(paper) {
    UI.learnPaper = paper || 'all';
    render();
  }

  function toggleLearnStrictMode() {
    S.strictMode = !S.strictMode;
    saveState(true);
    toast(S.strictMode
      ? '🔒 স্ট্রিক্ট মোড চালু: ৫ সেকেন্ড পড়ে ও টিক দিয়ে এগোতে হবে'
      : '🔓 স্ট্রিক্ট মোড বন্ধ: নিজের গতিতে শেখা যাবে');
    render();
  }

  function toggleCardBookmark(cardId, ev) {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    const cid = resolveCardId(cardId) || cardId;
    if (!cid) return false;
    if (!Array.isArray(S.cardBookmarks)) S.cardBookmarks = [];
    const idx = S.cardBookmarks.indexOf(cid);
    const added = idx < 0;
    if (added) S.cardBookmarks.push(cid);
    else S.cardBookmarks.splice(idx, 1);
    saveState(true);
    toast(added ? '★ কার্ডটি বুকমার্ক করা হয়েছে' : 'বুকমার্ক সরানো হয়েছে');

    // Update live UI without disrupting active player/preview
    document.querySelectorAll(`[data-bm-card="${cid}"]`).forEach(btn => {
      btn.classList.toggle('active', added);
      btn.setAttribute('aria-pressed', added ? 'true' : 'false');
      if (btn.classList.contains('mc-star-btn')) btn.textContent = added ? '★' : '☆';
      else btn.textContent = added ? '★ বুকমার্কড' : '☆ বুকমার্ক';
    });
    const modal = document.getElementById('expModal');
    if (modal && modal.classList.contains('open') && modal.dataset.indexChId) {
      openChapterCardIndex(modal.dataset.indexChId);
    } else if (UI.tab === 'learn' && !LP.active && !CARD_PREVIEW.active) {
      render();
    }
    return added;
  }

  function microCardBtnHtml(chId, idOrDrill, label = '📖 মাইক্রো-কার্ড') {
    const cid = resolveCardId(idOrDrill);
    if (!cid) return '';
    return `<button type="button" class="btn btn-ghost btn-sm mc-bridge-btn" onclick="event.stopPropagation();app.openMicroCardDirect('${esc(chId || '')}','${esc(cid)}')">${esc(label)}</button>`;
  }

  function stripOuterDollars(latex) {
    let s = String(latex ?? '').trim();
    if (s.startsWith('$$') && s.endsWith('$$')) s = s.slice(2, -2).trim();
    else if (s.startsWith('$') && s.endsWith('$')) s = s.slice(1, -1).trim();
    return s;
  }

  function renderLearnTab() {
    const allChapters = DATA.analytics?.chapters || Object.values(CH_MAP);
    const allCards = DATA.learn || [];
    const readSet = new Set(S.readCardIds || []);
    const bmSet = new Set(S.cardBookmarks || []);
    const totalCards = allCards.length || 253;
    const totalRead = allCards.filter(c => readSet.has(c.id)).length;
    const totalPct = totalCards > 0 ? Math.min(100, Math.round((totalRead / totalCards) * 100)) : 0;
    const totalBm = bmSet.size;
    const activePaper = UI.learnPaper || 'all';

    const filteredChapters = allChapters.filter(ch => {
      if (activePaper === '1') return Number(ch.paper) === 1;
      if (activePaper === '2') return Number(ch.paper) === 2;
      if (activePaper === 'bookmarked') return getChapterLearnCards(ch.id).some(c => bmSet.has(c.id));
      return true;
    });

    const filterPills = [
      { id: 'all', label: 'সব' },
      { id: '1', label: '১ম পত্র' },
      { id: '2', label: '২য় পত্র' },
      { id: 'bookmarked', label: '★ বুকমার্কড' }
    ];

    const headerHtml = `
      <div class="card featured" style="margin-bottom:12px;">
        <div class="meta-row" style="justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="badge cyan">📖 লার্ন পাথ · ২৫৩ মাইক্রো-কার্ড</span>
          <button type="button" class="pill-btn ${S.strictMode ? 'active' : ''}"
            style="${S.strictMode ? 'border-color:var(--amber);color:var(--amber);' : ''}"
            onclick="app.toggleLearnStrictMode()">
            ${S.strictMode ? '🔒 স্ট্রিক্ট: চালু' : '🔓 স্ট্রিক্ট: বন্ধ'}
          </button>
        </div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px;">
          <div>
            <span style="font-size:1.35rem;font-weight:800;">${bn(totalRead)}</span>
            <span class="muted"> / ${bn(totalCards)} কার্ড সম্পন্ন</span>
          </div>
          <div class="badge green">${bn(totalPct)}% · ★ ${bn(totalBm)}</div>
        </div>
        <div class="ch-progress-bar">
          <div class="ch-progress-fill" style="width:${totalPct}%;"></div>
        </div>
        <div class="chip-scroll" style="margin-top:12px;display:flex;gap:8px;">
          ${filterPills.map(p => `
            <button type="button" class="pill-btn ${activePaper === p.id ? 'active' : ''}"
              onclick="app.setLearnPaperFilter('${p.id}')">
              ${esc(p.label)}${p.id === 'bookmarked' && totalBm ? ` (${bn(totalBm)})` : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `;

    if (!filteredChapters.length) {
      return headerHtml + `
        <div class="card" style="text-align:center;padding:24px 16px;">
          <div style="font-weight:700;margin-bottom:6px;">${activePaper === 'bookmarked' ? 'এখনও কোনো কার্ড বুকমার্ক করা হয়নি' : 'কোনো অধ্যায় পাওয়া যায়নি'}</div>
          <div class="muted" style="font-size:13px;margin-bottom:12px;">${activePaper === 'bookmarked' ? 'কার্ড তালিকায় বা মাইক্রো-কার্ডে ☆ আইকনে ট্যাপ করে বুকমার্ক রাখো।' : 'অন্য ফিল্টার বেছে নাও।'}</div>
          <button type="button" class="btn btn-primary btn-sm" onclick="app.setLearnPaperFilter('all')">সব অধ্যায় দেখাও</button>
        </div>
      `;
    }

    const cardsHtml = filteredChapters.map(ch => {
      const chCards = getChapterLearnCards(ch.id);
      const chTotal = chCards.length || Number(ch.drillConcepts) || 0;
      const chRead = chCards.filter(c => readSet.has(c.id)).length;
      const chBm = chCards.filter(c => bmSet.has(c.id)).length;
      const pct = chTotal > 0 ? Math.min(100, Math.round((chRead / chTotal) * 100)) : 0;
      const tMeta = learnTierMeta(ch.tier);
      const prog = S.learnProgress[ch.id];
      const hasResume = Boolean(prog && !prog.completed && (prog.queueIdx > 0 || prog.cardIdx > 0));
      const resumeIdx = Number(prog?.cardIdx) || 0;
      const isComplete = chTotal > 0 && chRead >= chTotal;
      const resumePill = hasResume && !isComplete
        ? `<span class="badge amber">↺ কার্ড ${bn(Math.min(resumeIdx + 1, Math.max(chTotal, 1)))}-এ আছো</span>`
        : (isComplete ? `<span class="badge green">✓ সম্পন্ন</span>` : '');

      return `
        <div class="card" style="margin-bottom:10px;">
          <div class="meta-row" style="justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="badge ${tMeta.cls}">${esc(tMeta.label)}</span>
              <span class="badge">${bn(ch.paper || 1)}ম পত্র</span>
              ${chBm ? `<span class="badge amber">★ ${bn(chBm)}</span>` : ''}
            </div>
            <span class="muted" style="font-size:12.5px;font-weight:700;">${bn(chRead)}/${bn(chTotal)}</span>
          </div>
          <div style="font-weight:700;font-size:15.5px;line-height:1.35;margin-bottom:8px;">${esc(ch.name || ch.id)}</div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
            <div class="ch-progress-bar" style="flex:1;"><div class="ch-progress-fill" style="width:${pct}%;"></div></div>
            <span class="muted" style="font-size:12px;min-width:34px;text-align:right;">${bn(pct)}%</span>
          </div>
          ${resumePill ? `<div style="margin-bottom:10px;">${resumePill}</div>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" style="flex:1;min-width:140px;" onclick="app.startLearnLesson('${esc(ch.id)}')">
              ${hasResume && !isComplete ? '▶ চালিয়ে যাও' : '▶ শুরু করো'}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" onclick="app.openChapterCardIndex('${esc(ch.id)}')">📋 কার্ড তালিকা</button>
          </div>
        </div>
      `;
    }).join('');

    return headerHtml + cardsHtml;
  }

  function handleCardIndexPick(chId, cardId, idx) {
    const cards = getChapterLearnCards(chId);
    const readSet = new Set(S.readCardIds || []);
    if (S.strictMode && idx > 0 && cards.slice(0, idx).some(c => !readSet.has(c.id))) {
      toast('🔒 স্ট্রিক্ট মোড চালু আছে — আগের কার্ডটি শেষ করো');
      return;
    }
    closeModal('expModal');
    openMicroCardDirect(chId, cardId);
  }

  function openChapterCardIndex(chId) {
    const ch = CH_MAP[chId] || { id: chId, name: chId };
    const cards = getChapterLearnCards(chId);
    const readSet = new Set(S.readCardIds || []);
    const bmSet = new Set(S.cardBookmarks || []);
    const modal = document.getElementById('expModal');
    const titleEl = document.getElementById('expModalTitle');
    const bodyEl = document.getElementById('expModalBody');
    const footEl = document.getElementById('expModalFoot');
    if (!modal || !titleEl || !bodyEl) return;

    modal.dataset.indexChId = chId;
    const readCount = cards.filter(c => readSet.has(c.id)).length;
    titleEl.innerHTML = `📋 ${esc(ch.name || chId)} <span class="badge cyan" style="margin-left:6px;">${bn(readCount)}/${bn(cards.length)}</span>`;

    bodyEl.innerHTML = !cards.length
      ? `<div class="muted" style="text-align:center;padding:20px 8px;">এই অধ্যায়ের মাইক্রো-কার্ড লোড হয়নি।</div>`
      : `<div class="card-index-list" style="max-height:62vh;overflow-y:auto;">${cards.map((card, idx) => {
          const isRead = readSet.has(card.id);
          const isBm = bmSet.has(card.id);
          const tMeta = learnTierMeta(card.tier);
          const pyqTag = Array.isArray(card.pyqBadges) && card.pyqBadges.length ? card.pyqBadges[0] : '';
          const locked = S.strictMode && idx > 0 && cards.slice(0, idx).some(prev => !readSet.has(prev.id));
          return `
            <div class="card-index-item ${isRead ? 'is-done' : ''}" role="button" tabindex="0"
              style="cursor:${locked ? 'not-allowed' : 'pointer'};opacity:${locked ? '0.6' : '1'};"
              onclick="app.handleCardIndexPick('${esc(chId)}','${esc(card.id)}',${idx})">
              <div style="flex:1;min-width:0;">
                <div class="meta-row" style="gap:5px;margin-bottom:4px;">
                  <span class="badge ${isRead ? 'green' : ''}">${isRead ? '✓ ' : ''}${bn(idx + 1)}</span>
                  <span class="badge ${tMeta.cls}">${esc(tMeta.label)}</span>
                  ${card.badge ? `<span class="badge">${esc(card.badge)}</span>` : ''}
                  ${pyqTag ? `<span class="badge amber">${esc(pyqTag)}</span>` : ''}
                  ${locked ? `<span class="badge red">🔒</span>` : ''}
                </div>
                <div style="font-weight:700;font-size:13.5px;line-height:1.35;">${esc(card.title || card.id)}</div>
              </div>
              <button type="button" class="mc-star-btn ${isBm ? 'active' : ''}" data-bm-card="${esc(card.id)}"
                aria-label="বুকমার্ক টগল" onclick="app.toggleCardBookmark('${esc(card.id)}', event)">${isBm ? '★' : '☆'}</button>
            </div>`;
        }).join('')}</div>`;

    if (footEl) {
      footEl.innerHTML = `
        <button type="button" class="btn btn-primary btn-sm" onclick="closeModal('expModal');app.startLearnLesson('${esc(chId)}')">▶ অধ্যায় শুরু / চালিয়ে যাও</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal('expModal')">বন্ধ করো</button>
      `;
    }
    openModal('expModal');
    renderMathEl(modal);
  }

  function renderLearnCardHtml(card, opts = {}) {
    if (!card || typeof card !== 'object') return '';
    const {
      chunkNum = 1, chunkTotal = 1, strict = false,
      isPreview = false, isPeeking = false, isRedirect = false,
      isBookmarked = isCardBookmarked(card.id), alreadyRead = isCardRead(card.id)
    } = opts;

    const cardId = esc(card.id || '');
    const drillId = esc(card.drillId || '');
    const refId = esc(card.refId || '');
    const badges = Array.isArray(card.pyqBadges) ? card.pyqBadges.filter(Boolean) : [];
    const pyqHtml = badges.map(tag => `<span class="badge amber mc-pyq-pill">${esc(String(tag).replace(/^\[|\]$/g, ''))}</span>`).join('');
    const starChar = isBookmarked ? '★' : '☆';

    const ins = card.intuitionStructured || {};
    const pts = Array.isArray(ins.points) ? ins.points.slice(0, 2).filter(Boolean) : [];
    const intuitionHtml = (ins.tldr || pts.length || ins.hook) ? `
      <div class="mc-intuition">
        ${ins.tldr ? `<div class="mc-tldr">${esc(ins.tldr)}</div>` : ''}
        ${pts.length ? `<ul class="mc-points">${pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${ins.hook ? `<div class="mc-hook"><span class="mc-hook-lbl">🧠 মেমরি হুক:</span> ${esc(ins.hook)}</div>` : ''}
      </div>
    ` : '';

    const formulas = Array.isArray(card.formulas) ? card.formulas : [];
    const formulasHtml = formulas.length ? `
      <div class="mc-formulas">
        ${formulas.map((f, fi) => {
          const tex = stripOuterDollars(f.latex || '');
          const derivSteps = Array.isArray(f.derivationSteps) ? f.derivationSteps.filter(Boolean) : [];
          const derivTxt = (f.derivation || f.impl || '').trim();
          const hasImpl = derivSteps.length > 0 || Boolean(derivTxt);
          const exs = Array.isArray(f.examples) ? f.examples.filter(e => e && e.q) : [];
          const hasBtns = hasImpl || exs.length > 0;
          return `
            <div class="mc-formula-box" data-fi="${fi}">
              ${f.label ? `<div class="mc-formula-lbl">${esc(f.label)}</div>` : ''}
              ${tex ? `<div class="mc-formula-math">$$${esc(tex)}$$</div>` : ''}
              ${f.whenToUse ? `<div class="mc-formula-when"><strong class="ctx-tag">🎯 কখন বসবে:</strong> ${esc(f.whenToUse)}</div>` : ''}
              ${hasBtns ? `
                <div class="mc-formula-actions">
                  ${hasImpl ? `<button type="button" class="mc-f-btn" data-ftoggle="impl" aria-expanded="false">📐 উৎপত্তি</button>` : ''}
                  ${exs.length ? `<button type="button" class="mc-f-btn" data-ftoggle="ex" aria-expanded="false">📝 উদাহরণ (${bn(exs.length)})</button>` : ''}
                </div>
                ${hasImpl ? `<div class="mc-f-drawer mc-f-impl" hidden><strong class="ctx-tag">📐 ধাপে ধাপে উৎপত্তি:</strong>${derivSteps.length ? `<ol class="mc-f-deriv-list">${derivSteps.map(st => `<li>${esc(st)}</li>`).join('')}</ol>` : ` ${esc(derivTxt)}`}</div>` : ''}
                ${exs.length ? `<div class="mc-f-drawer mc-f-ex" hidden><ol class="mc-f-ex-list">${exs.map(ex => `<li><div class="mc-f-ex-q">${esc(ex.q)}</div><div class="mc-f-ex-s">${esc(ex.s)}</div><div class="mc-f-ex-a">✓ উত্তর: ${esc(ex.a)}</div></li>`).join('')}</ol></div>` : ''}
              ` : ''}
            </div>`;
        }).join('')}
      </div>
    ` : '';

    const symbols = Array.isArray(card.symbols) ? card.symbols : [];
    const symbolsHtml = symbols.length ? `
      <div class="mc-symbols">
        ${symbols.map(s => `<div class="sym-pill"><span class="sym-chip">${esc(s.sym || '')}</span><span class="sym-meaning">${esc(s.meaning || '')}</span></div>`).join('')}
      </div>
    ` : '';

    const ex = card.example || null;
    const hideExampleBtn = !strict || Boolean(isPreview) || Boolean(isPeeking) || Boolean(alreadyRead);
    let exampleHtml = '';
    if (ex) {
      const exProblem = esc(ex.problem || ex.q || '');
      const exSteps = Array.isArray(ex.steps) ? ex.steps.filter(Boolean) : [];
      const exAns = esc(ex.answer || '');
      const exSrc = ex.borrowedFrom ? `<span class="badge cyan">${esc(ex.borrowedFrom)}</span>` : '';
      exampleHtml = `
        <div class="ctx-box ex mc-example">
          <div class="mc-ex-head"><strong class="ctx-tag">⚡ সমাধানসহ উদাহরণ</strong>${exSrc}</div>
          ${exProblem ? `<div class="mc-ex-problem">${exProblem}</div>` : ''}
          ${!hideExampleBtn ? `<button type="button" id="btnRevealExample" class="btn btn-sm btn-ghost mc-reveal-btn">👁️ সমাধান দেখাও</button>` : ''}
          <div id="exampleSolution" class="mc-ex-solution"${hideExampleBtn ? '' : ' hidden'}>
            ${exSteps.length ? `<ol class="mc-ex-steps">${exSteps.map(st => `<li>${esc(st)}</li>`).join('')}</ol>` : ''}
            ${exAns ? `<div class="mc-ex-ans"><strong>✓ উত্তর:</strong> ${exAns}</div>` : ''}
          </div>
        </div>
      `;
    }

    const tipHtml = card.tip ? `<div class="trap-note mc-tip"><strong>⚠️ ACAS ট্র্যাপ/টিপ:</strong> ${esc(card.tip)}</div>` : '';

    const chk = card.check || null;
    const checkHtml = (chk && (chk.q || chk.a)) ? `
      <div class="mc-check">
        <div class="mc-check-q"><strong class="ctx-tag">❓ কুইক চেক:</strong> ${esc(chk.q || '')}</div>
        <button type="button" id="btnRevealCheck" class="btn btn-sm btn-ghost mc-reveal-btn">👆 উত্তর দেখতে ট্যাপ করো</button>
        <div id="checkAnswer" class="mc-check-a" hidden><strong>➜ উত্তর:</strong> ${esc(chk.a || '')}</div>
      </div>
    ` : '';

    const actionsHtml = `
      <div class="card-foot mc-actions">
        ${drillId ? `<button type="button" class="btn btn-green btn-sm" onclick="app.jumpToDrillFromCard('${drillId}')">⚡ ড্রিল V1–V3</button>` : ''}
        ${refId ? `<button type="button" class="btn btn-sm btn-ghost" onclick="app.jumpToReflexFromCard('${refId}')">🧠 রিফ্লেক্স</button>` : ''}
        <button type="button" class="btn btn-sm btn-ghost ${isBookmarked ? 'active' : ''}" data-bm-card="${cardId}" onclick="app.toggleCardBookmark('${cardId}')">${isBookmarked ? '★ বুকমার্কড' : '☆ বুকমার্ক'}</button>
        <button type="button" class="btn btn-ai btn-sm" onclick="app.openCardAi('${cardId}')">🤖 AI টিউটর</button>
      </div>
    `;

    return `
      <article class="card mc-card math-scope" data-card-id="${cardId}">
        <div class="meta-row mc-top-row">
          ${card.badge ? `<span class="badge">${esc(card.badge)}</span>` : ''}
          <span class="badge cyan">মাইক্রো-কার্ড ${bn(chunkNum)}/${bn(chunkTotal)}</span>
          ${pyqHtml}
          <button type="button" class="mc-star-btn ${isBookmarked ? 'active' : ''}" data-bm-card="${cardId}" style="margin-left:auto;" onclick="app.toggleCardBookmark('${cardId}')">${starChar}</button>
        </div>
        ${isRedirect ? `<div class="mc-redirect-note">↪️ পরপর ২ ভুলের পর কনসেপ্ট রিভিউ</div>` : ''}
        <h3 class="mc-title">${esc(card.title || '')}</h3>
        ${card.svg ? renderSvgBox(card.svg, 'srs-svg') : ''}
        ${intuitionHtml}
        ${formulasHtml}
        ${symbolsHtml}
        ${exampleHtml}
        ${tipHtml}
        ${checkHtml}
        ${actionsHtml}
        <div id="cardSavedAiWrap" class="mc-saved-ai-wrap"></div>
      </article>
    `;
  }

  function bindCardInteractiveButtons(root, cardId) {
    const revEx = root.querySelector('#btnRevealExample');
    const exSol = root.querySelector('#exampleSolution');
    if (revEx && exSol) {
      revEx.addEventListener('click', () => {
        exSol.hidden = false;
        revEx.style.display = 'none';
        renderMathEl(exSol);
      });
    }
    const revChk = root.querySelector('#btnRevealCheck');
    const chkAns = root.querySelector('#checkAnswer');
    if (revChk && chkAns) {
      revChk.addEventListener('click', () => {
        chkAns.hidden = false;
        revChk.style.display = 'none';
        renderMathEl(chkAns);
      });
    }
    root.querySelectorAll('.mc-f-btn[data-ftoggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const box = btn.closest('.mc-formula-box');
        if (!box) return;
        const kind = btn.getAttribute('data-ftoggle');
        const target = box.querySelector(kind === 'impl' ? '.mc-f-impl' : '.mc-f-ex');
        if (!target) return;
        const opening = target.hidden;
        target.hidden = !opening;
        btn.classList.toggle('active', opening);
        btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
        if (opening && !target.dataset.mathDone) {
          renderMathEl(target);
          target.dataset.mathDone = '1';
        }
      });
    });
    if (cardId) renderCardSavedAiNotes(cardId);
  }

  /* ---- Interleaved Learn Player Engine ---- */
  function buildShuffledDisplay(mcq) {
    const opts = Array.isArray(mcq?.opts) ? mcq.opts : [];
    const order = shuffle(opts.map((_, i) => i));
    return {
      order,
      opts: order.map(origIdx => ({ origIdx, text: opts[origIdx] })),
      correctDisplayIdx: order.indexOf(mcq.ans)
    };
  }

  function stopStrictTimer() {
    if (LP.strictTimerId !== null) { clearInterval(LP.strictTimerId); LP.strictTimerId = null; }
  }

  function setStrictGateState() {
    const nextBtn = document.getElementById('lpNextBtn');
    const gateNote = document.getElementById('lpStrictNote');
    if (!nextBtn) return;
    const locked = LP.strictSecLeft > 0 || !LP.strictChecked;
    nextBtn.disabled = locked;
    if (LP.strictSecLeft > 0) nextBtn.textContent = `পড়ুন (${bn(LP.strictSecLeft)}s)...`;
    else if (!LP.strictChecked) nextBtn.textContent = 'বুঝেছি চিহ্নিত করুন';
    else nextBtn.textContent = 'পরবর্তী ধাপ →';
    if (gateNote) gateNote.style.display = locked ? 'block' : 'none';
  }

  function startStrictCountdown() {
    stopStrictTimer();
    LP.strictSecLeft = STRICT_COUNTDOWN_SEC;
    LP.strictChecked = false;
    setStrictGateState();
    LP.strictTimerId = setInterval(() => {
      LP.strictSecLeft = Math.max(0, LP.strictSecLeft - 1);
      setStrictGateState();
      if (LP.strictSecLeft === 0) stopStrictTimer();
    }, 1000);
  }

  function findQueueIdxForCard(cardIdx, chCards) {
    const target = chCards[cardIdx];
    if (!target) return 0;
    const qIdx = LP.queue.findIndex(item => item.type === 'card' && !item.isRedirect && item.card.id === target.id);
    return qIdx >= 0 ? qIdx : 0;
  }

  function findCurrentChunkCardIdx() {
    const item = LP.queue[LP.idx];
    if (!item) return 0;
    if (item.type === 'card' && typeof item.chunkNum === 'number') return Math.max(0, item.chunkNum - 1);
    for (let i = LP.idx - 1; i >= 0; i--) {
      if (LP.queue[i].type === 'card' && !LP.queue[i].isRedirect && typeof LP.queue[i].chunkNum === 'number') {
        return Math.max(0, LP.queue[i].chunkNum - 1);
      }
    }
    return 0;
  }

  function startLearnLesson(chId, startCardIdx = null) {
    const chCards = getChapterLearnCards(chId);
    if (!chCards.length) { toast('এই অধ্যায়ে কোনো মাইক্রো-কার্ড পাওয়া যায়নি'); return false; }
    CARD_PREVIEW.active = false;
    stopStrictTimer();
    const queue = [];
    const total = chCards.length;
    chCards.forEach((card, i) => {
      queue.push({ type: 'card', card, chunkNum: i + 1, chunkTotal: total, isRedirect: false });
      const drill = DRILL_MAP[card.drillId];
      if (drill && Array.isArray(drill.variants) && drill.variants.length > 0) {
        const variantIdx = drill.variants[1] ? 1 : 0;
        const v2 = drill.variants[variantIdx];
        queue.push({
          type: 'mcq', cardId: card.id, drillId: card.drillId,
          variantIdx, mcq: v2, display: buildShuffledDisplay(v2), streakMiss: 0
        });
      }
    });

    LP.active = true; LP.chId = chId; LP.queue = queue; LP.returnIdx = null;
    LP.isPeeking = false; LP.isPreview = false;
    LP.answered = false; LP.selectedOpt = -1; LP.mythAnswered = false; LP.mythChoice = null;
    LP.stats = { cardsRead: 0, mcqRight: 0, mcqMiss: 0, mythRight: 0, mythMiss: 0 };

    if (startCardIdx !== null && startCardIdx >= 0) {
      LP.idx = findQueueIdxForCard(Math.min(startCardIdx, total - 1), chCards);
    } else {
      const saved = S.learnProgress[chId];
      if (saved && typeof saved.queueIdx === 'number' && saved.queueIdx >= 0 && saved.queueIdx < queue.length && !saved.completed) {
        LP.idx = saved.queueIdx;
      } else if (saved && typeof saved.cardIdx === 'number' && saved.cardIdx >= 0 && saved.cardIdx < total && !saved.completed) {
        LP.idx = findQueueIdxForCard(saved.cardIdx, chCards);
      } else {
        LP.idx = 0;
      }
    }

    const overlay = document.getElementById('learnOverlay');
    if (overlay) {
      overlay.dataset.mode = 'player';
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('overlay-open');
    }
    renderLearnStep();
    saveLearnProgress();
    return true;
  }

  function renderLearnStep() {
    stopStrictTimer();
    const overlay = document.getElementById('learnOverlay');
    if (!overlay) return;
    if (LP.idx >= LP.queue.length) { renderLessonComplete(overlay); return; }

    const item = LP.queue[LP.idx];
    const pct = Math.round(((LP.idx + 1) / Math.max(1, LP.queue.length)) * 100);
    const chName = CH_MAP[LP.chId]?.name || LP.chId;

    const headerHtml = `
      <div class="lp-header">
        <button type="button" class="lp-close" id="lpCloseBtn" aria-label="বন্ধ করুন">✕</button>
        <div class="lp-prog-wrap">
          <div class="lp-prog-meta">
            <span>${esc(chName)} · ${item.type === 'card' ? `কার্ড ${bn(item.chunkNum || 1)}/${bn(item.chunkTotal || 1)}` : (item.type === 'mcq' ? 'আন্তঃমিশ্রিত MCQ' : 'মিথ বাস্টার')}</span>
            <span>${bn(pct)}%</span>
          </div>
          <div class="lp-prog-bar"><div class="lp-prog-fill" style="width:${pct}%"></div></div>
        </div>
        <label class="lp-strict-toggle" title="স্ট্রিক্ট মোড">
          <input type="checkbox" id="lpStrictToggle" ${S.strictMode ? 'checked' : ''} />
          <span>স্ট্রিক্ট</span>
        </label>
      </div>
    `;

    let bodyHtml = '';
    if (item.type === 'card') {
      const card = item.card;
      const alreadyRead = isCardRead(card.id);
      const useStrict = Boolean(S.strictMode) && !alreadyRead && !LP.isPeeking;
      const cardContent = renderLearnCardHtml(card, {
        chunkNum: item.chunkNum || 1,
        chunkTotal: item.chunkTotal || 1,
        strict: useStrict,
        isPreview: false,
        isPeeking: LP.isPeeking,
        isRedirect: item.isRedirect,
        alreadyRead
      });
      const banner = LP.isPeeking
        ? `<div class="lp-banner lp-banner-peek">👁️ এক ঝলক দেখে নিন — তারপর প্রশ্নে ফিরে যান।</div>`
        : (item.isRedirect ? `<div class="lp-banner lp-banner-redirect">⚠️ পরপর ২টি ভুল! ধারণাটি আরেকবার ঝালিয়ে নিন।</div>` : '');
      const strictHtml = useStrict ? `
        <div class="lp-strict-box">
          <label class="lp-strict-check"><input type="checkbox" id="lpUnderstandCheck" /><span>আমি মূল সূত্র ও ফাঁদটি বুঝেছি।</span></label>
          <div class="lp-strict-note" id="lpStrictNote">স্ট্রিক্ট মোড চালু আছে: ৫ সেকেন্ড পড়ুন ও টিক দিন।</div>
        </div>` : '';
      const actionBtn = LP.isPeeking
        ? `<button type="button" class="lp-btn lp-btn-primary" id="lpReturnBtn">← প্রশ্নে ফিরে যান</button>`
        : `<button type="button" class="lp-btn lp-btn-primary" id="lpNextBtn">${item.isRedirect ? 'সত্য/মিথ্যা যাচাই করুন →' : 'পরবর্তী ধাপ →'}</button>`;

      bodyHtml = `${banner}${cardContent}${strictHtml}<div class="lp-footer">${actionBtn}</div>`;
      overlay.innerHTML = `<div class="lp-shell">${headerHtml}<div class="lp-body">${bodyHtml}</div></div>`;
      if (useStrict) startStrictCountdown();
      else { LP.strictSecLeft = 0; LP.strictChecked = true; }
      bindCardInteractiveButtons(overlay, card.id);
    } else if (item.type === 'mcq') {
      const disp = item.display;
      const optsHtml = disp.opts.map((o, di) => {
        let cls = 'lp-opt';
        if (LP.answered) {
          if (di === disp.correctDisplayIdx) cls += ' lp-opt-correct';
          else if (di === LP.selectedOpt) cls += ' lp-opt-wrong';
          else cls += ' lp-opt-dim';
        }
        return `<button type="button" class="${cls}" data-lp-opt="${di}" ${LP.answered ? 'disabled' : ''}><span class="lp-opt-key">${OPT_KEYS[di] || di + 1}</span><span class="lp-opt-txt">${esc(o.text)}</span></button>`;
      }).join('');

      let feedbackHtml = '';
      if (LP.answered) {
        const ok = LP.selectedOpt === disp.correctDisplayIdx;
        const trap = item.mcq.trapNote ? `<div class="lp-trap">⚠️ ${esc(item.mcq.trapNote)}</div>` : '';
        const steps = Array.isArray(item.mcq.steps) && item.mcq.steps.length
          ? `<ul class="lp-steps">${item.mcq.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
        feedbackHtml = `<div class="lp-feedback ${ok ? 'ok' : 'bad'}"><div class="lp-fb-title">${ok ? '✓ সঠিক উত্তর!' : '✗ ভুল উত্তর — ব্যাখ্যা দেখে নাও'}</div>${trap}${steps}</div>`;
      }
      const vLabel = item.variantIdx === 2 ? 'V3 রিট্রাই' : (item.variantIdx === 1 ? 'V2 যাচাই' : 'V1 যাচাই');
      const footerBtn = LP.answered
        ? `<button type="button" class="lp-btn lp-btn-primary" id="lpNextBtn">পরবর্তী ধাপ (Enter) →</button>`
        : `<button type="button" class="lp-btn lp-btn-ghost" id="lpPeekBtn">👁️ কার্ড দেখে নিন (পিক)</button>`;

      bodyHtml = `<div class="lp-mcq-wrap"><div class="lp-chip">${esc(vLabel)}</div><div class="lp-q">${esc(item.mcq.q)}</div>${item.mcq.svg ? renderSvgBox(item.mcq.svg) : ''}<div class="lp-opts">${optsHtml}</div>${feedbackHtml}</div><div class="lp-footer">${footerBtn}</div>`;
      overlay.innerHTML = `<div class="lp-shell">${headerHtml}<div class="lp-body">${bodyHtml}</div></div>`;
    } else if (item.type === 'myth') {
      const mb = item.card?.mythBuster || { statement: '', isTrue: false, why: '' };
      const trueCls = LP.mythAnswered ? (mb.isTrue ? 'lp-opt-correct' : (LP.mythChoice === true ? 'lp-opt-wrong' : 'lp-opt-dim')) : '';
      const falseCls = LP.mythAnswered ? (!mb.isTrue ? 'lp-opt-correct' : (LP.mythChoice === false ? 'lp-opt-wrong' : 'lp-opt-dim')) : '';
      const fbHtml = LP.mythAnswered
        ? `<div class="lp-feedback ${LP.mythChoice === mb.isTrue ? 'ok' : 'bad'}"><div class="lp-fb-title">${LP.mythChoice === mb.isTrue ? '✓ সঠিক!' : '✗ ভুল!'} (সঠিক উত্তর: ${mb.isTrue ? 'সত্য' : 'মিথ্যা'})</div><div>${esc(mb.why)}</div></div>`
        : '';
      bodyHtml = `<div class="lp-myth-wrap"><div class="lp-chip lp-chip-amber">🔍 মিথ বাস্টার · সত্য না মিথ্যা?</div><div class="lp-q">${esc(mb.statement)}</div><div class="lp-tf-row"><button type="button" class="lp-opt lp-tf ${trueCls}" data-lp-myth="true" ${LP.mythAnswered ? 'disabled' : ''}>সত্য (True)</button><button type="button" class="lp-opt lp-tf ${falseCls}" data-lp-myth="false" ${LP.mythAnswered ? 'disabled' : ''}>মিথ্যা (False)</button></div>${fbHtml}</div><div class="lp-footer">${LP.mythAnswered ? `<button type="button" class="lp-btn lp-btn-primary" id="lpNextBtn">পরবর্তী ধাপ →</button>` : ''}</div>`;
      overlay.innerHTML = `<div class="lp-shell">${headerHtml}<div class="lp-body">${bodyHtml}</div></div>`;
    }

    bindStepEvents(overlay);
    renderMathEl(overlay);
    const lb = overlay.querySelector('.lp-body'); if (lb) lb.scrollTop = 0;
  }

  function renderLessonComplete(overlay) {
    S.learnProgress[LP.chId] = { chId: LP.chId, cardIdx: 0, queueIdx: 0, completed: true, savedAt: Date.now() };
    saveState(true);
    overlay.innerHTML = `
      <div class="lp-shell">
        <div class="lp-header">
          <button type="button" class="lp-close" id="lpCloseBtn" aria-label="বন্ধ করুন">✕</button>
          <div class="lp-prog-wrap"><div class="lp-prog-meta"><span>পাঠ সম্পন্ন!</span><span>১০০%</span></div><div class="lp-prog-bar"><div class="lp-prog-fill" style="width:100%"></div></div></div>
        </div>
        <div class="lp-body lp-done">
          <div style="font-size:38px;margin-bottom:8px;">🎉</div>
          <h3 style="margin:0 0 8px;">চমৎকার! অধ্যায়টি শেষ হয়েছে</h3>
          <div class="lp-stats">
            <div>পঠিত কার্ড: <strong>${bn(LP.stats.cardsRead)}</strong></div>
            <div>সঠিক MCQ: <strong>${bn(LP.stats.mcqRight)}</strong></div>
            <div>ভুল MCQ: <strong>${bn(LP.stats.mcqMiss)}</strong></div>
            <div>মিথ বাস্টার: <strong>${bn(LP.stats.mythRight)}/${bn(LP.stats.mythRight + LP.stats.mythMiss)}</strong></div>
          </div>
          <div class="lp-footer"><button type="button" class="lp-btn lp-btn-primary" id="lpDoneBtn">সমাপ্ত করুন</button></div>
        </div>
      </div>`;
    document.getElementById('lpCloseBtn')?.addEventListener('click', closeLearnPlayer);
    document.getElementById('lpDoneBtn')?.addEventListener('click', closeLearnPlayer);
  }

  function bindStepEvents(overlay) {
    document.getElementById('lpCloseBtn')?.addEventListener('click', closeLearnPlayer);
    document.getElementById('lpStrictToggle')?.addEventListener('change', (e) => {
      S.strictMode = Boolean(e.target.checked);
      saveState(true);
      renderLearnStep();
    });
    document.getElementById('lpUnderstandCheck')?.addEventListener('change', (e) => {
      LP.strictChecked = Boolean(e.target.checked);
      setStrictGateState();
    });
    document.getElementById('lpNextBtn')?.addEventListener('click', advanceLearnStep);
    document.getElementById('lpReturnBtn')?.addEventListener('click', returnFromPeek);
    document.getElementById('lpPeekBtn')?.addEventListener('click', () => {
      const cur = LP.queue[LP.idx];
      if (cur && cur.cardId) peekLearnCard(cur.cardId);
    });
    overlay.querySelectorAll('[data-lp-opt]').forEach(btn => {
      btn.addEventListener('click', () => submitLearnMcq(Number(btn.getAttribute('data-lp-opt'))));
    });
    overlay.querySelectorAll('[data-lp-myth]').forEach(btn => {
      btn.addEventListener('click', () => submitLearnMyth(btn.getAttribute('data-lp-myth') === 'true'));
    });
  }

  function submitLearnMcq(optIdx) {
    const item = LP.queue[LP.idx];
    if (!item || item.type !== 'mcq' || LP.answered) return;
    LP.answered = true;
    LP.selectedOpt = optIdx;
    const isCorrect = optIdx === item.display.correctDisplayIdx;
    if (isCorrect) {
      LP.stats.mcqRight += 1;
      item.streakMiss = 0;
    } else {
      LP.stats.mcqMiss += 1;
      const newStreak = (item.streakMiss || 0) + 1;
      item.streakMiss = newStreak;
      recordMistake('drill', item.drillId, item.variantIdx);
      const drill = DRILL_MAP[item.drillId];
      const card = DATA.learnById[item.cardId] || null;
      if (newStreak === 1) {
        const hasV3 = drill && Array.isArray(drill.variants) && drill.variants[2];
        const retryVIdx = hasV3 ? 2 : (drill?.variants?.[1] ? 1 : item.variantIdx);
        const retryMcq = hasV3 ? drill.variants[2] : item.mcq;
        LP.queue.splice(LP.idx + 1, 0, {
          type: 'mcq', cardId: item.cardId, drillId: item.drillId,
          variantIdx: retryVIdx, mcq: retryMcq, display: buildShuffledDisplay(retryMcq), streakMiss: newStreak
        });
        toast(hasV3 ? 'আরেকটি অনুরূপ প্রশ্ন (V3) যুক্ত করা হলো' : 'আবার চেষ্টা করতে প্রশ্নটি পুনরায় যুক্ত হলো');
      } else if (newStreak >= 2 && card) {
        const injectItems = [{
          type: 'card', card, chunkNum: findCurrentChunkCardIdx() + 1,
          chunkTotal: getChapterLearnCards(LP.chId).length, isRedirect: true
        }];
        if (card.mythBuster && card.mythBuster.statement) {
          injectItems.push({ type: 'myth', cardId: card.id, card });
        }
        LP.queue.splice(LP.idx + 1, 0, ...injectItems);
        toast('পরপর ২ ভুল! কার্ড রিডাইরেক্ট ও মিথ বাস্টার যুক্ত হলো');
      }
    }
    renderLearnStep();
    saveLearnProgress();
  }

  function submitLearnMyth(choiceBool) {
    const item = LP.queue[LP.idx];
    if (!item || item.type !== 'myth' || LP.mythAnswered) return;
    LP.mythAnswered = true;
    LP.mythChoice = Boolean(choiceBool);
    if (LP.mythChoice === Boolean(item.card?.mythBuster?.isTrue)) LP.stats.mythRight += 1;
    else LP.stats.mythMiss += 1;
    renderLearnStep();
    saveLearnProgress();
  }

  function peekLearnCard(cardId) {
    const card = DATA.learnById[cardId];
    if (!card) return;
    if (!LP.isPeeking) {
      LP.returnIdx = LP.idx;
      LP.isPeeking = true;
      LP.queue.splice(LP.idx, 0, {
        type: 'card', card, chunkNum: findCurrentChunkCardIdx() + 1,
        chunkTotal: getChapterLearnCards(LP.chId).length, isRedirect: false, isPeekCopy: true
      });
    }
    renderLearnStep();
  }

  function returnFromPeek() {
    if (!LP.isPeeking) return;
    const cur = LP.queue[LP.idx];
    if (cur && cur.isPeekCopy) LP.queue.splice(LP.idx, 1);
    LP.isPeeking = false;
    if (typeof LP.returnIdx === 'number') LP.idx = Math.min(LP.returnIdx, Math.max(0, LP.queue.length - 1));
    LP.returnIdx = null;
    renderLearnStep();
  }

  function advanceLearnStep() {
    const cur = LP.queue[LP.idx];
    if (!cur) return;
    if (cur.type === 'card' && !cur.isPeekCopy) {
      if (markCardRead(cur.card.id)) LP.stats.cardsRead += 1;
    }
    LP.idx += 1;
    LP.answered = false; LP.selectedOpt = -1; LP.mythAnswered = false; LP.mythChoice = null;
    saveLearnProgress();
    renderLearnStep();
  }

  function saveLearnProgress() {
    if (!LP.chId) return;
    S.learnProgress[LP.chId] = {
      chId: LP.chId,
      cardIdx: findCurrentChunkCardIdx(),
      queueIdx: LP.isPeeking && typeof LP.returnIdx === 'number' ? LP.returnIdx : LP.idx,
      completed: LP.idx >= LP.queue.length,
      savedAt: Date.now()
    };
    saveState(true);
  }

  function closeLearnPlayer() {
    stopStrictTimer();
    if (LP.isPeeking) returnFromPeek();
    if (LP.active) saveLearnProgress();
    LP.active = false;
    const overlay = document.getElementById('learnOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('overlay-open');
      delete overlay.dataset.mode;
    }
    if (UI.tab === 'learn') render();
  }

  /* ---- Read-Only Cross-Tab Micro-Card Preview (Zero Progress Side Effects) ---- */
  function renderPreviewOverlay() {
    const overlay = document.getElementById('learnOverlay');
    if (!overlay) return;
    const card = CARD_PREVIEW.cards[CARD_PREVIEW.idx];
    const total = CARD_PREVIEW.cards.length;
    const idx = CARD_PREVIEW.idx;
    const chName = CH_MAP[card?.chapterId]?.name || card?.chapterId || '';

    const cardHtml = card
      ? renderLearnCardHtml(card, { chunkNum: idx + 1, chunkTotal: total, strict: false, isPreview: true, alreadyRead: true })
      : `<div class="card" style="text-align:center;padding:24px;">মাইক্রো-কার্ড লোড হয়নি।</div>`;

    overlay.innerHTML = `
      <div class="lp-shell">
        <div class="lp-header">
          <button type="button" class="lp-close" id="previewCloseBtn" aria-label="বন্ধ করুন">✕</button>
          <div class="lp-prog-wrap">
            <div class="lp-prog-meta">
              <span>👁️ প্রিভিউ · ${esc(chName)}</span>
              <span>${bn(idx + 1)} / ${bn(total)}</span>
            </div>
            <div class="lp-prog-bar"><div class="lp-prog-fill" style="width:${Math.round(((idx + 1) / Math.max(1, total)) * 100)}%"></div></div>
          </div>
        </div>
        <div class="lp-body">
          ${cardHtml}
          <div class="lp-footer">
            <button type="button" class="lp-btn lp-btn-ghost" id="previewPrevBtn" ${idx <= 0 ? 'disabled' : ''}>← আগের</button>
            <span class="muted" style="font-size:11.5px;">প্রগ্রেস অপরিবর্তিত থাকে</span>
            <button type="button" class="lp-btn lp-btn-ghost" id="previewNextBtn" ${idx >= total - 1 ? 'disabled' : ''}>পরের →</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('previewCloseBtn')?.addEventListener('click', closeMicroCardPreview);
    document.getElementById('previewPrevBtn')?.addEventListener('click', () => stepMicroCardPreview(-1));
    document.getElementById('previewNextBtn')?.addEventListener('click', () => stepMicroCardPreview(1));
    if (card) bindCardInteractiveButtons(overlay, card.id);
    renderMathEl(overlay);
    const lb = overlay.querySelector('.lp-body'); if (lb) lb.scrollTop = 0;
  }

  function openMicroCardDirect(chId, cardId) {
    const cid = resolveCardId(cardId);
    const cardObj = cid ? DATA.learnById[cid] : null;
    const resolvedCh = chId || cardObj?.chapterId || null;
    const chCards = resolvedCh ? getChapterLearnCards(resolvedCh) : DATA.learn.slice();
    let startIdx = cid ? chCards.findIndex(c => c.id === cid) : 0;
    if (startIdx < 0) {
      CARD_PREVIEW.cards = cardObj ? [cardObj] : chCards;
      startIdx = 0;
    } else {
      CARD_PREVIEW.cards = chCards;
    }
    CARD_PREVIEW.active = true;
    CARD_PREVIEW.chId = resolvedCh;
    CARD_PREVIEW.idx = Math.max(0, startIdx);
    CARD_PREVIEW.prevFocusEl = document.activeElement;

    const overlay = document.getElementById('learnOverlay');
    if (overlay) {
      overlay.dataset.mode = 'card_preview';
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('overlay-open');
      renderPreviewOverlay();
    }
  }

  function stepMicroCardPreview(delta) {
    if (!CARD_PREVIEW.active) return;
    const next = CARD_PREVIEW.idx + delta;
    if (next < 0 || next >= CARD_PREVIEW.cards.length) return;
    CARD_PREVIEW.idx = next;
    renderPreviewOverlay();
  }

  function closeMicroCardPreview() {
    CARD_PREVIEW.active = false;
    const overlay = document.getElementById('learnOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('overlay-open');
      delete overlay.dataset.mode;
    }
    if (CARD_PREVIEW.prevFocusEl && typeof CARD_PREVIEW.prevFocusEl.focus === 'function') {
      try { CARD_PREVIEW.prevFocusEl.focus(); } catch (_) {}
    }
    CARD_PREVIEW.prevFocusEl = null;
  }

  function closeLearnOverlayAny() {
    if (LP.active) closeLearnPlayer();
    if (CARD_PREVIEW.active) closeMicroCardPreview();
  }

  function jumpToDrillFromCard(drillId) {
    if (!drillId) return;
    closeLearnOverlayAny();
    window.app.startSingleConceptDrill(drillId);
  }

  function jumpToReflexFromCard(refId) {
    if (!refId) return;
    closeLearnOverlayAny();
    window.app.jumpToReflex(refId);
  }

  /* ---- Per-Card Inline AI Tutor & Saved Notes ---- */
  function openCardAi(cardId) {
    const card = DATA.learnById[cardId];
    if (!card) return;
    if (!Array.isArray(S.cardChats[cardId])) S.cardChats[cardId] = [];
    UI.aiKey = cardId;
    UI.aiCardId = cardId;
    const ins = card.intuitionStructured || {};
    UI.aiCtx = {
      subject: 'HSC Physics — Agri Cluster (ACAS 2026-27), 20 MCQ, 36s/Q, no-calculator',
      type: 'Conceptual Micro-Card',
      id: card.id,
      title: card.title || '',
      intuitionStructured: { tldr: ins.tldr || '', points: (ins.points || []).slice(0, 2), hook: ins.hook || '' },
      formulas: (card.formulas || []).map(f => ({ label: f.label || '', latex: f.latex || '', whenToUse: f.whenToUse || '' })),
      tip: card.tip || ''
    };
    const previewEl = document.getElementById('aiContextPreview');
    if (previewEl) previewEl.textContent = ins.tldr ? `${card.title}: ${ins.tldr}` : (card.title || '');
    const quickRow = document.getElementById('aiQuickRow');
    if (quickRow) {
      quickRow.innerHTML = CARD_AI_PROMPTS.map(p => `<button class="chip" type="button" onclick="app.sendAi('${esc(p)}')">${esc(p)}</button>`).join('');
    }
    renderAiLog();
    openModal('aiModal');
    renderMathEl(document.getElementById('aiModal'));
  }

  function deleteCardAiNote(cardId, startIdx, count) {
    const hist = Array.isArray(S.cardChats[cardId]) ? S.cardChats[cardId] : [];
    if (!hist.length || startIdx < 0 || startIdx >= hist.length) return;
    hist.splice(startIdx, count || 2);
    S.cardChats[cardId] = hist;
    saveState(true);
    renderCardSavedAiNotes(cardId);
    if (UI.aiKey === cardId) renderAiLog();
  }

  function renderCardSavedAiNotes(cardId) {
    const wrap = document.getElementById('cardSavedAiWrap');
    if (!wrap) return;
    const hist = Array.isArray(S.cardChats[cardId]) ? S.cardChats[cardId] : [];
    const pairs = [];
    for (let i = 0; i < hist.length; i++) {
      if (hist[i]?.role === 'user' && hist[i + 1]?.role === 'assistant') {
        pairs.push({ startIdx: i, count: 2, q: hist[i].content || '', a: hist[i + 1].content || '' });
        i++;
      }
    }
    if (!pairs.length) { wrap.innerHTML = ''; wrap.style.display = 'none'; return; }
    wrap.style.display = '';
    wrap.innerHTML =
      `<div style="font-weight:700;font-size:13px;margin-bottom:6px;color:var(--accent);">🤖 সংরক্ষিত AI নোট (${bn(pairs.length)})</div>` +
      pairs.map(p => `
        <div class="card-ai-note" style="padding:9px 11px;border:1px solid var(--border);border-radius:10px;margin-bottom:7px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div style="font-weight:600;font-size:13px;">প্রশ্ন: ${esc(p.q)}</div>
            <button type="button" class="btn-del-ai-note" style="flex-shrink:0;font-size:11.5px;padding:2px 8px;border-radius:6px;cursor:pointer;" onclick="app.deleteCardAiNote('${esc(cardId)}',${p.startIdx},${p.count})">মুছুন</button>
          </div>
          <div style="margin-top:5px;font-size:13px;line-height:1.5;">${esc(p.a).replace(/\n/g, '<br>')}</div>
        </div>
      `).join('');
    renderMathEl(wrap);
  }

  function render() {
    const main = document.getElementById('appMain');
    if (!main) return;
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === UI.tab));
    if (UI.tab !== 'drill') stopDrillTimer();
    main.innerHTML = UI.tab === 'learn' ? renderLearnTab() : UI.tab === 'mock' ? renderMockTab() : UI.tab === 'drill' ? renderDrillTab() : UI.tab === 'reflex' ? renderReflexTab() : renderWeakTab();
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
    jumpToReflex(srsId) { closeModal('expModal'); closeLearnOverlayAny(); UI.tab = 'reflex'; UI.reflex.focusId = srsId; buildReflexQueue(); render(); },
    jumpToLinkedDrill(drillId) {
      const c = DRILL_MAP[drillId]; if (!c) return;
      closeLearnOverlayAny();
      UI.tab = 'mock'; UI.qbSource = 'drill'; UI.dqView = 'concept'; UI.dqPaper = 'all';
      UI.dqCh = c.chapterId; UI.dqTier = 'all'; UI.dqPyqOnly = false; UI.dqQuery = c.title; UI.dqLimit = 20;
      render();
      setTimeout(() => document.getElementById('card_' + drillId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    },
    setWeakFilter(f) { UI.weakFilter = f; render(); },
    clearWeakItem(kind, id, vIdx) { clearMistake(kind, id, vIdx); render(); toast('আয়ত্ত তালিকায় সরানো হয়েছে'); },
    startWeakDrill() { UI.drill.weakOnly = true; UI.tab = 'drill'; buildDrillQueue(); render(); },
    openAi,
    sendAi,
    setLearnPaperFilter,
    toggleLearnStrictMode,
    toggleCardBookmark,
    openChapterCardIndex,
    handleCardIndexPick,
    startLearnLesson,
    openMicroCardDirect,
    stepMicroCardPreview,
    closeMicroCardPreview,
    closeLearnPlayer,
    jumpToDrillFromCard,
    jumpToReflexFromCard,
    openCardAi,
    deleteCardAiNote
  };

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (document.querySelector('.modal-backdrop.open')) return;
    const learnOv = document.getElementById('learnOverlay');
    if (learnOv && learnOv.classList.contains('open')) {
      if (e.key === 'Escape') { e.preventDefault(); closeLearnOverlayAny(); return; }
      if (CARD_PREVIEW.active) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); stepMicroCardPreview(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); stepMicroCardPreview(1); }
        return;
      }
      if (LP.active) {
        if (e.key === 'ArrowLeft') { const b = document.getElementById('lpReturnBtn'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
        if (e.key === 'ArrowRight' || e.key === 'Enter') { const b = document.getElementById('lpNextBtn'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
        if (['1','2','3','4'].includes(e.key)) { const b = learnOv.querySelector(`[data-lp-opt="${Number(e.key)-1}"]`); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
      }
      return;
    }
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
    const FONT_STEPS = [
      { scale: 1, label: 'অ', name: 'স্বাভাবিক (১০০%)' },
      { scale: 1.12, label: 'অ+', name: 'বড় (১১২%)' },
      { scale: 1.25, label: 'অ++', name: 'আরও বড় (১২৫%)' },
      { scale: 1.38, label: 'অ+++', name: 'সর্বোচ্চ (১৩৮%)' }
    ];
    function applyFontScale(scale) {
      const idx = FONT_STEPS.findIndex(x => Math.abs(x.scale - Number(scale)) < 0.02);
      const step = FONT_STEPS[idx >= 0 ? idx : 0];
      S.fontScale = step.scale;
      document.documentElement.style.setProperty('--fs', String(step.scale));
      const fb = document.getElementById('fontBtn');
      if (fb) fb.textContent = step.label;
      return step;
    }
    applyFontScale(S.fontScale || 1);
    document.getElementById('fontBtn')?.addEventListener('click', () => {
      const curIdx = FONT_STEPS.findIndex(x => Math.abs(x.scale - (S.fontScale || 1)) < 0.02);
      const next = FONT_STEPS[(curIdx + 1) % FONT_STEPS.length];
      applyFontScale(next.scale);
      saveState(false);
      toast('ফন্ট সাইজ: ' + next.name);
    });
    document.querySelectorAll('.modal-backdrop').forEach(mb => {
      mb.addEventListener('click', (e) => { if (e.target === mb) closeModal(mb.id); });
    });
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
      const [pyqRes, drillRes, srsRes, learnRes] = await Promise.all([
        fetch('./data/pyq.json'),
        fetch('./data/drills.json'),
        fetch('./data/srs.json'),
        fetch('./data/learn.json?v=12', { cache: 'no-cache' }).catch(() => null)
      ]);
      const [pyqJson, drillJson, srsJson, learnJson] = await Promise.all([
        pyqRes.json(),
        drillRes.json(),
        srsRes.json(),
        learnRes && learnRes.ok ? learnRes.json().catch(() => []) : []
      ]);
      DATA.pyq = pyqJson.items || []; DATA.analytics = pyqJson.analytics || null;
      DATA.drills = drillJson.items || []; DATA.srs = srsJson.items || [];
      DATA.learn = Array.isArray(learnJson) ? learnJson : (learnJson?.items || []);
      CH_MAP = {}; PYQ_MAP = {}; DRILL_MAP = {}; SRS_MAP = {};
      DATA.learnById = {}; DATA.learnByChapter = {}; DATA.learnByDrill = {}; DATA.learnByRef = {};
      DATA.drillsById = {}; DATA.srsById = {};
      for (const ch of (DATA.analytics?.chapters || [])) CH_MAP[ch.id] = ch;
      for (const q of DATA.pyq) PYQ_MAP[q.id] = q;
      for (const c of DATA.drills) { DRILL_MAP[c.id] = c; DATA.drillsById[c.id] = c; }
      for (const s of DATA.srs) { SRS_MAP[s.id] = s; DATA.srsById[s.id] = s; }
      for (const card of DATA.learn) {
        if (!card || !card.id) continue;
        DATA.learnById[card.id] = card;
        if (card.chapterId) {
          if (!DATA.learnByChapter[card.chapterId]) DATA.learnByChapter[card.chapterId] = [];
          DATA.learnByChapter[card.chapterId].push(card);
        }
        if (card.drillId) DATA.learnByDrill[card.drillId] = card;
        if (card.refId) DATA.learnByRef[card.refId] = card;
      }
      buildDrillQueue(); buildReflexQueue(); render();
      if (S.phone) pullCloud();
    } catch (err) {
      document.getElementById('appMain').innerHTML = `<div class="card" style="color:var(--red);">ডেটা লোড ব্যর্থ হয়েছে: ${esc(err.message)}</div>`;
    }
    if ('serviceWorker' in navigator) {
      let swReloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swReloaded) return;
        swReloaded = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => { reg.update().catch(() => {}); })
        .catch(() => {});
    }
  }

  boot();
})();
