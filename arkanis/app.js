(() => {
  'use strict';

  const D = window.ARKANIS;
  const NS = 'http://www.w3.org/2000/svg';
  const STORE = 'arkanis-rotas-v2'; // v2: nova rota padrão
  const PALETTE = ['#F7D046', '#4FD1E8', '#FF6FA8', '#9BE36B', '#B28CFF'];
  const LANE = 5; // px de separação entre rotas que dividem o mesmo corredor

  const poiById = Object.fromEntries(D.pois.map(p => [p.id, p]));
  const $ = sel => document.querySelector(sel);
  const uid = () => Math.random().toString(36).slice(2, 9);

  // ---------------------------------------------------------------- ações
  const ACTIONS = {
    kill:     { label: p => `Limpar ${p.name}`,          short: p => `mata ${p.name.toLowerCase()} (${p.hint})`, types: ['pack'] },
    activate: { label: p => `Ativar ${p.name}`,          short: p => `ativa ${p.name.toLowerCase()}`,          types: ['kisk'] },
    tp:       { label: p => `Teleporte para ${p.name}`,  short: p => `tp ${p.name.toLowerCase()}`,             types: ['kisk'] },
    boss:     { label: p => `Matar ${p.name}`,           short: p => p.name.toLowerCase(),                      types: ['boss'] },
    wait:     { label: p => `Esperar em ${p.name}`,      short: p => `espera em ${p.name.toLowerCase()}`,       types: ['pack', 'kisk', 'boss', 'start'] },
    goto:     { label: p => `Ir até ${p.name}`,          short: p => `vai até ${p.name.toLowerCase()}`,         types: ['pack', 'kisk', 'boss', 'start'] }
  };

  // ---------------------------------------------------------------- rota padrão
  const step = (action, target) => ({ id: uid(), action, target, estSec: null });
  // Plano que abre por padrão no site (e no botão "Rota padrão").
  function examplePlayers() {
    const S = list => list.map(([a, t]) => step(a, t));
    return [
      { name: 'Saint', steps: S([['activate', 'k2'], ['activate', 'k4'], ['wait', 'b3']]) },
      { name: 'UwU', steps: S([['activate', 'k3'], ['kill', 'p6'], ['boss', 'b2'], ['tp', 'k4'], ['boss', 'b3']]) },
      { name: 'Nier', steps: S([['kill', 'p1'], ['kill', 'p2'], ['tp', 'k2'], ['kill', 'p5'], ['tp', 'k4'], ['boss', 'b3']]) },
      { name: 'Leirozi', steps: S([['kill', 'p3'], ['kill', 'p4'], ['tp', 'k3'], ['kill', 'p6'], ['boss', 'b2'], ['tp', 'k4'], ['boss', 'b3']]) },
      { name: 'Suisei', steps: S([['activate', 'k1'], ['boss', 'b1'], ['tp', 'k3'], ['kill', 'p6'], ['boss', 'b2'], ['tp', 'k4'], ['boss', 'b3']]) }
    ].map((p, i) => ({ id: uid(), color: PALETTE[i], visible: true, ...p }));
  }

  // ---------------------------------------------------------------- estado
  let state = load() || { players: examplePlayers(), selected: null, showStreams: true };
  let hotStep = null;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && Array.isArray(s.players)) return s;
    } catch (_) { /* estado corrompido: começa do zero */ }
    return null;
  }
  function save() { localStorage.setItem(STORE, JSON.stringify(state)); }
  function commit() { save(); render(); window.dispatchEvent(new Event('arkanis:change')); }
  const selectedPlayer = () => state.players.find(p => p.id === state.selected) || null;

  // ---------------------------------------------------------------- grafo
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const polyLen = pts => pts.reduce((s, p, i) => (i ? s + dist(pts[i - 1], p) : 0), 0);
  const adj = {};
  function addEdge(a, b, kind, pts, sid) {
    (adj[a] = adj[a] || []).push({ to: b, kind, pts, sid, cost: polyLen(pts) * (kind === 'stream' ? 0.25 : 1) });
  }
  D.walk.forEach(([a, b]) => {
    addEdge(a, b, 'walk', [D.nodes[a], D.nodes[b]]);
    addEdge(b, a, 'walk', [D.nodes[b], D.nodes[a]]);
  });
  D.streams.forEach(s => addEdge(s.from, s.to, 'stream', [D.nodes[s.from], ...s.points, D.nodes[s.to]], s.id));

  function shortest(from, to) {
    if (from === to) return [];
    const best = { [from]: 0 }, prev = {}, open = new Set([from]);
    while (open.size) {
      let u = null;
      open.forEach(n => { if (u === null || best[n] < best[u]) u = n; });
      open.delete(u);
      if (u === to) break;
      (adj[u] || []).forEach(e => {
        const c = best[u] + e.cost;
        if (best[e.to] === undefined || c < best[e.to]) { best[e.to] = c; prev[e.to] = { from: u, e }; open.add(e.to); }
      });
    }
    if (best[to] === undefined) return null;
    const path = [];
    for (let n = to; n !== from; n = prev[n].from) path.unshift(prev[n].e);
    return path;
  }

  function activatedKisks() {
    const set = new Set();
    state.players.forEach(p => p.steps.forEach(s => { if (s.action === 'activate') set.add(s.target); }));
    return set;
  }

  // Converte a lista de passos em trechos desenháveis.
  function computeRoute(player, active) {
    let cur = 'start';
    return player.steps.map((st, i) => {
      const poi = poiById[st.target];
      const leg = { i, st, poi, warn: null, from: D.nodes[cur] };
      if (!poi) { leg.kind = 'invalid'; leg.warn = 'Alvo desconhecido'; return leg; }
      leg.to = D.nodes[poi.node];
      if (st.action === 'tp') {
        leg.kind = 'tp';
        if (!active.has(st.target)) leg.warn = `Ninguém ativa o ${poi.name}`;
        cur = poi.node;
        return leg;
      }
      const edges = shortest(cur, poi.node);
      if (edges === null) {
        leg.kind = 'blocked';
        leg.warn = 'Sem caminho a pé daqui. Use um teleporte antes.';
        return leg;
      }
      leg.kind = 'move';
      leg.parts = [];
      edges.forEach(e => {
        const last = leg.parts[leg.parts.length - 1];
        if (last && last.kind === e.kind && last.sid === e.sid) last.pts.push(...e.pts.slice(1));
        else leg.parts.push({ kind: e.kind, sid: e.sid, pts: e.pts.slice() });
      });
      cur = poi.node;
      return leg;
    });
  }

  // ---------------------------------------------------------------- geometria
  function offsetPolyline(pts, d) {
    if (!d || pts.length < 2) return pts;
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const prev = i > 0 ? norm(p[0] - a[0], p[1] - a[1]) : null;
      const next = i < pts.length - 1 ? norm(b[0] - p[0], b[1] - p[1]) : null;
      let nx = 0, ny = 0;
      [prev, next].forEach(v => { if (v) { nx += -v[1]; ny += v[0]; } });
      const n = norm(nx, ny) || [0, 0];
      return [p[0] + n[0] * d, p[1] + n[1] * d];
    });
  }
  function norm(x, y) { const l = Math.hypot(x, y); return l < 1e-6 ? null : [x / l, y / l]; }
  const toD = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');

  function arrowsAlong(pts, spacing) {
    const out = [];
    let carry = spacing * 0.55;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = dist(a, b);
      let t = carry;
      while (t < L) {
        const f = t / L;
        out.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI });
        t += spacing;
      }
      carry = t - L;
    }
    return out;
  }

  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    if (parent) parent.appendChild(n);
    return n;
  }

  // ---------------------------------------------------------------- mapa base
  function drawStreams() {
    const g = $('#layer-streams');
    g.innerHTML = '';
    g.style.display = state.showStreams ? '' : 'none';
    D.streams.forEach(s => {
      const pts = [D.nodes[s.from], ...s.points, D.nodes[s.to]];
      el('path', { d: toD(pts), class: 'stream-line' }, g);
    });
  }

  function drawPois() {
    const g = $('#layer-pois');
    g.innerHTML = '';
    D.pois.forEach(p => {
      const [x, y] = D.nodes[p.node];
      const grp = el('g', { class: `poi poi-${p.type}`, tabindex: 0, role: 'button', 'data-poi': p.id,
        'aria-label': p.hint ? `${p.name} (${p.hint})` : p.name }, g);
      el('title', {}, grp).textContent = p.hint ? `${p.name} (${p.hint})` : p.name;

      if (p.type === 'pack') {
        const r = ringRadius(p) - 2;
        el('circle', { cx: x, cy: y, r, class: 'pack-hit' }, grp);
        el('circle', { cx: x, cy: y, r, class: 'poi-ring' }, grp);
        p.mobs.forEach(([mx, my]) => el('path', { d: `M${mx},${my - 5.5}L${mx + 4.5},${my}L${mx},${my + 5.5}L${mx - 4.5},${my}Z`, class: 'mob' }, grp));
        label(grp, p, x, y);
      } else if (p.type === 'kisk') {
        el('circle', { cx: x, cy: y, r: 22, class: 'poi-ring' }, grp);
        el('circle', { cx: x, cy: y, r: 17, fill: 'rgba(138,92,200,.35)', filter: 'url(#glow)' }, grp);
        el('image', { href: 'assets/kisk.webp', x: x - 18, y: y - 18, width: 36, height: 36 }, grp);
        label(grp, p, x, y, true);
      } else if (p.type === 'boss') {
        el('circle', { cx: x, cy: y, r: 28, class: 'poi-ring' }, grp);
        el('path', { d: `M${x},${y - 22}L${x + 18},${y - 9}L${x + 14},${y + 13}L${x},${y + 23}L${x - 14},${y + 13}L${x - 18},${y - 9}Z`, class: 'boss-shape', filter: 'url(#glow)' }, grp);
        el('text', { x, y: y + 1, class: 'boss-num' }, grp).textContent = p.n;
        label(grp, p, x, y, true);
      } else if (p.type === 'start') {
        el('circle', { cx: x, cy: y, r: 16, class: 'poi-ring' }, grp);
        el('path', { d: `M${x - 6},${y + 12}L${x - 6},${y - 14}L${x + 10},${y - 8}L${x - 6},${y - 2}`, fill: 'var(--ether)', stroke: '#061016', 'stroke-width': 1.5 }, grp);
        label(grp, p, x, y);
      }
    });
  }
  function label(grp, p, x, y, gold) {
    const [dx, dy] = p.label || [0, 0];
    el('text', { x: x + dx, y: y + dy, class: `poi-label${gold ? ' gold' : ''}` }, grp).textContent = p.name;
  }

  // ---------------------------------------------------------------- rotas
  function drawRoutes() {
    const gR = $('#layer-routes'), gB = $('#layer-badges');
    gR.innerHTML = '';
    gB.innerHTML = '';
    const active = activatedKisks();
    const sel = state.selected;
    const badges = [];

    const segs = []; // trechos de rota já desenhados: os marcadores fogem deles
    const addSegs = pts => { for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]); };

    state.players.forEach((pl, idx) => {
      if (!pl.visible) return;
      const lane = (idx - (state.players.length - 1) / 2) * LANE;
      const legs = computeRoute(pl, active);
      const dim = sel && sel !== pl.id;
      const g = el('g', { class: `route${dim ? ' is-dim' : ''}${sel === pl.id ? ' is-focus' : ''}` }, gR);

      legs.forEach(leg => {
        if (leg.kind === 'move') {
          leg.parts.forEach(part => {
            const pts = offsetPolyline(part.pts, lane);
            const d = toD(pts);
            el('path', { d, class: 'casing' }, g);
            el('path', { d, class: part.kind === 'stream' ? 'stream' : 'walk', stroke: pl.color }, g);
            if (!dim) addSegs(pts);
            if (part.kind === 'walk') {
              arrowsAlong(pts, 80).forEach(a => el('path', {
                d: 'M-5,-5L5,0L-5,5Z', fill: pl.color, stroke: '#061016', 'stroke-width': 1,
                transform: `translate(${a.x.toFixed(1)},${a.y.toFixed(1)}) rotate(${a.ang.toFixed(0)})`
              }, g));
            }
          });
        } else if (leg.kind === 'tp') {
          const [a, b] = [leg.from, leg.to];
          const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
          const len = dist(a, b) || 1;
          const bend = Math.min(160, len * 0.28) + lane * 3;
          const cx = mx + (-(b[1] - a[1]) / len) * bend, cy = my + ((b[0] - a[0]) / len) * bend;
          const d = `M${a[0]},${a[1]}Q${cx.toFixed(1)},${cy.toFixed(1)} ${b[0]},${b[1]}`;
          el('path', { d, class: 'tp-casing' }, g);
          el('path', { d, class: 'tp', stroke: pl.color }, g);
          el('circle', { cx: a[0], cy: a[1], r: 5, fill: 'none', stroke: pl.color, 'stroke-width': 2 }, g);
          if (!dim) {
            const curve = [];
            for (let t = 0; t <= 1.0001; t += 1 / 16) {
              const u = 1 - t;
              curve.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]]);
            }
            addSegs(curve);
          }
        }
        // Com um jogador em foco, só os passos dele ganham marcador.
        if (leg.to && !dim) badges.push({ pl, leg, node: leg.poi.node });
      });
    });

    const focus = Boolean(sel);
    markRoutePois(focus ? badges : null);

    const byNode = {};
    badges.forEach(b => (byNode[b.node] = byNode[b.node] || []).push(b));
    const placer = makePlacer(segs);
    Object.entries(byNode).forEach(([node, list]) => {
      const [x, y] = D.nodes[node];
      const poi = list[0].leg.poi;
      list.forEach(b => {
        const pillW = focus ? verbWidth(b.leg.st.action) : 0;
        const spot = placer.place(x, y, poi, focus ? 14 : 9.5, pillW);
        const cls = ['badge'];
        if (focus) cls.push('is-callout');
        if (b.leg.warn) cls.push('warn');
        if (hotStep && hotStep === b.leg.st.id) cls.push('is-hot');
        const g = el('g', { class: cls.join(' '), 'data-step': b.leg.st.id }, gB);
        el('title', {}, g).textContent = `${b.pl.name}, passo ${b.leg.i + 1}: ${ACTIONS[b.leg.st.action].label(b.leg.poi)}${b.leg.warn ? ` (${b.leg.warn})` : ''}`;
        if (focus) drawCallout(g, b, spot.x, spot.y, spot.toRight, pillW);
        else {
          el('circle', { cx: spot.x.toFixed(1), cy: spot.y.toFixed(1), r: 9.5, fill: b.pl.color }, g);
          el('text', { x: spot.x.toFixed(1), y: (spot.y + 0.5).toFixed(1) }, g).textContent = b.leg.i + 1;
        }
      });
    });
  }

  // ---------------------------------------------------------------- posição dos marcadores
  // Testa posições ao redor do ponto e fica com a que menos cobre: linhas de rota,
  // nomes do mapa, ícones e marcadores já colocados.
  function makePlacer(segs) {
    const labels = [...document.querySelectorAll('#layer-pois .poi-label')].map(t => {
      const b = t.getBBox();
      return [b.x - 3, b.y - 2, b.x + b.width + 3, b.y + b.height + 2];
    });
    const icons = D.pois.filter(p => p.type !== 'pack').map(p => {
      const [x, y] = D.nodes[p.node];
      return [x, y, { kisk: 20, boss: 24, start: 14 }[p.type]];
    });
    const placed = [];
    const segDist = (px, py, s) => {
      const dx = s[2] - s[0], dy = s[3] - s[1];
      const L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((px - s[0]) * dx + (py - s[1]) * dy) / L)) : 0;
      return Math.hypot(px - (s[0] + dx * t), py - (s[1] + dy * t));
    };
    const inBox = (px, py, b) => px >= b[0] && px <= b[2] && py >= b[1] && py <= b[3];

    function boxesFor(bx, by, R, pillW, toRight) {
      const boxes = [[bx - R, by - R, bx + R, by + R]];
      if (pillW) boxes.push(toRight ? [bx + 6, by - 11, bx + 6 + pillW, by + 11] : [bx - 6 - pillW, by - 11, bx - 6, by + 11]);
      return boxes;
    }

    // Para de contar assim que passa do melhor custo já encontrado.
    function cost(boxes, near, limit) {
      let c = 0;
      for (const b of boxes) {
        if (b[0] < 0 || b[1] < 0 || b[2] > D.width || b[3] > D.height) c += 60;
        for (let px = b[0]; px <= b[2] + 0.1; px += 5) {
          if (c > limit) return c;
          for (let py = b[1]; py <= b[3] + 0.1; py += 5) {
            let dmin = 99;
            for (const s of near) { const d = segDist(px, py, s); if (d < dmin) dmin = d; }
            if (dmin < 8) c += (8 - dmin) * 3;
            if (labels.some(l => inBox(px, py, l))) c += 14;
            if (icons.some(([ix, iy, ir]) => Math.hypot(px - ix, py - iy) < ir)) c += 10;
            if (placed.some(p => inBox(px, py, p))) c += 80;
          }
        }
      }
      return c;
    }

    return {
      place(x, y, poi, R, pillW) {
        const base = ringRadius(poi) + (pillW ? 6 : 0);
        const reach = base + R + (pillW || 0) + 30;
        const near = segs.filter(s => segDist(x, y, s) < reach);
        const [lx, ly] = poi.label || [0, 1];
        const prefer = Math.atan2(-ly, -lx);
        let best = null;
        for (let k = 0; k < 24; k++) {
          const ang = (k / 24) * Math.PI * 2;
          for (const r of [base, base + 10, base + 22]) {
            const bx = x + Math.cos(ang) * r, by = y + Math.sin(ang) * r;
            for (const toRight of pillW ? [true, false] : [true]) {
              const boxes = boxesFor(bx, by, R, pillW, toRight);
              let diff = Math.abs(ang - prefer) % (Math.PI * 2);
              if (diff > Math.PI) diff = Math.PI * 2 - diff;
              const extra = diff * 2 + (r - base) * 0.35 + (pillW && toRight !== (Math.cos(ang) >= 0) ? 6 : 0);
              const c = extra + cost(boxes, near, best ? best.c - extra : Infinity);
              if (!best || c < best.c) best = { c, x: bx, y: by, toRight, boxes };
            }
          }
        }
        best.boxes.forEach(b => placed.push([b[0] - 2, b[1] - 2, b[2] + 2, b[3] + 2]));
        return best;
      }
    };
  }

  // Marcador do jogador em foco: número grande + etiqueta com a ação.
  const VERB = { kill: 'Limpar', activate: 'Ativar', tp: 'Teleporte', boss: 'Matar', wait: 'Esperar', goto: 'Ir até' };
  const verbW = {};
  function verbWidth(action) {
    if (!verbW[action]) {
      const t = el('text', { class: 'callout-text', x: -999, y: -999 }, $('#layer-badges'));
      t.textContent = VERB[action];
      verbW[action] = t.getComputedTextLength() + 20;
      t.remove();
    }
    return verbW[action];
  }
  function drawCallout(g, b, bx, by, toRight, w) {
    const px = toRight ? bx + 6 : bx - 6 - w;
    el('rect', { x: px, y: by - 11, width: w, height: 22, rx: 11, class: 'callout-pill', stroke: b.pl.color }, g);
    el('text', { class: 'callout-text', x: toRight ? px + w / 2 + 5 : px + w / 2 - 5, y: by + 0.5 }, g).textContent = VERB[b.leg.st.action];
    el('circle', { cx: bx, cy: by, r: 14, fill: b.pl.color, class: 'callout-dot' }, g);
    el('text', { x: bx, y: by + 0.5, class: 'callout-num' }, g).textContent = b.leg.i + 1;
  }

  // Destaca no mapa os pontos que fazem parte da rota em foco e apaga o resto.
  function markRoutePois(badges) {
    const used = badges ? new Map(badges.map(b => [b.leg.poi.id, b.pl.color])) : null;
    document.querySelectorAll('#layer-pois [data-poi]').forEach(g => {
      const id = g.dataset.poi;
      g.classList.toggle('is-route', Boolean(used && used.has(id)));
      g.classList.toggle('is-off', Boolean(used && !used.has(id) && id !== 'start'));
      if (used && used.has(id)) g.style.setProperty('--pc', used.get(id));
      else g.style.removeProperty('--pc');
    });
  }

  function ringRadius(poi) {
    if (poi.type === 'pack') {
      const c = D.nodes[poi.node];
      // Ignora mobs soltos longe do grupo principal (ex.: os do corredor do Pack 5).
      return Math.max(...poi.mobs.map(m => dist(m, c)).filter(d => d < 75)) + 12;
    }
    return { kisk: 30, boss: 34, start: 22 }[poi.type] || 30;
  }

  // ---------------------------------------------------------------- painel
  function renderPlayers() {
    const ul = $('#players');
    ul.innerHTML = '';
    const active = activatedKisks();
    state.players.forEach(pl => {
      const legs = computeRoute(pl, active);
      const warns = legs.filter(l => l.warn).length;
      const li = document.createElement('li');
      li.className = `player${pl.visible ? '' : ' is-hidden'}`;
      li.style.setProperty('--pc', pl.color);
      li.setAttribute('aria-current', String(state.selected === pl.id));
      li.tabIndex = 0;
      li.innerHTML = `
        <div><div class="pname"></div>
        <div class="pmeta">${pl.steps.length ? `${pl.steps.length} passo${pl.steps.length > 1 ? 's' : ''}` : 'sem rota'}${warns ? ` <span class="pwarn">${warns} aviso${warns > 1 ? 's' : ''}</span>` : ''}</div></div>
        <span></span>
        <button type="button" class="eye" aria-pressed="${pl.visible}" aria-label="${pl.visible ? 'Esconder' : 'Mostrar'} rota de ${escapeHtml(pl.name)}">${pl.visible ? '◉' : '○'}</button>`;
      li.querySelector('.pname').textContent = pl.name;
      li.addEventListener('click', e => {
        if (e.target.closest('.eye')) { pl.visible = !pl.visible; commit(); return; }
        state.selected = state.selected === pl.id ? null : pl.id;
        commit();
      });
      li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); } });
      ul.appendChild(li);
    });
    $('#show-all').hidden = !state.selected;
  }

  function renderEditor() {
    const box = $('#editor');
    const pl = selectedPlayer();
    if (!pl) {
      box.innerHTML = `<p class="empty">Clique em um jogador para editar a rota dele. Sem ninguém selecionado, o mapa mostra <strong>as rotas de todos juntas</strong>.</p>
        <p class="empty">Com um jogador selecionado, clique num pack, kisk ou boss do mapa para adicionar o próximo passo.</p>`;
      return;
    }
    const active = activatedKisks();
    const legs = computeRoute(pl, active);
    box.style.setProperty('--pc', pl.color);
    box.innerHTML = `
      <div class="ed-head">
        <input type="text" id="ed-name" aria-label="Nome do jogador" maxlength="24">
        <input type="color" id="ed-color" aria-label="Cor da rota" value="${pl.color}">
      </div>
      <label class="copyfrom">Copiar rota de
        <select id="ed-copy"><option value="">escolha um jogador</option>
          ${state.players.filter(p => p.id !== pl.id && p.steps.length).map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </label>
      <div>
        <h2>Rota</h2>
      </div>
      ${pl.steps.length ? '<ol class="steps" id="ed-steps"></ol>' : '<p class="steps-empty">Nenhum passo ainda. Comece pelo primeiro objetivo dele a partir da entrada.</p>'}
      <div class="palette">
        <h3>Adicionar passo</h3>
        <p class="hint">Ou clique direto no mapa.</p>
        <div class="prow"><span>Limpar pack</span><div class="chips">${D.pois.filter(p => p.type === 'pack').map(p => `<button type="button" data-add="kill:${p.id}" title="${p.name} (${p.hint})"><i class="sw" style="background:var(--ember)"></i>${p.n}</button>`).join('')}</div></div>
        <div class="prow"><span>Ativar kisk</span><div class="chips">${kiskChips('activate')}</div></div>
        <div class="prow"><span>Teleportar para</span><div class="chips">${kiskChips('tp')}</div></div>
        <div class="prow"><span>Matar boss</span><div class="chips">${D.pois.filter(p => p.type === 'boss').map(p => `<button type="button" data-add="boss:${p.id}">${p.n}</button>`).join('')}</div></div>
        <div class="prow"><span>Esperar em</span><div class="chips">
          <select id="ed-wait">${D.pois.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select>
          <button type="button" id="ed-wait-add">Adicionar</button></div></div>
      </div>`;

    const name = box.querySelector('#ed-name');
    name.value = pl.name;
    name.addEventListener('input', () => { pl.name = name.value || 'Sem nome'; save(); renderPlayers(); drawRoutes(); });
    box.querySelector('#ed-color').addEventListener('input', e => { pl.color = e.target.value; save(); renderPlayers(); drawRoutes(); box.style.setProperty('--pc', pl.color); });
    box.querySelector('#ed-copy').addEventListener('change', e => {
      const src = state.players.find(p => p.id === e.target.value);
      if (!src) return;
      pl.steps = src.steps.map(s => step(s.action, s.target));
      toast(`Rota de ${src.name} copiada para ${pl.name}`);
      commit();
    });
    box.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
      const [action, target] = b.dataset.add.split(':');
      addStep(pl, action, target);
    }));
    box.querySelector('#ed-wait-add').addEventListener('click', () => addStep(pl, 'wait', box.querySelector('#ed-wait').value));

    const ol = box.querySelector('#ed-steps');
    if (!ol) return;
    legs.forEach((leg, i) => {
      const li = document.createElement('li');
      li.className = 'step';
      li.dataset.step = leg.st.id;
      const ico = leg.poi && leg.poi.type === 'kisk' ? '<img src="assets/kisk.webp" alt="">' : stepGlyph(leg.st.action);
      li.innerHTML = `
        <span class="num">${i + 1}</span>
        <span class="ico">${ico}</span>
        <span class="txt">${leg.poi ? ACTIONS[leg.st.action].label(leg.poi) : leg.st.target}${leg.warn ? `<small>${leg.warn}</small>` : ''}</span>
        <span class="tools">
          <button type="button" data-mv="-1" aria-label="Subir passo ${i + 1}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" data-mv="1" aria-label="Descer passo ${i + 1}" ${i === pl.steps.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" data-del aria-label="Remover passo ${i + 1}">✕</button>
        </span>`;
      li.addEventListener('mouseenter', () => setHot(leg.st.id));
      li.addEventListener('mouseleave', () => setHot(null));
      li.querySelectorAll('[data-mv]').forEach(b => b.addEventListener('click', () => {
        const j = i + Number(b.dataset.mv);
        [pl.steps[i], pl.steps[j]] = [pl.steps[j], pl.steps[i]];
        commit();
      }));
      li.querySelector('[data-del]').addEventListener('click', () => { pl.steps.splice(i, 1); commit(); });
      ol.appendChild(li);
    });
  }

  function kiskChips(action) {
    return D.pois.filter(p => p.type === 'kisk').map(p => `<button type="button" data-add="${action}:${p.id}">${p.n}</button>`).join('');
  }
  function stepGlyph(action) {
    const g = {
      kill: '<svg width="18" height="18" viewBox="-9 -9 18 18"><path d="M0,-7L6,0L0,7L-6,0Z" fill="#e5533d" stroke="#2a0d08"/></svg>',
      boss: '<svg width="20" height="20" viewBox="-11 -11 22 22"><path d="M0,-10L8,-4L6,6L0,10L-6,6L-8,-4Z" fill="#3a1420" stroke="#e0be6a" stroke-width="1.6"/></svg>',
      wait: '<svg width="16" height="16" viewBox="0 0 16 16"><rect x="3" y="2" width="3.5" height="12" fill="#8fa6ae"/><rect x="9.5" y="2" width="3.5" height="12" fill="#8fa6ae"/></svg>',
      goto: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M2,8H12M8,4L12,8L8,12" stroke="#8fa6ae" stroke-width="2" fill="none"/></svg>'
    };
    return g[action] || '';
  }

  function addStep(pl, action, target) {
    pl.steps.push(step(action, target));
    commit();
  }

  function setHot(id) {
    hotStep = id;
    document.querySelectorAll('.badge').forEach(b => b.classList.toggle('is-hot', b.dataset.step === id));
    document.querySelectorAll('.step').forEach(s => s.classList.toggle('is-hot', s.dataset.step === id));
  }

  function render() {
    drawStreams();
    drawRoutes();
    renderPlayers();
    renderEditor();
  }

  // ---------------------------------------------------------------- popover do mapa
  const pop = $('#popover');
  function openPopover(poi, clientX, clientY) {
    const pl = selectedPlayer();
    const wrap = $('#mapwrap').getBoundingClientRect();
    let html = `<h4>${poi.name}${poi.hint ? ` <span style="color:var(--muted);font:14px var(--font-ui)">${poi.hint}</span>` : ''}</h4>`;
    if (!pl) {
      html += '<p>Selecione um jogador no painel para adicionar este ponto à rota dele.</p>';
    } else {
      html += `<p>Próximo passo de ${escapeHtml(pl.name)}</p>`;
      Object.entries(ACTIONS).forEach(([key, a]) => {
        if (a.types.includes(poi.type)) html += `<button type="button" data-pop="${key}">${a.label(poi)}</button>`;
      });
    }
    pop.innerHTML = html;
    pop.hidden = false;
    const x = Math.min(clientX - wrap.left + 12, wrap.width - pop.offsetWidth - 8);
    const y = Math.min(clientY - wrap.top + 12, wrap.height - pop.offsetHeight - 8);
    pop.style.left = `${Math.max(8, x)}px`;
    pop.style.top = `${Math.max(8, y)}px`;
    pop.querySelectorAll('[data-pop]').forEach(b => b.addEventListener('click', () => {
      closePopover();
      addStep(pl, b.dataset.pop, poi.id);
    }));
    const first = pop.querySelector('button');
    if (first) first.focus();
  }
  function closePopover() { pop.hidden = true; }

  $('#layer-pois').addEventListener('click', e => {
    const g = e.target.closest('[data-poi]');
    if (!g || panMoved || document.body.classList.contains('mode-sim')) return;
    e.stopPropagation();
    openPopover(poiById[g.dataset.poi], e.clientX, e.clientY);
  });
  $('#layer-pois').addEventListener('keydown', e => {
    const g = e.target.closest('[data-poi]');
    if (!g || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    const r = g.getBoundingClientRect();
    openPopover(poiById[g.dataset.poi], r.right, r.top);
  });
  document.addEventListener('click', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-poi]')) closePopover(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePopover(); });

  // ---------------------------------------------------------------- zoom e arraste
  const svg = $('#map');
  const full = { x: 0, y: 0, w: D.width, h: D.height };
  let vb = { ...full };
  let panStart = null, panMoved = false;
  const applyVb = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  function svgPoint(cx, cy) {
    const pt = svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function zoomAt(factor, cx, cy) {
    const p = cx === undefined ? { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 } : svgPoint(cx, cy);
    const w = Math.min(full.w * 1.2, Math.max(260, vb.w * factor));
    const k = w / vb.w;
    vb = { x: p.x - (p.x - vb.x) * k, y: p.y - (p.y - vb.y) * k, w, h: vb.h * k };
    applyVb();
  }
  svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    panStart = { x: e.clientX, y: e.clientY, vb: { ...vb }, ctm: svg.getScreenCTM() };
    panMoved = false;
  });
  window.addEventListener('pointermove', e => {
    if (!panStart) return;
    const dx = e.clientX - panStart.x, dy = e.clientY - panStart.y;
    if (!panMoved && Math.hypot(dx, dy) < 4) return;
    if (!panMoved) { panMoved = true; svg.classList.add('is-panning'); closePopover(); }
    vb.x = panStart.vb.x - dx / panStart.ctm.a;
    vb.y = panStart.vb.y - dy / panStart.ctm.d;
    applyVb();
  });
  window.addEventListener('pointerup', () => {
    panStart = null;
    svg.classList.remove('is-panning');
    setTimeout(() => { panMoved = false; }, 0);
  });
  svg.addEventListener('dblclick', e => { if (!e.target.closest('[data-poi]')) { vb = { ...full }; applyVb(); } });
  document.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.zoom === 'in') zoomAt(1 / 1.3);
    else if (b.dataset.zoom === 'out') zoomAt(1.3);
    else { vb = { ...full }; applyVb(); }
  }));

  // ---------------------------------------------------------------- barra de ações
  $('#show-all').addEventListener('click', () => { state.selected = null; commit(); });
  $('#toggle-streams').checked = state.showStreams;
  $('#toggle-streams').addEventListener('change', e => { state.showStreams = e.target.checked; commit(); });

  document.querySelector('[data-act="example"]').addEventListener('click', () => {
    if (hasRoutes() && !confirm('Substituir o plano atual pela rota padrão?')) return;
    state.players = examplePlayers();
    state.selected = null;
    commit();
    toast('Rota padrão carregada');
  });
  document.querySelector('[data-act="clear"]').addEventListener('click', () => {
    if (!confirm('Apagar os passos de todos os jogadores? Os nomes e cores ficam.')) return;
    state.players.forEach(p => { p.steps = []; });
    commit();
    toast('Rotas apagadas');
  });
  document.querySelector('[data-act="copy"]').addEventListener('click', async () => {
    const text = planText();
    try { await navigator.clipboard.writeText(text); toast('Plano copiado'); }
    catch (_) { prompt('Copie o plano:', text); }
  });
  document.querySelector('[data-act="export"]').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ version: 1, dungeon: 'arkanis', players: state.players }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'arkanis-rotas.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  document.querySelector('[data-act="import"]').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.players)) throw new Error();
      state.players = data.players.map((p, i) => ({
        id: p.id || uid(), name: String(p.name || `Jogador ${i + 1}`), color: p.color || PALETTE[i % PALETTE.length],
        visible: p.visible !== false,
        steps: (p.steps || []).filter(s => ACTIONS[s.action] && poiById[s.target]).map(s => ({ id: s.id || uid(), action: s.action, target: s.target, estSec: s.estSec ?? null }))
      }));
      state.selected = null;
      commit();
      toast('Plano importado');
    } catch (_) {
      toast('Esse arquivo não é um plano do Arkanis. Use um JSON gerado pelo botão Exportar.');
    }
  });

  const hasRoutes = () => state.players.some(p => p.steps.length);
  function planText() {
    return state.players.map(p => {
      const steps = p.steps.map(s => poiById[s.target] ? ACTIONS[s.action].short(poiById[s.target]) : s.target);
      return `(${p.name}) > ${steps.length ? steps.join(' > ') : 'sem rota'}`;
    }).join('\n');
  }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Peças usadas pela simulação (sim.js).
  window.ArkanisCore = {
    LANE, ACTIONS, poiById, el, dist,
    computeRoute, offsetPolyline, activatedKisks, ringRadius,
    getState: () => state,
    select(id) { state.selected = id; commit(); }
  };

  drawPois();
  render();
})();
