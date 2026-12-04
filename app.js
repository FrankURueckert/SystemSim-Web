(function () {
  'use strict';
  const E = window.SystemSimEngine;
  const T = window.SystemSimTemplates;
  const STORAGE_KEY = 'systemsim_pwa_models_v1';
  const LANG_KEY = 'systemsim_pwa_lang_v1';
  const CHART_COLORS = ['#0F4C81', '#D94626', '#00897B', '#D97706', '#7C3AED', '#0284C7', '#DB2777', '#4D7C0F'];

  const STR = {
    de: {
      subtitle: 'System Dynamics & Vensim (.mdl) Simulator',
      privacy: '100 % Offline • iPhone PWA • Vensim .mdl kompatibel',
      iosInstall: 'Tipp für iPhone: Tippe in Safari auf Teilen (↑) → „Zum Home-Bildschirm“, um SystemSim wie eine native App offline zu nutzen.',
      importMdl: '.mdl importieren', newModel: 'Neues Modell', manual: 'Handbuch',
      myModels: 'Eigene & importierte Modelle', examples: 'Beispielmodelle (5)',
      noCustom: 'Noch keine eigenen Modelle. Importiere eine Vensim-.mdl-Datei oder erstelle ein neues Modell.',
      searchModels: 'Modelle durchsuchen...', searchVars: 'Variablen suchen...',
      stocks: 'Bestände', flows: 'Flüsse', vars: 'Var.',
      tabDiagram: 'Diagramm', tabEquations: 'Gleichungen', tabSimulate: 'Prognose', tabManual: 'Handbuch',
      exportMdl: '.mdl Export', exportCsv: 'CSV Export', duplicate: 'Kopie', del: 'Löschen',
      edit: 'Bearbeiten', save: 'Speichern', cancel: 'Abbrechen', create: 'Erstellen',
      addStock: '+ Bestand', addFlow: '+ Fluss', addVar: '+ Variable', autoLayout: 'Auto-Layout', fit: 'Einpassen',
      control: 'Simulationssteuerung (.Control)', horizon: 'Prognosehorizont (FINAL TIME)',
      params: 'Live Parameter-Slider (SyntheSim)', reset: 'Zurücksetzen', saveScenario: 'Szenario speichern',
      scenarios: 'Szenarien vergleichen', baseline: 'Basis', compareBase: 'Basis gestrichelt anzeigen',
      kpi: 'KPI-Kennzahlen', touchHint: 'Chart berühren & ziehen für exakte Zeitwerte',
      openEx: 'Beispiel öffnen', syntaxOk: 'Syntax gültig', syntaxErr: 'Syntaxfehler'
    },
    en: {
      subtitle: 'System Dynamics & Vensim (.mdl) Simulator',
      privacy: '100% Offline • iPhone PWA • Vensim .mdl Compatible',
      iosInstall: 'iPhone tip: Tap Share (↑) → "Add to Home Screen" in Safari to install SystemSim as an offline app.',
      importMdl: 'Import .mdl', newModel: 'New Model', manual: 'Manual',
      myModels: 'My & Imported Models', examples: 'Built-in Examples (5)',
      noCustom: 'No custom models yet. Import any Vensim .mdl file or create a new model.',
      searchModels: 'Search models...', searchVars: 'Search variables...',
      stocks: 'Stocks', flows: 'Flows', vars: 'Vars',
      tabDiagram: 'Diagram', tabEquations: 'Equations', tabSimulate: 'Forecast', tabManual: 'Manual',
      exportMdl: 'Export .mdl', exportCsv: 'Export CSV', duplicate: 'Duplicate', del: 'Delete',
      edit: 'Edit', save: 'Save', cancel: 'Cancel', create: 'Create',
      addStock: '+ Stock', addFlow: '+ Flow', addVar: '+ Variable', autoLayout: 'Auto-Layout', fit: 'Fit',
      control: 'Simulation Control (.Control)', horizon: 'Forecast Horizon (FINAL TIME)',
      params: 'Live Parameter Sliders (SyntheSim)', reset: 'Reset', saveScenario: 'Save Scenario',
      scenarios: 'Compare Scenarios', baseline: 'Baseline', compareBase: 'Show dashed baseline',
      kpi: 'KPI Summary', touchHint: 'Touch & drag chart to inspect exact values',
      openEx: 'Open Example', syntaxOk: 'Syntax valid', syntaxErr: 'Syntax error'
    }
  };

  function detectLang() {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'de' || saved === 'en') return saved;
    return (navigator.language || 'de').toLowerCase().startsWith('en') ? 'en' : 'de';
  }

  function loadAllModels() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch (_) { saved = []; }
    const savedMap = new Map(saved.map((m) => [m.id, m]));
    const custom = saved.filter((m) => !m.isBuiltIn);
    const builtIns = T.buildBuiltInTemplates().map((tpl) => savedMap.get(tpl.id) || tpl);
    return [...custom, ...builtIns];
  }

  function persistModels(models) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(models)); } catch (_) {}
  }

  const state = {
    lang: detectLang(),
    models: loadAllModels(),
    screen: 'library', // library | workspace | manual
    activeModelId: null,
    tab: 'diagram', // diagram | equations | simulate | manual
    search: '',
    varSearch: '',
    varFilter: 'ALL',
    selectedNodeId: null,
    selectedPlotVars: new Set(),
    overrides: {},
    horizonOverride: null,
    compareBaseline: true,
    enabledScenarioIds: new Set(),
    baselineResult: null,
    activeResult: null,
    scenarioResults: [],
    scrubFrac: null,
    iosBannerDismissed: false,
    cam: { scale: 1, ox: 0, oy: 0, fittedModelId: null }
  };

  const s = () => STR[state.lang];
  const activeModel = () => state.models.find((m) => m.id === state.activeModelId) || null;

  function showToast(msg) {
    const root = document.getElementById('toastRoot');
    root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { root.innerHTML = ''; }, 2800);
  }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function saveModelUpdate(updated, resim = true) {
    state.models = state.models.map((m) => (m.id === updated.id ? updated : m));
    persistModels(state.models);
    if (resim) runSimulation();
  }

  function runSimulation() {
    const m = activeModel();
    if (!m) return;
    const ctrl = state.horizonOverride && state.horizonOverride > m.control.initialTime
      ? { ...m.control, finalTime: state.horizonOverride }
      : m.control;
    state.baselineResult = E.simulate(m, {}, ctrl, 'Baseline');
    state.activeResult = Object.keys(state.overrides).length
      ? E.simulate(m, state.overrides, ctrl, 'Forecast')
      : state.baselineResult;
    state.scenarioResults = (m.scenarios || [])
      .filter((sc) => state.enabledScenarioIds.has(sc.id))
      .map((sc) => {
        const scCtrl = sc.finalTimeOverride && sc.finalTimeOverride > m.control.initialTime
          ? { ...m.control, finalTime: sc.finalTimeOverride }
          : ctrl;
        return { scenario: sc, result: E.simulate(m, sc.parameterOverrides || {}, scCtrl, sc.name) };
      });
  }

  function openModel(id, tab = 'diagram') {
    const m = state.models.find((x) => x.id === id);
    if (!m) return;
    state.activeModelId = id;
    state.screen = 'workspace';
    state.tab = tab;
    state.selectedNodeId = null;
    state.overrides = {};
    state.horizonOverride = null;
    state.scrubFrac = null;
    const defaultPlots = m.variables.filter((v) => v.type === 'STOCK').slice(0, 3).map((v) => v.key);
    state.selectedPlotVars = new Set(defaultPlots.length ? defaultPlots : m.variables.slice(0, 2).map((v) => v.key));
    state.enabledScenarioIds = new Set((m.scenarios || []).map((sc) => sc.id));
    state.cam.fittedModelId = null;
    runSimulation();
    render();
  }

  function downloadTextFile(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 250);
  }

  // --- File Import (.mdl) ---
  document.getElementById('mdlFileInput').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch (_) {
        text = new TextDecoder('windows-1252').decode(buf);
      }
      const name = file.name.replace(/\.mdl$/i, '') || 'Import';
      const parsed = E.parseVensimMdl(text, name);
      parsed.isBuiltIn = false;
      state.models = [parsed, ...state.models];
      persistModels(state.models);
      showToast(`${name} (${parsed.variables.length} ${s().vars})`);
      openModel(parsed.id, 'diagram');
    } catch (err) {
      showToast('Import error: ' + err.message);
    }
  });

  // --- Render Root ---
  function render() {
    renderTopbar();
    renderTabbar();
    const main = document.getElementById('main');
    main.className = (state.screen === 'workspace' && state.tab === 'diagram') ? 'diagram-mode' : '';
    if (state.screen === 'library') renderLibrary(main);
    else if (state.screen === 'manual') renderManual(main);
    else if (state.tab === 'diagram') renderDiagram(main);
    else if (state.tab === 'equations') renderEquations(main);
    else if (state.tab === 'simulate') renderSimulate(main);
    else renderManual(main);
  }

  function renderTopbar() {
    const tb = document.getElementById('topbar');
    const m = activeModel();
    if (state.screen === 'library') {
      tb.innerHTML = `
        <div class="topbar-left">
          <img src="./icons/icon-192.png" alt="SystemSim" class="brand-icon">
          <span class="topbar-title">SystemSim</span>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn" id="btnOpenManual">📖 ${esc(s().manual)}</button>
          <button class="icon-btn" id="btnToggleLang">${state.lang === 'de' ? 'DE / EN' : 'EN / DE'}</button>
        </div>`;
      document.getElementById('btnOpenManual').onclick = () => { state.screen = 'manual'; render(); };
      document.getElementById('btnToggleLang').onclick = () => {
        state.lang = state.lang === 'de' ? 'en' : 'de';
        localStorage.setItem(LANG_KEY, state.lang);
        render();
      };
    } else if (state.screen === 'manual') {
      tb.innerHTML = `
        <div class="topbar-left">
          <button class="icon-btn" id="btnBack">←</button>
          <span class="topbar-title">${esc(s().manual)}</span>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn" id="btnToggleLang">${state.lang.toUpperCase()}</button>
        </div>`;
      document.getElementById('btnBack').onclick = () => { state.screen = 'library'; render(); };
      document.getElementById('btnToggleLang').onclick = () => {
        state.lang = state.lang === 'de' ? 'en' : 'de';
        localStorage.setItem(LANG_KEY, state.lang);
        render();
      };
    } else {
      tb.innerHTML = `
        <div class="topbar-left">
          <button class="icon-btn" id="btnBack">←</button>
          <span class="topbar-title">${esc(m ? m.name : '')}</span>
        </div>
        <div class="topbar-actions">
          <button class="icon-btn" id="btnExportMdl">⬇ .mdl</button>
        </div>`;
      document.getElementById('btnBack').onclick = () => { state.screen = 'library'; render(); };
      document.getElementById('btnExportMdl').onclick = () => {
        if (!m) return;
        downloadTextFile(m.name.replace(/[^a-zA-Z0-9._-]/g, '_') + '.mdl', E.serializeVensimMdl(m), 'text/plain;charset=utf-8');
        showToast(s().exportMdl + ' OK');
      };
    }
  }

  function renderTabbar() {
    const nav = document.getElementById('tabbar');
    if (state.screen !== 'workspace') { nav.style.display = 'none'; return; }
    nav.style.display = 'flex';
    const tabs = [
      ['diagram', '🔀', s().tabDiagram],
      ['equations', '𝑓(x)', s().tabEquations],
      ['simulate', '📈', s().tabSimulate],
      ['manual', '📖', s().tabManual]
    ];
    nav.innerHTML = tabs.map(([id, ico, lbl]) => `
      <button class="tab-btn ${state.tab === id ? 'active' : ''}" data-tab="${id}">
        <span class="tab-ico">${ico}</span><span>${esc(lbl)}</span>
      </button>`).join('');
    nav.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.onclick = () => { state.tab = btn.dataset.tab; render(); };
    });
  }

  // --- 1. Library Screen ---
  function renderLibrary(main) {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const showIosTip = isIos && !isStandalone && !state.iosBannerDismissed;

    const q = state.search.trim().toLowerCase();
    const filtered = state.models.filter((m) => !q || m.name.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q));
    const custom = filtered.filter((m) => !m.isBuiltIn);
    const builtIn = filtered.filter((m) => m.isBuiltIn);

    const cardHtml = (m) => {
      const st = m.variables.filter((v) => v.type === 'STOCK').length;
      const fl = m.variables.filter((v) => v.type === 'FLOW').length;
      return `
        <div class="card model-card" data-open="${esc(m.id)}">
          <h3>${esc(m.name)}</h3>
          ${m.description ? `<p class="desc">${esc(m.description)}</p>` : ''}
          <div class="model-card-footer">
            <div class="badges">
              <span class="badge stock">${st} ${esc(s().stocks)}</span>
              <span class="badge flow">${fl} ${esc(s().flows)}</span>
              <span class="badge">${m.variables.length} ${esc(s().vars)}</span>
            </div>
            <div style="display:flex;gap:6px">
              <button class="btn btn-tonal btn-sm" data-sim="${esc(m.id)}">▶ ${esc(s().tabSimulate)}</button>
              <button class="icon-btn btn-sm" data-dup="${esc(m.id)}" title="${esc(s().duplicate)}">⧉</button>
              ${!m.isBuiltIn ? `<button class="icon-btn danger btn-sm" data-del="${esc(m.id)}" title="${esc(s().del)}">✕</button>` : ''}
            </div>
          </div>
        </div>`;
    };

    main.innerHTML = `
      ${showIosTip ? `<div class="ios-banner"><span>${esc(s().iosInstall)}</span><button class="icon-btn btn-sm" id="dismissIos">✕</button></div>` : ''}
      <div class="hero">
        <h2>${esc(s().subtitle)}</h2>
        <p>${esc(s().privacy)}</p>
        <div class="hero-actions">
          <button class="btn btn-white" id="btnImportMdl">📂 ${esc(s().importMdl)}</button>
          <button class="btn btn-outline-white" id="btnNewModel">＋ ${esc(s().newModel)}</button>
        </div>
      </div>
      <input type="text" class="search-input" id="searchInput" placeholder="${esc(s().searchModels)}" value="${esc(state.search)}">
      <div class="section-title">${esc(s().myModels)} (${custom.length})</div>
      ${custom.length ? custom.map(cardHtml).join('') : `<div class="card muted">${esc(s().noCustom)}</div>`}
      <div class="section-title">${esc(s().examples)}</div>
      ${builtIn.map(cardHtml).join('')}
    `;

    const dis = document.getElementById('dismissIos');
    if (dis) dis.onclick = () => { state.iosBannerDismissed = true; render(); };
    document.getElementById('btnImportMdl').onclick = () => document.getElementById('mdlFileInput').click();
    document.getElementById('btnNewModel').onclick = openNewModelModal;
    document.getElementById('searchInput').oninput = (e) => { state.search = e.target.value; render(); };

    main.querySelectorAll('[data-open]').forEach((el) => {
      el.onclick = () => openModel(el.dataset.open, 'diagram');
    });
    main.querySelectorAll('[data-sim]').forEach((el) => {
      el.onclick = (e) => { e.stopPropagation(); openModel(el.dataset.sim, 'simulate'); };
    });
    main.querySelectorAll('[data-dup]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        const src = state.models.find((x) => x.id === el.dataset.dup);
        if (!src) return;
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = 'mdl_' + Math.random().toString(36).slice(2, 10);
        copy.name = src.name + ' (Copy)';
        copy.isBuiltIn = false;
        state.models = [copy, ...state.models];
        persistModels(state.models);
        openModel(copy.id, 'diagram');
      };
    });
    main.querySelectorAll('[data-del]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        state.models = state.models.filter((x) => x.id !== el.dataset.del);
        persistModels(state.models);
        render();
      };
    });
  }

  // --- 2. Interactive Stock-and-Flow Diagram Screen ---
  function renderDiagram(main) {
    const m = activeModel();
    if (!m) return;
    if (!m.views || !m.views.length) m.views = [E.generateDefaultView(m.variables)];
    const vw = m.views[0];
    const selNode = state.selectedNodeId != null ? vw.nodes.find((n) => n.id === state.selectedNodeId) : null;
    const selVar = selNode ? m.variables.find((v) => v.key === E.normalizeVarName(selNode.name)) : null;
    const selStats = selVar && state.activeResult ? state.activeResult.stats[selVar.key] : null;

    main.innerHTML = `
      <div class="diagram-wrap">
        <canvas id="diagramCanvas"></canvas>
        <div class="diagram-controls">
          <button class="icon-btn" id="btnZoomIn">＋</button>
          <button class="icon-btn" id="btnZoomOut">－</button>
          <button class="icon-btn" id="btnFit" title="${esc(s().fit)}">⌖</button>
          <button class="icon-btn" id="btnAutoLayout" title="${esc(s().autoLayout)}">✦</button>
        </div>
        ${selNode ? `
          <div class="inspector">
            <div class="row-between">
              <strong style="font-size:1rem">${esc(selNode.name)}</strong>
              ${selStats ? `<span class="badge stock">${E.formatCompact(selStats.initial)} → ${E.formatCompact(selStats.final)}</span>` : ''}
            </div>
            <div class="eq-box">${esc(selVar ? selVar.equation : '—')}</div>
            <div style="display:flex;gap:8px;margin-top:10px">
              ${selVar ? `<button class="btn btn-primary btn-sm" style="flex:1" id="btnInspEdit">${esc(s().edit)}</button>` : ''}
              ${selVar ? `<button class="btn btn-tonal btn-sm" style="flex:1" id="btnInspPlot">📈 ${esc(s().tabSimulate)}</button>` : ''}
              <button class="icon-btn btn-sm" id="btnInspClose">✕</button>
            </div>
          </div>
        ` : `
          <div class="diagram-toolbar">
            <button class="btn btn-tonal btn-sm" id="btnAddStock">${esc(s().addStock)}</button>
            <button class="btn btn-tonal btn-sm" id="btnAddFlow">${esc(s().addFlow)}</button>
            <button class="icon-btn btn-sm" id="btnAddVar">${esc(s().addVar)}</button>
          </div>
        `}
      </div>`;

    const canvas = document.getElementById('diagramCanvas');
    const fitView = () => {
      const rect = canvas.getBoundingClientRect();
      const xs = vw.nodes.flatMap((n) => [n.x - n.halfW, n.x + n.halfW]).concat(vw.clouds.map((c) => c.x));
      const ys = vw.nodes.flatMap((n) => [n.y - n.halfH, n.y + n.halfH]).concat(vw.clouds.map((c) => c.y));
      if (!xs.length || rect.width < 10) return;
      const minX = Math.min(...xs) - 60, maxX = Math.max(...xs) + 60;
      const minY = Math.min(...ys) - 60, maxY = Math.max(...ys) + 80;
      const sc = Math.max(0.3, Math.min(2.0, Math.min(rect.width / (maxX - minX), (rect.height * 0.85) / (maxY - minY))));
      state.cam = {
        scale: sc,
        ox: rect.width / 2 - ((minX + maxX) / 2) * sc,
        oy: rect.height * 0.46 - ((minY + maxY) / 2) * sc,
        fittedModelId: m.id
      };
    };

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      const { scale, ox, oy } = state.cam;
      const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      ctx.fillStyle = dark ? '#0f141b' : '#f5f7fb';
      ctx.fillRect(0, 0, rect.width, rect.height);

      // Blueprint dots
      const step = Math.max(18, 40 * scale);
      ctx.fillStyle = dark ? 'rgba(148,163,184,0.18)' : 'rgba(15,76,129,0.14)';
      for (let x = ((ox % step) + step) % step; x < rect.width; x += step) {
        for (let y = ((oy % step) + step) % step; y < rect.height; y += step) {
          ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      }

      const centers = new Map(), boxes = new Map();
      vw.nodes.forEach((n) => { centers.set(n.id, [n.x, n.y]); boxes.set(n.id, [n.halfW, n.halfH]); });
      vw.valves.forEach((v) => { centers.set(v.id, [v.x, v.y]); boxes.set(v.id, [v.halfW, v.halfH]); });
      vw.clouds.forEach((c) => { centers.set(c.id, [c.x, c.y]); boxes.set(c.id, [c.halfW, c.halfH]); });
      const toS = (wx, wy) => [wx * scale + ox, wy * scale + oy];
      const clipBox = (fx, fy, tx, ty, hw, hh) => {
        const dx = tx - fx, dy = ty - fy;
        if (!dx && !dy) return [tx, ty];
        const t = Math.min(0.95, Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9));
        return [tx - dx * t, ty - dy * t];
      };
      const arrowHead = (x, y, ang, sz, col) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - sz * Math.cos(ang - 0.45), y - sz * Math.sin(ang - 0.45));
        ctx.lineTo(x - sz * Math.cos(ang + 0.45), y - sz * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill();
      };

      // Causal arrows
      for (const a of vw.arrows) {
        if (a.isPipe) continue;
        const fc = centers.get(a.fromId), tc = centers.get(a.toId);
        if (!fc || !tc) continue;
        const [sx, sy] = toS(fc[0], fc[1]);
        const [ex0, ey0] = toS(tc[0], tc[1]);
        const tb = boxes.get(a.toId) || [40, 18];
        const cp = a.controlPoints && a.controlPoints[0] ? toS(a.controlPoints[0].x, a.controlPoints[0].y) : [(sx + ex0) / 2, (sy + ey0) / 2];
        const [ex, ey] = clipBox(cp[0], cp[1], ex0, ey0, tb[0] * scale + 3, tb[1] * scale + 3);
        ctx.strokeStyle = 'rgba(71,105,150,0.75)';
        ctx.lineWidth = Math.max(1.1, Math.min(2.8, 1.6 * scale));
        ctx.beginPath(); ctx.moveTo(sx, sy);
        let qx = sx, qy = sy;
        if (a.controlPoints && a.controlPoints.length) {
          qx = 2 * cp[0] - 0.5 * (sx + ex); qy = 2 * cp[1] - 0.5 * (sy + ey);
          ctx.quadraticCurveTo(qx, qy, ex, ey);
        } else ctx.lineTo(ex, ey);
        ctx.stroke();
        arrowHead(ex, ey, Math.atan2(ey - qy, ex - qx), Math.max(6, Math.min(13, 9 * scale)), '#476996');
      }

      // Flow pipes
      for (const a of vw.arrows) {
        if (!a.isPipe) continue;
        const fc = centers.get(a.fromId), tc = centers.get(a.toId);
        if (!fc || !tc) continue;
        const [sx, sy] = toS(fc[0], fc[1]);
        const [ex0, ey0] = toS(tc[0], tc[1]);
        const tb = boxes.get(a.toId) || [16, 16];
        const [ex, ey] = clipBox(sx, sy, ex0, ey0, tb[0] * scale, tb[1] * scale);
        const dx = ex - sx, dy = ey - sy, len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len, ny = dx / len, ph = Math.max(2, Math.min(5.5, 3.3 * scale));
        ctx.strokeStyle = '#00796B'; ctx.lineWidth = Math.max(1.2, 1.7 * scale);
        ctx.beginPath(); ctx.moveTo(sx + nx * ph, sy + ny * ph); ctx.lineTo(ex + nx * ph, ey + ny * ph); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx - nx * ph, sy - ny * ph); ctx.lineTo(ex - nx * ph, ey - ny * ph); ctx.stroke();
        if (a.isArrowheadPipe) arrowHead(ex, ey, Math.atan2(dy, dx), Math.max(9, Math.min(20, 13 * scale)), '#00796B');
      }

      // Clouds
      for (const c of vw.clouds) {
        const [cx, cy] = toS(c.x, c.y);
        const r = Math.max(7, Math.min(22, 13 * scale));
        ctx.fillStyle = 'rgba(148,163,184,0.22)'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.4;
        [[-0.45, 0, 0.72], [0, -0.22, 0.85], [0.5, 0.05, 0.7]].forEach(([oxf, oyf, rf]) => {
          ctx.beginPath(); ctx.arc(cx + r * oxf, cy + r * oyf, r * rf, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
      }

      // Valves
      for (const v of vw.valves) {
        const [vx, vy] = toS(v.x, v.y), r = Math.max(6, Math.min(18, 10 * scale));
        ctx.fillStyle = '#E0F4F1'; ctx.strokeStyle = '#00796B'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(vx - r, vy - r * 0.85); ctx.lineTo(vx + r, vy + r * 0.85);
        ctx.lineTo(vx + r, vy - r * 0.85); ctx.lineTo(vx - r, vy + r * 0.85);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }

      // Nodes
      const varMap = new Map(m.variables.map((v) => [v.key, v]));
      for (const n of vw.nodes) {
        const mv = varMap.get(E.normalizeVarName(n.name));
        const type = (n.shape === 3 || mv?.type === 'STOCK') ? 'STOCK' : (n.isValveLabel || mv?.type === 'FLOW') ? 'FLOW' : (mv?.type || 'AUXILIARY');
        const [cx, cy] = toS(n.x, n.y);
        const hw = Math.max(n.halfW * scale, 32 * Math.min(1.2, scale));
        const hh = Math.max(n.halfH * scale, 15 * Math.min(1.2, scale));
        const palette = {
          STOCK: ['#E3F0FC', '#0F4C81'], FLOW: ['#E0F4F1', '#00796B'],
          CONSTANT: ['#FEF3C7', '#B45309'], AUXILIARY: ['#EEEDFD', '#4F46E5'], UNDEFINED: ['#F1F5F9', '#64748B']
        }[type] || ['#EEEDFD', '#4F46E5'];

        const rad = type === 'STOCK' ? 6 : type === 'CONSTANT' ? 16 : 10;
        ctx.fillStyle = palette[0];
        ctx.strokeStyle = n.id === state.selectedNodeId ? '#D94626' : palette[1];
        ctx.lineWidth = n.id === state.selectedNodeId ? 3.2 : (type === 'STOCK' ? 2.4 : 1.5);
        ctx.beginPath(); ctx.roundRect(cx - hw, cy - hh, hw * 2, hh * 2, rad); ctx.fill(); ctx.stroke();

        const fs = Math.max(9, Math.min(17, 12 * scale));
        ctx.fillStyle = '#0F172A';
        ctx.font = `${type === 'STOCK' ? '700' : '500'} ${fs}px -apple-system, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const stVal = (type === 'STOCK' && mv && state.activeResult) ? state.activeResult.stats[mv.key]?.final : null;
        ctx.fillText(n.name.length > 22 ? n.name.slice(0, 20) + '…' : n.name, cx, stVal != null ? cy - fs * 0.4 : cy);
        if (stVal != null && scale >= 0.45) {
          ctx.fillStyle = palette[1];
          ctx.font = `700 ${Math.max(8, fs * 0.8)}px -apple-system, sans-serif`;
          ctx.fillText(E.formatCompact(stVal), cx, cy + fs * 0.65);
        }
      }
    };

    if (state.cam.fittedModelId !== m.id) fitView();
    requestAnimationFrame(draw);

    // Touch & Pointer interactions (pan, pinch zoom, tap-to-select, drag selected node)
    const pointers = new Map();
    let lastDist = null, dragNode = false, moved = false, startPt = null;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      const rect = canvas.getBoundingClientRect();
      startPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (pointers.size === 1 && state.selectedNodeId != null) {
        const sn = vw.nodes.find((n) => n.id === state.selectedNodeId);
        const wx = (startPt.x - state.cam.ox) / state.cam.scale;
        const wy = (startPt.y - state.cam.oy) / state.cam.scale;
        dragNode = !!(sn && Math.abs(wx - sn.x) <= sn.halfW + 18 && Math.abs(wy - sn.y) <= sn.halfH + 18);
      } else dragNode = false;
      lastDist = null;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (lastDist) {
          const factor = dist / lastDist;
          const rect = canvas.getBoundingClientRect();
          const cx = (p1.x + p2.x) / 2 - rect.left, cy = (p1.y + p2.y) / 2 - rect.top;
          const nextScale = Math.max(0.25, Math.min(3.5, state.cam.scale * factor));
          const ratio = nextScale / state.cam.scale;
          state.cam.ox = cx - (cx - state.cam.ox) * ratio;
          state.cam.oy = cy - (cy - state.cam.oy) * ratio;
          state.cam.scale = nextScale;
          draw();
        }
        lastDist = dist; moved = true;
      } else if (pointers.size === 1) {
        const dx = cur.x - prev.x, dy = cur.y - prev.y;
        if (Math.hypot(dx, dy) > 2) moved = true;
        if (dragNode && state.selectedNodeId != null) {
          const sn = vw.nodes.find((n) => n.id === state.selectedNodeId);
          if (sn) {
            sn.x += dx / state.cam.scale; sn.y += dy / state.cam.scale;
            if (sn.valveId != null) {
              const vl = vw.valves.find((v) => v.id === sn.valveId);
              if (vl) { vl.x += dx / state.cam.scale; vl.y += dy / state.cam.scale; }
            }
            draw();
          }
        } else {
          state.cam.ox += dx; state.cam.oy += dy; draw();
        }
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      pointers.delete(e.pointerId);
      if (dragNode && moved) persistModels(state.models);
      if (!moved && startPt && pointers.size === 0) {
        const wx = (startPt.x - state.cam.ox) / state.cam.scale;
        const wy = (startPt.y - state.cam.oy) / state.cam.scale;
        const hit = [...vw.nodes].reverse().find((n) => Math.abs(wx - n.x) <= n.halfW + 16 && Math.abs(wy - n.y) <= n.halfH + 16);
        state.selectedNodeId = hit ? hit.id : null;
        render();
      }
      dragNode = false; lastDist = null;
    });

    document.getElementById('btnZoomIn').onclick = () => { state.cam.scale = Math.min(3.5, state.cam.scale * 1.25); draw(); };
    document.getElementById('btnZoomOut').onclick = () => { state.cam.scale = Math.max(0.25, state.cam.scale / 1.25); draw(); };
    document.getElementById('btnFit').onclick = () => { fitView(); draw(); };
    document.getElementById('btnAutoLayout').onclick = () => {
      m.views = [E.generateDefaultView(m.variables)];
      state.cam.fittedModelId = null;
      saveModelUpdate(m, false);
      render();
    };

    if (selNode) {
      document.getElementById('btnInspClose').onclick = () => { state.selectedNodeId = null; render(); };
      const bEdit = document.getElementById('btnInspEdit');
      if (bEdit && selVar) bEdit.onclick = () => openVariableModal(selVar);
      const bPlot = document.getElementById('btnInspPlot');
      if (bPlot && selVar) bPlot.onclick = () => { state.selectedPlotVars.add(selVar.key); state.tab = 'simulate'; render(); };
    } else {
      document.getElementById('btnAddStock').onclick = () => openVariableModal(null, 'STOCK');
      document.getElementById('btnAddFlow').onclick = () => openVariableModal(null, 'FLOW');
      document.getElementById('btnAddVar').onclick = () => openVariableModal(null, 'AUXILIARY');
    }
  }

  // --- 3. Equations Screen ---
  function renderEquations(main) {
    const m = activeModel();
    if (!m) return;
    const c = m.control;
    const q = state.varSearch.trim().toLowerCase();
    const vars = m.variables
      .filter((v) => (state.varFilter === 'ALL' || v.type === state.varFilter) &&
        (!q || v.name.toLowerCase().includes(q) || v.equation.toLowerCase().includes(q)))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

    main.innerHTML = `
      <div class="card">
        <div class="row-between" style="margin-bottom:8px">
          <strong>⚙ ${esc(s().control)}</strong>
          <button class="btn btn-primary btn-sm" id="btnAddVarEq">${esc(s().addVar)}</button>
        </div>
        <div class="grid-2">
          <div class="field"><label>INITIAL TIME</label><input type="number" step="any" id="cInit" value="${c.initialTime}"></div>
          <div class="field"><label>FINAL TIME</label><input type="number" step="any" id="cFinal" value="${c.finalTime}"></div>
          <div class="field"><label>TIME STEP</label><input type="number" step="any" id="cStep" value="${c.timeStep}"></div>
          <div class="field"><label>Integrator</label>
            <select id="cMethod">
              <option value="EULER" ${c.integrationMethod === 'EULER' ? 'selected' : ''}>Euler (Vensim)</option>
              <option value="RK4" ${c.integrationMethod === 'RK4' ? 'selected' : ''}>Runge-Kutta 4 (RK4)</option>
            </select>
          </div>
        </div>
        <button class="btn btn-tonal btn-sm" id="btnSaveCtrl">${esc(s().save)}</button>
      </div>

      <input type="text" class="search-input" id="varSearch" placeholder="${esc(s().searchVars)}" value="${esc(state.varSearch)}" style="margin-bottom:8px">
      <div class="chip-row" style="margin-bottom:10px">
        ${['ALL', 'STOCK', 'FLOW', 'AUXILIARY', 'CONSTANT'].map((f) =>
          `<button class="chip ${state.varFilter === f ? 'active' : ''}" data-vf="${f}">${f}</button>`).join('')}
      </div>

      ${vars.map((v) => `
        <div class="card" style="cursor:pointer" data-editvar="${esc(v.key)}">
          <div class="row-between">
            <div><span class="badge ${v.type === 'STOCK' ? 'stock' : v.type === 'FLOW' ? 'flow' : v.type === 'CONSTANT' ? 'const' : ''}">${v.type}</span>
            <strong style="margin-left:6px">${esc(v.name)}</strong></div>
            <span class="muted">${esc(v.units || '')}</span>
          </div>
          <div class="eq-box">${esc(v.equation || '—')}</div>
          ${v.comment ? `<div class="muted" style="margin-top:6px">${esc(v.comment)}</div>` : ''}
        </div>`).join('')}
    `;

    document.getElementById('btnAddVarEq').onclick = () => openVariableModal(null, 'AUXILIARY');
    document.getElementById('btnSaveCtrl').onclick = () => {
      const t0 = parseFloat(document.getElementById('cInit').value) || 0;
      const tEnd = Math.max(t0 + 1, parseFloat(document.getElementById('cFinal').value) || 100);
      const dt = Math.max(0.001, parseFloat(document.getElementById('cStep').value) || 0.25);
      m.control = { ...m.control, initialTime: t0, finalTime: tEnd, timeStep: dt, savePer: dt, integrationMethod: document.getElementById('cMethod').value };
      state.horizonOverride = null;
      saveModelUpdate(m, true);
      showToast(s().save + ' OK');
      render();
    };
    document.getElementById('varSearch').oninput = (e) => { state.varSearch = e.target.value; render(); };
    main.querySelectorAll('[data-vf]').forEach((b) => { b.onclick = () => { state.varFilter = b.dataset.vf; render(); }; });
    main.querySelectorAll('[data-editvar]').forEach((el) => {
      el.onclick = () => {
        const v = m.variables.find((x) => x.key === el.dataset.editvar);
        if (v) openVariableModal(v);
      };
    });
  }

  // --- 4. Simulate & Forecast Screen ---
  function renderSimulate(main) {
    const m = activeModel();
    if (!m) return;
    if (!state.activeResult) runSimulation();
    const plottable = m.variables.filter((v) => v.type !== 'LOOKUP');
    const selectedVars = plottable.filter((v) => state.selectedPlotVars.has(v.key));
    const params = m.variables.filter((v) => E.numericConstantValue(v.equation) !== null);
    const hasOv = Object.keys(state.overrides).length > 0;

    const lines = [];
    selectedVars.forEach((mv, idx) => {
      const col = CHART_COLORS[idx % CHART_COLORS.length];
      if (state.compareBaseline && state.baselineResult && (hasOv || state.scenarioResults.length)) {
        lines.push({ label: `${mv.name} (${s().baseline})`, times: state.baselineResult.times, values: state.baselineResult.series[mv.key] || [], color: col, dashed: true });
      }
      if (state.activeResult) {
        lines.push({ label: mv.name, times: state.activeResult.times, values: state.activeResult.series[mv.key] || [], color: col, dashed: false });
      }
      if (selectedVars.length === 1 || idx === 0) {
        state.scenarioResults.forEach(({ scenario, result }) => {
          lines.push({ label: `${mv.name} · ${scenario.name}`, times: result.times, values: result.series[mv.key] || [], color: scenario.colorHex || '#D94626', dashed: false });
        });
      }
    });

    const baseFinal = m.control.finalTime;
    const curFinal = state.horizonOverride || baseFinal;
    const minH = Math.max(m.control.initialTime + m.control.timeStep * 10, baseFinal * 0.25);
    const maxH = Math.max(minH + 10, baseFinal * 3);

    main.innerHTML = `
      <div class="row-between" style="margin-bottom:6px">
        <strong style="font-size:0.88rem">${esc(s().tabSimulate)}</strong>
        <button class="icon-btn btn-sm" id="btnExportCsv">⬇ ${esc(s().exportCsv)}</button>
      </div>
      <div class="chip-row" style="margin-bottom:10px">
        ${plottable.map((v) => {
          const i = selectedVars.findIndex((x) => x.key === v.key);
          const col = i >= 0 ? CHART_COLORS[i % CHART_COLORS.length] : '#94a3b8';
          return `<button class="chip ${i >= 0 ? 'active' : ''}" data-pvar="${esc(v.key)}">
            ${i >= 0 ? `<span class="dot" style="background:${col}"></span>` : ''}${esc(v.name)}
          </button>`;
        }).join('')}
      </div>

      <div class="card">
        <div id="scrubReadout" class="muted" style="margin-bottom:6px">${esc(s().touchHint)}</div>
        <canvas id="simChart" class="chart-canvas"></canvas>
        <div class="chip-row" style="margin-top:8px">
          ${lines.map((l) => `<span style="font-size:0.74rem;display:inline-flex;align-items:center;gap:4px;flex-shrink:0">
            <span style="width:12px;height:${l.dashed ? 2 : 3}px;background:${l.color};display:inline-block"></span>${esc(l.label)}</span>`).join('')}
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:8px">
          <strong>${esc(s().scenarios)}</strong>
          <button class="btn btn-tonal btn-sm" id="btnSaveScen">＋ ${esc(s().saveScenario)}</button>
        </div>
        <div class="chip-row">
          ${(m.scenarios || []).map((sc) => `
            <button class="chip ${state.enabledScenarioIds.has(sc.id) ? 'active' : ''}" data-scen="${esc(sc.id)}">
              <span class="dot" style="background:${sc.colorHex || '#D94626'}"></span>${esc(sc.name)}
              <span data-delscen="${esc(sc.id)}" style="margin-left:4px;opacity:0.7">✕</span>
            </button>`).join('')}
        </div>
      </div>

      <div class="card">
        <div class="row-between">
          <strong>${esc(s().params)}</strong>
          ${(hasOv || state.horizonOverride) ? `<button class="icon-btn btn-sm" id="btnResetParams">↺ ${esc(s().reset)}</button>` : ''}
        </div>
        <div class="slider-item">
          <div class="slider-head"><span>${esc(s().horizon)}</span><strong id="lblHorizon">${E.formatNumber(curFinal)} ${esc(m.control.timeUnits)}</strong></div>
          <input type="range" id="slHorizon" min="${minH}" max="${maxH}" step="${Math.max(0.5, baseFinal / 40)}" value="${curFinal}">
        </div>
        ${params.map((p) => {
          const bv = E.numericConstantValue(p.equation);
          const cv = state.overrides[p.key] ?? bv;
          const minV = p.range?.min ?? (bv > 0 ? 0 : bv < 0 ? bv * 2.5 : -10);
          const maxV = (p.range?.max ?? (bv > 0 ? bv * 2.5 : bv < 0 ? 0 : 10)) <= minV ? minV + Math.max(1, Math.abs(bv) * 2) : (p.range?.max ?? (bv > 0 ? bv * 2.5 : 10));
          const stepV = p.range?.step ?? ((maxV - minV) / 100);
          return `<div class="slider-item">
            <div class="slider-head"><span>${esc(p.name)}</span><strong data-plbl="${esc(p.key)}">${E.formatNumber(cv)} ${esc(p.units || '')}</strong></div>
            <input type="range" data-pslider="${esc(p.key)}" min="${minV}" max="${maxV}" step="${stepV}" value="${cv}">
          </div>`;
        }).join('')}
      </div>

      ${selectedVars.length && state.activeResult ? `
        <div class="card">
          <strong>${esc(s().kpi)}</strong>
          ${selectedVars.map((mv, idx) => {
            const st = state.activeResult.stats[mv.key];
            if (!st) return '';
            const col = CHART_COLORS[idx % CHART_COLORS.length];
            return `<div style="margin-top:8px;padding:8px;border-radius:10px;background:${col}14">
              <div style="font-size:0.82rem;font-weight:700"><span class="dot" style="background:${col};margin-right:5px"></span>${esc(mv.name)} ${mv.units ? `(${esc(mv.units)})` : ''}</div>
              <div class="kpi-grid">
                <div><span class="k-lbl">Start</span><span class="k-val">${E.formatCompact(st.initial)}</span></div>
                <div><span class="k-lbl">End</span><span class="k-val">${E.formatCompact(st.final)}</span></div>
                <div><span class="k-lbl">Min</span><span class="k-val">${E.formatCompact(st.min)}</span></div>
                <div><span class="k-lbl">Max</span><span class="k-val">${E.formatCompact(st.max)}</span></div>
                <div><span class="k-lbl">Δ %</span><span class="k-val">${st.percentChange != null ? (st.percentChange >= 0 ? '+' : '') + st.percentChange.toFixed(1) + '%' : '—'}</span></div>
              </div>
            </div>`;
          }).join('')}
        </div>` : ''}
    `;

    drawSimChart(document.getElementById('simChart'), lines, m.control.timeUnits);

    document.getElementById('btnExportCsv').onclick = () => {
      if (!state.activeResult) return;
      const csv = E.exportCsv(m, state.activeResult, [...state.selectedPlotVars]);
      downloadTextFile(m.name.replace(/[^a-zA-Z0-9._-]/g, '_') + '_simulation.csv', csv, 'text/csv;charset=utf-8');
      showToast(s().exportCsv + ' OK');
    };
    main.querySelectorAll('[data-pvar]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.pvar;
        if (state.selectedPlotVars.has(k) && state.selectedPlotVars.size > 1) state.selectedPlotVars.delete(k);
        else state.selectedPlotVars.add(k);
        render();
      };
    });
    const bReset = document.getElementById('btnResetParams');
    if (bReset) bReset.onclick = () => { state.overrides = {}; state.horizonOverride = null; runSimulation(); render(); };

    document.getElementById('slHorizon').oninput = (e) => {
      state.horizonOverride = parseFloat(e.target.value);
      document.getElementById('lblHorizon').textContent = `${E.formatNumber(state.horizonOverride)} ${m.control.timeUnits}`;
      runSimulation();
      renderSimulateChartOnly(m);
    };
    main.querySelectorAll('[data-pslider]').forEach((sl) => {
      sl.oninput = (e) => {
        const k = sl.dataset.pslider;
        const val = parseFloat(e.target.value);
        state.overrides[k] = val;
        const p = m.variables.find((x) => x.key === k);
        const lbl = main.querySelector(`[data-plbl="${CSS.escape(k)}"]`);
        if (lbl) lbl.textContent = `${E.formatNumber(val)} ${p?.units || ''}`;
        runSimulation();
        renderSimulateChartOnly(m);
      };
      sl.onchange = () => render();
    });

    document.getElementById('btnSaveScen').onclick = () => {
      const name = prompt(s().saveScenario, `Szenario ${(m.scenarios || []).length + 1}`);
      if (!name) return;
      const pal = ['#D94626', '#00897B', '#D97706', '#7C3AED', '#DB2777'];
      const sc = {
        id: 'sc_' + Math.random().toString(36).slice(2, 9),
        name: name.trim(),
        colorHex: pal[(m.scenarios || []).length % pal.length],
        parameterOverrides: { ...state.overrides },
        finalTimeOverride: state.horizonOverride
      };
      m.scenarios = [...(m.scenarios || []), sc];
      state.enabledScenarioIds.add(sc.id);
      saveModelUpdate(m, true);
      render();
    };
    main.querySelectorAll('[data-scen]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.scen;
        if (state.enabledScenarioIds.has(id)) state.enabledScenarioIds.delete(id);
        else state.enabledScenarioIds.add(id);
        runSimulation(); render();
      };
    });
    main.querySelectorAll('[data-delscen]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const id = b.dataset.delscen;
        m.scenarios = (m.scenarios || []).filter((x) => x.id !== id);
        state.enabledScenarioIds.delete(id);
        saveModelUpdate(m, true); render();
      };
    });
  }

  function renderSimulateChartOnly(m) {
    const canvas = document.getElementById('simChart');
    if (!canvas) return;
    const selectedVars = m.variables.filter((v) => state.selectedPlotVars.has(v.key));
    const lines = [];
    selectedVars.forEach((mv, idx) => {
      const col = CHART_COLORS[idx % CHART_COLORS.length];
      if (state.compareBaseline && state.baselineResult) {
        lines.push({ label: `${mv.name} (${s().baseline})`, times: state.baselineResult.times, values: state.baselineResult.series[mv.key] || [], color: col, dashed: true });
      }
      if (state.activeResult) {
        lines.push({ label: mv.name, times: state.activeResult.times, values: state.activeResult.series[mv.key] || [], color: col, dashed: false });
      }
    });
    drawSimChart(canvas, lines, m.control.timeUnits);
  }

  function drawSimChart(canvas, lines, timeUnits) {
    if (!canvas || !lines.length) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const padL = 52, padR = 14, padT = 12, padB = 26;
    const w = Math.max(1, rect.width - padL - padR), h = Math.max(1, rect.height - padT - padB);
    const minT = Math.min(...lines.map((l) => l.times[0] ?? 0));
    const maxT = Math.max(...lines.map((l) => l.times[l.times.length - 1] ?? 1));
    let minY = Infinity, maxY = -Infinity;
    for (const l of lines) for (const v of l.values) { if (v < minY) minY = v; if (v > maxY) maxY = v; }
    if (!Number.isFinite(minY)) { minY = 0; maxY = 1; }
    const span = Math.max(1e-6, maxY - minY || Math.abs(maxY) * 0.2 || 1);
    minY -= span * 0.06; maxY += span * 0.08;

    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.font = '10px -apple-system, sans-serif';
    ctx.fillStyle = dark ? '#94a3b8' : '#475569';
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.12)';
    ctx.lineWidth = 1;

    for (let i = 0; i <= 4; i++) {
      const f = i / 4, y = padT + h * (1 - f);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + w, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(E.formatCompact(minY + f * (maxY - minY)), padL - 6, y + 3);
      const x = padL + w * f;
      ctx.textAlign = 'center'; ctx.fillText(E.formatCompact(minT + f * (maxT - minT)), x, rect.height - 6);
    }

    const tRange = Math.max(1e-9, maxT - minT), yRange = Math.max(1e-9, maxY - minY);
    for (const l of lines) {
      if (l.times.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.dashed ? 2 : 2.6;
      if (l.dashed) { ctx.setLineDash([7, 5]); ctx.globalAlpha = 0.6; }
      ctx.beginPath();
      const stride = Math.max(1, Math.floor(l.times.length / 320));
      for (let i = 0; i < l.times.length; i += stride) {
        const x = padL + ((l.times[i] - minT) / tRange) * w;
        const y = padT + (1 - (l.values[i] - minY) / yRange) * h;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      const last = l.times.length - 1;
      ctx.lineTo(padL + ((l.times[last] - minT) / tRange) * w, padT + (1 - (l.values[last] - minY) / yRange) * h);
      ctx.stroke();
      ctx.restore();
    }

    if (state.scrubFrac != null) {
      const sx = padL + state.scrubFrac * w;
      const targetT = minT + state.scrubFrac * tRange;
      ctx.strokeStyle = dark ? '#94a3b8' : '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(sx, padT); ctx.lineTo(sx, padT + h); ctx.stroke();
      const parts = [];
      for (const l of lines) {
        if (l.dashed) continue;
        let best = 0;
        for (let i = 1; i < l.times.length; i++) if (Math.abs(l.times[i] - targetT) < Math.abs(l.times[best] - targetT)) best = i;
        const v = l.values[best] ?? 0;
        const sy = padT + (1 - (v - minY) / yRange) * h;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2); ctx.fill();
        parts.push(`${l.label}: <b>${E.formatCompact(v)}</b>`);
      }
      const ro = document.getElementById('scrubReadout');
      if (ro) ro.innerHTML = `<strong>${esc(timeUnits)} = ${E.formatCompact(targetT)}</strong> · ${parts.join(' · ')}`;
    }

    const updateScrub = (clientX) => {
      const r = canvas.getBoundingClientRect();
      state.scrubFrac = Math.max(0, Math.min(1, (clientX - r.left - padL) / Math.max(1, r.width - padL - padR)));
      drawSimChart(canvas, lines, timeUnits);
    };
    canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); updateScrub(e.clientX); };
    canvas.onpointermove = (e) => { if (e.buttons) updateScrub(e.clientX); };
  }

  // --- 5. Manual Screen ---
  function renderManual(main) {
    const isEn = state.lang === 'en';
    main.innerHTML = `
      <div class="card">
        <h3 style="margin-top:0">${isEn ? 'SystemSim User Manual' : 'SystemSim Benutzerhandbuch'}</h3>
        <img src="./illustrations/stock_and_flow_concept.jpg" alt="Stock and Flow" style="width:100%;border-radius:12px;margin:8px 0;display:block">
        <p class="muted">${isEn
          ? 'SystemSim supports Vensim .mdl import/export, visual Stock-and-Flow editing, Euler & RK4 simulation, live parameter sliders, and scenario comparison — 100% offline.'
          : 'SystemSim unterstützt Vensim-.mdl-Import/-Export, visuellen Stock-and-Flow-Editor, Euler & RK4, Live-Parameter-Slider und Szenario-Vergleiche — 100 % offline.'}</p>
        <img src="./illustrations/scenario_forecasting.jpg" alt="Forecasting" style="width:100%;border-radius:12px;margin:8px 0;display:block">
        <p style="font-size:0.84rem"><strong>${isEn ? 'iPhone Installation:' : 'Installation auf dem iPhone:'}</strong> ${esc(s().iosInstall)}</p>
        <p style="font-size:0.84rem"><strong>${isEn ? 'Supported Vensim Functions:' : 'Unterstützte Vensim-Funktionen:'}</strong><br>
        <code>INTEG, SMOOTH, SMOOTHI, SMOOTH3, DELAY1, DELAY3, DELAY FIXED, IF THEN ELSE, :AND:, :OR:, :NOT:, MIN, MAX, STEP, PULSE, PULSE TRAIN, RAMP, INITIAL, ACTIVE INITIAL, SAMPLE IF TRUE, WITH LOOKUP, ABS, SQRT, EXP, LN, LOG, SIN, COS, TAN, POWER, MODULO, ZIDZ, XIDZ, TIME</code></p>
      </div>
      <div class="section-title">${isEn ? 'Example Tutorials (5 Models)' : 'Tutorials zu den 5 Beispielmodellen'}</div>
      <img src="./illustrations/dynamic_examples_collage.jpg" alt="Examples" style="width:100%;border-radius:14px;margin-bottom:10px;display:block;border:1px solid var(--border)">
      ${T.EXAMPLE_GUIDES.map((g) => `
        <div class="card">
          <div class="row-between">
            <strong>${esc(isEn ? g.titleEn : g.titleDe)}</strong>
          </div>
          <div style="margin:5px 0"><span class="badge flow">${esc(isEn ? g.tagEn : g.tagDe)}</span></div>
          <p class="muted" style="margin:6px 0 10px 0">${esc(isEn ? g.descEn : g.descDe)}</p>
          <button class="btn btn-tonal btn-sm" data-openex="${esc(g.id)}">▶ ${esc(s().openEx)}</button>
        </div>`).join('')}
    `;
    main.querySelectorAll('[data-openex]').forEach((b) => {
      b.onclick = () => openModel(b.dataset.openex, 'simulate');
    });
  }

  // --- Modals ---
  function closeModal() { document.getElementById('modalRoot').innerHTML = ''; }

  function openNewModelModal() {
    document.getElementById('modalRoot').innerHTML = `
      <div class="modal-backdrop" id="mb">
        <div class="modal">
          <h3>${esc(s().newModel)}</h3>
          <div class="field"><label>Name</label><input type="text" id="nmName" placeholder="Mein Modell"></div>
          <div class="field"><label>Beschreibung / Description</label><input type="text" id="nmDesc"></div>
          <div class="modal-actions">
            <button class="icon-btn" id="nmCancel">${esc(s().cancel)}</button>
            <button class="btn btn-primary btn-sm" id="nmCreate">${esc(s().create)}</button>
          </div>
        </div>
      </div>`;
    document.getElementById('nmCancel').onclick = closeModal;
    document.getElementById('mb').onclick = (e) => { if (e.target.id === 'mb') closeModal(); };
    document.getElementById('nmCreate').onclick = () => {
      const m = T.createStarterModel(document.getElementById('nmName').value.trim());
      m.description = document.getElementById('nmDesc').value.trim();
      state.models = [m, ...state.models];
      persistModels(state.models);
      closeModal();
      openModel(m.id, 'diagram');
    };
  }

  function openVariableModal(existing, defaultType = 'AUXILIARY') {
    const m = activeModel();
    if (!m) return;
    const type = existing ? existing.type : defaultType;
    const eqDefault = existing ? existing.equation : (type === 'STOCK' ? 'INTEG(0, 100)' : type === 'CONSTANT' ? '1' : '');
    document.getElementById('modalRoot').innerHTML = `
      <div class="modal-backdrop" id="mb">
        <div class="modal">
          <h3>${esc(existing ? s().edit : s().addVar)}</h3>
          <div class="field"><label>Name</label><input type="text" id="vName" value="${esc(existing?.name || '')}"></div>
          <div class="field"><label>Type</label>
            <select id="vType">
              ${['STOCK', 'FLOW', 'AUXILIARY', 'CONSTANT'].map((t) => `<option value="${t}" ${type === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Vensim Equation</label><textarea class="mono" rows="3" id="vEq">${esc(eqDefault)}</textarea>
            <div id="vSyntax" class="muted" style="margin-top:4px"></div>
          </div>
          <div class="field"><label>Units</label><input type="text" id="vUnits" value="${esc(existing?.units || '')}"></div>
          <div class="grid-3">
            <div class="field"><label>Min</label><input type="number" step="any" id="vMin" value="${existing?.range?.min ?? ''}"></div>
            <div class="field"><label>Max</label><input type="number" step="any" id="vMax" value="${existing?.range?.max ?? ''}"></div>
            <div class="field"><label>Step</label><input type="number" step="any" id="vStep" value="${existing?.range?.step ?? ''}"></div>
          </div>
          <div class="field"><label>Comment</label><input type="text" id="vCom" value="${esc(existing?.comment || '')}"></div>
          <div class="modal-actions">
            ${existing ? `<button class="icon-btn danger" id="vDel" style="margin-right:auto">${esc(s().del)}</button>` : ''}
            <button class="icon-btn" id="vCancel">${esc(s().cancel)}</button>
            <button class="btn btn-primary btn-sm" id="vSave">${esc(s().save)}</button>
          </div>
        </div>
      </div>`;

    const checkSyntax = () => {
      const box = document.getElementById('vSyntax');
      try { E.parseExpression(document.getElementById('vEq').value); box.textContent = '✓ ' + s().syntaxOk; box.style.color = '#00796B'; return true; }
      catch (err) { box.textContent = '✕ ' + s().syntaxErr + ': ' + err.message; box.style.color = '#dc2626'; return false; }
    };
    document.getElementById('vEq').oninput = checkSyntax;
    checkSyntax();

    document.getElementById('vCancel').onclick = closeModal;
    document.getElementById('mb').onclick = (e) => { if (e.target.id === 'mb') closeModal(); };
    const bDel = document.getElementById('vDel');
    if (bDel && existing) {
      bDel.onclick = () => {
        m.variables = m.variables.filter((x) => x.key !== existing.key);
        m.views = [E.generateDefaultView(m.variables)];
        state.selectedNodeId = null;
        saveModelUpdate(m, true);
        closeModal(); render();
      };
    }
    document.getElementById('vSave').onclick = () => {
      const name = document.getElementById('vName').value.trim();
      if (!name || !checkSyntax()) return;
      const eq = document.getElementById('vEq').value.trim() || '0';
      let vType = document.getElementById('vType').value;
      if (eq.toUpperCase().startsWith('INTEG')) vType = 'STOCK';
      else if (E.numericConstantValue(eq) !== null && vType !== 'FLOW') vType = 'CONSTANT';
      const minV = document.getElementById('vMin').value !== '' ? parseFloat(document.getElementById('vMin').value) : null;
      const maxV = document.getElementById('vMax').value !== '' ? parseFloat(document.getElementById('vMax').value) : null;
      const stepV = document.getElementById('vStep').value !== '' ? parseFloat(document.getElementById('vStep').value) : null;
      const updated = {
        name, key: E.normalizeVarName(name), equation: eq, type: vType,
        units: document.getElementById('vUnits').value.trim(),
        range: (minV != null || maxV != null || stepV != null) ? { min: minV, max: maxV, step: stepV } : null,
        comment: document.getElementById('vCom').value.trim(),
        lookupTable: []
      };
      if (existing) {
        m.variables = m.variables.map((x) => (x.key === existing.key ? updated : x));
        if (m.views && m.views[0]) {
          m.views[0].nodes = m.views[0].nodes.map((n) => (E.normalizeVarName(n.name) === existing.key ? { ...n, name: updated.name } : n));
        }
      } else {
        m.variables.push(updated);
        m.views = [E.generateDefaultView(m.variables)];
      }
      saveModelUpdate(m, true);
      closeModal(); render();
    };
  }

  render();
})();
