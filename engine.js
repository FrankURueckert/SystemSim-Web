// SystemSim Vensim (.mdl) Parser, Serializer, Layout & Simulation Engine (ES Module / Browser & Node)
(function (globalScope) {
  'use strict';

  function normalizeVarName(raw) {
    let s = String(raw || '').trim();
    if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
      s = s.slice(1, -1);
    }
    return s.trim().replace(/[\s_]+/g, ' ').toLowerCase();
  }

  function formatNumber(val) {
    if (!Number.isFinite(val)) return '0';
    if (Math.abs(val - Math.round(val)) < 1e-12 && Math.abs(val) < 1e12) {
      return String(Math.round(val));
    }
    return Number(val.toPrecision(8)).toString();
  }

  function formatCompact(val) {
    const a = Math.abs(val);
    if (!Number.isFinite(val)) return '0';
    if (a >= 1e6) return (val / 1e6).toFixed(2) + 'M';
    if (a >= 1e4) return (val / 1e3).toFixed(1) + 'k';
    if (a >= 100) return val.toFixed(1);
    if (a >= 1) return val.toFixed(2);
    if (a === 0) return '0';
    return val.toFixed(3);
  }

  const BUILT_IN_FUNCTIONS = new Set([
    'integ', 'if then else', 'min', 'max', 'abs', 'sqrt', 'exp', 'ln', 'log',
    'sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan', 'power', 'modulo', 'integer',
    'zidz', 'xidz', 'step', 'pulse', 'pulse train', 'ramp',
    'smooth', 'smoothi', 'smooth3', 'smooth3i', 'smooth n',
    'delay1', 'delay1i', 'delay3', 'delay3i', 'delay fixed', 'delay n',
    'initial', 'active initial', 'sample if true', 'with lookup', 'a function of',
    'random uniform', 'random normal', 'random 0 1', 'game'
  ]);

  const CONTROL_KEYS = new Set(['initial time', 'final time', 'time step', 'saveper']);

  // --- Expression Parser ---
  function isDelimiter(src, i) {
    const c = src[i];
    if ('+-*/^(),<>=[]"'.includes(c)) return true;
    if (c === ':') {
      const u = src.slice(i, i + 6).toUpperCase();
      if (u.startsWith(':AND:') || u.startsWith(':OR:') || u.startsWith(':NOT:')) return true;
    }
    return false;
  }

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === ':') {
        const u = src.slice(i, i + 6).toUpperCase();
        if (u.startsWith(':AND:')) { tokens.push({ type: 'OP', text: ':AND:', pos: i }); i += 5; continue; }
        if (u.startsWith(':OR:')) { tokens.push({ type: 'OP', text: ':OR:', pos: i }); i += 4; continue; }
        if (u.startsWith(':NOT:')) { tokens.push({ type: 'OP', text: ':NOT:', pos: i }); i += 5; continue; }
      }
      if (i + 1 < n) {
        const two = src.slice(i, i + 2);
        if (two === '<=' || two === '>=' || two === '<>' || two === '!=' || two === '==') {
          const norm = two === '!=' ? '<>' : two === '==' ? '=' : two;
          tokens.push({ type: 'OP', text: norm, pos: i });
          i += 2; continue;
        }
      }
      if (c === '(') { tokens.push({ type: 'LPAREN', text: '(', pos: i++ }); continue; }
      if (c === ')') { tokens.push({ type: 'RPAREN', text: ')', pos: i++ }); continue; }
      if (c === ',') { tokens.push({ type: 'COMMA', text: ',', pos: i++ }); continue; }
      if (c === '[') { tokens.push({ type: 'LBRACKET', text: '[', pos: i++ }); continue; }
      if (c === ']') { tokens.push({ type: 'RBRACKET', text: ']', pos: i++ }); continue; }
      if ('+-*/^<>='.includes(c)) { tokens.push({ type: 'OP', text: c, pos: i++ }); continue; }

      if (c === '"') {
        const start = i++;
        let sb = '';
        while (i < n && src[i] !== '"') {
          if (src[i] === '\\' && i + 1 < n) { sb += src[i + 1]; i += 2; }
          else sb += src[i++];
        }
        if (i < n && src[i] === '"') i++;
        tokens.push({ type: 'IDENT', text: sb.trim(), pos: start });
        continue;
      }

      const isNum = /[0-9]/.test(c) || (c === '.' && i + 1 < n && /[0-9]/.test(src[i + 1]));
      if (isNum) {
        const start = i;
        while (i < n && (/[0-9.]/.test(src[i]))) i++;
        if (i < n && (src[i] === 'e' || src[i] === 'E')) {
          const expPos = i;
          let j = i + 1;
          if (j < n && (src[j] === '+' || src[j] === '-')) j++;
          if (j < n && /[0-9]/.test(src[j])) {
            i = j;
            while (i < n && /[0-9]/.test(src[i])) i++;
          } else {
            i = expPos;
          }
        }
        if (i < n && /[A-Za-z_\u00C0-\u024F]/.test(src[i])) {
          while (i < n && !isDelimiter(src, i)) i++;
          tokens.push({ type: 'IDENT', text: src.slice(start, i).trim(), pos: start });
        } else {
          tokens.push({ type: 'NUMBER', text: src.slice(start, i), pos: start });
        }
        continue;
      }

      const start = i;
      while (i < n && !isDelimiter(src, i)) i++;
      const raw = src.slice(start, i).trim();
      if (raw) tokens.push({ type: 'IDENT', text: raw, pos: start });
      else i++;
    }
    tokens.push({ type: 'EOF', text: '', pos: n });
    return tokens;
  }

  function parseExpression(input) {
    const cleaned = String(input || '').trim();
    if (!cleaned) return { kind: 'num', value: 0 };
    const tokens = tokenize(cleaned);
    let pos = 0;
    const cur = () => tokens[pos];
    const adv = () => tokens[pos++];
    const matchOp = (...ops) => {
      if (cur().type === 'OP' && ops.includes(cur().text)) return adv().text;
      return null;
    };
    const expect = (type, label) => {
      if (cur().type !== type) throw new Error(`Expected ${label} at ${cur().pos}, got '${cur().text}'`);
      return adv();
    };

    function evalConst(e) {
      if (e.kind === 'num') return e.value;
      if (e.kind === 'unary') return e.op === '-' ? -evalConst(e.operand) : evalConst(e.operand);
      if (e.kind === 'binary') {
        const l = evalConst(e.left), r = evalConst(e.right);
        if (e.op === '+') return l + r;
        if (e.op === '-') return l - r;
        if (e.op === '*') return l * r;
        if (e.op === '/') return r !== 0 ? l / r : 0;
        if (e.op === '^') return Math.pow(l, r);
      }
      return 0;
    }

    function parseOr() {
      let left = parseAnd();
      while (matchOp(':OR:')) left = { kind: 'binary', op: ':OR:', left, right: parseAnd() };
      return left;
    }
    function parseAnd() {
      let left = parseNot();
      while (matchOp(':AND:')) left = { kind: 'binary', op: ':AND:', left, right: parseNot() };
      return left;
    }
    function parseNot() {
      if (matchOp(':NOT:')) return { kind: 'unary', op: ':NOT:', operand: parseNot() };
      return parseComp();
    }
    function parseComp() {
      let left = parseAdd();
      while (true) {
        const op = matchOp('=', '<>', '<', '<=', '>', '>=');
        if (!op) break;
        left = { kind: 'binary', op, left, right: parseAdd() };
      }
      return left;
    }
    function parseAdd() {
      let left = parseMul();
      while (true) {
        const op = matchOp('+', '-');
        if (!op) break;
        left = { kind: 'binary', op, left, right: parseMul() };
      }
      return left;
    }
    function parseMul() {
      let left = parseUnary();
      while (true) {
        const op = matchOp('*', '/');
        if (!op) break;
        left = { kind: 'binary', op, left, right: parseUnary() };
      }
      return left;
    }
    function parseUnary() {
      const op = matchOp('+', '-');
      if (op) {
        const operand = parseUnary();
        return op === '+' ? operand : { kind: 'unary', op: '-', operand };
      }
      return parsePow();
    }
    function parsePow() {
      const base = parsePrimary();
      if (matchOp('^')) return { kind: 'binary', op: '^', left: base, right: parseUnary() };
      return base;
    }
    function parseLookupLiteral() {
      const hasOuter = cur().type === 'LPAREN';
      if (hasOuter) adv();
      if (cur().type === 'LBRACKET') {
        let depth = 0;
        do {
          if (cur().type === 'LBRACKET') depth++;
          else if (cur().type === 'RBRACKET') depth--;
          adv();
        } while (depth > 0 && cur().type !== 'EOF');
        if (cur().type === 'COMMA') adv();
      }
      const pts = [];
      while (cur().type === 'LPAREN') {
        adv();
        const x = evalConst(parseOr());
        expect('COMMA', "','");
        const y = evalConst(parseOr());
        expect('RPAREN', "')'");
        pts.push({ x, y });
        if (cur().type === 'COMMA') adv();
        else break;
      }
      if (hasOuter) expect('RPAREN', "')'");
      return pts.sort((a, b) => a.x - b.x);
    }
    function parsePrimary() {
      const tok = cur();
      if (tok.type === 'NUMBER') {
        adv();
        return { kind: 'num', value: Number(tok.text) };
      }
      if (tok.type === 'LPAREN') {
        adv();
        const inner = parseOr();
        expect('RPAREN', "')'");
        return inner;
      }
      if (tok.type === 'IDENT') {
        adv();
        if (cur().type === 'LPAREN') {
          expect('LPAREN', "'('");
          const norm = normalizeVarName(tok.text);
          if (norm === 'with lookup') {
            const inputExpr = parseOr();
            expect('COMMA', "','");
            const inlineLookup = parseLookupLiteral();
            expect('RPAREN', "')'");
            return { kind: 'call', name: tok.text, norm, args: [inputExpr], inlineLookup };
          }
          const args = [];
          if (cur().type !== 'RPAREN') {
            args.push(parseOr());
            while (cur().type === 'COMMA') {
              adv();
              if (cur().type === 'RPAREN') break;
              args.push(parseOr());
            }
          }
          expect('RPAREN', "')'");
          return { kind: 'call', name: tok.text, norm, args, inlineLookup: [] };
        }
        return { kind: 'var', rawName: tok.text, key: normalizeVarName(tok.text) };
      }
      throw new Error(`Unexpected token '${tok.text}' at ${tok.pos}`);
    }

    const ast = parseOr();
    if (cur().type !== 'EOF') throw new Error(`Unexpected trailing token '${cur().text}' at ${cur().pos}`);
    return ast;
  }

  function extractDependencies(ast) {
    const deps = new Set();
    function walk(e) {
      if (!e) return;
      if (e.kind === 'var') deps.add(e.key);
      else if (e.kind === 'unary') walk(e.operand);
      else if (e.kind === 'binary') { walk(e.left); walk(e.right); }
      else if (e.kind === 'call') {
        if (e.norm !== 'a function of' && !BUILT_IN_FUNCTIONS.has(e.norm)) deps.add(e.norm);
        e.args.forEach(walk);
      }
    }
    walk(ast);
    return deps;
  }

  // --- Vensim .mdl Parser ---
  function numericConstantValue(equation) {
    const t = String(equation || '').trim();
    if (/^[+-]?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(t)) return Number(t);
    const m = /^INITIAL\s*\(\s*([+-]?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)\s*\)$/i.exec(t);
    return m ? Number(m[1]) : null;
  }

  function parseLookupPoints(body) {
    const clean = body.replace(/\[[^\]]*\]/g, '');
    const pts = [];
    const re = /\(\s*([+-]?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)\s*,\s*([+-]?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)\s*\)/g;
    let m;
    while ((m = re.exec(clean)) !== null) {
      pts.push({ x: Number(m[1]), y: Number(m[2]) });
    }
    return pts.sort((a, b) => a.x - b.x);
  }

  function parseUnitsAndRange(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { units: '', range: null };
    const m = /\[\s*([^,\]]+)\s*,\s*([^,\]]+)(?:\s*,\s*([^,\]]+))?\s*\]/.exec(trimmed);
    if (!m) return { units: trimmed, range: null };
    const numOrNull = (s) => (s && s.trim() !== '?' && !Number.isNaN(Number(s.trim()))) ? Number(s.trim()) : null;
    const min = numOrNull(m[1]);
    const max = numOrNull(m[2]);
    const step = m[3] ? numOrNull(m[3]) : null;
    const units = (trimmed.slice(0, m.index) + trimmed.slice(m.index + m[0].length)).trim();
    const range = (min !== null || max !== null || step !== null) ? { min, max, step } : null;
    return { units, range };
  }

  function splitByCharOutsideQuotes(str, ch, maxParts = Infinity) {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < str.length; i++) {
      const c = str[i];
      if (c === '"') { inQ = !inQ; cur += c; }
      else if (c === ch && !inQ && out.length < maxParts - 1) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (c === ',' && !inQ) {
        out.push(cur); cur = '';
      } else cur += c;
    }
    out.push(cur);
    return out;
  }

  function generateDefaultView(variables) {
    const nodes = [], valves = [], clouds = [], arrows = [];
    let nextId = 1;
    const keyToId = new Map();
    const stocks = variables.filter((v) => v.type === 'STOCK');
    const flows = variables.filter((v) => v.type === 'FLOW');
    const others = variables.filter((v) => v.type !== 'STOCK' && v.type !== 'FLOW');
    const flowKeys = new Set(flows.map((f) => f.key));

    const stockIn = new Map(), stockOut = new Map();
    for (const st of stocks) {
      const ins = [], outs = [];
      try {
        const ast = parseExpression(st.equation);
        if (ast.kind === 'call' && ast.norm === 'integ' && ast.args[0]) {
          const walk = (e, pos) => {
            if (e.kind === 'binary' && (e.op === '+' || e.op === '-')) {
              walk(e.left, pos);
              walk(e.right, e.op === '+' ? pos : !pos);
            } else if (e.kind === 'unary' && e.op === '-') {
              walk(e.operand, !pos);
            } else if (e.kind === 'var' && flowKeys.has(e.key)) {
              (pos ? ins : outs).push(e.key);
            }
          };
          walk(ast.args[0], true);
        }
      } catch (_) {}
      stockIn.set(st.key, [...new Set(ins)]);
      stockOut.set(st.key, [...new Set(outs)]);
    }

    stocks.forEach((st, idx) => {
      const col = idx % 3, row = Math.floor(idx / 3);
      const id = nextId++;
      nodes.push({
        id, name: st.name, x: 250 + col * 360, y: 240 + row * 280,
        halfW: Math.min(110, Math.max(58, st.name.length * 4.2)), halfH: 30,
        shape: 3, isValveLabel: false, valveId: null
      });
      keyToId.set(st.key, id);
    });

    for (const fl of flows) {
      const srcSt = stocks.find((s) => (stockOut.get(s.key) || []).includes(fl.key));
      const dstSt = stocks.find((s) => (stockIn.get(s.key) || []).includes(fl.key));
      const srcN = srcSt ? nodes.find((n) => n.id === keyToId.get(srcSt.key)) : null;
      const dstN = dstSt ? nodes.find((n) => n.id === keyToId.get(dstSt.key)) : null;
      let fromId, toId, vx, vy;
      if (srcN && dstN) {
        fromId = srcN.id; toId = dstN.id;
        vx = (srcN.x + dstN.x) / 2; vy = (srcN.y + dstN.y) / 2;
      } else if (srcN) {
        const off = (stockOut.get(srcSt.key) || []).indexOf(fl.key);
        const cid = nextId++;
        const cy = srcN.y + off * 60;
        clouds.push({ id: cid, x: srcN.x + srcN.halfW + 165, y: cy, halfW: 12, halfH: 10, label: '' });
        fromId = srcN.id; toId = cid; vx = srcN.x + srcN.halfW + 82; vy = cy;
      } else if (dstN) {
        const off = (stockIn.get(dstSt.key) || []).indexOf(fl.key);
        const cid = nextId++;
        const cy = dstN.y + off * 60;
        clouds.push({ id: cid, x: dstN.x - dstN.halfW - 165, y: cy, halfW: 12, halfH: 10, label: '' });
        fromId = cid; toId = dstN.id; vx = dstN.x - dstN.halfW - 82; vy = cy;
      } else {
        const id = nextId++;
        nodes.push({ id, name: fl.name, x: 200 + id * 30, y: 520, halfW: 54, halfH: 18, shape: 8, isValveLabel: false, valveId: null });
        keyToId.set(fl.key, id);
        continue;
      }
      const valveId = nextId++;
      const labelId = nextId++;
      valves.push({ id: valveId, x: vx, y: vy, halfW: 6, halfH: 8, shape: 34, flowName: fl.name });
      nodes.push({
        id: labelId, name: fl.name, x: vx, y: vy + 32,
        halfW: Math.min(96, Math.max(48, fl.name.length * 3.8)), halfH: 18,
        shape: 40, isValveLabel: true, valveId
      });
      keyToId.set(fl.key, labelId);
      arrows.push({ id: nextId++, fromId: valveId, toId: fromId, shape: 100, thickness: 22, controlPoints: [], isPipe: true, isArrowheadPipe: false });
      arrows.push({ id: nextId++, fromId: valveId, toId: toId, shape: 4, thickness: 22, controlPoints: [], isPipe: true, isArrowheadPipe: true });
    }

    const baseAuxY = stocks.length ? 240 + (Math.floor((stocks.length - 1) / 3) + 1) * 280 + 30 : 140;
    const cols = Math.max(3, Math.ceil(Math.sqrt(others.length)));
    others.forEach((v, idx) => {
      const col = idx % cols, row = Math.floor(idx / cols);
      const id = nextId++;
      nodes.push({
        id, name: v.name,
        x: 140 + col * 210 + (row % 2 ? 60 : 0),
        y: baseAuxY + row * 105,
        halfW: Math.min(100, Math.max(46, v.name.length * 3.8)), halfH: 20,
        shape: 8, isValveLabel: false, valveId: null
      });
      keyToId.set(v.key, id);
    });

    const pipePairs = new Set();
    for (const st of stocks) {
      (stockIn.get(st.key) || []).forEach((f) => pipePairs.add(f + '->' + st.key));
      (stockOut.get(st.key) || []).forEach((f) => pipePairs.add(f + '->' + st.key));
    }
    for (const v of variables) {
      const dstId = keyToId.get(v.key);
      if (!dstId) continue;
      let deps = new Set();
      try { deps = extractDependencies(parseExpression(v.equation)); } catch (_) {}
      for (const dk of deps) {
        if (dk === v.key || pipePairs.has(dk + '->' + v.key)) continue;
        const srcId = keyToId.get(dk);
        if (!srcId) continue;
        const sn = nodes.find((n) => n.id === srcId);
        const dn = nodes.find((n) => n.id === dstId);
        const ctrl = [];
        if (sn && dn) {
          const dx = dn.x - sn.x, dy = dn.y - sn.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const bend = Math.min(42, Math.max(14, len * 0.13));
          ctrl.push({ x: (sn.x + dn.x) / 2 - (dy / len) * bend, y: (sn.y + dn.y) / 2 + (dx / len) * bend });
        }
        arrows.push({ id: nextId++, fromId: srcId, toId: dstId, shape: 1, thickness: 0, controlPoints: ctrl, isPipe: false, isArrowheadPipe: false });
      }
    }

    return { name: 'View 1', nodes, valves, clouds, arrows };
  }

  function parseSketchViews(sketchSection) {
    if (!sketchSection || !sketchSection.trim()) return [];
    const views = [];
    let curName = null, nodes = [], valves = [], clouds = [], arrows = [];

    const flush = () => {
      if (!curName || (!nodes.length && !valves.length && !clouds.length && !arrows.length)) return;
      const valveById = new Map(valves.map((v) => [v.id, { ...v }]));
      const linkedNodes = nodes.map((n) => {
        if (n.shape === 40) {
          let matched = valveById.get(n.id - 1);
          if (!matched && valves.length) {
            matched = valves.reduce((best, v) => {
              const d1 = (v.x - n.x) ** 2 + (v.y - n.y) ** 2;
              const d2 = (best.x - n.x) ** 2 + (best.y - n.y) ** 2;
              return d1 < d2 ? v : best;
            });
          }
          if (matched) {
            matched.flowName = n.name;
            return { ...n, isValveLabel: true, valveId: matched.id };
          }
          return { ...n, isValveLabel: true };
        }
        return n;
      });
      const valveIds = new Set(valveById.keys());
      const linkedArrows = arrows.map((a) => {
        const touches = valveIds.has(a.fromId) || valveIds.has(a.toId);
        const isPipe = a.thickness === 22 || (touches && (a.shape === 100 || a.shape === 4));
        return { ...a, isPipe, isArrowheadPipe: isPipe && a.shape === 4 };
      });
      views.push({ name: curName, nodes: linkedNodes, valves: [...valveById.values()], clouds, arrows: linkedArrows });
    };

    for (const rawLine of sketchSection.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('V300') || line.startsWith('$')) continue;
      if (line.startsWith('*')) {
        flush();
        curName = line.slice(1).trim() || `View ${views.length + 1}`;
        nodes = []; valves = []; clouds = []; arrows = [];
        continue;
      }
      const fields = parseCsvLine(line);
      const tc = parseInt(fields[0], 10);
      if (Number.isNaN(tc)) continue;
      if (!curName) curName = 'View 1';
      if (tc === 10) {
        const id = parseInt(fields[1], 10);
        if (Number.isNaN(id)) continue;
        const name = (fields[2] || '').trim().replace(/^"|"$/g, '');
        const shape = parseInt(fields[7], 10) || 8;
        nodes.push({
          id, name,
          x: parseFloat(fields[3]) || 0, y: parseFloat(fields[4]) || 0,
          halfW: Math.max(24, parseFloat(fields[5]) || 55),
          halfH: Math.max(14, parseFloat(fields[6]) || 22),
          shape, isValveLabel: shape === 40, valveId: null
        });
      } else if (tc === 11) {
        const id = parseInt(fields[1], 10);
        if (Number.isNaN(id)) continue;
        valves.push({
          id, x: parseFloat(fields[3]) || 0, y: parseFloat(fields[4]) || 0,
          halfW: parseFloat(fields[5]) || 6, halfH: parseFloat(fields[6]) || 8,
          shape: parseInt(fields[7], 10) || 34, flowName: ''
        });
      } else if (tc === 12) {
        const id = parseInt(fields[1], 10);
        if (Number.isNaN(id)) continue;
        const tok = (fields[2] || '').trim();
        clouds.push({
          id, x: parseFloat(fields[3]) || 0, y: parseFloat(fields[4]) || 0,
          halfW: parseFloat(fields[5]) || 10, halfH: parseFloat(fields[6]) || 8,
          label: (tok === '48' || tok === '0') ? '' : tok.replace(/^"|"$/g, '')
        });
      } else if (tc === 1) {
        const id = parseInt(fields[1], 10);
        const fromId = parseInt(fields[2], 10);
        const toId = parseInt(fields[3], 10);
        if (Number.isNaN(id) || Number.isNaN(fromId) || Number.isNaN(toId)) continue;
        const shape = parseInt(fields[4], 10) || 0;
        const thickness = parseInt(fields[7], 10) || 0;
        const ptsStr = fields.slice(13).join(',');
        const pts = [];
        const re = /\(([+-]?[0-9.]+),([+-]?[0-9.]+)\)/g;
        let m;
        while ((m = re.exec(ptsStr)) !== null) {
          const px = parseFloat(m[1]), py = parseFloat(m[2]);
          if (!(px === 0 && py === 0)) pts.push({ x: px, y: py });
        }
        arrows.push({ id, fromId, toId, shape, thickness, controlPoints: pts, isPipe: false, isArrowheadPipe: false });
      }
    }
    flush();
    return views;
  }

  function parseVensimMdl(rawText, modelName, modelId) {
    const id = modelId || ('mdl_' + Math.random().toString(36).slice(2, 10));
    const norm = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    if (norm.trimStart().toUpperCase().startsWith('SKETCH:')) {
      const vars = [];
      const ctrlRaw = {};
      for (const l of norm.split('\n').map((x) => x.trim()).filter(Boolean)) {
        if (/^SKETCH:/i.test(l)) continue;
        if (!l.includes(':') && l.includes('=')) {
          const [k, v] = l.split('=');
          if (CONTROL_KEYS.has(normalizeVarName(k))) { ctrlRaw[normalizeVarName(k)] = { eq: v.trim(), units: '' }; continue; }
        }
        const cols = l.split(':').map((x) => x.trim());
        if (cols.length >= 2) {
          const name = cols[0], kind = cols[1].toUpperCase(), rest = cols.slice(2).filter(Boolean);
          if (kind === 'LEVEL') {
            const rate = rest[0] && rest[1] ? `${rest[0]} - ${rest[1]}` : (rest[0] || '0');
            vars.push({ name, key: normalizeVarName(name), equation: `INTEG(${rate}, 0)`, units: '', range: null, comment: '', type: 'STOCK', lookupTable: [] });
          } else {
            vars.push({ name, key: normalizeVarName(name), equation: `A FUNCTION OF(${rest.join(', ')})`, units: '', range: null, comment: '', type: kind === 'RATE' ? 'FLOW' : 'AUXILIARY', lookupTable: [] });
          }
        }
      }
      return {
        id, name: modelName, description: '', variables: vars,
        control: buildControl(ctrlRaw), views: [generateDefaultView(vars)], scenarios: [], isBuiltIn: false
      };
    }

    const parts = norm.split('\\\\\\---///');
    const eqSec = parts[0].replace(/^\s*\{[^}]*\}\s*/, '').replace(/\\\n\t*/g, '');
    const sketchSec = (parts[1] || '').split('///---\\\\\\')[0] || '';

    const records = splitByCharOutsideQuotes(eqSec, '|');
    const varMap = new Map();
    const ctrlRaw = {};

    for (const rec of records) {
      const t = rec.trim();
      if (!t || t.startsWith('****')) continue;
      const tildeParts = splitByCharOutsideQuotes(t, '~', 3);
      const eqPart = (tildeParts[0] || '').trim();
      const { units, range } = parseUnitsAndRange(tildeParts[1] || '');
      const comment = (tildeParts[2] || '').split('\n').map((x) => x.trim()).join('\n').trim();
      if (!eqPart) continue;

      let depth = 0, inQ = false, eqIdx = -1;
      for (let i = 0; i < eqPart.length; i++) {
        const c = eqPart[i];
        if (c === '"') inQ = !inQ;
        else if (!inQ && c === '(') depth++;
        else if (!inQ && c === ')') depth = Math.max(0, depth - 1);
        else if (!inQ && depth === 0 && c === '=') { eqIdx = i; break; }
      }

      let name = '', rhs = '', lookupTable = [];
      if (eqIdx > 0) {
        name = eqPart.slice(0, eqIdx).trim().replace(/^"|"$/g, '');
        rhs = eqPart.slice(eqIdx + 1).trim();
        if (rhs.startsWith('(') && rhs.includes('[(')) lookupTable = parseLookupPoints(rhs);
      } else {
        const op = eqPart.indexOf('('), cp = eqPart.lastIndexOf(')');
        if (op > 0 && cp > op) {
          name = eqPart.slice(0, op).trim().replace(/^"|"$/g, '');
          rhs = eqPart.slice(op, cp + 1);
          lookupTable = parseLookupPoints(rhs);
        } else continue;
      }
      if (!name) continue;
      const key = normalizeVarName(name);
      if (CONTROL_KEYS.has(key)) { ctrlRaw[key] = { eq: rhs, units }; continue; }

      let type = 'AUXILIARY';
      const up = rhs.toUpperCase();
      if (lookupTable.length) type = 'LOOKUP';
      else if (!rhs || up.startsWith('A FUNCTION OF')) type = 'UNDEFINED';
      else if (up.startsWith('INTEG')) type = 'STOCK';
      else if (numericConstantValue(rhs) !== null) type = 'CONSTANT';

      const candidate = { name, key, equation: rhs, units, range, comment, type, lookupTable };
      const prev = varMap.get(key);
      if (!prev) varMap.set(key, candidate);
      else if (prev.type === 'UNDEFINED' && candidate.type !== 'UNDEFINED') {
        varMap.set(key, { ...candidate, units: candidate.units || prev.units, range: candidate.range || prev.range, comment: candidate.comment || prev.comment });
      } else if (prev.type !== 'UNDEFINED' && candidate.type === 'UNDEFINED') {
        // keep real equation
      } else {
        varMap.set(key, candidate);
      }
    }

    const views = parseSketchViews(sketchSec);
    const valveFlows = new Set();
    views.forEach((vw) => {
      vw.nodes.filter((n) => n.isValveLabel).forEach((n) => valveFlows.add(normalizeVarName(n.name)));
      vw.valves.filter((v) => v.flowName).forEach((v) => valveFlows.add(normalizeVarName(v.flowName)));
    });
    const integFlows = new Set();
    for (const v of varMap.values()) {
      if (v.type === 'STOCK') {
        try {
          const ast = parseExpression(v.equation);
          if (ast.kind === 'call' && ast.norm === 'integ' && ast.args[0]) {
            const walk = (e) => {
              if (e.kind === 'var') integFlows.add(e.key);
              else if (e.kind === 'unary') walk(e.operand);
              else if (e.kind === 'binary' && (e.op === '+' || e.op === '-')) { walk(e.left); walk(e.right); }
            };
            walk(ast.args[0]);
          }
        } catch (_) {}
      }
    }

    const variables = [...varMap.values()].map((v) => {
      if (v.type !== 'STOCK' && v.type !== 'LOOKUP' && v.type !== 'UNDEFINED') {
        if (valveFlows.has(v.key) || (integFlows.has(v.key) && v.type !== 'CONSTANT')) {
          return { ...v, type: 'FLOW' };
        }
      }
      return v;
    });

    const finalViews = views.some((vw) => vw.nodes.length > 0) ? views : [generateDefaultView(variables)];
    return {
      id, name: modelName, description: '', variables,
      control: buildControl(ctrlRaw), views: finalViews, scenarios: [], isBuiltIn: false
    };
  }

  function buildControl(ctrlRaw) {
    const initialTime = Number(ctrlRaw['initial time']?.eq ?? 0) || 0;
    let finalTime = Number(ctrlRaw['final time']?.eq ?? 100);
    if (!Number.isFinite(finalTime) || finalTime <= initialTime) finalTime = initialTime + 100;
    let timeStep = Number(ctrlRaw['time step']?.eq ?? 1);
    if (!Number.isFinite(timeStep) || timeStep <= 0) timeStep = 1;
    let savePer = timeStep;
    const spRaw = (ctrlRaw['saveper']?.eq || '').trim();
    if (spRaw && !Number.isNaN(Number(spRaw))) savePer = Math.max(timeStep, Number(spRaw));
    const timeUnits = ctrlRaw['final time']?.units || ctrlRaw['time step']?.units || 'Time';
    return { initialTime, finalTime, timeStep, savePer, timeUnits, integrationMethod: 'EULER' };
  }

  function serializeVensimMdl(model) {
    const lines = ['{UTF-8}'];
    for (const v of model.variables) {
      lines.push(`${v.name}=\n\t${v.equation || '0'}`);
      let ur = v.units || '';
      if (v.range) {
        const r = `[${v.range.min ?? '?'},${v.range.max ?? '?'}${v.range.step != null ? ',' + v.range.step : ''}]`;
        ur = ur ? `${ur} ${r}` : r;
      }
      lines.push(`\t~\t${ur}`);
      lines.push(v.comment ? `\t~\t${v.comment.replace(/\n/g, '\n\t\t')}\n\t|\n` : '\t~\t\t|\n');
    }
    const c = model.control;
    lines.push('********************************************************\n\t.Control\n********************************************************~\n\t\tSimulation Control Parameters\n\t|\n');
    lines.push(`FINAL TIME  = ${formatNumber(c.finalTime)}\n\t~\t${c.timeUnits}\n\t~\tThe final time for the simulation.\n\t|\n`);
    lines.push(`INITIAL TIME  = ${formatNumber(c.initialTime)}\n\t~\t${c.timeUnits}\n\t~\tThe initial time for the simulation.\n\t|\n`);
    lines.push(`SAVEPER  = \n        ${Math.abs(c.savePer - c.timeStep) < 1e-12 ? 'TIME STEP' : formatNumber(c.savePer)}\n\t~\t${c.timeUnits} [0,?]\n\t~\tThe frequency with which output is stored.\n\t|\n`);
    lines.push(`TIME STEP  = ${formatNumber(c.timeStep)}\n\t~\t${c.timeUnits} [0,?]\n\t~\tThe time step for the simulation.\n\t|\n`);
    lines.push('\\\\\\---/// Sketch information - do not modify anything except names');
    lines.push('V300  Do not put anything below this section - it will be ignored');
    const views = model.views && model.views.length ? model.views : [generateDefaultView(model.variables)];
    for (const vw of views) {
      lines.push(`*${vw.name || 'View 1'}`);
      lines.push('$-1--1--1,0,|12||-1--1--1|-1--1--1|-1--1--1|-1--1--1|-1--1--1|96,96,100,2');
      const recs = [];
      vw.nodes.forEach((n) => {
        const sn = n.name.includes(',') ? `"${n.name}"` : n.name;
        const sh = n.isValveLabel ? 40 : (n.shape || 8);
        recs.push([n.id, `10,${n.id},${sn},${Math.round(n.x)},${Math.round(n.y)},${Math.round(n.halfW)},${Math.round(n.halfH)},${sh},3,0,0,-1,0,0,0,0,0,0,0,0,0`]);
      });
      vw.valves.forEach((v) => {
        recs.push([v.id, `11,${v.id},0,${Math.round(v.x)},${Math.round(v.y)},${Math.round(v.halfW)},${Math.round(v.halfH)},${v.shape || 34},3,0,0,1,0,0,0,0,0,0,0,0,0`]);
      });
      vw.clouds.forEach((cl) => {
        const lbl = cl.label ? `"${cl.label}"` : '48';
        recs.push([cl.id, `12,${cl.id},${lbl},${Math.round(cl.x)},${Math.round(cl.y)},${Math.round(cl.halfW)},${Math.round(cl.halfH)},0,3,0,0,-1,0,0,0,0,0,0,0,0,0`]);
      });
      vw.arrows.forEach((a) => {
        const sh = a.isArrowheadPipe ? 4 : a.isPipe ? 100 : (a.controlPoints.length ? 1 : 0);
        const th = a.isPipe ? 22 : 0;
        const pts = a.controlPoints.length ? `${a.controlPoints.length}|${a.controlPoints.map((p) => `(${Math.round(p.x)},${Math.round(p.y)})`).join('|')}|` : '1|(0,0)|';
        recs.push([a.id, `1,${a.id},${a.fromId},${a.toId},${sh},0,0,${th},0,192,0,-1--1--1,,${pts}`]);
      });
      recs.sort((a, b) => a[0] - b[0]).forEach((r) => lines.push(r[1]));
    }
    lines.push('///---\\\\\\\n:L <%^E!@\n19:100,0');
    return lines.join('\n') + '\n';
  }

  // --- Simulation Engine (Euler & RK4) ---
  function interpolateLookup(x, pts) {
    if (!pts || !pts.length) return 0;
    if (x <= pts[0].x) return pts[0].y;
    if (x >= pts[pts.length - 1].x) return pts[pts.length - 1].y;
    for (let i = 0; i < pts.length - 1; i++) {
      if (x >= pts[i].x && x <= pts[i + 1].x) {
        const dx = pts[i + 1].x - pts[i].x;
        return Math.abs(dx) < 1e-15 ? pts[i].y : pts[i].y + ((x - pts[i].x) / dx) * (pts[i + 1].y - pts[i].y);
      }
    }
    return pts[pts.length - 1].y;
  }

  function simulate(model, parameterOverrides = {}, controlOverride = null, scenarioName = 'Baseline') {
    const warnings = [];
    const ctrl = controlOverride || model.control;
    const t0 = ctrl.initialTime;
    const tEnd = ctrl.finalTime > t0 ? ctrl.finalTime : t0 + 10;
    let dt = (ctrl.timeStep > 0 && Number.isFinite(ctrl.timeStep)) ? ctrl.timeStep : 1;
    let savePer = (ctrl.savePer >= dt && Number.isFinite(ctrl.savePer)) ? ctrl.savePer : dt;
    if ((tEnd - t0) / dt > 120000) { dt = (tEnd - t0) / 120000; warnings.push('TIME STEP clamped for performance.'); }
    if (savePer < dt) savePer = dt;
    if ((tEnd - t0) / savePer > 3000) savePer = (tEnd - t0) / 3000;

    const overrides = new Map(Object.entries(parameterOverrides).map(([k, v]) => [normalizeVarName(k), Number(v)]));
    const varByKey = new Map(model.variables.map((v) => [v.key, v]));
    const lookups = new Map(), parsed = new Map(), stocks = new Map();
    const smooths = [], fixedDelays = [], samples = [];
    let sc = 0;

    function rewrite(varKey, e) {
      if (!e || e.kind === 'num' || e.kind === 'var') return e;
      if (e.kind === 'unary') return { ...e, operand: rewrite(varKey, e.operand) };
      if (e.kind === 'binary') return { ...e, left: rewrite(varKey, e.left), right: rewrite(varKey, e.right) };
      const args = e.args.map((a) => rewrite(varKey, a));
      const mkSmooth = (order, initExpr) => {
        const sk = `__st_${varKey}_${sc++}`;
        smooths.push({ sk, order, input: args[0], delay: args[1], init: initExpr });
        return { kind: 'var', rawName: sk, key: sk };
      };
      if (e.norm === 'smooth' || e.norm === 'delay1') return args.length >= 2 ? mkSmooth(1, null) : { kind: 'num', value: 0 };
      if (e.norm === 'smoothi' || e.norm === 'delay1i') return args.length >= 3 ? mkSmooth(1, args[2]) : { kind: 'num', value: 0 };
      if (e.norm === 'smooth3' || e.norm === 'delay3') return args.length >= 2 ? mkSmooth(3, null) : { kind: 'num', value: 0 };
      if (e.norm === 'smooth3i' || e.norm === 'delay3i') return args.length >= 3 ? mkSmooth(3, args[2]) : { kind: 'num', value: 0 };
      if (e.norm === 'delay fixed' && args.length >= 3) {
        const sk = `__st_${varKey}_${sc++}`;
        fixedDelays.push({ sk, input: args[0], delay: args[1], init: args[2] });
        return { kind: 'var', rawName: sk, key: sk };
      }
      if (e.norm === 'sample if true' && args.length >= 3) {
        const sk = `__st_${varKey}_${sc++}`;
        samples.push({ sk, cond: args[0], input: args[1], init: args[2] });
        return { kind: 'var', rawName: sk, key: sk };
      }
      return { ...e, args };
    }

    for (const [key, v] of varByKey.entries()) {
      if (v.lookupTable && v.lookupTable.length) { lookups.set(key, v.lookupTable); continue; }
      if (overrides.has(key)) { parsed.set(key, { kind: 'num', value: overrides.get(key) }); continue; }
      if (v.type === 'UNDEFINED' || !v.equation.trim()) {
        parsed.set(key, { kind: 'num', value: 0 });
        if (v.equation.trim().toUpperCase().startsWith('A FUNCTION OF')) {
          warnings.push(`'${v.name}' uses A FUNCTION OF(...) -> 0.`);
        }
        continue;
      }
      try {
        const ast = parseExpression(v.equation);
        if (ast.kind === 'call' && ast.norm === 'integ') {
          stocks.set(key, {
            rate: rewrite(key, ast.args[0] || { kind: 'num', value: 0 }),
            init: rewrite(key, ast.args[1] || { kind: 'num', value: 0 })
          });
        } else {
          parsed.set(key, rewrite(key, ast));
        }
      } catch (err) {
        warnings.push(`Parse error in '${v.name}': ${err.message}`);
        parsed.set(key, { kind: 'num', value: 0 });
      }
    }

    // Topological sort
    const evalOrder = [], visited = new Map();
    const visit = (k) => {
      const st = visited.get(k) || 0;
      if (st === 2 || st === 1) return;
      visited.set(k, 1);
      for (const d of extractDependencies(parsed.get(k))) {
        if (parsed.has(d) && !stocks.has(d) && d !== k) visit(d);
      }
      visited.set(k, 2);
      evalOrder.push(k);
    };
    for (const k of parsed.keys()) visit(k);

    const state = new Map();
    for (const k of stocks.keys()) state.set(k, 0);
    for (const sm of smooths) {
      if (sm.order === 1) state.set(sm.sk, 0);
      else { state.set(sm.sk + '_1', 0); state.set(sm.sk + '_2', 0); state.set(sm.sk + '_3', 0); }
    }

    const fdBufs = new Map(), sampleVals = new Map(), initCache = new Map();
    const values = Object.create(null);
    const eps = dt * 1e-6;

    const setCtrl = (time) => {
      values['time'] = time; values['time step'] = dt;
      values['initial time'] = t0; values['final time'] = tEnd; values['saveper'] = savePer;
    };
    const syncState = (stMap) => {
      for (const k of stocks.keys()) values[k] = stMap.get(k) || 0;
      for (const sm of smooths) values[sm.sk] = sm.order === 1 ? (stMap.get(sm.sk) || 0) : (stMap.get(sm.sk + '_3') || 0);
      for (const [sk, b] of fdBufs.entries()) values[sk] = b.slots[b.cur];
      for (const [sk, v] of sampleVals.entries()) values[sk] = v;
    };

    function evalExpr(e, time, isInit, owner) {
      let v = 0;
      if (e.kind === 'num') v = e.value;
      else if (e.kind === 'var') v = values[e.key] ?? 0;
      else if (e.kind === 'unary') {
        const x = evalExpr(e.operand, time, isInit, owner);
        v = e.op === '-' ? -x : e.op === ':NOT:' ? (x === 0 ? 1 : 0) : x;
      } else if (e.kind === 'binary') {
        if (e.op === ':AND:') {
          v = evalExpr(e.left, time, isInit, owner) !== 0 && evalExpr(e.right, time, isInit, owner) !== 0 ? 1 : 0;
        } else if (e.op === ':OR:') {
          v = evalExpr(e.left, time, isInit, owner) !== 0 || evalExpr(e.right, time, isInit, owner) !== 0 ? 1 : 0;
        } else {
          const l = evalExpr(e.left, time, isInit, owner), r = evalExpr(e.right, time, isInit, owner);
          switch (e.op) {
            case '+': v = l + r; break; case '-': v = l - r; break; case '*': v = l * r; break;
            case '/': v = Math.abs(r) < 1e-18 ? 0 : l / r; break; case '^': v = Math.pow(l, r); break;
            case '=': v = Math.abs(l - r) < 1e-12 ? 1 : 0; break; case '<>': v = Math.abs(l - r) >= 1e-12 ? 1 : 0; break;
            case '<': v = l < r ? 1 : 0; break; case '<=': v = l <= r ? 1 : 0; break;
            case '>': v = l > r ? 1 : 0; break; case '>=': v = l >= r ? 1 : 0; break;
          }
        }
      } else if (e.kind === 'call') {
        const a = e.args;
        const ev = (idx) => a[idx] ? evalExpr(a[idx], time, isInit, owner) : 0;
        switch (e.norm) {
          case 'if then else': v = ev(0) !== 0 ? ev(1) : ev(2); break;
          case 'min': v = a.length ? Math.min(...a.map((_, i) => ev(i))) : 0; break;
          case 'max': v = a.length ? Math.max(...a.map((_, i) => ev(i))) : 0; break;
          case 'abs': v = Math.abs(ev(0)); break;
          case 'sqrt': v = Math.sqrt(Math.max(0, ev(0))); break;
          case 'exp': v = Math.exp(Math.max(-700, Math.min(700, ev(0)))); break;
          case 'ln': { const x = ev(0); v = x > 0 ? Math.log(x) : 0; break; }
          case 'log': { const x = ev(0), b = a.length >= 2 ? ev(1) : 10; v = (x > 0 && b > 0 && b !== 1) ? Math.log(x) / Math.log(b) : 0; break; }
          case 'sin': v = Math.sin(ev(0)); break; case 'cos': v = Math.cos(ev(0)); break; case 'tan': v = Math.tan(ev(0)); break;
          case 'arcsin': v = Math.asin(Math.max(-1, Math.min(1, ev(0)))); break;
          case 'arccos': v = Math.acos(Math.max(-1, Math.min(1, ev(0)))); break;
          case 'arctan': v = Math.atan(ev(0)); break;
          case 'power': v = Math.pow(ev(0), ev(1)); break;
          case 'modulo': { const b = ev(1); v = Math.abs(b) < 1e-18 ? 0 : ev(0) % b; break; }
          case 'integer': v = Math.floor(ev(0)); break;
          case 'zidz': { const b = ev(1); v = Math.abs(b) < 1e-18 ? 0 : ev(0) / b; break; }
          case 'xidz': { const b = ev(1); v = Math.abs(b) < 1e-18 ? ev(2) : ev(0) / b; break; }
          case 'step': v = (time + eps >= ev(1)) ? ev(0) : 0; break;
          case 'pulse': { const s = ev(0), w = Math.max(ev(1), dt); v = (time + eps >= s && time + eps < s + w) ? 1 : 0; break; }
          case 'pulse train': {
            const s = ev(0), dur = Math.max(ev(1), dt), rep = ev(2), end = ev(3);
            if (time + eps < s) v = 0;
            else if (rep <= 0) v = (time + eps < s + dur && time - eps <= end) ? 1 : 0;
            else {
              const k = Math.floor((time - s + eps) / rep);
              const ps = s + k * rep;
              v = (ps <= end + eps && time + eps >= ps && time + eps < ps + dur) ? 1 : 0;
            }
            break;
          }
          case 'ramp': { const sl = ev(0), s = ev(1), end = ev(2); v = time <= s ? 0 : sl * (Math.min(time, end) - s); break; }
          case 'initial': {
            const ck = owner + '#' + JSON.stringify(a[0]);
            if (isInit || !initCache.has(ck)) { v = ev(0); initCache.set(ck, v); } else v = initCache.get(ck);
            break;
          }
          case 'active initial': v = isInit ? ev(1) : ev(0); break;
          case 'with lookup': v = interpolateLookup(ev(0), e.inlineLookup); break;
          case 'random uniform': { const lo = ev(0), hi = a.length >= 2 ? ev(1) : 1; v = lo + Math.random() * (hi - lo); break; }
          case 'random 0 1': v = Math.random(); break;
          case 'game': v = ev(0); break;
          case 'a function of': v = 0; break;
          default: v = lookups.has(e.norm) ? interpolateLookup(ev(0), lookups.get(e.norm)) : 0;
        }
      }
      return Number.isFinite(v) ? v : 0;
    }

    // Initialize t0
    setCtrl(t0);
    for (const k of evalOrder) values[k] = evalExpr(parsed.get(k), t0, true, k);
    for (let pass = 0; pass < 2; pass++) {
      for (const [k, st] of stocks.entries()) {
        const iv = evalExpr(st.init, t0, true, k);
        state.set(k, iv); values[k] = iv;
      }
      for (const k of evalOrder) values[k] = evalExpr(parsed.get(k), t0, true, k);
    }
    for (const sm of smooths) {
      const iv = sm.init ? evalExpr(sm.init, t0, true, sm.sk) : evalExpr(sm.input, t0, true, sm.sk);
      if (sm.order === 1) state.set(sm.sk, iv);
      else { state.set(sm.sk + '_1', iv); state.set(sm.sk + '_2', iv); state.set(sm.sk + '_3', iv); }
      values[sm.sk] = iv;
    }
    for (const fd of fixedDelays) {
      const d = Math.max(dt, evalExpr(fd.delay, t0, true, fd.sk));
      const iv = evalExpr(fd.init, t0, true, fd.sk);
      const slots = new Array(Math.max(1, Math.min(20000, Math.round(d / dt)))).fill(iv);
      fdBufs.set(fd.sk, { slots, cur: 0 });
      values[fd.sk] = iv;
    }
    for (const sf of samples) {
      const iv = evalExpr(sf.init, t0, true, sf.sk);
      const v0 = evalExpr(sf.cond, t0, true, sf.sk) !== 0 ? evalExpr(sf.input, t0, true, sf.sk) : iv;
      sampleVals.set(sf.sk, v0); values[sf.sk] = v0;
    }
    syncState(state);
    for (const k of evalOrder) values[k] = evalExpr(parsed.get(k), t0, true, k);

    const evalAll = (time, stMap, isInit) => {
      setCtrl(time); syncState(stMap);
      for (const k of evalOrder) values[k] = evalExpr(parsed.get(k), time, isInit, k);
    };
    const computeDerivs = (time, stMap, isInit) => {
      evalAll(time, stMap, isInit);
      const d = new Map();
      for (const [k, st] of stocks.entries()) d.set(k, evalExpr(st.rate, time, isInit, k));
      for (const sm of smooths) {
        const inp = evalExpr(sm.input, time, isInit, sm.sk);
        const dl = Math.max(dt, evalExpr(sm.delay, time, isInit, sm.sk));
        if (sm.order === 1) d.set(sm.sk, (inp - (stMap.get(sm.sk) || 0)) / dl);
        else {
          const sd = Math.max(dt, dl / 3);
          const s1 = stMap.get(sm.sk + '_1') || 0, s2 = stMap.get(sm.sk + '_2') || 0, s3 = stMap.get(sm.sk + '_3') || 0;
          d.set(sm.sk + '_1', (inp - s1) / sd); d.set(sm.sk + '_2', (s1 - s2) / sd); d.set(sm.sk + '_3', (s2 - s3) / sd);
        }
      }
      return d;
    };

    const recKeys = [...varByKey.values()].filter((v) => v.type !== 'LOOKUP').map((v) => v.key);
    const times = [], series = Object.fromEntries(recKeys.map((k) => [k, []]));
    const totalSteps = Math.max(1, Math.round((tEnd - t0) / dt + 1e-9));
    const saveStride = Math.max(1, Math.round(savePer / dt + 1e-9));

    for (let step = 0; step <= totalSteps; step++) {
      const time = t0 + step * dt;
      const isInit = step === 0;
      if (!isInit && samples.length) {
        evalAll(time, state, false);
        for (const sf of samples) {
          if (evalExpr(sf.cond, time, false, sf.sk) !== 0) {
            const sv = evalExpr(sf.input, time, false, sf.sk);
            sampleVals.set(sf.sk, sv); values[sf.sk] = sv;
          }
        }
      }
      const k1 = computeDerivs(time, state, isInit);
      if (step % saveStride === 0 || step === totalSteps) {
        times.push(time);
        for (const k of recKeys) series[k].push(values[k] ?? 0);
      }
      if (step === totalSteps) break;
      for (const fd of fixedDelays) {
        const b = fdBufs.get(fd.sk);
        b.slots[b.cur] = evalExpr(fd.input, time, isInit, fd.sk);
        b.cur = (b.cur + 1) % b.slots.length;
      }
      if (ctrl.integrationMethod === 'RK4') {
        const y2 = new Map(), y3 = new Map(), y4 = new Map();
        for (const [k, v] of state) y2.set(k, v + 0.5 * dt * (k1.get(k) || 0));
        const k2 = computeDerivs(time + 0.5 * dt, y2, false);
        for (const [k, v] of state) y3.set(k, v + 0.5 * dt * (k2.get(k) || 0));
        const k3 = computeDerivs(time + 0.5 * dt, y3, false);
        for (const [k, v] of state) y4.set(k, v + dt * (k3.get(k) || 0));
        const k4 = computeDerivs(time + dt, y4, false);
        for (const [k, v] of state) state.set(k, v + (dt / 6) * ((k1.get(k) || 0) + 2 * (k2.get(k) || 0) + 2 * (k3.get(k) || 0) + (k4.get(k) || 0)));
      } else {
        for (const [k, v] of state) state.set(k, v + dt * (k1.get(k) || 0));
      }
    }

    const stats = {};
    for (const k of recKeys) {
      const arr = series[k];
      let min = arr[0], minT = times[0], max = arr[0], maxT = times[0], sum = 0;
      for (let i = 0; i < arr.length; i++) {
        sum += arr[i];
        if (arr[i] < min) { min = arr[i]; minT = times[i]; }
        if (arr[i] > max) { max = arr[i]; maxT = times[i]; }
      }
      const initial = arr[0], final = arr[arr.length - 1];
      stats[k] = {
        initial, final, min, minTime: minT, max, maxTime: maxT, mean: sum / arr.length,
        percentChange: Math.abs(initial) > 1e-12 ? ((final - initial) / Math.abs(initial)) * 100 : null
      };
    }

    return { times, series, stats, warnings: [...new Set(warnings)], scenarioName, timeUnits: ctrl.timeUnits };
  }

  function exportCsv(model, result, selectedKeys) {
    const keys = (selectedKeys && selectedKeys.length) ? selectedKeys : Object.keys(result.series);
    const nameOf = (k) => (model.variables.find((v) => v.key === k)?.name || k).replace(/"/g, '""');
    const rows = ['Time,' + keys.map((k) => `"${nameOf(k)}"`).join(',')];
    for (let i = 0; i < result.times.length; i++) {
      rows.push(formatNumber(result.times[i]) + ',' + keys.map((k) => formatNumber(result.series[k]?.[i] ?? 0)).join(','));
    }
    return rows.join('\n') + '\n';
  }

  const api = {
    normalizeVarName, formatNumber, formatCompact, numericConstantValue,
    parseExpression, extractDependencies, parseVensimMdl, serializeVensimMdl,
    generateDefaultView, simulate, exportCsv
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalScope.SystemSimEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
