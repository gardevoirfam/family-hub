import { esc, avatar, icons } from '../ui.js';
import { unitAmount, claimLabel, tickedLate, lateLabel } from '../points.js';
import { startOfDay } from '../dates.js';
import { habitGrid } from './person.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Delete'];

function pinPad({ pin, pinError, hasPin, removal }) {
  if (!hasPin) {
    return `
      <div class="pin">
        <div class="pin-icon">${icons.lock}</div>
        <h2>Parents only</h2>
        <p class="note" style="max-width:400px;font-size:16px">No parent PIN has been set yet. Ask Claude to set one.</p>
        <button type="button" class="btn-outline" data-action="close-parents">Close</button>
      </div>`;
  }
  return `
    <div class="pin">
      <div class="pin-icon">${icons.lock}</div>
      <h2>Parents only</h2>
      <p class="note" style="max-width:380px;font-size:16px">${removal
        ? `Enter the PIN to delete “${esc(removal.title)}”${removal.ids.length > 1 ? ` (all ${removal.ids.length})` : ''}.`
        : 'Enter the PIN to change stars or approve rewards.'}</p>
      <div class="pin-dots" aria-label="${pin.length} of 4 digits entered">
        ${[0, 1, 2, 3].map(i => `<span class="${i < pin.length ? 'on' : ''}"></span>`).join('')}
      </div>
      ${pinError ? `<div class="form-error" role="alert">That PIN didn't match. Try again.</div>` : ''}
      <div class="keys">
        ${KEYS.map(k => `<button type="button" class="key ${k.length > 1 ? 'word' : ''}" data-action="pin-key" data-id="${k}">${k}</button>`).join('')}
      </div>
      <button type="button" class="btn-outline" data-action="close-parents">Cancel</button>
    </div>`;
}

// Pending ticks on habits that need a grown-up's OK, oldest first.
function pendingHabitTicks(habits) {
  const list = [];
  for (const h of habits) {
    for (const [day, v] of Object.entries(h.days)) if (v === 'pending') list.push({ habit: h, day });
  }
  return list.sort((a, b) => a.day.localeCompare(b.day));
}

function dayName(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// What a parent will settle a flexible or per-unit claim at: their edits so far,
// or what the claim asked for.
export function claimDraft(claim, edits = {}) {
  return edits[claim.id] || { quantity: claim.quantity || 1, each: claim.each || 0 };
}

function stepBtn(claim, field, delta, label, disabled) {
  return `<button type="button" class="step" data-action="claim-edit" data-id="${esc(claim.id)}" data-field="${field}" data-delta="${delta}" ${disabled ? 'disabled' : ''} aria-label="${label}">${delta > 0 ? '+' : '−'}${Math.abs(delta)}</button>`;
}

function claimRow(c, p, edits) {
  const decline = `<button type="button" class="btn-outline small" data-action="decide" data-id="${esc(c.id)}" data-status="denied">Not now</button>`;
  if (c.type !== 'flexible' && c.type !== 'perUnit') {
    return `
      <div class="adjust">
        ${avatar(p, 40)}
        <div class="claim-body" style="flex:1"><b>${esc(c.title)}</b><span>${esc(p.name)} spent ${c.cost} stars</span></div>
        ${decline}
        <button type="button" class="btn-approve" data-action="decide" data-id="${esc(c.id)}" data-status="approved">Approve</button>
      </div>`;
  }
  const d = claimDraft(c, edits);
  const total = d.quantity * d.each;
  // Stars already spent at claim time count toward the total.
  const short = total - c.cost - (p.points || 0);
  const pts = n => `${n} ${n === 1 ? 'star' : 'stars'}`;
  const sub = c.type === 'flexible'
    ? `${esc(p.name)} has ${pts(p.points || 0)}`
    : `${esc(p.name)} asked for ${esc(unitAmount(c.quantity, c.unit, c.unitMinutes))} and spent ${pts(c.cost)}`;
  const editor = c.type === 'flexible'
    ? `
        <div class="claim-edit">
          <span class="claim-edit-label">Stars</span>
          ${stepBtn(c, 'each', -10, 'Take off 10 stars', d.each < 10)}
          ${stepBtn(c, 'each', -1, 'Take off 1 star', d.each < 1)}
          <b class="claim-edit-val">${d.each}</b>
          ${stepBtn(c, 'each', 1, 'Add 1 star')}
          ${stepBtn(c, 'each', 10, 'Add 10 stars')}
        </div>`
    : `
        <div class="claim-edit">
          <span class="claim-edit-label">How many</span>
          ${stepBtn(c, 'quantity', -1, 'One less', d.quantity <= 1)}
          <b class="claim-edit-val">${d.quantity}</b>
          ${stepBtn(c, 'quantity', 1, 'One more')}
          <span class="claim-edit-label">Stars each</span>
          ${stepBtn(c, 'each', -1, 'One star less each', d.each < 1)}
          <b class="claim-edit-val">${d.each}</b>
          ${stepBtn(c, 'each', 1, 'One star more each')}
        </div>`;
  const summary = c.type === 'flexible'
    ? `Take ${pts(total)}`
    : `${esc(unitAmount(d.quantity, c.unit, c.unitMinutes))} for ${pts(total)}`;
  return `
    <div class="adjust claim-flex">
      <div class="claim-flex-top">
        ${avatar(p, 40)}
        <div class="claim-body" style="flex:1"><b>${esc(claimLabel(c))}</b><span>${sub}</span></div>
      </div>
      ${editor}
      <div class="claim-flex-top">
        <span class="claim-total" style="flex:1">${summary}${short > 0 ? ` <span class="form-error" style="display:inline">Needs ${short} more</span>` : ''}</span>
        ${decline}
        <button type="button" class="btn-approve" data-action="approve-claim" data-id="${esc(c.id)}" ${short > 0 ? 'disabled' : ''}>Approve</button>
      </div>
    </div>`;
}

// The stars a parent will give each person for a late task: their edits so
// far, or the task's full stars.
export function lateTaskDraft(task, edits = {}) {
  const d = edits['task:' + task.id];
  return d ? d.each : task.points;
}

function lateStepBtn(t, delta, label, disabled) {
  return `<button type="button" class="step" data-action="late-task-edit" data-id="${esc(t.id)}" data-delta="${delta}" ${disabled ? 'disabled' : ''} aria-label="${label}">${delta > 0 ? '+' : '−'}${Math.abs(delta)}</button>`;
}

// Tasks waiting for OK, most overdue (earliest due) first, then by when ticked.
const byOverdue = (a, b) => ((a.due || a.pendingAt) - (b.due || b.pendingAt)) || (a.pendingAt - b.pendingAt);

function pendingTaskRow(t, who, edits) {
  const first = who[0] || { name: '?', color: 'var(--muted)' };
  const names = esc(who.map(p => p.name).join(' and ') || '?');
  const each = who.length > 1 ? ' each' : '';
  const late = tickedLate(t);
  const title = `${esc(t.title)}${late ? ` <span class="late-badge">${esc(lateLabel(t, t.pendingAt))}</span>` : ''}`;
  const buttons = `
        <button type="button" class="btn-outline small" data-action="decide-task" data-id="${esc(t.id)}" data-status="denied">Not done</button>
        <button type="button" class="btn-approve" data-action="decide-task" data-id="${esc(t.id)}" data-status="approved">Approve</button>`;
  if (!late) {
    return `
      <div class="adjust">
        ${avatar(first, 40)}
        <div class="claim-body" style="flex:1"><b>${title}</b><span>${names} · +${t.points}${each}</span></div>
        ${buttons}
      </div>`;
  }
  const award = lateTaskDraft(t, edits);
  const pts = n => `${n} ${n === 1 ? 'star' : 'stars'}`;
  return `
    <div class="adjust claim-flex">
      <div class="claim-flex-top">
        ${avatar(first, 40)}
        <div class="claim-body" style="flex:1"><b>${title}</b><span>${names} · done late, full stars are +${t.points}${each}</span></div>
      </div>
      <div class="claim-edit">
        <span class="claim-edit-label">Stars</span>
        ${lateStepBtn(t, -1, 'One star less', award < 1)}
        <b class="claim-edit-val">${award}</b>
        ${lateStepBtn(t, 1, 'One star more')}
        <button type="button" class="btn-outline small" data-action="late-task-full" data-id="${esc(t.id)}" ${award === t.points ? 'disabled' : ''}>Full stars</button>
        <button type="button" class="btn-outline small" data-action="late-task-none" data-id="${esc(t.id)}" ${award === 0 ? 'disabled' : ''}>No stars</button>
      </div>
      <div class="claim-flex-top">
        <span class="claim-total" style="flex:1">Give ${pts(award)}${each}</span>
        ${buttons}
      </div>
    </div>`;
}

// The same habit squares the kids use, for the picked person. A parent can
// tap any day from last Monday through today to check or uncheck it.
function habitSection(people, habits, habitPerson, habitWeek) {
  const withHabits = people.filter(p => habits.some(h => h.personId === p.id));
  if (!withHabits.length) return '';
  const who = withHabits.find(p => p.id === habitPerson) || withHabits[0];
  const pickers = withHabits.map(p => {
    const on = p.id === who.id;
    return `
      <button type="button" class="picker" data-action="habit-person" data-id="${esc(p.id)}" aria-pressed="${on}"
        style="${on ? `background:${p.soft};border-color:${p.color}` : ''}">
        ${avatar(p, 40)}
        <span class="picker-text"><b>${esc(p.name)}</b></span>
      </button>`;
  }).join('');
  const weeks = ['This week', 'Last week'].map((label, i) => `
    <button type="button" class="btn-outline small ${habitWeek === i ? 'on' : ''}" data-action="habit-week" data-id="${i}" aria-pressed="${habitWeek === i}">${label}</button>`).join('');
  const mine = habits.filter(h => h.personId === who.id).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  return `
    <section class="stack" style="gap:10px">
      <h3>Habits</h3>
      <p class="note" style="font-size:15px">Tap a square to check or uncheck it. Stars are given or taken back.</p>
      <div class="pickers" style="margin-bottom:0">${pickers}</div>
      <div class="week-switch">${weeks}</div>
      ${habitGrid(mine, who, startOfDay(), { parent: true, weeksBack: habitWeek })}
    </section>`;
}

// Rewards the kids kept from a weekly pick (ids start with "wk-" and they are
// no longer weekly). A parent can remove one; it is hidden, not deleted.
function keptSection(rewards) {
  const kept = rewards.filter(r => r.active && !r.weekly && r.id.startsWith('wk-'))
    .sort((a, b) => a.title.localeCompare(b.title));
  if (!kept.length) return '';
  return `
      <section class="stack" style="gap:10px">
        <h3>Kept rewards</h3>
        ${kept.map(r => `
          <div class="adjust">
            <div class="claim-body" style="flex:1"><b>${esc(r.title)}</b><span>${r.cost} stars</span></div>
            <button type="button" class="btn-outline small" data-action="remove-reward" data-id="${esc(r.id)}">Remove</button>
          </div>`).join('')}
      </section>`;
}

function controls({ people, claims, rewards = [], allHabits = [], pendingTasks = [], log, edits = {}, habitPerson, habitWeek = 0, planner = { top: '', bottom: '' } }) {
  const byId = new Map(people.map(p => [p.id, p]));
  const pending = claims.filter(c => c.status === 'pending');
  const ticks = pendingHabitTicks(allHabits);
  return `
    <div class="stack" style="gap:22px">
      <div class="dialog-head">
        <h2>Parent controls</h2>
        <button type="button" class="btn-dark" data-action="close-parents">Lock and close</button>
      </div>
      <section class="stack" style="gap:10px">
        <h3>Adjust stars</h3>
        ${people.map(p => `
          <div class="adjust">
            ${avatar(p, 40)}
            <span class="adjust-name">${esc(p.name)}</span>
            <span class="adjust-pts">${p.points} stars</span>
            <button type="button" class="step" data-action="adjust" data-id="${esc(p.id)}" data-delta="-1" aria-label="Take 1 star from ${esc(p.name)}">−1</button>
            <button type="button" class="step" data-action="adjust" data-id="${esc(p.id)}" data-delta="1" aria-label="Give ${esc(p.name)} 1 star">+1</button>
          </div>`).join('') || '<p class="note">No one is set up yet.</p>'}
      </section>
      ${planner.top}
      ${pendingTasks.length ? `
        <section class="stack" style="gap:10px">
          <h3>Tasks waiting for OK</h3>
          ${[...pendingTasks].sort(byOverdue).map(t =>
            pendingTaskRow(t, (t.onlyOne && t.doneBy ? [t.doneBy] : t.personIds).map(id => byId.get(id)).filter(Boolean), edits)).join('')}
        </section>` : ''}
      ${ticks.length ? `
        <section class="stack" style="gap:10px">
          <h3>Habits waiting for OK</h3>
          ${ticks.map(({ habit: h, day }) => {
            const p = byId.get(h.personId) || { name: '?', color: 'var(--muted)' };
            const pts = Number.isInteger(h.points) ? h.points : 2;
            return `
              <div class="adjust">
                ${avatar(p, 40)}
                <div class="claim-body" style="flex:1"><b>${esc(h.name)}</b><span>${esc(p.name)} · ${esc(dayName(day))} · +${pts}</span></div>
                <button type="button" class="btn-outline small" data-action="decide-habit" data-id="${esc(h.id)}" data-day="${esc(day)}" data-status="denied">Not done</button>
                <button type="button" class="btn-approve" data-action="decide-habit" data-id="${esc(h.id)}" data-day="${esc(day)}" data-status="approved">Approve</button>
              </div>`;
          }).join('')}
        </section>` : ''}
      <section class="stack" style="gap:10px">
        <h3>Rewards waiting for OK</h3>
        ${!pending.length ? '<p class="note" style="font-size:15px">Nothing waiting right now.</p>' : pending.map(c =>
          claimRow(c, byId.get(c.personId) || { name: '?', color: 'var(--muted)', points: 0 }, edits)).join('')}
      </section>
      ${keptSection(rewards)}
      ${habitSection(people, allHabits, habitPerson, habitWeek)}
      ${planner.bottom}
      ${log.length ? `
        <section class="stack" style="gap:6px">
          <h3>Changes this visit</h3>
          ${log.map(l => `<div class="note" style="font-size:15px;color:var(--ink-2)">${esc(l)}</div>`).join('')}
        </section>` : ''}
    </div>`;
}

// The inside of the Parent controls dialog (app.js keeps the dialog itself).
export function renderParents(s) {
  return s.unlocked ? controls(s) : pinPad(s);
}
