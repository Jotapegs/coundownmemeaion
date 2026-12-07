// Simulação da run: calcula, segundo a segundo, o que cada jogador faz e anima no mapa.
//
// Regras:
// - A pé, velocidade fixa; cada windstream tem a sua duração. Teleporte tem tempo de conjuração
//   e só acontece depois que alguém ativou o kisk.
// - Pack é trabalho em "segundos de 1 jogador": com 3 jogadores, vai 3x mais rápido.
// - Boss tem duração fixa de luta, contada a partir do momento em que o grupo dele está todo lá.
// - Passo que mais de um jogador tem (mesmo pack ou boss) vira ponto de encontro:
//   pack: quem chega já começa a limpar, mas ele só termina com o grupo todo lá.
//   boss: só começa quando o grupo todo chegou.
(() => {
  'use strict';

  const C = window.ArkanisCore;
  const D = window.ARKANIS;
  const $ = s => document.querySelector(s);
  const DT = 0.1;
  const MAX_T = 3600;
  const TKEY = 'arkanis-tempos-v2';

  // Calibrado com a run real: Saint ativa o Kisk 4 em 2:10, Boss 2 cai em 2:13,
  // teleporte de 5s, 3s a pé até o Boss 3 e 11s de luta.
  const DEFAULT_T = { walkCross: 11, ws1: 58, ws2: 15, ws3: 36, kisk: 3, tp: 5, pack: 30, b1: 45, b2: 41.5, b3: 11 };
  const T_FIELDS = [
    ['walkCross', 'Cruzar o mapa a pé'],
    ['ws1', 'Windstream 1'],
    ['ws2', 'Windstream 2'],
    ['ws3', 'Windstream 3'],
    ['kisk', 'Ativar kisk'],
    ['tp', 'Teleporte'],
    ['pack', 'Pack (1 jogador sozinho)'],
    ['b1', 'Luta do Boss 1'],
    ['b2', 'Luta do Boss 2'],
    ['b3', 'Luta do Boss 3']
  ];
  let T = loadTimings();

  function loadTimings() {
    try { return { ...DEFAULT_T, ...JSON.parse(localStorage.getItem(TKEY) || '{}') }; }
    catch (_) { return { ...DEFAULT_T }; }
  }

  const fmt = s => {
    const v = Math.max(0, Math.floor(s + 1e-6)); // como cronômetro: não arredonda para cima
    return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
  };
  const workFor = poi => (poi.type === 'pack' ? T.pack : (T[poi.id] ?? 120));

  // ================================================================ motor
  function simulate() {
    const players = C.getState().players;
    const n = players.length;
    const active = C.activatedKisks();
    const walk = D.width / Math.max(1, T.walkCross);
    const streamSpeed = {};
    D.streams.forEach(st => {
      const pts = [D.nodes[st.from], ...st.points, D.nodes[st.to]];
      const len = pts.reduce((acc, p, i) => (i ? acc + C.dist(pts[i - 1], p) : 0), 0);
      streamSpeed[st.id] = len / Math.max(1, T[st.id] ?? 30);
    });

    const ringPos = (node, idx) => {
      const [x, y] = D.nodes[node];
      const a = -Math.PI / 2 + (idx / n) * Math.PI * 2;
      return [x + Math.cos(a) * 22, y + Math.sin(a) * 22];
    };

    // Quem participa de cada pack/boss.
    const tasks = {};
    players.forEach((pl, idx) => pl.steps.forEach(s => {
      if (s.action !== 'kill' && s.action !== 'boss') return;
      const key = `${s.action}:${s.target}`;
      const poi = C.poiById[s.target];
      if (!poi) return;
      if (!tasks[key]) tasks[key] = { key, poi, kind: s.action, who: new Set(), work: workFor(poi), rem: workFor(poi), present: new Set(), startAt: null, doneAt: null, rems: [], pres: [] };
      tasks[key].who.add(idx);
    }));

    const kisk = {};
    const events = [];
    const ev = (t, text, color, poi) => events.push({ t, text, color, poi });

    const agents = players.map((pl, idx) => ({
      pl, idx,
      lane: (idx - (n - 1) / 2) * C.LANE,
      legs: C.computeRoute(pl, active),
      li: 0, phase: 'next', pos: ringPos('start', idx),
      statuses: [], xs: [], ys: [], breaks: [], doneAt: null
    }));

    function status(a, t, text, kind, extra = {}) {
      const last = a.statuses[a.statuses.length - 1];
      if (last && last.text === text) return;
      a.statuses.push({ t, text, kind, ...extra });
    }

    function buildPath(a, leg) {
      const pts = [{ p: a.pos, kind: 'walk' }];
      leg.parts.forEach(part => C.offsetPolyline(part.pts, a.lane).forEach(p => pts.push({ p, kind: part.kind, sid: part.sid })));
      pts.push({ p: ringPos(leg.poi.node, a.idx), kind: 'walk' });
      const segs = [];
      let time = 0;
      for (let i = 1; i < pts.length; i++) {
        const len = C.dist(pts[i - 1].p, pts[i].p);
        if (len < 0.01) continue;
        const kind = pts[i].kind;
        const dur = len / (kind === 'stream' ? streamSpeed[pts[i].sid] : walk);
        segs.push({ a: pts[i - 1].p, b: pts[i].p, t0: time, dur, kind });
        time += dur;
      }
      return { segs, time, elapsed: 0, si: 0 };
    }

    const goText = leg => ({
      kill: `Indo para o ${leg.poi.name}`, boss: `Indo para o ${leg.poi.name}`,
      activate: `Indo ativar o ${leg.poi.name}`, wait: `Indo para o ${leg.poi.name}`, goto: `Indo para o ${leg.poi.name}`
    })[leg.st.action];

    function next(a) { a.li++; a.phase = 'next'; }

    function arrive(a, t) {
      const leg = a.legs[a.li], poi = leg.poi;
      a.pos = ringPos(poi.node, a.idx);
      switch (leg.st.action) {
        case 'wait':
          a.phase = 'idle';
          a.doneAt = t;
          status(a, t, `Aguardando no ${poi.name}`, 'idle');
          ev(t, `${a.pl.name} chegou e aguarda no ${poi.name}`, a.pl.color, poi.id);
          break;
        case 'activate':
          if (kisk[poi.id]) { next(a); break; }
          a.phase = 'timer';
          a.timer = T.kisk;
          status(a, t, `Ativando o ${poi.name}`, 'act', { dur: T.kisk });
          break;
        case 'kill':
        case 'boss': {
          const k = tasks[`${leg.st.action}:${poi.id}`];
          if (k.doneAt !== null) { next(a); break; }
          k.present.add(a.idx);
          a.phase = 'task';
          a.task = k;
          if (k.who.size > 1) ev(t, `${a.pl.name} chegou no ${poi.name} (${k.present.size}/${k.who.size})`, a.pl.color, poi.id);
          break;
        }
        default:
          next(a);
      }
    }

    // Avança um jogador por um tique. Retorna true se algo andou.
    function step(a, t) {
      if (a.phase === 'idle' || a.phase === 'done') return false;
      if (a.phase === 'next') {
        if (a.li >= a.legs.length) {
          a.phase = 'done';
          a.doneAt = t;
          status(a, t, 'Rota concluída', 'done');
          return true;
        }
        const leg = a.legs[a.li];
        if (leg.kind === 'blocked' || leg.kind === 'invalid') {
          ev(t, `${a.pl.name} pulou o passo ${leg.i + 1}: ${leg.warn}`, a.pl.color);
          next(a);
          return true;
        }
        if (leg.kind === 'tp') {
          a.phase = 'tpwait';
        } else {
          a.path = buildPath(a, leg);
          a.phase = 'travel';
          a.travelStart = t;
          status(a, t, goText(leg), 'travel', { dur: a.path.time, t0: t });
        }
      }

      const leg = a.legs[a.li], poi = leg.poi;
      switch (a.phase) {
        case 'travel': {
          const P = a.path;
          P.elapsed += DT;
          if (P.elapsed >= P.time) { arrive(a, t + DT); return true; }
          while (P.si < P.segs.length - 1 && P.elapsed > P.segs[P.si].t0 + P.segs[P.si].dur) P.si++;
          const s = P.segs[P.si];
          const f = Math.min(1, (P.elapsed - s.t0) / s.dur);
          a.pos = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f];
          const extra = { dur: P.time, t0: a.travelStart };
          if (s.kind === 'stream') status(a, t, `No windstream, rumo ao ${poi.name}`, 'travel', extra);
          else status(a, t, goText(leg), 'travel', extra);
          return true;
        }
        case 'tpwait':
          if (kisk[poi.id]) {
            a.phase = 'cast';
            a.timer = T.tp;
            status(a, t, `Teleportando para o ${poi.name}`, 'act', { dur: T.tp });
            return true;
          }
          status(a, t, `Esperando o ${poi.name} ser ativado`, 'wait');
          return false;
        case 'cast':
          a.timer -= DT;
          if (a.timer <= 0) {
            a.pos = ringPos(poi.node, a.idx);
            a.breaks.push(a.xs.length);
            ev(t, `${a.pl.name} teleportou para o ${poi.name}`, a.pl.color, poi.id);
            next(a);
          }
          return true;
        case 'timer':
          a.timer -= DT;
          if (a.timer <= 0) {
            if (!kisk[poi.id]) {
              kisk[poi.id] = { t, by: a.pl.name };
              ev(t, `${a.pl.name} ativou o ${poi.name}`, a.pl.color, poi.id);
            }
            next(a);
          }
          return true;
        case 'task': {
          const k = a.task;
          if (k.doneAt !== null) { next(a); return true; }
          const all = k.present.size === k.who.size;
          const verb = k.kind === 'boss' ? 'Matando o' : 'Limpando o';
          if (k.kind === 'boss' && k.startAt === null) status(a, t, `Esperando o grupo no ${poi.name} (${k.present.size}/${k.who.size})`, 'wait');
          else if (k.rem <= 0 && !all) status(a, t, `Segurando o ${poi.name}, esperando o grupo (${k.present.size}/${k.who.size})`, 'wait');
          else status(a, t, `${verb} ${poi.name}`, 'task', { task: k });
          return false;
        }
      }
      return false;
    }

    let t = 0, idle = 0, stuck = false;
    while (t < MAX_T) {
      let moved = false;
      agents.forEach(a => { if (step(a, t)) moved = true; });

      Object.values(tasks).forEach(k => {
        if (k.doneAt === null) {
          const all = k.present.size === k.who.size;
          if (k.kind === 'boss' && k.startAt === null && all) {
            k.startAt = t + DT;
            ev(t + DT, `${k.poi.name} começou com ${k.present.size} jogador${k.present.size > 1 ? 'es' : ''}`, null, k.poi.id);
          }
          if (k.kind === 'kill' && k.startAt === null && k.present.size) k.startAt = t;
          const working = k.kind === 'boss' ? k.startAt !== null : k.present.size > 0;
          // Pack divide entre quem está lá; boss tem duração fixa.
          if (working && k.rem > 0) { k.rem = Math.max(0, k.rem - DT * (k.kind === 'boss' ? 1 : k.present.size)); moved = true; }
          if (k.rem <= 0 && all) {
            k.doneAt = t + DT;
            ev(t + DT, k.kind === 'boss' ? `${k.poi.name} derrotado` : `${k.poi.name} limpo`, null, k.poi.id);
            moved = true;
          }
        }
        k.rems.push(k.rem);
        k.pres.push(k.doneAt === null ? k.present.size : 0);
      });

      agents.forEach(a => { a.xs.push(a.pos[0]); a.ys.push(a.pos[1]); });
      t += DT;

      if (agents.every(a => a.phase === 'idle' || a.phase === 'done')) break;
      idle = moved ? 0 : idle + DT;
      if (idle > 30) { stuck = true; break; }
    }

    const end = t;
    if (stuck) {
      const waiting = agents.filter(a => a.phase !== 'idle' && a.phase !== 'done')
        .map(a => `${a.pl.name}: ${a.statuses[a.statuses.length - 1]?.text ?? 'parado'}`);
      ev(end, `A run travou. ${waiting.join('; ')}`, '#ffb35c');
    } else {
      ev(end, `Run concluída em ${fmt(end)}`, '#e0be6a');
    }
    events.sort((x, y) => x.t - y.t);
    return { agents, tasks: Object.values(tasks), kisk, events, end, ticks: agents[0] ? agents[0].xs.length : 0, stuck };
  }

  // ================================================================ reprodução
  let sim = null;
  let now = 0;
  let playing = false;
  let speed = 10;
  let lastTs = null;

  const svgLayer = $('#layer-sim');
  const el = C.el;

  function enter() {
    document.body.classList.add('mode-sim');
    if (C.getState().selected) C.select(null);
    $('#mode-plan').setAttribute('aria-pressed', 'false');
    $('#mode-sim').setAttribute('aria-pressed', 'true');
    rebuild(true);
    play();
  }
  function leave() {
    pause();
    document.body.classList.remove('mode-sim');
    $('#mode-plan').setAttribute('aria-pressed', 'true');
    $('#mode-sim').setAttribute('aria-pressed', 'false');
    svgLayer.innerHTML = '';
    document.querySelectorAll('#layer-pois [data-poi]').forEach(g => g.classList.remove('sim-cleared', 'sim-on', 'sim-dead'));
  }

  function rebuild(reset) {
    sim = simulate();
    if (reset) now = 0;
    now = Math.min(now, sim.end);
    const range = $('#sim-range');
    range.max = sim.end.toFixed(1);
    buildPanel();
    buildLayer();
    draw();
  }

  function play() {
    if (!sim) return;
    if (now >= sim.end) now = 0;
    playing = true;
    lastTs = null;
    $('#sim-play').textContent = 'Pausar';
    requestAnimationFrame(loop);
  }
  function pause() {
    playing = false;
    $('#sim-play').textContent = 'Reproduzir';
  }
  function loop(ts) {
    if (!playing) return;
    if (lastTs !== null) now += ((ts - lastTs) / 1000) * speed;
    lastTs = ts;
    if (now >= sim.end) { now = sim.end; draw(); pause(); return; }
    draw();
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- mapa
  let nodes = null;
  function buildLayer() {
    svgLayer.innerHTML = '';
    const gTasks = el('g', {}, svgLayer);
    const gTrails = el('g', {}, svgLayer);
    const gTokens = el('g', {}, svgLayer);
    nodes = { tasks: [], trails: [], tokens: [] };

    sim.tasks.forEach(k => {
      const [x, y] = D.nodes[k.poi.node];
      const r = C.ringRadius(k.poi) + 4;
      const g = el('g', { class: `sim-task sim-task-${k.kind}`, transform: `translate(${x},${y})` }, gTasks);
      el('circle', { r, class: 'sim-task-bg' }, g);
      const arc = el('circle', { r, class: 'sim-task-arc', transform: 'rotate(-90)', 'stroke-dasharray': `0 ${2 * Math.PI * r}` }, g);
      nodes.tasks.push({ k, g, arc, c: 2 * Math.PI * r });
    });

    sim.agents.forEach(a => {
      nodes.trails.push(el('path', { class: 'sim-trail', stroke: a.pl.color }, gTrails));
      const g = el('g', { class: 'sim-token' }, gTokens);
      el('circle', { r: 16, fill: a.pl.color }, g);
      el('text', {}, g).textContent = a.pl.name.slice(0, 2);
      el('title', {}, g).textContent = a.pl.name;
      nodes.tokens.push(g);
    });
  }

  function posAt(a, i, f) {
    const j = Math.min(a.xs.length - 1, i + 1);
    if (a.breaks.includes(j)) return [a.xs[i], a.ys[i]];
    return [a.xs[i] + (a.xs[j] - a.xs[i]) * f, a.ys[i] + (a.ys[j] - a.ys[i]) * f];
  }

  function draw() {
    if (!sim || !nodes) return;
    const fi = now / DT;
    const i = Math.max(0, Math.min(sim.ticks - 1, Math.floor(fi)));
    const f = Math.min(1, fi - i);

    sim.agents.forEach((a, ai) => {
      const [x, y] = posAt(a, i, f);
      nodes.tokens[ai].setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})`);
      // Rastro: caminho já percorrido, quebrado nos teleportes.
      let d = '';
      let pen = false;
      for (let k = 0; k <= i; k += 3) {
        const brk = a.breaks.some(b => b > k - 3 && b <= k);
        d += `${!pen || brk ? 'M' : 'L'}${a.xs[k].toFixed(1)},${a.ys[k].toFixed(1)}`;
        pen = true;
      }
      if (i > 0 && !a.breaks.some(b => b > i - (i % 3) && b <= i + 1)) d += `L${x.toFixed(1)},${y.toFixed(1)}`;
      nodes.trails[ai].setAttribute('d', d);
    });

    nodes.tasks.forEach(({ k, g, arc, c }) => {
      const rem = k.rems[i] ?? k.rem;
      const p = 1 - rem / k.work;
      const working = (k.pres[i] ?? 0) > 0;
      g.classList.toggle('is-on', working);
      arc.setAttribute('stroke-dasharray', `${(c * p).toFixed(1)} ${c.toFixed(1)}`);
    });

    const t = now;
    document.querySelectorAll('#layer-pois [data-poi]').forEach(g => {
      const id = g.dataset.poi;
      const kill = sim.tasks.find(k => k.poi.id === id);
      const done = kill && kill.doneAt !== null && kill.doneAt <= t;
      g.classList.toggle('sim-cleared', Boolean(done && kill.kind === 'kill'));
      g.classList.toggle('sim-dead', Boolean(done && kill.kind === 'boss'));
      g.classList.toggle('sim-on', Boolean(sim.kisk[id] && sim.kisk[id].t <= t));
    });

    drawPanel(t, i);
  }

  // ---------------------------------------------------------------- painel
  function buildPanel() {
    const box = $('#sim-players');
    box.innerHTML = '';
    sim.agents.forEach(a => {
      const li = document.createElement('li');
      li.className = 'sim-row';
      li.style.setProperty('--pc', a.pl.color);
      li.innerHTML = '<div class="sim-name"></div><div class="sim-status"></div><div class="sim-bar"><i></i></div>';
      li.querySelector('.sim-name').textContent = a.pl.name;
      box.appendChild(li);
    });
    $('#sim-total').textContent = fmt(sim.end);
    $('#sim-result').textContent = sim.stuck ? 'A run trava: veja o último evento.' : `Tempo estimado da run: ${fmt(sim.end)}`;
    $('#sim-result').classList.toggle('is-warn', sim.stuck);
    lastEventCount = -1;
  }

  let lastEventCount = -1;
  function drawPanel(t, i) {
    $('#sim-time').textContent = fmt(t);
    const range = $('#sim-range');
    if (document.activeElement !== range) range.value = t.toFixed(1);

    const rows = $('#sim-players').children;
    sim.agents.forEach((a, ai) => {
      let s = null;
      for (const x of a.statuses) { if (x.t <= t) s = x; else break; }
      const row = rows[ai];
      row.querySelector('.sim-status').textContent = s ? s.text : 'Na entrada';
      row.dataset.kind = s ? s.kind : 'idle';
      let p = null;
      if (s && s.kind === 'task' && s.task) p = 1 - (s.task.rems[i] ?? 0) / s.task.work;
      else if (s && s.dur) p = (t - (s.t0 ?? s.t)) / s.dur;
      const bar = row.querySelector('.sim-bar');
      bar.hidden = p === null;
      if (p !== null) bar.firstChild.style.width = `${Math.max(0, Math.min(1, p)) * 100}%`;
    });

    const shown = sim.events.filter(e => e.t <= t + 1e-6);
    if (shown.length !== lastEventCount) {
      lastEventCount = shown.length;
      const ol = $('#sim-events');
      ol.innerHTML = '';
      shown.slice().reverse().forEach((e, k) => {
        const li = document.createElement('li');
        if (k === 0) li.className = 'is-new';
        li.innerHTML = '<time></time><span></span>';
        li.querySelector('time').textContent = fmt(e.t);
        const sp = li.querySelector('span');
        sp.textContent = e.text;
        if (e.color) sp.style.setProperty('--pc', e.color);
        ol.appendChild(li);
      });
      if (!shown.length) ol.innerHTML = '<li class="empty">Os eventos aparecem aqui conforme a run avança.</li>';
    }
  }

  function buildTimingsForm() {
    const box = $('#sim-timings');
    box.innerHTML = T_FIELDS.map(([k, label]) => `
      <label><span>${label}</span>
        <input type="number" min="0" step="0.5" data-t="${k}" value="${T[k]}">
        <em>s</em></label>`).join('') +
      '<button type="button" id="sim-reset-t" class="ghost">Voltar aos tempos padrão</button>';
    box.querySelectorAll('[data-t]').forEach(inp => inp.addEventListener('change', () => {
      const v = Number(inp.value);
      if (!Number.isFinite(v) || v < Number(inp.min)) { inp.value = T[inp.dataset.t]; return; }
      T[inp.dataset.t] = v;
      localStorage.setItem(TKEY, JSON.stringify(T));
      rebuild(false);
    }));
    $('#sim-reset-t').addEventListener('click', () => {
      T = { ...DEFAULT_T };
      localStorage.removeItem(TKEY);
      buildTimingsForm();
      rebuild(false);
    });
  }

  // ---------------------------------------------------------------- controles
  $('#mode-plan').addEventListener('click', () => { if (document.body.classList.contains('mode-sim')) leave(); });
  $('#mode-sim').addEventListener('click', () => { if (!document.body.classList.contains('mode-sim')) enter(); });
  $('#sim-play').addEventListener('click', () => (playing ? pause() : play()));
  $('#sim-restart').addEventListener('click', () => { now = 0; draw(); play(); });
  $('#sim-speed').addEventListener('change', e => { speed = Number(e.target.value); });
  $('#sim-range').addEventListener('input', e => { now = Number(e.target.value); draw(); });
  window.addEventListener('arkanis:change', () => { if (document.body.classList.contains('mode-sim')) rebuild(false); });
  document.addEventListener('keydown', e => {
    if (!document.body.classList.contains('mode-sim') || e.target.matches('input, select, textarea')) return;
    if (e.key === ' ') { e.preventDefault(); playing ? pause() : play(); }
  });

  buildTimingsForm();
  window.ArkanisSim = { simulate, timings: () => T };
})();
