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
    toast('Demo loaded.');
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

const KIND_META = {
  'forgotten':      { proof: 'Still billing, unused', fix: 'Cancel it',       approve: 'Approve cancellation' },
  'duplicate':      { proof: 'Two services, one job', fix: 'Keep one',        approve: 'Approve cancellation' },
  'price-increase': { proof: 'Old price, new price',  fix: 'Negotiate',       approve: 'Approve negotiation' },
  'bill-spike':     { proof: 'Normal bill vs this one', fix: 'Dispute it',    approve: 'Approve dispute' },
  'small-recurring':{ proof: 'The drip',              fix: 'Cap the habit',   approve: 'Approve the cap' },
  'interest':       { proof: 'The burn',              fix: 'Cut the APR',     approve: 'Approve APR ask' },
  'trial':          { proof: 'Countdown',             fix: 'Cancel in time',  approve: 'Approve cancellation' },
};
const kindMeta = (k) => KIND_META[k] || { proof: 'Proof', fix: 'Fix', approve: 'Approve & plug it' };
const amountsIn = (t) => (String(t).match(/\$([\d,]+\.\d{2})/g) || [])
  .map((m) => Number(m.slice(1).replace(/,/g, ''))).filter((n) => n > 0);
/* Each leak kind gets its own evidence shape, so ten cards never read as
   one template repeated: dormant meter, overlap rows, price arrow, spike
   bars, drip dots, APR burn, trial countdown. Raw ledger lines stay
   underneath where they are the proof. */
function leakSignal(l) {
  const ev = String(l.evidence || '');
  const ledger = `<div class="evidence ledger">${esc(ev)}</div>`;
  if (l.kind === 'forgotten') {
    const days = Number((/(\d+) days/.exec(l.title) || [])[1] || 0);
    return `<div class="signal sig-dormant"><div class="sig-big">${days}<small> days unused</small></div>
      <div class="sig-meter"><span style="width:${Math.min(100, Math.round(days / 120 * 100))}%"></span></div>
      <div class="sig-note">Still charging every month.</div></div>` + ledger;
  }
  if (l.kind === 'duplicate') {
    const rows = ev.split('\n').filter(Boolean).map((line) => {
      const i = line.indexOf(':');
      return `<div class="sig-row"><span>${esc(i > 0 ? line.slice(0, i) : line)}</span><b>${esc(i > 0 ? line.slice(i + 1).trim() : '')}</b></div>`;
    }).join('');
    return `<div class="signal sig-overlap">${rows}<div class="sig-note">Same job, paid twice.</div></div>`;
  }
  if (l.kind === 'price-increase') {
    const a = amountsIn(ev), oldP = a[0], newP = a[a.length - 1];
    const pct = oldP ? Math.round((newP / oldP - 1) * 100) : 0;
    return `<div class="signal sig-price"><span class="sig-old">${fmt(oldP)}</span><span class="sig-arrow">→</span><span class="sig-new">${fmt(newP)}</span><span class="sig-pct">+${pct}%</span></div>` + ledger;
  }
  if (l.kind === 'bill-spike') {
    const a = amountsIn(ev), latest = a[a.length - 1];
    const prev = a.slice(0, -1).sort((x, y) => x - y);
    const normal = prev.length ? prev[Math.floor(prev.length / 2)] : latest;
    const pct = normal ? Math.round((latest / normal - 1) * 100) : 0;
    return `<div class="signal sig-spike">
      <div class="sig-bar-row"><span>normal</span><span class="sig-track"><span style="width:${Math.round(normal / latest * 100)}%"></span></span><b>${fmt(normal)}</b></div>
      <div class="sig-bar-row hot"><span>this bill</span><span class="sig-track"><span style="width:100%"></span></span><b>${fmt(latest)}</b></div>
      <div class="sig-note">+${pct}% above your own history.</div></div>` + ledger;
  }
  if (l.kind === 'small-recurring') {
    const count = Number((/(\d+) charges/.exec(ev) || [])[1] || 0);
    const dots = Array.from({ length: Math.min(count, 24) }, () => '<i></i>').join('');
    return `<div class="signal sig-drip"><div class="sig-dots">${dots}</div>
      <div class="sig-note">${count} small charges in 30 days. Each one felt like nothing.</div></div>` + ledger;
  }
  if (l.kind === 'interest') {
    const apr = (/APR ([\d.]+%)/.exec(ev) || [])[1] || '';
    return `<div class="signal sig-burn"><div class="sig-big">${esc(apr)}<small> APR</small></div>
      <div class="sig-note">${fmt(l.yearly)} a year, buying nothing.</div></div>` + ledger;
  }
  if (l.kind === 'trial') {
    const days = Number((/in (\d+) days/.exec(l.title) || [])[1] || 0);
    const segs = Array.from({ length: 7 }, (_, i) => `<i class="${i < days ? 'on' : ''}"></i>`).join('');
    return `<div class="signal sig-count"><div class="sig-segs">${segs}</div>
      <div class="sig-note">${days} days until the first real charge.</div></div>` + ledger;
  }
  return ledger;
}
function renderDashboard(a) {
  const leaking = a.transactionCount ? a.totalLeakingMonthly : 0;
  const plugged = a.savedMonthly || 0;
  const total = leaking + plugged;
  const pct = total > 0 ? Math.round((plugged / total) * 100) : 0;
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
  if (!cats.length) { wrap.innerHTML = '<p class="cat-empty">No data yet.</p>'; return; }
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
  if (a.briefing && a.transactionCount) { briefing = a.briefing; $('briefing').innerHTML = '<span>' + esc(briefing) + '</span>'; }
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
    $('leakNum').textContent = '-'; $('yearNum').textContent = '-'; $('balanceNum').textContent = '-';
    shownNums.leakNum = 0; shownNums.yearNum = 0; shownNums.balanceNum = 0;
  }
  if (!firstRender || !a.transactionCount) countUp('savedNum', a.savedMonthly);
  firstRender = false;
  $('savedLabel').textContent = a.savedMonthly > 0
    ? `plugged / month · ${fmt(a.savedMonthly * 12)}/yr back`
    : 'plugged / month';
  renderDashboard(a);
  $('sourceLine').textContent = a.transactionCount
    ? `${a.transactionCount} transactions · ${a.leaks.filter((l) => !l.decision).length} open · ${a.leaks.filter((l) => l.decision === 'approved').length} plugged`
    : 'No bank or wallet needed. One click:';
  if (a.leaksTotal && a.leaksTotal > a.leaks.length) {
    $('sourceLine').textContent += ` Top ${a.leaks.length} of ${a.leaksTotal}.`;
  }

  const wrap = $('leaks');
  if (!a.leaks.length) {
    wrap.innerHTML = '<div class="empty-card"><p class="empty-title">' + (a.transactionCount ? 'No leaks found' : 'Start here') + '</p><p><span>' + (a.transactionCount ? 'Nothing leaking in this data.' : 'Load the demo, or paste your own transactions.') + '</span></p>' + (a.transactionCount ? '' : '<p class="empty-example"><code>2026-12-03,Netflix,-15.49,streaming</code></p><button class="btn btn-main" data-demo>Load demo month</button> <a class="btn btn-alt" href="#add">Paste my transactions</a>') + '</div>';
    bindDemoButtons(wrap);
  } else {
    const maxMonthly = Math.max(...a.leaks.map((l) => l.monthly), 1);
    wrap.innerHTML = a.leaks.map((l) => { const st = kindStyle(l.kind); const km = kindMeta(l.kind); return `
      <article class="leak leak-kind-${esc(l.kind)} ${l.decision ? 'decided-' + l.decision : ''}"
        style="--leak-accent:${st.c};--leak-tint:${st.tint}">
        <div class="leak-grid">
          <div>
            <h3 class="leak-title">${esc(l.title)}</h3>
            <div class="badges">
              <span class="badge badge-kind"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${st.icon}</svg>${esc(l.kind.replace(/-/g, ' '))}</span>
              <span class="badge" title="Confidence means how sure PLUG is">${Math.round(l.confidence * 100)}% sure</span>
              ${l.decision ? `<span class="badge state-${l.decision}"><span class="dot"></span>${l.decision}</span>` : '<span class="badge awaiting"><span class="dot"></span>needs your OK</span>'}
            </div>
            <p class="card-label">${esc(km.proof)}</p>
            ${leakSignal(l)}
            <div class="proof-box">
              <b>${esc(l.proof ? l.proof.status : 'not proven, no guess')}</b>
              · source: ${esc(l.proof ? l.proof.source : 'transaction history')}
              · ${Math.round(l.confidence * 100)}% sure
              ${(l.proof && l.proof.quotes ? l.proof.quotes : []).map((q) => '<blockquote>' + esc(q) + '</blockquote>').join('')}
              <p>Math: ${fmt(l.monthly)} per month, ${fmt(l.yearly)} per year. ${esc(l.proof ? l.proof.calculation : '')}</p>
            </div>
            <p class="card-label">${esc(km.fix)}</p>
            <p class="rec"><span>${esc(l.recommendation)}</span></p>
            <details><summary>Ready message: ${esc(l.action.label)}</summary><div class="draft">${esc(l.action.draft)}</div></details>
          </div>
          <div class="leak-side">
            <div class="lose-label">You lose</div>
            <div class="leak-amount">${fmt(l.monthly)}<small>/mo</small></div>
            <div class="leak-year">${fmt(l.yearly)}/yr</div>
            <div class="share">
              <div class="share-head"><span>share of leak</span><span>${a.totalLeakingMonthly + a.savedMonthly > 0 ? Math.round(l.monthly / (a.totalLeakingMonthly + a.savedMonthly) * 100) : 0}%</span></div>
              <div class="share-track"><div class="share-fill" style="width:${Math.max(4, Math.round(l.monthly / maxMonthly * 100))}%"></div></div>
            </div>
            ${['price-increase','bill-spike','small-recurring','interest'].includes(l.kind) ? '<div class="leak-spark">' + sparkline(l) + '</div>' : ''}
            <div class="leak-actions">
              <button class="btn btn-main" data-decide="approved" data-id="${esc(l.id)}" ${l.decision === 'approved' ? 'disabled' : ''}>${esc(km.approve)}</button>
              <button class="btn btn-alt" data-decide="rejected" data-id="${esc(l.id)}" ${l.decision === 'rejected' ? 'disabled' : ''}>${l.decision === 'approved' ? 'Undo, keep paying' : 'Reject, keep paying'}</button>
            </div>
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
            (btn.dataset.decide === 'approved' ? 'Leak plugged, total saved updated.' : 'PLUG will not nag about this one again.'));
        } catch (e) { $('leakHint').innerHTML = '<span class="strip amber">' + esc(e.message) + '</span>'; busy(btn, false); }
      });
    });
  }

  if (a.patrol && $('patrolStatus')) {
    $('patrolStatus').textContent = 'Nightly patrol · next ' + new Date(a.patrol.nextAt).toUTCString() +
      (a.patrol.lastAt ? ' · last ' + new Date(a.patrol.lastAt).toUTCString() : '');
  }
  const f = a.forecast;
  $('forecastHint').innerHTML = a.transactionCount ? `<span class="strip amber">Payday ${esc(f.nextPayday)} · ${f.daysToPayday} days away</span>` : '';
  const lowSame = Math.abs(f.lowPoint.balance - f.projectedAtPayday) < 0.005;
  $('forecastFacts').innerHTML = a.transactionCount ? `
    <div class="fact"><b>${fmt(f.projectedAtPayday)}</b><span>at payday, as-is</span></div>
    <div class="fact good"><b>${fmt(f.projectedPlugged)}</b><span>at payday, plugged</span></div>
    ${lowSame
      ? `<div class="fact good"><b>+${fmt(f.projectedPlugged - f.projectedAtPayday)}</b><span>extra if you plug them</span></div>`
      : `<div class="fact"><b>${fmt(f.lowPoint.balance)}</b><span>lowest point (${esc(f.lowPoint.date || '')})</span></div>`}` : '';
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
    ctx.fillText('Load data first.', 12, 30);
    return;
  }
  const vals = series.flatMap((s) => [s.balance, s.plugged, 0]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.12 || 10;
  const plotRight = Math.max(160, w - 118);
  const x = (i) => 72 + (plotRight - 72) * (i / Math.max(1, series.length - 1));
  const y = (v) => 14 + (h - 44) * (1 - (v - min + pad) / (max - min + pad * 2));
  ctx.strokeStyle = 'rgba(143,227,136,.4)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(72, y(0)); ctx.lineTo(plotRight, y(0)); ctx.stroke();
  ctx.fillStyle = '#f3ecd9'; ctx.font = '700 13px Sometype, monospace';
  ctx.fillText(fmt(max), 2, y(max) + 4);
  ctx.fillText(fmt(min), 2, y(min) + 4);
  const line = (key, color, width, dash) => {
    ctx.strokeStyle = color; ctx.lineWidth = width || 2.5;
    ctx.setLineDash(dash || []); ctx.beginPath();
    series.forEach((s, i) => { const px = x(i), py = y(s[key]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke(); ctx.setLineDash([]);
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
  line('balance', '#d8e6c3', 2, [6, 5]);
line('plugged', '#a6ff3e', 3.5);
  const last = series[series.length - 1];
  // payday rule at the end of the projection
  ctx.strokeStyle = 'rgba(255,176,46,.75)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(plotRight, 10); ctx.lineTo(plotRight, h - 30); ctx.stroke();
  ctx.setLineDash([]);
  // end labels in the right gutter, kept apart so they never collide
  let yPlug = Math.max(18, y(last.plugged));
  let yBal = Math.min(h - 36, y(last.balance));
  if (yBal - yPlug < 22) { const mid = (yPlug + yBal) / 2; yPlug = mid - 11; yBal = mid + 11; }
  ctx.font = '700 14px Sometype, monospace'; ctx.textAlign = 'left';
  ctx.fillStyle = '#a6ff3e'; ctx.fillText(fmt(last.plugged), plotRight + 10, yPlug + 5);
  ctx.fillStyle = '#f3ecd9'; ctx.fillText(fmt(last.balance), plotRight + 10, yBal + 5);
  // payday marker at the end of the projection
  const px = x(series.length - 1), py = y(last.plugged);
  ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(166,255,62,.3)'; ctx.fill();
  ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#a6ff3e'; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffb02e'; ctx.font = '700 13px Sometype, monospace'; ctx.textAlign = 'right';
  ctx.fillText('PAYDAY', plotRight - 8, 20);
  ctx.textAlign = 'left';
}

async function loadStatus() {
  const s = await api('/api/status');
  $('zeroKey').innerHTML = '<span class="strip">' + esc(s.zeroKey) + '</span>';
  $('connectors').innerHTML = s.connectors.map((c) => `
    <li class="reveal in"><span class="name">${esc(c.name)}</span><span class="role">${esc(c.role)}</span>
    <span class="status-pill ${c.status}">${c.status.toUpperCase()}</span></li>`).join('');
  if (s.agent && s.agent.label && $('agentLabel')) $('agentLabel').textContent = s.agent.label;
  if (s.health && $('healthLine')) {
    $('healthLine').innerHTML = '<span class="strip">Connector health: ' +
      esc(s.health.liveCount + '/' + s.health.total + ' live') + ' · checked ' +
      esc(s.health.checkedAt) + '</span> <span class="strip amber">Patrol last: ' +
      esc(s.patrol && s.patrol.lastAt ? s.patrol.lastAt : 'not run yet') + '</span>';
  }
  if (s.security && $('securityLine')) {
    $('securityLine').innerHTML = '<span class="strip">LLM cost cap ' +
      esc(s.security.llmCostCap.calls) + '/' + esc(s.security.llmCostCap.cap) +
      ' calls today.</span> <span class="strip amber">Rate limits: agent ' +
      esc(s.security.rateLimitPerMinute.agent) + '/min, patrol ' +
      esc(s.security.rateLimitPerMinute.patrol) + '/min, heavy ' +
      esc(s.security.rateLimitPerMinute.heavy) + '/min.</span> <span class="strip">Your demo copy is isolated, idle sessions reset.</span>';
  }
  if (s.eval && $('judgeResult') && !$('judgeResult').dataset.touched) {
    $('judgeResult').innerHTML = '<b>Synthetic eval ' + esc(s.eval.score) + '</b>, ' +
      esc(s.eval.falsePositives) + ' false positives. ' + esc(s.eval.mode) +
      '. Rate limit agent ' + esc(s.limits.rateLimitPerMinute.agent) +
      '/min. LLM cost cap ' + esc(s.limits.llmCostCap.calls) + '/' +
      esc(s.limits.llmCostCap.cap) + ' calls today.';
  }
  const dg = s.connectors.find((c) => c.name === 'deepgram');
  $('voiceHint').textContent = dg && dg.status === 'live' ? 'Deepgram, live.' : 'Browser voice.';
}
async function refresh() { render(await api('/api/analysis')); }

$('demoBtn').addEventListener('click', (e) => loadDemo(e.currentTarget));
bindDemoButtons(document);
$('receiptFile').addEventListener('change', (e) => {
  const f = e.currentTarget.files[0];
  $('receiptFileName').textContent = f ? f.name : 'No file chosen';
});
$('resetBtn').addEventListener('click', async () => {
  try {
    render(await api('/api/reset', { method: 'POST', body: '{}' }));
    $('briefing').innerHTML = '<span>Reset. Load the demo to start again.</span>';
    $('answer').textContent = '';
    toast('Demo data reset.');
  } catch (err) { toast(err.message); }
});

async function resetDemo() {
  render(await api('/api/reset', { method: 'POST', body: '{}' }));
  $('briefing').innerHTML = '<span>Reset. Load the demo to start again.</span>';
  $('answer').textContent = '';
  toast('Demo data reset.');
}
document.querySelectorAll('[data-reset]').forEach((b) =>
  b.addEventListener('click', async () => { busy(b, true); try { await resetDemo(); } catch (err) { toast(err.message); } finally { busy(b, false); } }));
function judgeSay(html) {
  const el = $('judgeResult');
  if (el) { el.dataset.touched = '1'; el.innerHTML = html; }
}
if ($('judgeFind')) $('judgeFind').addEventListener('click', async (e) => {
  const b = e.currentTarget; busy(b, true);
  try {
    const a = await api('/api/demo/load', { method: 'POST', body: '{}' });
    render(a);
    const top = a.leaks.find((l) => !l.decision);
    judgeSay('<b>Live engine, demo data.</b> Found ' + esc(a.leaks.length) +
      ' leaks, ' + fmt(a.totalLeakingMonthly) + ' per month. Biggest: ' +
      esc(top ? top.merchant : 'none') + ' ' + fmt(top ? top.monthly : 0) +
      ' per month, proof ' + esc(top && top.proof ? top.proof.status : 'not proven') +
      ' from ' + esc(top && top.proof ? top.proof.source : '') +
      '. Scroll to Leaks found, open proof, approve only if you agree.');
    document.getElementById('leaks-section').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  } catch (err) { judgeSay(esc(err.message)); } finally { busy(b, false); }
});
if ($('judgeFake')) $('judgeFake').addEventListener('click', async (e) => {
  const b = e.currentTarget; busy(b, true);
  try {
    const r = await api('/api/judge/fake-invoice', { method: 'POST', body: '{}' });
    judgeSay('<b>' + esc(r.mode) + '.</b> ' + esc(r.result.status) +
      '. Quote: ' + esc(r.result.quote) + ' Calculation: ' +
      esc(r.result.calculation) + ' Action taken: ' + esc(r.result.actionTaken) + '.');
  } catch (err) { judgeSay(esc(err.message)); } finally { busy(b, false); }
});
if ($('judgePatrol')) $('judgePatrol').addEventListener('click', async (e) => {
  const b = e.currentTarget; busy(b, true);
  try {
    const r = await runPatrol(false);
    judgeSay('<b>Live patrol.</b> Ran at ' + esc(r.patrol.at) + ' (' +
      esc(r.patrol.source) + '), ' + esc(r.patrol.openLeaks) + ' open leaks, ' +
      fmt(r.patrol.leakingMonthly) + ' per month. Next patrol ' +
      esc(r.patrolInfo.nextAt) + '.');
  } catch (err) { judgeSay(esc(err.message)); } finally { busy(b, false); }
});
async function runPatrol(announce = true) {
  const r = await api('/api/patrol', { method: 'POST', body: '{}' });
  briefing = r.patrol.briefing;
  $('briefing').innerHTML = '<span>' + esc(briefing) + '</span>';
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
  if (!q) { $('answer').textContent = 'Try: “Where did my money go?”'; return; }
  try {
    const r = await api('/api/agent', { method: 'POST', body: JSON.stringify({ text: q, history: chatHistory.slice(-12) }) });
    chatHistory.push({ role: 'user', text: q }, { role: 'agent', text: r.answer });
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

/* Ciphertext wall: one dense field of small monospace glyphs behind the
   whole page, hero to footer, with scattered lime/amber pixel bits.
   A pre-rendered tile is blitted with a gentle parallax offset, so
   scrolling never redraws thousands of glyphs. Reduced motion gets the
   same wall, perfectly still. */
(function field() {
  const canvas = document.getElementById('field');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#@&%$*+=?/\\<>~^';
  const CELL_W = 16, CELL_H = 19, TILE_ROWS = 72;
  const tile = document.createElement('canvas');
  // Deterministic per-cell hash: dense and irregular, identical every load,
  // and seamless because rows wrap inside the tile.
  function hash(c, r) {
    let h = (c * 374761393 + r * 668265263) >>> 0;
    h = (h ^ (h >> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return (h ^ (h >> 16)) >>> 0;
  }
  function buildTile(cols) {
    tile.width = Math.max(1, cols * CELL_W);
    tile.height = TILE_ROWS * CELL_H;
    const t = tile.getContext('2d');
    t.font = '13px Sometype, ui-monospace, monospace';
    t.textBaseline = 'top';
    for (let r = 0; r < TILE_ROWS; r++) {
      for (let c = 0; c < cols; c++) {
        const h = hash(c, r);
        const x = c * CELL_W, y = r * CELL_H;
        if (h % 149 === 0) { // scattered pixel bit, lime or amber
          t.fillStyle = (h >> 8) % 3
            ? 'rgba(166,255,62,.72)' : 'rgba(255,176,46,.66)';
          t.fillRect(x + 5, y + 6, 5, 5);
          continue;
        }
        const tone = h % 100;
        const alpha = 0.20 + ((h >> 7) % 24) / 100; // .20-.43, faint through glass
        t.fillStyle = tone < 4 ? `rgba(166,255,62,${alpha * 0.9})`
          : tone < 7 ? `rgba(255,176,46,${alpha * 0.8})`
          : tone < 11 ? `rgba(243,236,217,${alpha * 0.7})`
          : `rgba(96,182,124,${alpha})`;
        t.fillText(GLYPHS[h % GLYPHS.length], x + 2, y + 2);
      }
    }
  }
  function build() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildTile(Math.ceil(innerWidth / CELL_W) + 1);
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!tile.width) return;
    // Depth: a far glyph layer (smaller, dimmer, slower) behind the near
    // wall, so panels floating above read as three separate planes.
    const farW = tile.width * 0.72, farH = tile.height * 0.72;
    const farOff = reducedMotion ? 0 : Math.floor(scrollY * 0.07) % farH;
    ctx.globalAlpha = 0.38;
    for (let y = -farOff; y < innerHeight; y += farH) {
      for (let x = -40; x < innerWidth; x += farW) ctx.drawImage(tile, x, y, farW, farH);
    }
    ctx.globalAlpha = 1;
    const off = reducedMotion ? 0 : Math.floor(scrollY * 0.22) % tile.height;
    for (let y = -off; y < innerHeight; y += tile.height) {
      ctx.drawImage(tile, 0, y);
    }
  }
  if (!reducedMotion) {
    let ticking = false;
    addEventListener('scroll', () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        draw();
        ticking = false;
      });
    }, { passive: true });
  }
  addEventListener('resize', build);
  build();
})();


/* Hero visual: a glass PLUG orb drawn on canvas, zero dependencies.
   Slow rotation, a tilted orbit ring, lime/amber rim reflections, a soft
   cast shadow, and a gentle tilt toward the cursor. It is decoration only:
   pointer-events none, clicks do nothing, reduced motion gets one still
   frame, and it pauses off-screen or when the tab is hidden. */
(function heroOrb() {
  const canvas = document.getElementById('heroOrb');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const fine = window.matchMedia('(hover:hover) and (pointer:fine)').matches;
  let size = 0, raf = 0, visible = true;
  let tiltX = 0, tiltY = 0, wantX = 0, wantY = 0;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    size = canvas.clientWidth || 320;
    canvas.width = size * dpr; canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion) drawPlugOrb(0);
  }
  function drawPlugOrb(t) {
    if (!size) return;
    const cx = size / 2, cy = size / 2;
    const R = size * 0.32;
    const bob = reducedMotion ? 0 : Math.sin(t * 0.0009) * size * 0.007;
    const oy = cy + bob;
    ctx.clearRect(0, 0, size, size);
    // cast shadow on the glyph wall below
    const sh = ctx.createRadialGradient(cx, cy + R * 1.32, 4, cx, cy + R * 1.32, R * 1.05);
    sh.addColorStop(0, 'rgba(0,0,0,.5)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.ellipse(cx, cy + R * 1.32, R * 1.05, R * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    // orbit ring behind the orb
    const ring = (front) => {
      ctx.save();
      ctx.translate(cx, oy); ctx.rotate(-0.12 + tiltY * 0.08);
      ctx.scale(1, 0.30);
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.42, front ? 0.15 : Math.PI + 0.15, front ? Math.PI - 0.15 : Math.PI * 2 - 0.15);
      ctx.restore();
      const g = ctx.createLinearGradient(cx - R * 1.5, oy, cx + R * 1.5, oy);
      g.addColorStop(0, 'rgba(166,255,62,.85)');
      g.addColorStop(0.55, 'rgba(243,236,217,.55)');
      g.addColorStop(1, 'rgba(255,176,46,.9)');
      ctx.strokeStyle = g; ctx.lineWidth = Math.max(2, size * 0.008);
      ctx.setLineDash([size * 0.05, size * 0.028]);
      ctx.lineDashOffset = reducedMotion ? 0 : -t * 0.02;
      ctx.stroke(); ctx.setLineDash([]);
    };
    ring(false);
    // glass sphere body
    const body = ctx.createRadialGradient(cx - R * 0.42, oy - R * 0.48, R * 0.1, cx, oy, R * 1.15);
    body.addColorStop(0, 'rgba(255,255,255,.92)');
    body.addColorStop(0.22, 'rgba(201,255,180,.55)');
    body.addColorStop(0.52, 'rgba(23,92,58,.42)');
    body.addColorStop(0.82, 'rgba(14,51,36,.72)');
    body.addColorStop(1, 'rgba(7,26,18,.88)');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(cx, oy, R, 0, Math.PI * 2); ctx.fill();
    // plug mark inside the glass, tilting with the cursor
    ctx.save();
    ctx.translate(cx + tiltY * R * 0.10, oy + tiltX * R * 0.10);
    ctx.rotate(tiltY * 0.10);
    const u = R / 50;
    const plugGrad = ctx.createLinearGradient(-26 * u, -34 * u, 26 * u, 34 * u);
    plugGrad.addColorStop(0, '#f3ecd9'); plugGrad.addColorStop(0.55, '#a6ff3e'); plugGrad.addColorStop(1, '#ffb02e');
    ctx.strokeStyle = plugGrad; ctx.lineWidth = 6.5 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(166,255,62,.55)'; ctx.shadowBlur = 14 * u;
    ctx.beginPath();
    ctx.moveTo(-13 * u, -34 * u); ctx.lineTo(-13 * u, -14 * u);
    ctx.moveTo(13 * u, -34 * u); ctx.lineTo(13 * u, -14 * u);
    ctx.moveTo(-24 * u, -14 * u); ctx.lineTo(24 * u, -14 * u);
    ctx.lineTo(24 * u, -4 * u);
    ctx.arc(0, -4 * u, 24 * u, 0, Math.PI, false);
    ctx.lineTo(-24 * u, -14 * u);
    ctx.moveTo(0, 20 * u); ctx.quadraticCurveTo(1 * u, 30 * u, 0, 38 * u);
    ctx.stroke();
    ctx.restore();
    // rim reflections: lime upper-left, amber lower-right
    ctx.lineWidth = Math.max(2, size * 0.007); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(166,255,62,.9)';
    ctx.beginPath(); ctx.arc(cx, oy, R - 1.5, Math.PI * 0.95, Math.PI * 1.55); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,176,46,.85)';
    ctx.beginPath(); ctx.arc(cx, oy, R - 1.5, Math.PI * 0.08, Math.PI * 0.5); ctx.stroke();
    // specular highlight
    const spec = ctx.createRadialGradient(cx - R * 0.4, oy - R * 0.52, 2, cx - R * 0.4, oy - R * 0.52, R * 0.5);
    spec.addColorStop(0, 'rgba(255,255,255,.95)'); spec.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spec;
    ctx.beginPath(); ctx.ellipse(cx - R * 0.4, oy - R * 0.52, R * 0.34, R * 0.2, -0.6, 0, Math.PI * 2); ctx.fill();
    ring(true);
  }
  function frame(t) {
    tiltX += (wantX - tiltX) * 0.06;
    tiltY += (wantY - tiltY) * 0.06;
    drawPlugOrb(t);
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
    else raf = 0;
  }
  function play() { if (!raf && !reducedMotion && visible && !document.hidden) raf = requestAnimationFrame(frame); }
  if (fine && !reducedMotion) {
    // Gentle orb tilt only. No pane tilt, no light follows the
    // cursor across the background and clicks do nothing.
    addEventListener('pointermove', (e) => {
      wantY = Math.max(-1, Math.min(1, (e.clientX / innerWidth - 0.5) * 2));
      wantX = Math.max(-1, Math.min(1, (e.clientY / innerHeight - 0.5) * 2));
    }, { passive: true });
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; play(); }).observe(canvas);
  }
  document.addEventListener('visibilitychange', play);
  addEventListener('resize', resize);
  resize(); play();
})();

/* Decrypt scramble, text only, never diagrams or data.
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
      // Refresh unsettled glyphs at most every 34ms, decoding, not flicker.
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

/* Agent chat: Gemini LLM phrasing over live analysis (deterministic
 * fallback), approval prepared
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
const chatHistory = [];
async function sendChat(text) {
  const q = String(text || '').trim();
  if (!q) return;
  if ($('chatInput')) $('chatInput').value = '';
  chatAdd(q, 'user');
  const thinking = chatAdd('Checking your leaks…', 'agent');
  try {
    const r = await api('/api/agent', { method: 'POST', body: JSON.stringify({ text: q, history: chatHistory.slice(-12) }) });
    chatHistory.push({ role: 'user', text: q }, { role: 'agent', text: r.answer });
    if (thinking) { thinking.textContent = r.answer; const log=$('chatLog'); requestAnimationFrame(()=>{ log.scrollTop = log.scrollHeight; }); }
    if (r.label && $('agentLabel')) $('agentLabel').textContent = r.label;
    chatChips(r.suggestions);
    if (r.proposal) {
      const log = $('chatLog');
      const box = document.createElement('div');
      box.className = 'chat-proposal';
      box.innerHTML = '<b>Approval prepared, not executed yet</b>' +
        esc(r.proposal.merchant) + ' · ' + fmt(r.proposal.monthly) + '/mo · ' + fmt(r.proposal.yearly) + '/yr' +
        '<div class="draft">' + esc(r.proposal.draft) + '</div>' +
        '<div class="cta"><button class="btn btn-main" data-chat-decide="approved">Approve: ' + esc(r.proposal.actionLabel || 'plug it') + '</button>' +
        '<button class="btn btn-alt" data-chat-decide="rejected">Reject, keep paying</button></div>' +
        '';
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
              ? 'Done, decision saved to memory (' + d.memory.mode + '). Ask "plug next" for the next one.'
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
