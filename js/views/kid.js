// A kid's page: plan the day (pick habits, see the day, start the list), then
// work the list with a countdown. See js/planner.js for the rules.
import { esc, avatar, icons } from '../ui.js';
import { addDays, dayKey, fmt } from '../dates.js';
import { taskView, weekStart, weeklyPoints } from '../points.js';
import { sortTasks } from './person.js';
import {
  LEVELS, minuteOf, atMinute, clockAP, fmtMins, dayTime, timeLeft, buildList, layoutDay,
  planWarnings, lockState, habitWeek, isUsualDay, usualLabel
} from '../planner.js';

const check = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const lock = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#5B6676" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const noteIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>';

// Level chip colors: High, Medium, Low, Optional.
const LV = [['#FEE2E2', '#991B1B'], ['#FFEDD5', '#9A3412'], ['#E6EBF1', '#36404D'], ['#EDE9FE', '#5B21B6']];
const light = p => `color-mix(in srgb, ${p.color} 28%, #FFFFFF)`;

// Everything the page needs, worked out once per render.
export function kidModel({ person: p, people, tasks, habits, events, settings, plan, yesterdayPlan, now, today, dayStart, dayEnd }) {
  const time = settings.time;
  const nowMin = minuteOf(now);
  const sections = sortTasks(tasks.map(t => taskView(t, now)), dayStart, dayEnd);
  const chores = [...sections.late, ...sections.stale, ...sections.today];
  // Habits and chores moved off yesterday's list start out picked today.
  const carried = (yesterdayPlan && yesterdayPlan.moved || []).map(k => (k.startsWith('habit:') ? k.slice(6) : k));
  const picked = plan && Array.isArray(plan.picked) ? plan.picked : carried;
  const moved = plan && Array.isArray(plan.moved) ? plan.moved : [];
  const started = !!(plan && plan.startedAt);
  const phase = started && !plan.planning ? 'work' : 'plan';
  const { items, moved: movedItems, options } = buildList({ person: p, people, chores, habits, picked, moved, settings, today, now, dayStart, dayEnd });
  const dt = dayTime({ today, events, personId: p.id, time, startAt: nowMin });
  const planDt = dt;
  const startMin = dt.weekend ? dt.from : Math.max(time.from, nowMin);
  // Weekends: a time bank of `weekend` minutes, used up by the minutes of
  // what's done, and never more than the free time left before the latest time.
  const doneMins = items.filter(i => i.done).reduce((n, i) => n + i.mins, 0);
  const bank = Math.max(0, time.weekend - doneMins);
  const cap = dt.weekend ? Math.min(bank, dt.free) : Infinity;
  const layout = layoutDay(items, planDt, startMin, cap);
  const counted = items.filter(i => i.level <= 2);
  const doneCount = counted.filter(i => i.done).length;
  return { time, nowMin, sections, items, options, movedItems, picked, moved, phase, started, dt, planDt, startMin, layout, counted, doneCount, bank, cap };
}

function header(p, m, dt, dateLabel) {
  const pct = m.counted.length ? Math.round(m.doneCount / m.counted.length * 100) : 0;
  return `
    <header class="person-head k-head" style="background:${p.soft}">
      <div class="k-ring" role="img" aria-label="${m.doneCount} of ${m.counted.length} done today"
        style="background:conic-gradient(${p.color} ${pct}%, #FFFFFF 0)">
        <div><b>${m.doneCount}/${m.counted.length}</b><small>DONE</small></div>
      </div>
      <div style="flex:1;min-width:220px">
        <h1>${esc(p.name)}'s plan for today</h1>
        <div class="person-sub">${esc(dateLabel)} · ${esc(dt.label)}</div>
      </div>
      <div class="stat"><small>${icons.star}MY STARS</small><b>${p.points}</b></div>
    </header>`;
}

// ---- Plan my day -----------------------------------------------------------

function calendar(p, m, today) {
  const { planDt: dt, layout, time } = m;
  const weekend = dt.weekend;
  const R0 = weekend ? 540 : 900;
  const R1 = Math.max(weekend ? 1200 : 1230, time.to + 30);
  const H = weekend ? 660 : 560;
  const pxm = H / (R1 - R0);
  const Y = x => Math.round((Math.min(R1, Math.max(R0, x)) - R0) * pxm);
  const box = (start, end, cls, title, sub, style = '') => {
    if (end <= R0 || start >= R1) return '';
    const h = Math.max(24, Y(end) - Y(start) - 2);
    return `<div class="k-block ${cls}" style="top:${Y(start)}px;height:${h}px;${style}"><b>${esc(title)}</b>${h >= 40 ? `<span>${esc(sub)}</span>` : ''}</div>`;
  };
  const hours = [];
  for (let x = Math.ceil(R0 / 60) * 60; x <= R1; x += 60) hours.push(`<div class="k-hour" style="top:${Y(x)}px"><span>${clockAP(x).replace(':00', '')}</span></div>`);
  const shades = dt.segments.filter(s => s.kind === 'extra')
    .map(s => `<div class="k-shade" style="top:${Y(s.start)}px;height:${Y(s.end) - Y(s.start)}px"></div>`).join('');
  const evs = dt.events.map(e => box(e.start, e.end, 'event', e.title, `${clockAP(e.start)} to ${clockAP(e.end)}`)).join('')
    + dt.segments.filter(s => s.kind === 'prep').map(s => box(s.start, s.end, 'prep', 'Get ready', `${clockAP(s.start)} to ${clockAP(s.end)}`)).join('');
  const planned = layout.blocks.map(b => {
    const title = (b.more ? 'More: ' : '') + (b.chore && b.items.length > 1 ? `${b.items.length} chores` : b.items[0].title);
    const sub = `${clockAP(b.start)} to ${clockAP(b.end)}` + (b.chore && b.items.length > 1 ? ' · ' + b.items.map(i => i.title).join(', ') : '');
    return box(b.start, b.end, b.chore ? 'chore' : 'habit', title, sub, b.chore ? '' : `background:${p.soft};border-color:${light(p)};color:${p.color}`);
  }).join('');
  const lines = [];
  if (!weekend) {
    lines.push({ at: time.target, label: `Aim to be done ${clockAP(time.target)}`, cls: 'target', style: `border-color:${p.color};color:${p.color}` });
  }
  lines.push({ at: time.to, label: `Latest ${clockAP(time.to)}`, cls: 'latest', style: '' });
  if (m.nowMin > R0 && m.nowMin < R1) lines.push({ at: m.nowMin, label: `Now ${clockAP(m.nowMin)}`, cls: 'now', style: '' });
  const aria = dt.events.map(e => `${e.title} ${clockAP(e.start)} to ${clockAP(e.end)}`)
    .concat(layout.blocks.map(b => `${b.items.map(i => i.title).join(', ')} ${clockAP(b.start)} to ${clockAP(b.end)}`)).join('; ');
  return `
    <div class="k-cal" style="height:${H}px" role="img" aria-label="${esc('My day: ' + (aria || 'nothing planned yet'))}">
      ${hours.join('')}${shades}${evs}${planned}
      ${lines.map(l => `<div class="k-line ${l.cls}" style="top:${Y(l.at)}px;${l.style}"><span>${esc(l.label)}</span></div>`).join('')}
    </div>`;
}

function habitPlanner(p, habits, m, today) {
  if (!habits.length) return '<div class="empty">No habits yet.</div>';
  const monday = weekStart(today);
  const week = [...Array(7)].map((_, i) => addDays(monday, i));
  const todayKey = dayKey(today);
  const ti = week.findIndex(d => dayKey(d) === todayKey);
  const outline = `border-color:${p.color}`;
  const head = week.map((d, i) => `<div class="k-wd ${i === ti ? 'today' : ''}" style="${i === ti ? `${outline};color:${p.color};background:${p.soft}` : ''}">${i === ti ? 'Today' : fmt.weekday(d).charAt(0)}</div>`).join('');
  const rows = habits.map((h, r) => {
    const w = habitWeek(h, today);
    const picked = m.picked.includes(h.id);
    const last = r === habits.length - 1;
    const cells = week.map((d, i) => {
      const key = dayKey(d);
      const done = !!h.days[key];
      const isToday = i === ti;
      const future = i > ti;
      const usual = isUsualDay(h, d);
      const can = w.todayOk || done;
      const col = isToday ? `k-col today ${last ? 'last' : ''}` : 'k-col';
      const colStyle = isToday ? `${outline};background:${p.soft}` : '';
      if (isToday) {
        const added = picked && !done;
        const label = done ? `${h.name}: done today` : added ? `${h.name}: added for today, tap to remove` : `${h.name}: tap to add for today`;
        const look = done ? `background:${p.color};border-color:${p.color};color:#FFFFFF`
          : added ? `background:${light(p)};border-color:${p.color};color:${p.color}` : `border-color:${light(p)}`;
        return `<div class="${col}" style="${colStyle}"><button type="button" class="k-cell" ${done || !can ? 'disabled' : ''}
          data-action="pick-habit" data-id="${esc(h.id)}" aria-pressed="${picked || done}" aria-label="${esc(label)}" style="${look}">${done ? check(18) : added ? 'Added' : ''}</button></div>`;
      }
      const cls = done ? 'done' : future ? (usual ? 'future' : 'future off') : (usual ? 'past' : 'past off');
      return `<div class="${col}"><div class="k-cell ${cls}" aria-hidden="true" style="${done ? `background:${p.color};border-color:${p.color};color:#FFFFFF` : ''}">${done ? check(18) : ''}</div></div>`;
    }).join('');
    const sub = [w.goal ? `Goal ${w.goal} days` : 'No goal, extra stars', usualLabel(h), h.bonus ? `bonus +${h.bonus}` : ''].filter(Boolean).join(' · ');
    const btn = w.doneToday ? `<span class="k-pick done">Done today</span>`
      : `<button type="button" class="k-pick" data-action="pick-habit" data-id="${esc(h.id)}" aria-pressed="${picked}" ${w.todayOk ? '' : 'disabled'}
          style="border-color:${p.color};color:${p.color};${picked ? `background:${light(p)}` : ''}">${picked ? 'Added ✓' : 'Add for today'}</button>`;
    return `
      <div class="k-hname"><b>${esc(h.name)}</b><span>${esc(sub)}</span></div>
      ${cells}
      <div class="k-count" aria-label="${esc(`${w.count}${w.goal ? ' of ' + w.goal : ''} days done this week`)}"><b>${w.count}</b>${w.goal ? `<span>/ ${w.goal}</span>` : ''}</div>
      <div>${btn}</div>`;
  }).join('');
  return `
    <div class="k-grid">
      <div></div>${head}<div class="k-wd">Done</div><div></div>
      ${rows}
    </div>
    <div class="k-legend">
      <span><i style="background:${p.color}"></i>Done</span>
      <span><i style="background:${light(p)};border:2px solid ${p.color}"></i>Added for today</span>
      <span><i class="future"></i>Days still to come</span>
    </div>`;
}

// Chores for today: High ones are always on the list; the rest the kid picks.
function chorePicker(p, m) {
  const must = m.items.filter(i => i.kind === 'chore' && i.mustDo && !i.done);
  const picked = m.items.filter(i => i.kind === 'chore' && !i.mustDo && !i.done);
  const done = m.items.filter(i => i.kind === 'chore' && i.done);
  const lv = i => `<span class="k-lv" style="background:${LV[i.level][0]};color:${LV[i.level][1]}">${LEVELS[i.level].name}</span>`;
  const row = (i, btn) => `
    <div class="k-crow ${i.mustDo ? 'high' : ''}">
      <div class="k-crow-body"><b>${esc(i.title)}</b><span class="${i.urgent ? 'late' : ''}">${esc(i.why)}</span></div>
      ${lv(i)}<span class="k-mins">${i.mins} min</span>${btn}
    </div>`;
  const pickBtn = (i, on) => `<button type="button" class="k-pick" data-action="pick-chore" data-key="${esc(i.key)}" aria-pressed="${on}"
      aria-label="${esc(`${i.title}: ${on ? 'added for today, tap to remove' : 'tap to add for today'}`)}"
      style="border-color:${p.color};color:${p.color};${on ? `background:${light(p)}` : ''}">${on ? 'Added ✓' : 'Add for today'}</button>`;
  const sorted = [...picked.map(i => [i, true]), ...m.options.map(i => [i, false])].sort((a, b) =>
    a[0].rank[0] - b[0].rank[0] || a[0].rank[1] - b[0].rank[1] || a[0].rank[2] - b[0].rank[2]);
  return `
    ${must.length ? `<div class="k-h3">MUST DO TODAY</div>${must.map(i => row(i, '<span class="k-pick done">On my list</span>')).join('')}` : ''}
    ${sorted.length ? `<div class="k-h3">PICK YOUR CHORES</div>${sorted.map(([i, on]) => row(i, pickBtn(i, on))).join('')}` : ''}
    ${done.length ? `<div class="k-chips">${done.map(i => `<span class="k-chip done">${check(14)}${esc(i.title)}</span>`).join('')}</div>` : ''}
    ${!must.length && !sorted.length && !done.length ? '<p class="note">No chores today.</p>' : ''}`;
}

function planPhase(p, m, habits, today, plan, ui) {
  const { time, layout, planDt: dt } = m;
  const planned = !!(plan && plan.startedAt);
  let star = '';
  if (time.planStars > 0) {
    star = plan && plan.planStars ? `<span class="k-star got">+${plan.planStars} for planning ✓</span>`
      : m.nowMin < time.planBy ? `<span class="k-star">Plan before ${esc(clockAP(time.planBy))}: +${time.planStars} ${time.planStars === 1 ? 'star' : 'stars'}</span>`
      : `<span class="k-star late">Plan before ${esc(clockAP(time.planBy))} for a planning star</span>`;
  }
  const room = dt.weekend ? m.cap : timeLeft(dt, m.startMin, 'list');
  const warnings = planWarnings({ habits, picked: m.picked, today, layout, dt, time, options: m.options });
  const allMet = habits.length && habits.every(h => { const w = habitWeek(h, today); return !w.goal || w.count >= w.goal; });
  const finish = layout.fit === 'over' ? `Some of it won’t fit before ${clockAP(time.to)}. See “Won’t fit today”.`
    : !layout.mins ? 'Nothing on your list yet.'
    : dt.weekend ? (layout.mins <= room ? `${fmtMins(room - layout.mins)} to spare` : `Over by ${fmtMins(layout.mins - room)}`)
    : `You’d finish around ${clockAP(layout.endAt)}` + (layout.fit === 'extra' ? ` (after ${clockAP(time.target)})` : '');
  const finishCls = layout.fit === 'over' ? 'over' : layout.fit === 'extra' ? 'extra' : 'ok';
  const pct = Math.min(100, Math.round(layout.mins / Math.max(room, 1) * 100));
  return `
    <section class="card k-step" aria-labelledby="plan-h">
      <div style="flex:1;min-width:260px">
        <h2 id="plan-h">${planned ? 'Change my plan' : 'Step 1: Plan my day'}</h2>
        <p class="note k-lede">Time for tasks today: ${esc(dt.weekend ? `${fmtMins(time.weekend)}, any time you like before ${clockAP(time.to)}` : dt.label)}. Look at your day, pick your habits and chores, then start your list.</p>
      </div>
      ${star}
    </section>
    <section class="card stack" aria-labelledby="myday-h" style="gap:14px">
      <div class="k-sec-head"><h2 id="myday-h">My day</h2>
        <span class="note">${dt.events.length ? esc(dt.events.map(e => `${e.title} ${clockAP(e.start)} to ${clockAP(e.end)}`).join(', ')) : 'Nothing on the calendar for you'}</span></div>
      ${dt.weekend ? `<div class="k-anytime-wrap"><div style="flex:1;min-width:280px">${calendar(p, m, today)}</div>
        <div class="k-anytime"><b>Any time today</b>
          <span class="note">Fit these into your free time, before ${esc(clockAP(time.to))}.</span>
          ${m.items.filter(i => !i.done && !layout.overflow.includes(i)).map(i => `<span class="k-chip ${i.mustDo ? 'high' : ''}">${esc(i.title)} · ${i.mins} min</span>`).join('') || '<span class="note">Nothing picked yet.</span>'}
        </div></div>` : calendar(p, m, today)}
      ${layout.overflow.length ? `
        <div class="k-tomorrow"><b>Won’t fit today</b>
          <span>${esc(layout.overflow.map(i => `${i.title} (${i.mins} min)`).join(', '))}. When you start, ${layout.overflow.length === 1 ? 'it moves' : 'they move'} to tomorrow’s plan.</span></div>` : ''}
    </section>
    <section class="card stack" aria-labelledby="hab-h" style="gap:14px">
      <div class="k-sec-head"><h2 id="hab-h">My habits this week</h2>
        <span class="note">${7 - ((today.getDay() + 6) % 7)} days left this week, counting today</span></div>
      <p class="note k-lede">Look at your week. Which habits will you add for today?</p>
      ${allMet ? `<div class="k-allmet">All your habit goals are done this week! Anything extra still earns stars, or enjoy the free time.</div>` : ''}
      ${habitPlanner(p, habits, m, today)}
    </section>
    <section class="card stack" aria-labelledby="chores-h" style="gap:10px">
      <div class="k-sec-head"><h2 id="chores-h">My chores today</h2>
        <span class="note">Must-do chores are already on your list. Pick the others that fit your time.</span></div>
      ${chorePicker(p, m)}
    </section>
    <section class="card stack k-summary" aria-labelledby="sum-h" style="gap:10px">
      <div class="k-sum-row">
        <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:8px">
          <h2 id="sum-h">My plan: ${esc(fmtMins(layout.mins))} of ${esc(fmtMins(room))}</h2>
          <div class="k-bar"><div style="width:${pct}%;background:${layout.mins > room ? '#DC2626' : p.color}"></div></div>
          <div class="k-finish ${finishCls}">${esc(finish)}</div>
        </div>
        <button type="button" class="k-start" data-action="start-list" style="background:${p.color}">${planned ? 'Back to my list' : 'Start my list'}</button>
      </div>
      ${ui.warnOpen && warnings.length ? `
        <div class="k-warn" role="alert">
          <b>Check your plan before you start</b>
          ${warnings.map(w => `<div class="k-warn-row ${w.tone}">${esc(w.text)}</div>`).join('')}
          <div class="k-warn-btns">
            <button type="button" class="btn-outline" data-action="close-warn">Change my plan</button>
            <button type="button" class="btn-dark" data-action="start-anyway">Start anyway</button>
          </div>
        </div>` : ''}
    </section>`;
}

// ---- Work the list ---------------------------------------------------------

function windowsMs(dt, today, kind) {
  return dt.segments.filter(s => s.kind === kind).map(s => [atMinute(today, s.start).getTime(), atMinute(today, s.end).getTime()]);
}

// The countdown's numbers at time `nowMs` (also used every second by tickCountdown).
function countdownAt(el, nowMs) {
  const list = JSON.parse(el.dataset.list || '[]');
  const extra = JSON.parse(el.dataset.extra || '[]');
  const limit = Number(el.dataset.limit) || 0;
  const work = Number(el.dataset.work) || 0;
  const left = ws => ws.reduce((n, [s, e]) => n + Math.max(0, e - Math.max(s, nowMs)), 0);
  const listLeft = left(list);
  const extraLeft = left(extra);
  const before = list.length && nowMs < list[0][0];
  let mode = listLeft > 0 ? 'list' : extraLeft > 0 && work > 0 ? 'extra' : 'out';
  const ms = mode === 'list' ? listLeft : mode === 'extra' ? extraLeft : 0;
  const secs = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(secs / 3600), mm = Math.floor(secs % 3600 / 60), sc = secs % 60;
  const pad = n => String(n).padStart(2, '0');
  const frac = mode === 'list' && limit ? Math.max(0, Math.min(1, listLeft / limit)) : mode === 'extra' ? 0.15 : 0;
  const minsLeft = ms / 60000;
  const low = mode !== 'out' && minsLeft <= 10;
  return {
    mode, before, low, frac, minsLeft,
    text: (h ? h + ':' + pad(mm) : mm) + ':' + pad(sc),
    label: mode === 'out' ? 'TIME’S UP' : before ? 'TASK TIME TODAY' : mode === 'extra' ? 'EXTRA TIME LEFT' : 'TIME LEFT',
    sand: mode === 'out' ? '#9CA3AF' : low ? '#DC2626' : mode === 'extra' || minsLeft < work ? '#F59E0B' : '#E9A23B'
  };
}

function hourglassSvg(c) {
  const f = c.frac;
  return `
    <svg class="k-hg" width="110" height="156" viewBox="0 0 120 170" role="img" aria-label="Hourglass">
      <defs>
        <clipPath id="hg-top"><polygon points="12,12 108,12 62,84 58,84"/></clipPath>
        <clipPath id="hg-bot"><polygon points="58,86 62,86 108,158 12,158"/></clipPath>
      </defs>
      <rect x="4" y="2" width="112" height="10" rx="5" fill="#1C2430"/>
      <rect x="4" y="158" width="112" height="10" rx="5" fill="#1C2430"/>
      <polygon points="12,12 108,12 62,84 58,84" fill="#FFFFFF" stroke="#1C2430" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="58,86 62,86 108,158 12,158" fill="#FFFFFF" stroke="#1C2430" stroke-width="3" stroke-linejoin="round"/>
      <rect class="hg-top" x="0" y="${12 + (1 - f) * 72}" width="120" height="${f * 72 + 1}" fill="${c.sand}" clip-path="url(#hg-top)"/>
      <rect class="hg-bot" x="0" y="${158 - (1 - f) * 72}" width="120" height="${(1 - f) * 72}" fill="${c.sand}" clip-path="url(#hg-bot)"/>
      <rect class="hg-stream" x="58.5" y="84" width="3" height="74" fill="${c.sand}" ${c.mode === 'out' || c.before ? 'style="display:none"' : ''}/>
    </svg>`;
}

// Updates the countdown in place each second (a full render runs each minute).
export function tickCountdown(root = document) {
  const el = root.querySelector('.k-countdown');
  if (!el || el.dataset.static) return;
  const c = countdownAt(el, Date.now());
  const set = (sel, text) => { const x = el.querySelector(sel); if (x && x.textContent !== text) x.textContent = text; };
  set('.k-cd-time', c.text);
  set('.k-cd-label', c.label);
  el.classList.toggle('low', c.low);
  const f = c.frac;
  const top = el.querySelector('.hg-top'), bot = el.querySelector('.hg-bot'), stream = el.querySelector('.hg-stream');
  if (top) { top.setAttribute('y', 12 + (1 - f) * 72); top.setAttribute('height', f * 72 + 1); top.setAttribute('fill', c.sand); }
  if (bot) { bot.setAttribute('y', 158 - (1 - f) * 72); bot.setAttribute('height', (1 - f) * 72); bot.setAttribute('fill', c.sand); }
  if (stream) { stream.setAttribute('fill', c.sand); stream.style.display = c.mode === 'out' || c.before ? 'none' : ''; }
}

function itemRow(it, p, { locked = false, openNotes = null } = {}) {
  const lv = it.mine ? ['#EDE9FE', '#5B21B6', 'Habit'] : [...LV[it.level], LEVELS[it.level].name];
  const label = locked ? `${it.title} is locked` : `${it.done ? 'Undo' : 'Mark done'}: ${it.title}`;
  const action = locked ? 'locked-item' : it.kind === 'chore' ? 'toggle-task' : 'toggle-habit';
  const look = it.done ? `background:${p.color};border-color:${p.color};color:#FFFFFF` : locked ? 'border-color:#E3E8EE;background:#F4F6F9' : `color:${p.color}`;
  const open = openNotes === it.id;
  const body = `
        <div class="task-title">${esc(it.title)}</div>
        <div class="task-due ${it.urgent && !it.done ? 'late' : ''}">${esc(it.why)}</div>`;
  const bodyHtml = it.notes
    ? `<button type="button" class="task-body has-notes" data-action="toggle-event" data-id="${esc(it.id)}" aria-expanded="${open}">${body}
        ${open ? `<div class="event-notes">${esc(it.notes)}</div>` : `<span class="chip note-hint">${noteIcon}How to</span>`}</button>`
    : `<div class="task-body">${body}</div>`;
  const row = `
    <div class="task k-item ${it.done ? 'done' : ''} ${locked ? 'locked' : ''} ${it.level === 0 && !it.done ? 'high' : ''}">
      <button type="button" class="check" data-action="${action}" data-id="${esc(it.id)}" data-title="${esc(it.title)}"
        aria-label="${esc(label)}" ${locked ? 'aria-disabled="true"' : ''} style="${look}">${it.done ? check(26) : locked ? lock : ''}</button>
      ${bodyHtml}
      <span class="k-lv" style="background:${lv[0]};color:${lv[1]}">${lv[2]}</span>
      <span class="k-mins">${it.mins} min</span>
      <div class="pts" style="${it.done ? '' : `background:${p.soft};color:${p.color}`}">${icons.star}+${it.pts}</div>
    </div>`;
  // Chores can be swiped away (parent PIN), like on the old page.
  if (it.kind !== 'chore') return row;
  return `<div class="task-swipe">
    <button type="button" class="task-delete" data-action="delete-task" data-id="${esc(it.id)}" data-title="${esc(it.title)}"
      aria-label="${esc(`Delete: ${it.title}`)}" tabindex="-1">${icons.trash}Delete</button>${row}</div>`;
}

function workPhase(p, m, plan, today, now, log, openNotes) {
  const { dt, items, time } = m;
  const work = items.filter(i => !i.done && i.level <= 2).reduce((n, i) => n + i.mins, 0);
  const cdEl = {
    dataset: {
      list: JSON.stringify(windowsMs(dt, today, 'list')), extra: JSON.stringify(windowsMs(dt, today, 'extra')),
      limit: String(dt.limit * 60000), work: String(work)
    }
  };
  let c = countdownAt(cdEl, now.getTime());
  const listLeft = timeLeft(dt, m.nowMin, 'list');
  let allLeft = listLeft + timeLeft(dt, m.nowMin, 'extra');
  let shown = c.mode === 'list' ? listLeft : c.mode === 'extra' ? allLeft : 0;
  if (dt.weekend) {
    // The weekend time bank goes down only as items are ticked.
    const frac = time.weekend ? m.bank / time.weekend : 0;
    const out = m.cap <= 0;
    c = { mode: out ? 'out' : 'bank', before: false, low: !out && m.cap <= 10, frac, text: fmtMins(m.bank),
      label: out ? 'TIME’S UP' : 'TIME BANK LEFT', sand: out ? '#9CA3AF' : m.cap <= 10 ? '#DC2626' : work > m.cap ? '#F59E0B' : '#E9A23B' };
    shown = allLeft = m.cap;
  }
  const seg = dt.segments.find(s => s.kind === 'list' && m.nowMin < s.end);
  const next = seg && dt.segments[dt.segments.indexOf(seg) + 1];
  const sub = dt.weekend ? (c.mode === 'out' ? 'Task time is over for today. Anything left can wait.'
      : `Use it any time today. It goes down as you tick things off. Done by ${clockAP(time.to)} (${fmtMins(dt.free)} of free time left).`)
    : c.mode === 'out' ? 'Task time is over for today. Anything left can wait.'
    : c.before ? `Task time starts at ${clockAP(seg.start)}`
    : c.mode === 'extra' ? `Extra time until ${clockAP(time.to)}`
    : dt.weekend ? 'left for your tasks today'
    : 'left for your tasks' + (seg ? ` · until ${clockAP(seg.end)}` + (next && next.kind !== 'extra' ? `, then ${next.kind === 'prep' ? 'get ready' : next.label}` : '') : '');
  let status;
  if (!work) status = ['All done!', 'good', 'Everything is done. Optional ones are for extra stars.'];
  else if (work <= shown - 10) status = ['On track', 'good', 'You have more time than work. Nice!'];
  else if (work <= shown) status = ['Tight', 'tight', 'Just enough time. Keep going!'];
  else status = ['Not enough time', 'bad', 'There’s more work than time. Do the High and Medium ones first.'];
  const workPct = Math.min(100, Math.round(work / Math.max(shown, 1) * 100));

  const first = items.filter(i => i.level <= 1);
  const rest = items.filter(i => i.level >= 2);
  const lk = lockState(items, allLeft);
  const lockText = !rest.length ? '' : lk.byDone ? 'Unlocked! The first ones are done.'
    : lk.byTime ? 'Unlocked: not enough time left for the others.' : 'Locked until the ones above are done';
  const listDone = m.counted.length > 0 && m.doneCount === m.counted.length;
  const plannedAt = plan.plannedAt || plan.startedAt;
  const plannedText = `Planned at ${fmt.time(plannedAt)}` + (plan.planStars ? ` · +${plan.planStars} ${plan.planStars === 1 ? 'star' : 'stars'} for planning` : '');
  const weekly = log ? weeklyPoints(log.entries, today, log.first) : null;
  const avg = weekly && weekly.average;
  const weekPct = weekly ? Math.min(100, Math.round(weekly.thisWeek / Math.max(1, (avg || weekly.thisWeek || 1) * 1.15) * 100)) : 0;
  const weekNote = !weekly ? '' : avg === null ? 'Stars earned since Monday.'
    : weekly.thisWeek >= avg ? `Above your weekly average of ${avg}. Great week!` : `${avg - weekly.thisWeek} more to reach your weekly average of ${avg}.`;
  const coming = m.sections.later.slice(0, 6);
  const monday = weekStart(today);
  return `
    <div class="k-step2">
      <span>Step 2: Work on my list · ${esc(plannedText)}</span>
      <button type="button" class="btn-outline small" data-action="change-plan">Change my plan</button>
    </div>
    <section class="card k-countdown ${c.low ? 'low' : ''} ${dt.weekend ? 'bank' : ''}" aria-label="Time left" ${dt.weekend ? 'data-static="1"' : ''} data-list='${cdEl.dataset.list}' data-extra='${cdEl.dataset.extra}' data-limit="${cdEl.dataset.limit}" data-work="${work}">
      ${hourglassSvg(c)}
      <div class="k-cd-main">
        <div class="k-cd-label">${c.label}</div>
        <div class="k-cd-time" role="timer">${c.text}</div>
        <div class="k-cd-sub">${esc(sub)}</div>
      </div>
      <div class="k-cd-status">
        <span class="k-status ${status[1]}">${status[0]}</span>
        <div class="k-cd-work">Tasks left: about ${esc(fmtMins(work))}</div>
        <div class="k-bar"><div style="width:${workPct}%;background:${status[1] === 'bad' ? '#DC2626' : status[1] === 'tight' ? '#F59E0B' : p.color}"></div></div>
        <div class="note">${status[2]}</div>
      </div>
    </section>
    ${listDone ? `
      <section class="card k-done" aria-label="All done">
        <div style="flex:1;min-width:240px">
          <h2>${shown > 1 ? `All done, with ${esc(fmtMins(shown))} to spare!` : 'All done for today!'}</h2>
          <p class="note k-lede">The rest of your time is free time. Want extra stars? Add a bonus habit.</p>
        </div>
        <button type="button" class="btn-dark" data-action="change-plan">Add a bonus habit</button>
      </section>` : ''}
    <section class="card stack" aria-labelledby="first-h" style="gap:12px">
      <div class="k-sec-head"><h2 id="first-h">Do these first</h2><span class="note">Any order you like. High ones are the most important.</span></div>
      ${first.length ? first.map(it => itemRow(it, p, { openNotes })).join('') : '<p class="note">Nothing here today.</p>'}
      ${rest.length ? `
        <div class="k-sec-head" style="margin-top:10px"><h3 class="k-h3">THEN LOW AND OPTIONAL</h3>
          <span class="k-lock ${lk.unlocked ? 'open' : ''}">${esc(lockText)}</span></div>
        ${rest.map(it => itemRow(it, p, { openNotes, locked: !it.done && (!lk.unlocked || (lk.byTime && it.mins > allLeft)) })).join('')}` : ''}
      ${m.options.length ? `
        <div class="k-sec-head" style="margin-top:10px"><h3 class="k-h3">OTHER CHORES YOU COULD ADD</h3>
          <button type="button" class="btn-outline small" data-action="change-plan">Change my plan</button></div>
        <div class="k-chips">${m.options.map(i => `<span class="k-chip">${esc(i.title)} · ${i.mins} min</span>`).join('')}</div>` : ''}
      ${m.movedItems.length ? `
        <div class="k-sec-head" style="margin-top:10px"><h3 class="k-h3">NOT TODAY</h3>
          <span class="note">These didn’t fit today, so they’re on tomorrow’s plan.</span></div>
        <div class="k-chips">${m.movedItems.map(i => `<span class="k-chip">${esc(i.title)} · ${i.mins} min</span>`).join('')}</div>` : ''}
    </section>
    <section class="card k-week" aria-labelledby="week-h">
      <div class="k-sec-head"><h2 id="week-h">This week</h2><span class="note">${esc(fmt.weekday(monday))} ${esc(fmt.shortDate(monday))} to ${esc(fmt.weekday(addDays(monday, 6)))} ${esc(fmt.shortDate(addDays(monday, 6)))}</span></div>
      <div class="k-week-row">
        <div class="stat" style="background:${p.soft}"><small>${icons.star}STARS THIS WEEK</small><b>${weekly ? weekly.thisWeek : '…'}</b></div>
        <div style="flex:1;min-width:200px">
          <div class="k-bar"><div style="width:${weekPct}%;background:${p.color}"></div></div>
          <p class="note k-lede" style="margin-top:8px">${esc(weekNote)}</p>
        </div>
      </div>
      ${coming.length ? `<div class="k-coming"><b>Coming up</b> ${coming.map(t => `<span class="k-chip">${esc(t.title)} · ${esc(t.due ? fmt.weekday(t.due) : 'soon')}</span>`).join('')}</div>` : ''}
    </section>`;
}

export function renderKid(args) {
  const { person: p, habits, loading, today, now, plan, log, openNotes, ui = {} } = args;
  if (loading.tasks || loading.habits || args.planLoading) {
    return `<header class="person-head" style="background:${p.soft}">${avatar(p, 72)}<h1 style="font-family:var(--display);font-size:40px">${esc(p.name)}</h1></header><div class="empty">Loading…</div>`;
  }
  const m = kidModel(args);
  const body = m.phase === 'work' ? workPhase(p, m, plan, today, now, log, openNotes) : planPhase(p, m, habits, today, plan, ui);
  return `<div class="k-page stack">${header(p, m, m.dt, fmt.longDate(today))}${body}</div>`;
}
