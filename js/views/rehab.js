import { esc } from '../ui.js';
import { fmt } from '../dates.js';
import { REHAB_EXERCISES, MOCHI } from '../rehab.js';

const check = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

// Today's rehab checklist for Mochi. `done` maps exercise ids to when they were ticked.
export function renderRehab({ done = {}, loading, now }) {
  const count = REHAB_EXERCISES.filter(x => done[x.id]).length;
  const total = REHAB_EXERCISES.length;
  const sub = loading ? '' : count === total ? 'All done for today. Good boy, Mochi!' : `${count} of ${total} done today`;
  const rows = REHAB_EXERCISES.map((x, i) => {
    const at = done[x.id];
    const style = at ? `background:${MOCHI.color};border-color:${MOCHI.color};color:#FFFFFF` : `color:${MOCHI.color}`;
    return `
      <div class="task ${at ? 'done' : ''}">
        <button type="button" class="check" data-action="toggle-rehab" data-id="${esc(x.id)}"
          aria-label="${esc(`${at ? 'Mark not done' : 'Mark done'}: ${x.title}`)}" style="${style}">${at ? check(26) : ''}</button>
        <div class="task-body">
          <div class="task-title">${i + 1}. ${esc(x.title)}</div>
          <div class="task-due">${esc(x.detail)}</div>
        </div>
        ${at instanceof Date ? `<div class="pts">${esc(fmt.time(at))}</div>` : ''}
      </div>`;
  }).join('');
  return `
    <header class="person-head" style="background:${MOCHI.soft}">
      <div class="avatar" aria-hidden="true" style="width:72px;height:72px;background:${MOCHI.color}">${paw(36)}</div>
      <div style="flex:1;min-width:200px">
        <h1>Mochi Rehab</h1>
        <div class="person-sub">${esc(sub)}</div>
      </div>
      <div class="stats">
        <div class="stat"><small>TODAY</small><b>${loading ? '…' : `${count}/${total}`}</b></div>
      </div>
    </header>
    <section class="card stack rehab" aria-labelledby="rehab-h">
      <div>
        <h2 id="rehab-h">Daily exercises</h2>
        <p class="note" style="margin-top:4px">${esc(fmt.longDate(now))}. Once a day, about 10 minutes. The list starts fresh each morning.</p>
      </div>
      ${loading ? '<div class="empty">Loading…</div>' : `<div class="task-group">${rows}</div>`}
    </section>`;
}

export function paw(size) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="6" cy="10" rx="2.1" ry="2.6"/><ellipse cx="10" cy="6" rx="2.1" ry="2.7"/><ellipse cx="14" cy="6" rx="2.1" ry="2.7"/><ellipse cx="18" cy="10" rx="2.1" ry="2.6"/><path d="M12 11.5c-2.6 0-5.5 3.6-5.5 6 0 1.7 1.3 2.5 2.8 2.5 1.1 0 1.8-.5 2.7-.5s1.6.5 2.7.5c1.5 0 2.8-.8 2.8-2.5 0-2.4-2.9-6-5.5-6z"/></svg>`;
}
