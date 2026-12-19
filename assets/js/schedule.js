/**
 * The group availability calendar (schedule.html).
 *
 * Everyone with the link adds their name and taps the days they are free; the
 * days that suit the most people are shaded darkest and listed as Best days.
 * No account is needed. Rows live in public.availability (see the end of
 * supabase/schema.sql) and are read and written straight through PostgREST
 * with the publishable key, so this page loads no client library.
 *
 * Which row is "you" is remembered per browser. On another device, tapping
 * your name in the list makes that row yours again.
 *
 * ?g=<name> keeps a separate calendar, so one page serves any number of groups.
 */

import { applyStoredTheme, createToaster } from './lib/ui.js';
import { mountPageSettings } from './lib/page-settings.js';
import { registerServiceWorker, reloadOntoNewBuild } from './lib/pwa.js';
import { noteIfUpdated } from './lib/update-notice.js';
import { mountSiteFooter } from './lib/site-footer.js';
import { SITE, SUPABASE_URL, SUPABASE_KEY } from './config.js';

applyStoredTheme();
const toast = createToaster(document.body);

/* ---------- small helpers ---------- */

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const fmtLong = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const fmtShort = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtMonth = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

const now = new Date();
const todayKey = keyOf(now.getFullYear(), now.getMonth(), now.getDate());

/* Which calendar: ?g=fall-trip, folded to the shape the database accepts. */
const CAL = (() => {
  const raw = new URLSearchParams(location.search).get('g') || '';
  const clean = raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return clean || 'main';
})();
const MINE_KEY = `halfstop.schedule.${CAL}.id`;

function remembered() { try { return localStorage.getItem(MINE_KEY) || null; } catch { return null; } }
function remember(id) { try { id ? localStorage.setItem(MINE_KEY, id) : localStorage.removeItem(MINE_KEY); } catch { /* private mode */ } }

/* ---------- the database ---------- */

const API = SUPABASE_URL ? `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/availability` : '';

function headers(extra = {}) {
  const h = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...extra };
  // A legacy anon key is a JWT and goes in Authorization too; a publishable
  // sb_publishable_ key must not.
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SUPABASE_KEY}`;
  return h;
}

async function call(url, init = {}) {
  const res = await fetch(url, { ...init, headers: headers(init.headers) });
  if (!res.ok) throw new Error(`${res.status} ${await res.text().catch(() => '')}`.trim());
  return res.status === 204 ? null : res.json();
}

const cleanRow = (r) => ({
  id: String(r.id),
  name: typeof r.name === 'string' ? r.name.slice(0, 40) : '',
  dates: new Set((Array.isArray(r.dates) ? r.dates : []).filter((k) => typeof k === 'string' && KEY_RE.test(k))),
});

const fetchRows = () => call(`${API}?cal=eq.${encodeURIComponent(CAL)}&select=id,name,dates&order=name.asc`)
  .then((rows) => rows.map(cleanRow));

/* ---------- state ---------- */

let view = { y: now.getFullYear(), m: now.getMonth() };
let rows = [];                 // everyone, as last read
let myId = remembered();
let me = { name: '', dates: new Set() };
let focusKey = null;
let loaded = false, dirty = false, saving = false, again = false, timer = null;

const named = (p) => p.name.trim() || p.dates.size;

function everyone() {
  const list = rows.filter((r) => r.id !== myId && named(r)).map((r) => ({ ...r, mine: false }));
  if (named(me)) list.push({ id: myId || 'me', name: me.name.trim() || 'You', dates: me.dates, mine: true });
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

function counts(people) {
  const c = new Map();
  for (const p of people) for (const k of p.dates) if (k >= todayKey) c.set(k, (c.get(k) || 0) + 1);
  return c;
}

/* ---------- drawing ---------- */

function drawCalendar(people, c) {
  const total = people.length;
  $('sched-month').textContent = fmtMonth.format(new Date(view.y, view.m, 1));
  $('sched-prev').disabled = view.y === now.getFullYear() && view.m === now.getMonth();
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  let html = '<div class="sched-day is-blank"></div>'.repeat(first);
  for (let d = 1; d <= days; d++) {
    const k = keyOf(view.y, view.m, d);
    const past = k < todayKey;
    const n = c.get(k) || 0;
    const share = total ? n / total : 0;
    const mine = me.dates.has(k) && !past;
    const cls = ['sched-day'];
    if (mine) cls.push('is-mine');
    if (k === todayKey) cls.push('is-today');
    if (k === focusKey) cls.push('is-focus');
    if (share > .55 && !past) cls.push('is-hot');
    const style = !past && n ? ` style="background:color-mix(in srgb,var(--clay) ${Math.round(15 + share * 85)}%,var(--surface))"` : '';
    const label = `${fmtLong.format(parseKey(k))}. ${n} of ${total} free.${mine ? ' You picked this day.' : ''}`;
    html += `<button type="button" class="${cls.join(' ')}" data-k="${k}"${past ? ' disabled' : ''}${style} aria-pressed="${mine}" aria-label="${esc(label)}">`
      + `<span class="n">${d}</span><span class="c">${!past && n ? `${n}/${total}` : ''}</span></button>`;
  }
  $('sched-days').innerHTML = html;
}

function drawBest(people, c) {
  const total = people.length;
  const top = [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
  $('sched-best').innerHTML = top.length
    ? top.map(([k, n]) => `<li><button type="button" data-k="${k}"><span class="d">${esc(fmtShort.format(parseKey(k)))}</span>`
      + `<span class="sched-bar" aria-hidden="true"><i style="width:${Math.round((n / total) * 100)}%"></i></span>`
      + `<span class="k">${n} of ${total}</span></button></li>`).join('')
    : '<li><p class="sched-empty">No days picked yet. Tap days on the calendar to start.</p></li>';
}

const tag = (p) => (p.mine ? '<span class="sched-tag">you</span>' : '');

function drawDay(people) {
  if (!focusKey) {
    $('sched-day-title').textContent = 'Pick a day';
    $('sched-day-sub').textContent = 'Tap any day to see who’s free.';
    $('sched-day-who').innerHTML = '';
    return;
  }
  const free = people.filter((p) => p.dates.has(focusKey));
  const busy = people.filter((p) => !p.dates.has(focusKey));
  $('sched-day-title').textContent = fmtLong.format(parseKey(focusKey));
  $('sched-day-sub').textContent = people.length ? `${free.length} of ${people.length} free` : 'Nobody has responded yet.';
  $('sched-day-who').innerHTML = free.map((p) => `<li><span class="sched-dot"></span>${esc(p.name)}${tag(p)}</li>`).join('')
    + busy.map((p) => `<li class="is-busy"><span class="sched-dot"></span>${esc(p.name)}${tag(p)}</li>`).join('');
}

function drawPeople(people) {
  $('sched-people').innerHTML = people.length
    ? people.map((p) => {
      const n = [...p.dates].filter((k) => k >= todayKey).length;
      return `<li><span>${esc(p.name)}${tag(p)}</span><span class="k">${n} ${n === 1 ? 'day' : 'days'}</span></li>`;
    }).join('')
    : '<li><p class="sched-empty">No one yet. Be the first.</p></li>';
}

function drawPicker() {
  const others = rows.filter((r) => r.name.trim()).sort((a, b) => a.name.localeCompare(b.name));
  $('sched-pick').hidden = !loaded || !others.length;
  $('sched-chips').innerHTML = others.map((r) =>
    `<button type="button" class="sched-chip" data-id="${esc(r.id)}" aria-pressed="${r.id === myId}">${esc(r.name)}</button>`).join('');
  $('sched-new').hidden = !myId;
}

function draw() {
  const people = everyone();
  const c = counts(people);
  drawCalendar(people, c);
  drawBest(people, c);
  drawDay(people);
  drawPeople(people);
  drawPicker();
}

function status(text, tone = '') {
  const node = $('sched-status');
  node.textContent = text;
  node.className = `sched-status${tone ? ` is-${tone}` : ''}`;
}

/* ---------- becoming someone ---------- */

function become(row) {
  myId = row ? row.id : null;
  remember(myId);
  me = row ? { name: row.name, dates: new Set(row.dates) } : { name: '', dates: new Set() };
  $('sched-name').value = me.name;
  dirty = false;
  draw();
}

/* ---------- saving ---------- */

function queueSave() {
  dirty = true;
  if (!API) return;
  if (!me.name.trim()) { status('Add your name so the group knows whose days these are.', 'warn'); return; }
  if (!loaded) { status('Still loading the group’s days…'); return; }
  status('Saving…');
  clearTimeout(timer);
  timer = setTimeout(save, 700);
}

async function save() {
  if (saving) { again = true; return; }
  saving = true; again = false;
  const body = { name: me.name.trim().slice(0, 40), dates: [...me.dates].filter((k) => KEY_RE.test(k)).sort() };
  try {
    if (!myId) {
      // Typed a name that is already on the list: that is almost always the
      // same person on a new device, so carry on with their row, keeping the
      // days from both.
      const same = rows.find((r) => r.name.trim().toLowerCase() === body.name.toLowerCase());
      if (same) {
        myId = same.id; remember(myId);
        for (const k of same.dates) me.dates.add(k);
        body.dates = [...me.dates].sort();
      }
    }
    if (myId) {
      const out = await call(`${API}?id=eq.${encodeURIComponent(myId)}`, {
        method: 'PATCH', body: JSON.stringify(body), headers: { Prefer: 'return=representation' },
      });
      if (!out?.length) { myId = null; remember(null); again = true; return; } // the row is gone: add it afresh
    } else {
      const [made] = await call(API, {
        method: 'POST', body: JSON.stringify({ ...body, cal: CAL }), headers: { Prefer: 'return=representation' },
      });
      myId = String(made.id); remember(myId);
    }
    const i = rows.findIndex((r) => r.id === myId);
    const fresh = { id: myId, name: body.name, dates: new Set(body.dates) };
    if (i >= 0) rows[i] = fresh; else rows.push(fresh);
    if (!again) { dirty = false; status('Saved. Everyone with the link can see your days.', 'ok'); }
    draw();
  } catch (error) {
    console.warn('schedule: save failed', error);
    status('Could not save just now. Tap a day again to retry.', 'warn');
  } finally {
    saving = false;
    if (again) save();
  }
}

/* ---------- reading ---------- */

async function refresh() {
  if (!API) return;
  try {
    rows = await fetchRows();
  } catch (error) {
    console.warn('schedule: load failed', error);
    if (!loaded) status('Could not reach the shared calendar. Check your connection and reload.', 'warn');
    return;
  }
  const firstLoad = !loaded;
  loaded = true;
  const mine = myId && rows.find((r) => r.id === myId);
  if (myId && !mine && !dirty) { myId = null; remember(null); }
  if (mine && !dirty && !saving) {
    me = { name: mine.name, dates: new Set(mine.dates) };
    if (document.activeElement !== $('sched-name')) $('sched-name').value = me.name;
  }
  if (firstLoad) {
    if (dirty && me.name.trim()) queueSave();
    else if (mine) status(`Welcome back, ${mine.name}. Your ${mine.dates.size} ${mine.dates.size === 1 ? 'day is' : 'days are'} checked below: tap any day to change it.`, 'ok');
    else status('Type your name, then tap the days you are free.');
  }
  draw();
}

/* ---------- events ---------- */

$('sched-days').addEventListener('click', (event) => {
  const button = event.target.closest('button.sched-day');
  if (!button || button.disabled) return;
  const k = button.dataset.k;
  focusKey = k;
  if (!me.name.trim()) {
    status('Type your name first, then tap your free days.', 'warn');
    $('sched-name').focus();
    draw();
    return;
  }
  if (me.dates.has(k)) me.dates.delete(k); else me.dates.add(k);
  draw();
  $('sched-days').querySelector(`[data-k="${k}"]`)?.focus();
  queueSave();
});

$('sched-best').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-k]');
  if (!button) return;
  focusKey = button.dataset.k;
  const d = parseKey(focusKey);
  view = { y: d.getFullYear(), m: d.getMonth() };
  draw();
});

$('sched-chips').addEventListener('click', (event) => {
  const chip = event.target.closest('button[data-id]');
  if (!chip) return;
  const row = rows.find((r) => r.id === chip.dataset.id);
  if (!row) return;
  become(row);
  status(`Editing ${row.name}’s days. Tap any day to add or remove it.`, 'ok');
});

$('sched-new').addEventListener('click', () => {
  become(null);
  status('Type your name, then tap the days you are free.');
  $('sched-name').focus();
});

$('sched-prev').addEventListener('click', () => { view.m -= 1; if (view.m < 0) { view.m = 11; view.y -= 1; } draw(); });
$('sched-next').addEventListener('click', () => { view.m += 1; if (view.m > 11) { view.m = 0; view.y += 1; } draw(); });

$('sched-name').addEventListener('input', (event) => { me.name = event.target.value; draw(); queueSave(); });
$('sched-form').addEventListener('submit', (event) => { event.preventDefault(); $('sched-name').blur(); });

$('sched-clear').addEventListener('click', () => {
  if (!me.dates.size) return;
  me.dates.clear();
  draw();
  queueSave();
});

$('sched-share').addEventListener('click', async () => {
  const link = new URL('schedule.html', SITE.url);
  if (CAL !== 'main') link.searchParams.set('g', CAL);
  try {
    await navigator.clipboard.writeText(link.href);
    toast('Link copied. Send it to the group.');
  } catch {
    toast(`Copy this link: ${link.href}`, { timeout: 12000 });
  }
});

// Others' changes arrive on a gentle poll, and at once when the tab comes back.
setInterval(() => { if (!document.hidden) refresh(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

/* ---------- start ---------- */

draw();
if (!API) status('The shared calendar is not set up on this copy of the site.', 'warn');
else refresh();

/* ---------- the site's chrome, as on every other page ---------- */

const { account } = mountPageSettings({ toast });
registerServiceWorker({ onUpdate: reloadOntoNewBuild });
noteIfUpdated();
for (const node of document.querySelectorAll('#brand-name')) node.textContent = SITE.name;
const parentName = SITE.parent?.name || '';
for (const node of document.querySelectorAll('#brand-parent')) {
  node.textContent = parentName;
  node.hidden = !parentName;
}
mountSiteFooter({ account });
