'use strict';
const $ = (id) => document.getElementById(id);
const fmt = (n) => (n < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let current = null;
let briefing = '';

async function api(path, opts) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}
function busy(btn, on) { if (btn) btn.disabled = !!on; }
let toastTimer = null;
function toast(msg) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show');
    setTimeout(() => { t.hidden = true; }, 380); }, 3200);
}
let demoInFlight = false;
async function loadDemo(btn) {
  if (demoInFlight) return; // click-spam guard: one demo load at a time
  demoInFlight = true;
  busy(btn, true);
  if (!current || !current.transactionCount) {
    $('leaks').innerHTML = '<div class="skeleton" aria-hidden="true"></div><div class="skeleton" aria-hidden="true"></div>';
  }
  try {
    render(await api('/api/demo/load', { method: 'POST', body: '{}' }));
    await runPatrol(false);
    toast('Demo month loaded — leaks found, briefing ready.');
    document.getElementById('leaks-section').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  } catch (e) { toast(e.message); }
  finally { busy(btn, false); demoInFlight = false; }
}
function bindDemoButtons(root) {
  (root || document).querySelectorAll('[data-demo]').forEach((b) =>
    b.addEventListener('click', () => loadDemo(b)));
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const shownNums = {};
function countUp(id, value) {
  const el = $(id); if (!el) return;
  const from = shownNums[id] || 0, to = Number(value || 0);
  shownNums[id] = to;
  if (reducedMotion || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 850;
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1 && shownNums[id] === to) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
const KIND_STYLE = {
  'forgotten':        { c: '#a6ff3e', tint: 'rgba(166,255,62,.12)',  icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>' },
  'duplicate':        { c: '#ffb02e', tint: 'rgba(255,176,46,.12)',  icon: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>' },
  'price-increase':   { c: '#ffc93d', tint: 'rgba(255,201,61,.14)', icon: '<path d="m4 16 5-6 4 3 7-8"/><path d="M15 5h5v5"/>' },
  'bill-spike':       { c: '#a6ff3e', tint: 'rgba(166,255,62,.12)',  icon: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>' },
  'small-recurring':  { c: '#8fe388', tint: 'rgba(143,227,136,.14)',  icon: '<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6"/>' },
  'interest':         { c: '#a6ff3e', tint: 'rgba(166,255,62,.12)',   icon: '<path d="M19 5 5 19"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>' },
  'trial':            { c: '#ffb02e', tint: 'rgba(255,176,46,.12)', icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' },
};
const kindStyle = (k) => KIND_STYLE[k] || { c: '#505a63', tint: 'rgba(80,90,99,.1)',
  icon: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>' };
const CAT_COLORS = ['#a6ff3e', '#ffb02e', '#8fe388', '#ffc93d', '#f3ecd9', '#2e6b4a'];
function sparkline(leak) {
  const nums = (String(leak.evidence).match(/\$([\d,]+\.\d{2})/g) || [])
    .map((m) => Number(m.slice(1).replace(/,/g, ''))).filter((n) => n > 0);
  const pts = nums.length >= 2 ? nums.slice(-8) : [leak.monthly * 0.72, leak.monthly * 0.85, leak.monthly];
  const max = Math.max(...pts), min = Math.min(...pts), span = (max - min) || 1;
  const W = 260, H = 38, P = 4;
  const xy = pts.map((v, i) => [P + (W - P * 2) * (i / Math.max(1, pts.length - 1)),
    H - P - (H - P * 2) * ((v - min) / span)]);
  const line = xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
  const st = kindStyle(leak.kind);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="${P},${H} ${line} ${W - P},${H}" fill="${st.c}" opacity="0.12"/>
    <polyline points="${line}" fill="none" stroke="${st.c}" stroke-width="2.2"
      stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${xy[xy.length - 1][0]}" cy="${xy[xy.length - 1][1]}" r="3.2" fill="${st.c}"/></svg>`;
}
function renderDashboard(a) {
  const leaking = a.transactionCount ? a.totalLeakingMonthly : 0;
  const plugged = a.savedMonthly || 0;
  const total = leaking + plugged;
  const pct = total > 0 ? Math.round((plugged / total) * 100) : 0;
  const arc = $('gaugeArc');
  if (arc) arc.style.strokeDashoffset = String(414.7 * (1 - (total > 0 ? plugged / total : 0)));
  const gaugeSvg = document.querySelector('.gauge');
  if (gaugeSvg) gaugeSvg.setAttribute('aria-label',
    `Leaking ${fmt(leaking)} per month, ${pct}% of leaks plugged`);
  $('progressFill').style.width = pct + '%';
  $('progressPct').textContent = pct + '% plugged';
  $('progressBar').setAttribute('aria-valuenow', String(pct));
  const chip = $('dashChip');
  if (!a.transactionCount) { chip.textContent = 'Awaiting data'; chip.className = 'dash-chip'; }
  else if (leaking > 0) { chip.textContent = a.leaks.filter((l) => !l.decision).length + ' open leaks'; chip.className = 'dash-chip'; }
  else { chip.textContent = 'All plugged'; chip.className = 'dash-chip ok'; }
  const cats = Object.entries(a.byCategory || {})
    .filter(([k]) => k !== 'income').sort((x, y) => y[1] - x[1]).slice(0, 5);
  const wrap = $('catBars');
  if (!cats.length) { wrap.innerHTML = '<p class="cat-empty">Load the demo month to see your spending shape.</p>'; return; }
  const max = cats[0][1] || 1;
  wrap.innerHTML = cats.map(([name, amt], i) => `
    <div class="cat-row"><span class="cat-name">${esc(name)}</span>
      <span class="cat-track"><span class="cat-fill" data-w="${Math.max(4, Math.round(amt / max * 100))}"
        style="background:${CAT_COLORS[i % CAT_COLORS.length]};display:block"></span></span>
      <span class="cat-amt">${fmt(amt)}</span></div>`).join('');
  requestAnimationFrame(() => wrap.querySelectorAll('.cat-fill')
    .forEach((f) => { f.style.width = f.dataset.w + '%'; }));
}

function updateGuide(a) {
  const guide = $('guide'); if (!guide) return;
  const open = a.leaks.filter((l) => !l.decision).length;
  const approved = a.leaks.filter((l) => l.decision === 'approved').length;
  const active = !a.transactionCount ? 1 : approved > 0 || !open ? 4 : 3;
  guide.querySelectorAll('[data-guide]').forEach((li) => {
    const n = Number(li.dataset.guide);
    li.classList.toggle('active', n === active);
    li.classList.toggle('done', n < active || (n === 2 && !!a.transactionCount));
    if (n === active) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
}
let firstRender = true;
function render(a) {
  updateGuide(a);
  current = a;
  const dash = $('dash');
  if (dash) { dash.classList.remove('is-loading'); dash.setAttribute('aria-busy', 'false'); }
  if (a.briefing && a.transactionCount) { briefing = a.briefing; $('briefing').textContent = briefing; }
  if (a.transactionCount && firstRender) {
    // First paint: show the real numbers immediately, no $0 count-up flash.
    [['leakNum', a.totalLeakingMonthly], ['yearNum', a.totalLeakingYearly],
     ['balanceNum', a.forecast.balance], ['savedNum', a.savedMonthly]]
      .forEach(([id, v]) => { shownNums[id] = v; $(id).textContent = fmt(v); });
  } else if (a.transactionCount) {
    countUp('leakNum', a.totalLeakingMonthly);
    countUp('yearNum', a.totalLeakingYearly);
    countUp('balanceNum', a.forecast.balance);
  } else {
    $('leakNum').textContent = '—'; $('yearNum').textContent = '—'; $('balanceNum').textContent = '—';
    shownNums.leakNum = 0; shownNums.yearNum = 0; shownNums.balanceNum = 0;
  }
  if (!firstRender || !a.transactionCount) countUp('savedNum', a.savedMonthly);
  firstRender = false;
  $('savedLabel').textContent = a.savedMonthly > 0
    ? `plugged per month · ${fmt(a.savedMonthly * 12)} a year back`
    : 'plugged per month';
  renderDashboard(a);
  $('sourceLine').textContent = a.transactionCount
    ? `${a.transactionCount} transactions (${a.source || 'loaded'}). ${a.leaks.filter((l) => !l.decision).length} open leaks, ${a.leaks.filter((l) => l.decision === 'approved').length} plugged.`
    : 'No data yet. Load the demo month, or paste your own transactions below.';
  if (a.leaksTotal && a.leaksTotal > a.leaks.length) {
    $('sourceLine').textContent += ` Showing the top ${a.leaks.length} of ${a.leaksTotal} leaks by monthly impact.`;
  }

  const wrap = $('leaks');
  if (!a.leaks.length) {
    wrap.innerHTML = '<div class="empty-card"><p class="empty-title">' + (a.transactionCount ? 'No leaks found' : 'Start here') + '</p><p>' + (a.transactionCount ? 'Good news — nothing is leaking in this data. Add more history if you want a deeper check.' : 'First time? Click the demo and PLUG will find example leaks in seconds. Or paste your own transactions.') + '</p>' + (a.transactionCount ? '' : '<p class="empty-example">Paste format example:<br><code>2026-12-03,StreamFlix,-15.49,streaming</code></p><button class="pill pill-dark" data-demo>Load demo month</button> <a class="pill pill-outline" href="#add">Paste my transactions</a>') + '</div>';
    bindDemoButtons(wrap);
  } else {
    const maxMonthly = Math.max(...a.leaks.map((l) => l.monthly), 1);
    wrap.innerHTML = a.leaks.map((l) => { const st = kindStyle(l.kind); return `
      <article class="leak ${l.decision ? 'decided-' + l.decision : ''}"
        style="--leak-accent:${st.c};--leak-tint:${st.tint}">
        <div class="leak-grid">
          <div>
            <div class="leak-head">
              <span class="leak-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${st.icon}</svg></span>
              <h3 class="leak-title">${esc(l.title)}</h3>
            </div>
            <div class="badges">
              <span class="badge">${esc(l.kind.replace(/-/g, ' '))}</span>
              <span class="badge" title="Confidence means how sure PLUG is">${Math.round(l.confidence * 100)}% sure</span>
              ${l.decision ? `<span class="badge state-${l.decision}"><span class="dot"></span>${l.decision}</span>` : '<span class="badge awaiting"><span class="dot"></span>awaiting your approval</span>'}
            </div>
            <p class="card-label">Proof — why PLUG flagged this</p>
            <div class="evidence">${esc(l.evidence)}</div>
            <p class="card-label">What to do</p>
            <p class="rec">${esc(l.recommendation)}</p>
            <details><summary>See the ready message: ${esc(l.action.label)}</summary><div class="draft">${esc(l.action.draft)}</div></details>
          </div>
          <div class="leak-side">
            <div class="lose-label">You lose</div>
            <div class="leak-amount">${fmt(l.monthly)}<small>/mo</small></div>
            <div class="leak-year">That is ${fmt(l.yearly)} every year</div>
            <div class="share">
              <div class="share-head"><span>Part of your total leak</span><span>${a.totalLeakingMonthly + a.savedMonthly > 0 ? Math.round(l.monthly / (a.totalLeakingMonthly + a.savedMonthly) * 100) : 0}%</span></div>
              <div class="share-track"><div class="share-fill" style="width:${Math.max(4, Math.round(l.monthly / maxMonthly * 100))}%"></div></div>
            </div>
            ${sparkline(l)}
            <div class="leak-actions">
              <button class="pill pill-cobalt" data-decide="approved" data-id="${esc(l.id)}" ${l.decision === 'approved' ? 'disabled' : ''}>Approve &amp; plug it</button>
              <button class="pill pill-soft" data-decide="rejected" data-id="${esc(l.id)}" ${l.decision === 'rejected' ? 'disabled' : ''}>${l.decision === 'approved' ? 'Undo — keep paying' : 'Reject — keep paying'}</button>
            </div>
            <p class="decision-help">Approve = count this as plugged and saved.<br>Reject = keep paying, PLUG never nags again.</p>
          </div>
        </div>
      </article>`; }).join('');
    wrap.querySelectorAll('[data-decide]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        busy(btn, true);
        try {
          const r = await api(`/api/leaks/${btn.dataset.id}/decision`, {
            method: 'POST', body: JSON.stringify({ decision: btn.dataset.decide }),
          });
          render(r.analysis);
          toast(`Decision saved to memory (${r.memory.mode}). ` +
            (btn.dataset.decide === 'approved' ? 'Leak plugged — total saved updated.' : 'PLUG will not nag about this one again.'));
        } catch (e) { $('leakHint').innerHTML = '<span class="bar pink">' + esc(e.message) + '</span>'; busy(btn, false); }
      });
    });
  }

  if (a.patrol && $('patrolStatus')) {
    $('patrolStatus').textContent = 'Nightly check (patrol) schedule: ' + a.patrol.schedule +
      ' · Next: ' + new Date(a.patrol.nextAt).toUTCString() +
      (a.patrol.lastAt ? ' · Last: ' + new Date(a.patrol.lastAt).toUTCString() +
        ' (' + a.patrol.lastSource + ', ' + a.patrol.openLeaks + ' open leaks)' : ' · No patrol run yet');
  }
  const f = a.forecast;
  $('forecastHint').innerHTML = a.transactionCount ? `<span class="bar">Payday ${esc(f.nextPayday)} · ${f.daysToPayday} days away</span>` : '';
  $('forecastFacts').innerHTML = a.transactionCount ? `
    <div class="fact"><b>${fmt(f.projectedAtPayday)}</b><span>left at payday if nothing changes</span></div>
    <div class="fact good"><b>${fmt(f.projectedPlugged)}</b><span>left at payday if you plug every leak</span></div>
    <div class="fact"><b>${fmt(f.lowPoint.balance)}</b><span>lowest your money gets (${esc(f.lowPoint.date || '')})</span></div>` : '';
  drawChart(f.series || []);
}

function drawChart(series) {
  const canvas = $('chart');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 640, h = 280;
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  if (!series.length) {
    ctx.fillStyle = '#d8e6c3'; ctx.font = '14px Sometype, monospace';
    ctx.fillText('Load data to see your projected balance to payday.', 12, 30);
    return;
  }
  const vals = series.flatMap((s) => [s.balance, s.plugged, 0]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.12 || 10;
  const x = (i) => 72 + (w - 86) * (i / Math.max(1, series.length - 1));
  const y = (v) => 14 + (h - 44) * (1 - (v - min + pad) / (max - min + pad * 2));
  ctx.strokeStyle = 'rgba(143,227,136,.4)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(72, y(0)); ctx.lineTo(w - 14, y(0)); ctx.stroke();
  ctx.fillStyle = '#8fe388'; ctx.font = '11px Sometype, monospace';
  ctx.fillText(fmt(max), 2, y(max) + 4);
  ctx.fillText(fmt(min), 2, y(min) + 4);
  const line = (key, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath();
    series.forEach((s, i) => { const px = x(i), py = y(s[key]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke();
  };
  // area fill under the plugged line
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(166,255,62,.45)');
  grad.addColorStop(0.55, 'rgba(255,176,46,.22)');
  grad.addColorStop(1, 'rgba(255,176,46,0)');
  ctx.beginPath();
  series.forEach((s, i) => { const px = x(i), py = y(s.plugged); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
  ctx.lineTo(x(series.length - 1), h - 30); ctx.lineTo(x(0), h - 30); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  line('balance', '#8fe388');
  const pgrad = ctx.createLinearGradient(0, 0, w, 0);
  pgrad.addColorStop(0, '#ffb02e'); pgrad.addColorStop(1, '#a6ff3e');
  line('plugged', pgrad);
  const last = series[series.length - 1];
  ctx.font = '12px Sometype, monospace'; ctx.textAlign = 'right';
  ctx.fillStyle = '#ffb02e'; ctx.fillText(fmt(last.plugged), w - 16, y(last.plugged) - 10);
  ctx.fillStyle = '#8fe388'; ctx.fillText(fmt(last.balance), w - 16, y(last.balance) + 18);
  // payday marker at the end of the projection
  const px = x(series.length - 1), py = y(last.plugged);
  ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(166,255,62,.3)'; ctx.fill();
  ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#a6ff3e'; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#a6ff3e'; ctx.font = '600 11px Sometype, monospace';
  ctx.fillText('PAYDAY', w - 16, Math.max(14, py - 22));
  ctx.textAlign = 'left';
}

async function loadStatus() {
  const s = await api('/api/status');
  $('zeroKey').innerHTML = '<span class="bar">' + esc(s.zeroKey) + '</span>';
  const CONN_ICONS = {
    box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    pinecone: '<ellipse cx="12" cy="12" rx="6" ry="9"/><path d="M6.5 9h11M6.5 15h11M12 3v18"/>',
    deepgram: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
    gemini: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z"/>',
    openrouter: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.5 7.5 15.5 16M18 6h-6M6 18h6"/>',
    workos: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  };
  $('connectors').innerHTML = s.connectors.map((c) => `
    <li class="reveal in"><span class="conn-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${CONN_ICONS[c.name] || CONN_ICONS.box}</svg></span>
    <span class="name">${esc(c.name)}</span><span class="role">${esc(c.role)}</span>
    <span class="status-pill ${c.status}"><span class="dot"></span>${c.status.toUpperCase()}${c.status === 'live' ? ' — working now' : ''}</span></li>`).join('');
  const dg = s.connectors.find((c) => c.name === 'deepgram');
  $('voiceHint').textContent = dg && dg.status === 'live' ? 'Deepgram voice, live.' : 'Browser voice (Deepgram demo).';
}
async function refresh() { render(await api('/api/analysis')); }

$('demoBtn').addEventListener('click', (e) => loadDemo(e.currentTarget));
$('demoBtn2').addEventListener('click', (e) => loadDemo(e.currentTarget));
bindDemoButtons(document);
$('resetBtn').addEventListener('click', async () => {
  try {
    render(await api('/api/reset', { method: 'POST', body: '{}' }));
    $('briefing').textContent = 'Reset. Load the demo month to start again.';
    $('answer').textContent = '';
    toast('Demo data reset.');
  } catch (err) { toast(err.message); }
});
async function runPatrol(announce = true) {
  const r = await api('/api/patrol', { method: 'POST', body: '{}' });
  briefing = r.patrol.briefing;
  $('briefing').textContent = briefing;
  render(r.analysis);
  if (announce) $('briefing').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
  return r;
}
$('patrolBtn').addEventListener('click', async (e) => { const b = e.currentTarget; busy(b, true); try { await runPatrol(); } catch (err) { toast(err.message); } finally { busy(b, false); } });

$('speakBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget; busy(btn, true);
  try {
    const text = briefing || $('briefing').textContent;
    const r = await api('/api/tts', { method: 'POST', body: JSON.stringify({ text }) });
    if (r.mode === 'live' && r.audioBase64) {
      const audio = new Audio('data:audio/mpeg;base64,' + r.audioBase64);
      await audio.play();
      $('voiceHint').textContent = 'Deepgram voice, live.';
    } else {
      const u = new SpeechSynthesisUtterance(r.text || text);
      u.lang = 'en-US'; speechSynthesis.speak(u);
      $('voiceHint').textContent = r.detail || 'Browser voice (demo).';
    }
  } catch (err) { $('voiceHint').textContent = err.message; }
  finally { busy(btn, false); }
});

$('askForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('askInput').value.trim();
  if (!q) { $('answer').textContent = 'Ask me where your money went, what your biggest leak is, or when payday lands.'; return; }
  try {
    const r = await api('/api/agent', { method: 'POST', body: JSON.stringify({ text: q }) });
    $('answer').textContent = r.answer;
  } catch (err) { $('answer').textContent = err.message; }
});
$('micBtn').addEventListener('click', () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('answer').textContent = 'Voice input is not available in this browser. Type your question instead.'; return; }
  const rec = new SR();
  rec.lang = 'en-US';
  rec.onresult = async (ev) => {
    const q = ev.results[0][0].transcript;
    $('askInput').value = q;
    try {
      const r = await api('/api/ask', { method: 'POST', body: JSON.stringify({ text: q }) });
      $('answer').textContent = r.answer;
    } catch (err) { $('answer').textContent = err.message; }
  };
  rec.onerror = () => { $('answer').textContent = 'Could not hear that. Try again or type it.'; };
  rec.start();
  $('answer').textContent = 'Listening… try: "Where did my money go?"';
});

$('ingestBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget; busy(btn, true);
  try {
    const r = await api('/api/ingest', { method: 'POST', body: JSON.stringify({ text: $('ingest').value }) });
    $('ingestHint').textContent = `Added ${r.added} transactions.`;
    render(r.analysis);
  } catch (err) { $('ingestHint').textContent = err.message; }
  finally { busy(btn, false); }
});

$('receiptBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget; busy(btn, true);
  try {
    const file = $('receiptFile').files[0];
    if (!file && (!$('receiptMerchant').value.trim() || !(Number($('receiptAmount').value) > 0))) {
      $('receiptHint').textContent = 'Add a receipt photo, or a merchant and a positive amount.';
      return;
    }
    if (file && !/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      $('receiptHint').textContent = 'Receipt photo must be PNG, JPEG, or WebP.';
      return;
    }
    if (file && file.size > 9 * 1024 * 1024) {
      $('receiptHint').textContent = 'Receipt photo is too large (max 9 MB).';
      return;
    }
    let dataUrl = null;
    if (file) dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    const r = await api('/api/receipt', { method: 'POST', body: JSON.stringify({
      dataUrl, merchant: $('receiptMerchant').value.trim(),
      amount: Number($('receiptAmount').value) || null,
    }) });
    $('receiptHint').textContent = r.ocr.detail;
    render(r.analysis);
  } catch (err) { $('receiptHint').textContent = err.message; }
  finally { busy(btn, false); }
});

$('archiveBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget; busy(btn, true);
  try {
    const r = await api('/api/archive', { method: 'POST', body: JSON.stringify({ confirm: true }) });
    $('archiveHint').textContent = r.fileId
      ? `Archived to Box. File ID: ${r.fileId}`
      : `${r.detail}${r.file ? ' File: ' + r.file : ''}`;
  } catch (err) { $('archiveHint').textContent = err.message; }
  finally { busy(btn, false); }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (current) drawChart(current.forecast.series || []); }, 120);
});
Promise.all([loadStatus(), refresh()]).catch((e) => { $('sourceLine').textContent = 'Could not reach PLUG: ' + e.message; const d=$('dash'); if(d){d.classList.remove('is-loading');d.setAttribute('aria-busy','false');} });

/* Reveal on scroll */
const revealIO = ('IntersectionObserver' in window && !reducedMotion)
  ? new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); }
    }), { threshold: 0.12 })
  : null;
document.querySelectorAll('.reveal').forEach((el) => {
  if (revealIO) revealIO.observe(el); else el.classList.add('in');
});

/* Ciphertext field: faint money glyphs drifting behind the page, parallax on
   scroll. PLUG's own take on a locked-ledger backdrop — readable content sits
   on pale "decrypted" bars above it. */
(function field() {
  const canvas = document.getElementById('field');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const GLYPHS = '$€£¥%0123456789#@&*+=?';
  const SIZE = 24, TILE_ROWS = 48;
  // Pre-render one tall tile of glyphs once; scrolling just blits it with an
  // offset. Redrawing thousands of fillText calls per scroll frame cost
  // real fps (measured 23fps); drawImage keeps the same look for free.
  const tile = document.createElement('canvas');
  function buildTile(cols) {
    tile.width = Math.max(1, cols * SIZE);
    tile.height = TILE_ROWS * SIZE;
    const t = tile.getContext('2d');
    t.font = '15px Sometype, monospace';
    t.textBaseline = 'top';
    for (let r = 0; r < TILE_ROWS; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const tone = (i * 31) % 11;
        if (tone > 6) continue;
        t.fillStyle = tone === 0 ? 'rgba(166,255,62,.09)'
          : tone === 1 ? 'rgba(255,176,46,.07)'
          : 'rgba(46,107,74,.17)';
        t.fillText(GLYPHS[(i * 7 + r * 13) % GLYPHS.length], c * SIZE + 4, r * SIZE + 3);
      }
    }
  }
  function build() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildTile(Math.ceil(innerWidth / SIZE));
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!tile.width) return;
    const off = Math.floor(scrollY * 0.35) % tile.height;
    for (let y = -off; y < innerHeight; y += tile.height) {
      ctx.drawImage(tile, 0, y);
    }
  }
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { draw(); ticking = false; });
  }, { passive: true });
  addEventListener('resize', build);
  build();
})();

/* Decrypt scramble — text only, never diagrams or data.
   Applied solely to section headings (.band h2, .steps h3). Charts, gauges,
   bars, progress and every number render stable and readable at all times;
   nothing a user must read to decide ever scrambles.
   Craft rules: same-case letters/digits only (no symbol soup), spaces and
   punctuation untouched, left-to-right settle with ease-out, glyph refresh
   throttled so it reads as decoding rather than flicker, duration scaled to
   text length, runs exactly once per heading, reduced-motion gets the final
   text immediately, and the final text is exposed via aria-label throughout. */
(function decrypt() {
  if (reducedMotion || !('IntersectionObserver' in window)) return;
  const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const LOWER = 'abcdefghijklmnopqrstuvwxyz';
  const DIGIT = '0123456789';
  const glyphFor = (ch) => {
    const set = ch >= 'A' && ch <= 'Z' ? UPPER
      : ch >= 'a' && ch <= 'z' ? LOWER
      : ch >= '0' && ch <= '9' ? DIGIT : null;
    return set ? set[(Math.random() * set.length) | 0] : ch;
  };
  const targets = document.querySelectorAll('.band h2, .steps h3');
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const el = e.target;
    if (el.dataset.decrypted) return;
    el.dataset.decrypted = '1';
    const nodes = [];
    (function walk(n) { n.childNodes.forEach((c) => {
      if (c.nodeType === 3) nodes.push({ node: c, final: c.textContent });
      else if (c.nodeType === 1 && c.tagName !== 'BR') walk(c);
    }); })(el);
    const total = nodes.reduce((sum, n) => sum + n.final.length, 0);
    if (!total) return;
    const finalText = nodes.map((n) => n.final).join(' ').replace(/\s+/g, ' ').trim();
    if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', finalText);
    // Lock the box so decoding glyphs can never shift layout or rewrap lines.
    el.style.minHeight = el.offsetHeight + 'px';
    el.classList.add('decrypting');
    const dur = Math.max(600, Math.min(900, 420 + total * 14));
    let raf = 0, lastGlyphAt = 0, glyphs = null;
    const settle = () => {
      cancelAnimationFrame(raf);
      nodes.forEach(({ node, final }) => { node.textContent = final; });
      el.classList.remove('decrypting');
      el.style.minHeight = '';
    };
    const step = (now) => {
      if (!el.isConnected) { cancelAnimationFrame(raf); return; }
      const k = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3); // easeOutCubic: fast start, gentle lock-in
      const settledTotal = Math.floor(total * eased);
      // Refresh unsettled glyphs at most every 34ms — decoding, not flicker.
      if (!glyphs || now - lastGlyphAt >= 34) {
        lastGlyphAt = now;
        glyphs = nodes.map(({ final }) => [...final].map(glyphFor).join(''));
      }
      let budget = settledTotal;
      nodes.forEach(({ node, final }, i) => {
        const settled = Math.max(0, Math.min(final.length, budget));
        budget -= final.length;
        node.textContent = final.slice(0, settled) + glyphs[i].slice(settled);
      });
      if (k < 1) raf = requestAnimationFrame(step);
      else settle();
    };
    const t0 = performance.now();
    raf = requestAnimationFrame(step);
  }), { threshold: 0.4 });
  targets.forEach((t) => io.observe(t));
})();

/* Agent chat: deterministic answers from live analysis, approval prepared
 * in chat and only executed when the user taps approve. */
function chatAdd(text, who) {
  const log = $('chatLog'); if (!log) return null;
  const div = document.createElement('div');
  div.className = 'chat-msg ' + who;
  div.textContent = text;
  log.appendChild(div);
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return div;
}
function chatChips(list) {
  const wrap = $('chatChips'); if (!wrap) return;
  wrap.innerHTML = '';
  (list || []).slice(0, 6).forEach((q) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chat-chip'; b.textContent = q;
    b.addEventListener('click', () => sendChat(q));
    wrap.appendChild(b);
  });
}
async function sendChat(text) {
  const q = String(text || '').trim();
  if (!q) return;
  if ($('chatInput')) $('chatInput').value = '';
  chatAdd(q, 'user');
  const thinking = chatAdd('Checking your leaks…', 'agent');
  try {
    const r = await api('/api/agent', { method: 'POST', body: JSON.stringify({ text: q }) });
    if (thinking) { thinking.textContent = r.answer; const log=$('chatLog'); requestAnimationFrame(()=>{ log.scrollTop = log.scrollHeight; }); }
    if (r.label && $('agentLabel')) $('agentLabel').textContent = r.label;
    chatChips(r.suggestions);
    if (r.proposal) {
      const log = $('chatLog');
      const box = document.createElement('div');
      box.className = 'chat-proposal';
      box.innerHTML = '<b>Approval prepared — not executed yet</b>' +
        esc(r.proposal.merchant) + ' · ' + fmt(r.proposal.monthly) + '/mo · ' + fmt(r.proposal.yearly) + '/yr' +
        '<div class="draft">' + esc(r.proposal.draft) + '</div>' +
        '<div class="row"><button class="pill pill-cobalt" data-chat-decide="approved">Approve &amp; plug it</button>' +
        '<button class="pill pill-soft" data-chat-decide="rejected">Reject — keep paying</button></div>' +
        '<p class="decision-help">Approve = count it as plugged. Reject = never nag again.</p>';
      log.appendChild(box);
      log.scrollTop = log.scrollHeight;
      box.querySelectorAll('[data-chat-decide]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          busy(btn, true);
          try {
            const d = await api('/api/leaks/' + r.proposal.leakId + '/decision', {
              method: 'POST', body: JSON.stringify({ decision: btn.dataset.chatDecide }),
            });
            render(d.analysis);
            box.innerHTML = '<b>' + (btn.dataset.chatDecide === 'approved'
              ? 'Plugged. ' + fmt(r.proposal.monthly) + ' a month back.'
              : 'Rejected. I will not nag about this one again.') + '</b>';
            chatAdd(btn.dataset.chatDecide === 'approved'
              ? 'Done — decision saved to memory (' + d.memory.mode + '). Ask "plug next" for the next one.'
              : 'Understood. Decision saved to memory (' + d.memory.mode + ').', 'agent');
          } catch (e) { toast(e.message); busy(btn, false); }
        });
      });
    }
  } catch (e) {
    if (thinking) thinking.textContent = 'I could not reach my own analysis: ' + e.message;
  }
}
const chatForm = $('chatForm');
if (chatForm) chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('chatInput').value;
  $('chatInput').value = '';
  sendChat(v);
});
chatChips(['What is my biggest leak?', 'What should I plug next?', 'How much am I leaking?',
  'Will I make it to payday?', 'When is the next patrol?', 'Which connectors are live?']);
