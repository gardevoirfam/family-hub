// Parent controls for the kids' planner: recent ticks (take stars back), habit
// check, catch up on late chores, and each kid's time and list settings.
import { esc, avatar } from '../ui.js';
import { addDays, startOfDay, fmt } from '../dates.js';
import { taskView, uniqueTasks, lateLabel, habitGoal } from '../points.js';
import { LEVELS, ESCALATE_STEPS, itemSettings, choreKey, habitKey, habitNow, habitNote, dayTime, clockAP, fmtMins } from '../planner.js';

// Point changes that aren't ticks (spending, parent changes, take-backs).
const NOT_TICKS = /^(Claimed|Returned|Reward|Streak save|Parent adjustment|Taken back)\b/;
export const TAKEN = 'Taken back: ';

const whoChip = p => `<span class="pp-who" style="background:${p.soft};color:${p.color}">${esc(p.name)}</span>`;
const dayLabel = d => (startOfDay(d).getTime() === startOfDay().getTime() ? `Today ${fmt.time(d)}` : `${fmt.weekday(d)} ${fmt.shortDate(d)}`);

// Ticks from the last 7 days, newest first, each marked if its stars were
// already taken back (a later "Taken back: <same reason>" entry).
export function recentTicks(entries, kids) {
  const ids = kids.map(k => k.id);
  const since = addDays(startOfDay(), -7);
  const mine = (entries || []).filter(e => ids.includes(e.personId) && e.at && e.at >= since);
  const takes = mine.filter(e => (e.reason || '').startsWith(TAKEN));
  const ticks = mine.filter(e => e.delta > 0 && !NOT_TICKS.test(e.reason || ''))
    .sort((a, b) => a.at - b.at);
  const used = new Set();
  for (const t of ticks) {
    const back = takes.find(x => !used.has(x) && x.personId === t.personId && x.reason === TAKEN + t.reason && x.at >= t.at);
    if (back) { used.add(back); t.taken = true; }
  }
  return ticks.reverse().slice(0, 25);
}

function ticksSection(kids, entries) {
  if (!entries) return '<section class="stack" style="gap:10px"><h3>Recent ticks · both kids</h3><p class="note">Loading…</p></section>';
  const byId = new Map(kids.map(k => [k.id, k]));
  const list = recentTicks(entries, kids);
  return `
    <section class="stack" style="gap:10px">
      <h3>Recent ticks · both kids</h3>
      <p class="note" style="font-size:15px">Honor system: every tick gives its stars right away. If something wasn't really done, take the stars back here.</p>
      ${list.length ? list.map(e => {
        const p = byId.get(e.personId);
        return `
          <div class="adjust ${e.taken ? 'pp-taken' : ''}">
            ${whoChip(p)}
            <div class="claim-body" style="flex:1"><b>${esc(e.reason)}</b><span>${esc(dayLabel(e.at))} · ${e.taken ? `${e.delta} ${e.delta === 1 ? 'star' : 'stars'} taken back` : `+${e.delta} ${e.delta === 1 ? 'star' : 'stars'}`}</span></div>
            ${e.taken ? '' : `<button type="button" class="btn-outline small" data-action="take-back" data-id="${esc(e.id)}">Take back stars</button>`}
          </div>`;
      }).join('') : '<p class="note" style="font-size:15px">No ticks in the last 7 days.</p>'}
    </section>`;
}

const HS = {
  met: ['Goal met', '#DCFCE7', '#14532D'], ok: ['On track', '#F4F6F9', '#36404D'],
  warning: ['Needs make-up day', '#FEF3C7', '#78350F'], critical: ['Critical', '#B42318', '#FFFFFF'],
  missed: ['Red alert: goal missed', '#7F1D1D', '#FFFFFF']
};
const ORDER = { missed: 0, critical: 1, warning: 2, ok: 3, met: 4 };

function habitCheckSection(kids, habits, today) {
  const rows = [];
  for (const k of kids) {
    for (const h of habits.filter(x => x.personId === k.id && habitGoal(x) > 0)) {
      const s = habitNow(h, today);
      rows.push({ k, h, s });
    }
  }
  if (!rows.length) return '';
  rows.sort((a, b) => ORDER[a.s.key] - ORDER[b.s.key]);
  return `
    <section class="stack" style="gap:10px">
      <h3>Habit check · both kids</h3>
      <p class="note" style="font-size:15px">Only parents see these. The kids see their week and decide for themselves.</p>
      ${rows.map(({ k, h, s }) => `
        <div class="adjust">
          ${whoChip(k)}
          <div class="claim-body" style="flex:1"><b>${esc(h.name)}</b><span>${s.count} of ${s.goal} days · ${esc(habitNote(s, h))}</span></div>
          <span class="pp-chip" style="background:${HS[s.key][1]};color:${HS[s.key][2]}">${HS[s.key][0]}</span>
        </div>`).join('')}
    </section>`;
}

function catchUpSection(kids, tasks, now) {
  const ids = kids.map(k => k.id);
  const late = uniqueTasks(tasks.map(t => taskView(t, now)))
    .filter(t => t.overdue && t.personIds.some(id => ids.includes(id)))
    .sort((a, b) => a.due - b.due);
  const byId = new Map(kids.map(k => [k.id, k]));
  return `
    <section class="stack" style="gap:10px">
      <h3>Catch up · late chores</h3>
      <p class="note" style="font-size:15px">For chores the kids did but forgot to tick: full stars, no late penalty. Skip removes it with no stars. Habits are in the grid further down.</p>
      ${late.length ? late.map(t => {
        const who = t.personIds.map(id => byId.get(id)).filter(Boolean);
        const buttons = t.onlyOne && who.length > 1
          ? who.map(p => `<button type="button" class="btn-approve" data-action="catch-done" data-id="${esc(t.id)}" data-person="${esc(p.id)}">${esc(p.name)} did it</button>`).join('')
          : `<button type="button" class="btn-approve" data-action="catch-done" data-id="${esc(t.id)}">Done</button>`;
        return `
          <div class="adjust claim-flex">
            <div class="claim-flex-top">
              ${who.map(whoChip).join('')}
              <div class="claim-body" style="flex:1"><b>${esc(t.title)} <span class="late-badge">${esc(lateLabel(t, now))}</span></b><span>Was due ${esc(fmt.weekday(t.due))} ${esc(fmt.time(t.due))} · +${t.points}${who.length > 1 && !t.onlyOne ? ' each' : ''}</span></div>
            </div>
            <div class="claim-flex-top" style="justify-content:flex-end;flex-wrap:wrap">
              <button type="button" class="btn-outline small" data-action="catch-skip" data-id="${esc(t.id)}" data-title="${esc(t.title)}">Skip it</button>
              ${buttons}
            </div>
          </div>`;
      }).join('') : '<p class="note" style="font-size:15px">Nothing late right now.</p>'}
    </section>`;
}

const TIME_ROWS = [
  { k: 'from', label: 'School days from', step: 15, fmt: clockAP },
  { k: 'target', label: 'Try to be done by', step: 15, fmt: clockAP },
  { k: 'buffer', label: 'Get ready before activities', step: 5, fmt: v => `${v} min` },
  { k: 'weekend', label: 'Weekend time bank', step: 15, fmt: fmtMins },
  { k: 'planBy', label: 'Plan the day by (for stars)', step: 15, fmt: clockAP },
  { k: 'planStars', label: 'Stars for planning', step: 1, fmt: v => `+${v}` }
];

function stepper(action, data, label, text) {
  return `
    <div class="pp-step">
      <button type="button" class="step" data-action="${action}" ${data} data-delta="-1" aria-label="Less: ${esc(label)}">−</button>
      <b>${esc(text)}</b>
      <button type="button" class="step" data-action="${action}" ${data} data-delta="1" aria-label="More: ${esc(label)}">+</button>
    </div>`;
}

// Chores (one per chore, shared ones once) and habits for one kid.
export function kidItems(kid, tasks, habits, people) {
  const seen = new Map();
  for (const t of tasks) {
    if (!t.personIds.includes(kid.id) || t.removedAt) continue;
    const key = choreKey(t);
    if (!seen.has(key)) seen.set(key, t);
  }
  const name = id => (people.find(p => p.id === id) || {}).name;
  const chores = [...seen.entries()].map(([key, t]) => {
    const others = t.personIds.filter(id => id !== kid.id).map(name).filter(Boolean);
    return { key, kind: 'chore', title: t.title, sub: `Chore · +${t.points}` + (others.length ? ` · shared with ${others.join(' and ')}` : '') };
  }).sort((a, b) => a.title.localeCompare(b.title));
  const hs = habits.filter(h => h.personId === kid.id)
    .map(h => ({ key: habitKey(h), kind: 'habit', title: h.name, sub: 'Habit · the kid picks the days' }));
  return [...chores, ...hs];
}

function settingsSection({ kids, kid, settings, tasks, habits, people, events }) {
  if (!kid) return '';
  const tabs = kids.map(k => `
    <button type="button" class="picker" data-action="planner-kid" data-id="${esc(k.id)}" aria-pressed="${k.id === kid.id}"
      style="${k.id === kid.id ? `background:${k.soft};border-color:${k.color}` : ''}">${avatar(k, 36)}<span class="picker-text"><b>${esc(k.name)}</b></span></button>`).join('');
  const t = settings.time;
  const timeRows = TIME_ROWS.map(r => `
    <div class="adjust"><span class="adjust-name" style="font-size:16px">${r.label}</span>${stepper('planner-time', `data-k="${r.k}" data-step="${r.step}"`, r.label, r.fmt(t[r.k]))}</div>`).join('');
  const days = [...Array(7)].map((_, i) => addDays(startOfDay(), i));
  const week = days.map(d => {
    const dt = dayTime({ today: d, events, personId: kid.id, time: t });
    const why = dt.weekend ? 'Weekend' : dt.events.length ? dt.events.map(e => `${e.title} ${clockAP(e.start)}`).join(', ') : `${clockAP(t.from)} to ${clockAP(t.target)}`;
    return `<div class="pp-day"><b>${fmt.weekday(d)}</b><span>${esc(fmtMins(dt.limit))}</span><small>${esc(why)}</small></div>`;
  }).join('');
  const items = kidItems(kid, tasks, habits, people).map(it => {
    const s = itemSettings(settings, it.key, it.kind, it.title);
    const levels = `
      <div class="pp-levels" role="group" aria-label="Priority">
        ${LEVELS.map((l, i) => it.kind === 'habit' && i === 0 ? '' : `<button type="button" class="pp-level ${s.level === i ? 'on' : ''} lv${i}" data-action="planner-level" data-key="${esc(it.key)}" data-level="${i}" aria-pressed="${s.level === i}">${l.name}</button>`).join('')}
      </div>`;
    const escText = s.esc ? `Moves up to High after ${s.esc} ${s.esc === 1 ? 'day' : 'days'} not done` : 'Never moves up on its own';
    return `
      <div class="adjust claim-flex">
        <div class="claim-flex-top"><div class="claim-body" style="flex:1"><b>${esc(it.title)}</b><span>${esc(it.sub)}</span></div>
          ${stepper('planner-mins', `data-key="${esc(it.key)}"`, `minutes for ${it.title}`, `${s.mins} min`)}</div>
        ${levels}
        ${it.kind === 'chore' ? `<button type="button" class="btn-outline small pp-esc" data-action="planner-esc" data-key="${esc(it.key)}">${esc(escText)}</button>` : ''}
      </div>`;
  }).join('');
  return `
    <section class="stack" style="gap:10px">
      <h3>Planner settings</h3>
      <p class="note" style="font-size:15px">Time rules are the same for both kids. Each kid's task time is worked out from the calendar every day. Shared chores (pets, plants) change for both kids.</p>
      <div class="pickers" style="margin-bottom:0">${tabs}</div>
      <h3 style="font-size:16px">Time</h3>
      ${timeRows}
      <h3 style="font-size:16px">${esc(kid.name)}'s next 7 days</h3>
      <div class="pp-week">${week}</div>
      <p class="note" style="font-size:14px">Activities count for a kid when the calendar event names them, or names no one.</p>
      <h3 style="font-size:16px">${esc(kid.name)}'s chores and habits</h3>
      <p class="note" style="font-size:14px">${LEVELS.map(l => `${l.name}: ${l.note}`).join(' ')} Habits and chores the kid adds for today keep their level. Habits are Medium unless set Low or Optional; Medium habits come before every chore.</p>
      ${items || '<p class="note">Nothing yet.</p>'}
    </section>`;
}

export function plannerParentSections({ people, kids, plannerKid, settings, tasks, habits, events, logEntries, now }) {
  if (!kids.length) return { top: '', bottom: '' };
  const kid = kids.find(k => k.id === plannerKid) || kids[0];
  const today = startOfDay(now);
  return {
    top: ticksSection(kids, logEntries) + habitCheckSection(kids, habits, today) + catchUpSection(kids, tasks, now),
    bottom: settingsSection({ kids, kid, settings, tasks, habits, people, events })
  };
}
