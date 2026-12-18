// The kids' daily planner: how much time a kid has today, what goes on their
// list and in what order, and where each habit stands this week.
//
// Times are minutes after midnight (930 = 3:30 PM). Parents set everything in
// planner/settings (see docs/data-model.md); each kid's day is plans/{id}_{day}.
import { startOfDay, addDays, dayKey, daysBetween, fmt } from './dates.js';
import { habitGoal, habitOnDay, weekCount, weekStart, habitPoints, taskValue, daysLate, lateLabel, availableAgainAt, taskKey } from './points.js';

export const DEFAULT_TIME = {
  from: 930,     // school days: kids can start at 3:30 PM
  target: 1080,  // everything done by 6:00 PM, every day
  to: 1200,      // no longer used (was the latest time)
  buffer: 15,    // getting ready before an activity
  weekend: 150,  // weekends: a 2 h 30 min time bank
  planBy: 540,   // plan before 9:00 AM for the planning stars
  planStars: 1
};
// Weekend time is laid out from 9:00 AM.
export const WEEKEND_FROM = 540;

export const LEVELS = [
  { name: 'High', note: 'Always on the list. Do first.' },
  { name: 'Medium', note: 'The kid picks it, like a habit. Done first.' },
  { name: 'Low', note: 'The kid picks it. Locked until High and Medium are done, or time is too short for them.' },
  { name: 'Optional', note: 'Locked the same way. Extra stars; doesn’t count toward “all done”.' }
];
export const ESCALATE_STEPS = [0, 1, 2, 3];

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const int = (v, d) => (Number.isInteger(v) ? v : d);

// planner/settings as the app uses it, with defaults filled in.
export function plannerSettings(x) {
  const time = { ...DEFAULT_TIME };
  const t = x && x.time && typeof x.time === 'object' ? x.time : {};
  for (const k of Object.keys(time)) time[k] = Math.max(0, int(t[k], time[k]));
  return {
    time,
    items: x && x.items && typeof x.items === 'object' ? x.items : {},
    kids: x && Array.isArray(x.kids) && x.kids.length ? x.kids : null
  };
}

// The people who get the planner page: planner/settings `kids`, or else
// everyone who has habits.
export function plannerKids(people, habits, settings) {
  if (settings.kids) return people.filter(p => settings.kids.includes(p.id));
  return people.filter(p => habits.some(h => h.personId === p.id));
}

// The settings key of a chore (shared chores have one key for everyone on it)
// or a habit.
export const choreKey = task => 'chore:' + taskKey(task);
export const habitKey = habit => 'habit:' + habit.id;

// "Practice piano 30 minutes" takes 30 minutes; otherwise habits 20, chores 10.
export function defaultMinutes(name, kind) {
  const m = /(\d+)\s*(?:min|minutes)\b/i.exec(name || '');
  if (m) return Math.min(180, Number(m[1]));
  return kind === 'habit' ? 20 : 10;
}

// A chore's or habit's level (0 High ... 3 Optional), minutes, and how many
// days not done before it moves up to High (0: never). Habits are Medium
// unless a parent set them Low or Optional (never High: the kid picks habits).
export function itemSettings(settings, key, kind, name) {
  const x = settings.items[key] || {};
  return {
    level: Math.min(3, Math.max(kind === 'habit' ? 1 : 0, int(x.level, 1))),
    mins: Math.max(5, int(x.mins, defaultMinutes(name, kind))),
    esc: kind === 'habit' ? 0 : Math.max(0, int(x.esc, 0))
  };
}

// ---- Time ------------------------------------------------------------------

export const minuteOf = d => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
export const atMinute = (day, m) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.round(m));

// "4:45"
export function clock(m) {
  const mm = Math.round(m);
  const h = Math.floor(mm / 60) % 24;
  return ((h + 11) % 12 + 1) + ':' + String(mm % 60).padStart(2, '0');
}
// "4:45 PM"
export const clockAP = m => clock(m) + (Math.floor(Math.round(m) / 60) % 24 < 12 ? ' AM' : ' PM');

// "1 h 30 min", "45 min"
export function fmtMins(m) {
  const mm = Math.max(0, Math.round(m));
  const h = Math.floor(mm / 60);
  const r = mm % 60;
  return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : '');
}

// Today's timed calendar events for this kid. An event names its people in
// `who`; an empty `who` (or "all") means everyone. No end time: 1 hour.
export function kidEvents(events, personId, today) {
  const key = dayKey(today);
  return (events || [])
    .filter(e => e.start && !e.allDay && dayKey(e.start) === key
      && (!e.who || !e.who.length || e.who.includes('all') || e.who.includes(personId)))
    .map(e => {
      const start = minuteOf(e.start);
      const end = e.end && e.end > e.start ? (dayKey(e.end) === key ? minuteOf(e.end) : 24 * 60) : start + 60;
      return { title: e.title, start, end };
    })
    .sort((a, b) => a.start - b.start);
}

// The kid's day. Every day is a time bank: task time to use any time, with
// everything done by `target` (6:00 PM). School days: the bank is the free
// time from `from` (3:30 PM) to `target`, minus the kid's activities and
// `buffer` (getting ready) before each. Weekends: a fixed `weekend` minutes.
// `segments` cover `startAt` (now, or when the day's task time starts) to
// `target`: "free", "event" and "prep". `free` is the free time left in them.
export function dayTime({ today, events, personId, time, startAt = null }) {
  const t = time;
  const dow = today.getDay();
  const weekend = dow === 0 || dow === 6;
  const evs = kidEvents(events, personId, today);
  const busy = evs.map(e => ({ ...e, prep: Math.max(0, e.start - t.buffer) }));
  const dayFrom = weekend ? WEEKEND_FROM : t.from;
  const build = (from, to) => {
    const cuts = new Set([from, to]);
    busy.forEach(e => [e.prep, e.start, e.end].forEach(x => { if (x > from && x < to) cuts.add(x); }));
    const pts = [...cuts].sort((a, b) => a - b);
    const segs = [];
    const push = (kind, label, start, end) => {
      if (end <= start) return;
      const last = segs[segs.length - 1];
      if (last && last.kind === kind && last.label === label && last.end === start) last.end = end;
      else segs.push({ kind, label, start, end });
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], mid = (a + b) / 2;
      const ev = busy.find(e => mid >= e.start && mid < e.end);
      const prep = !ev && busy.find(e => mid >= e.prep && mid < e.start);
      if (ev) push('event', ev.title, a, b);
      else if (prep) push('prep', 'Get ready', a, b);
      else push('free', 'Free time', a, b);
    }
    return segs;
  };
  const freeIn = segs => segs.filter(s => s.kind === 'free').reduce((n, s) => n + s.end - s.start, 0);
  const to = Math.max(dayFrom, t.target);
  const from = Math.min(to, Math.max(dayFrom, Math.floor(startAt ?? dayFrom)));
  const segs = build(from, to);
  const limit = weekend ? t.weekend : freeIn(build(dayFrom, to));
  const label = `${fmtMins(limit)}, try to be done by ${clockAP(t.target)}`
    + (!weekend && evs.length ? ` (${evs.map(e => `${e.title} ${clockAP(e.start)}`).join(', ')})` : '');
  return { weekend, events: evs, segments: segs, limit, free: freeIn(segs), from, to, label };
}

// Minutes of `kind` time left after `nowMin`.
export function timeLeft(dt, nowMin, kind = 'free') {
  return dt.segments.filter(s => s.kind === kind)
    .reduce((n, s) => n + Math.max(0, s.end - Math.max(s.start, nowMin)), 0);
}

// ---- Habits ----------------------------------------------------------------

// Whether d is one of a habit's usual days (`usual`, e.g. Mon to Fri for
// homework). Ticks on other days still count; they are make-up days.
export function isUsualDay(habit, d) {
  if (!habitOnDay(habit, d)) return false;
  if (!Array.isArray(habit.usual) || !habit.usual.length) return true;
  return habit.usual.map(x => String(x).toLowerCase().slice(0, 3)).includes(WEEKDAYS[new Date(d).getDay()]);
}

export function usualLabel(habit) {
  const days = [1, 2, 3, 4, 5, 6, 0].filter(i => isUsualDay(habit, addDays(weekStart(new Date()), (i + 6) % 7)));
  if (days.length === 7) return '';
  if (days.join() === '1,2,3,4,5') return 'usually Mon to Fri';
  return 'usually ' + days.map(i => WEEKDAYS[i].charAt(0).toUpperCase() + WEEKDAYS[i].slice(1)).join(', ');
}

// A habit's week so far and the days it has left (today counted separately).
export function habitWeek(habit, today) {
  const monday = weekStart(today);
  const end = addDays(monday, 7);
  const day = startOfDay(today);
  let after = 0, usualAfter = 0;
  for (let d = addDays(day, 1); d < end; d = addDays(d, 1)) {
    if (habitOnDay(habit, d)) after++;
    if (isUsualDay(habit, d)) usualAfter++;
  }
  return {
    goal: habitGoal(habit),
    count: weekCount(habit, monday),
    doneToday: !!habit.days[dayKey(today)],
    after, usualAfter,
    todayOk: habitOnDay(habit, today) ? 1 : 0,
    todayUsual: isUsualDay(habit, today) ? 1 : 0
  };
}

// Where a habit stands. daysLeft: every day left it can be done (make-up days
// too); usualLeft: its usual days left.
//   optional  no weekly goal
//   met       goal reached
//   missed    can't reach the goal any more (red alert)
//   critical  needs every day left
//   warning   needs make-up days outside its usual days
//   ok        on track
export function habitStatus(goal, count, daysLeft, usualLeft) {
  const need = goal - count;
  if (!goal) return { key: 'optional', need: 0 };
  if (need <= 0) return { key: 'met', need: 0 };
  if (need > daysLeft) return { key: 'missed', need };
  if (need === daysLeft) return { key: 'critical', need };
  if (need > usualLeft) return { key: 'warning', need, makeup: need - usualLeft };
  return { key: 'ok', need };
}

// The status now (today still counts if not done yet).
export function habitNow(habit, today) {
  const w = habitWeek(habit, today);
  const st = w.doneToday
    ? habitStatus(w.goal, w.count, w.after, w.usualAfter)
    : habitStatus(w.goal, w.count, w.after + w.todayOk, w.usualAfter + w.todayUsual);
  return { ...w, ...st };
}

// The status if today is skipped.
export function habitIfSkipped(habit, today) {
  const w = habitWeek(habit, today);
  return { ...w, ...habitStatus(w.goal, w.count, w.after, w.usualAfter) };
}

// The note parents see for a habit's status.
export function habitNote(s, habit) {
  if (s.key === 'optional') return `No weekly goal. Done ${s.count} ${s.count === 1 ? 'day' : 'days'} this week.`;
  if (s.key === 'met') return 'Goal met.';
  if (s.key === 'missed') return `Can’t reach ${s.goal} days this week any more.`;
  if (s.key === 'critical') return 'Needs every day left this week.';
  if (s.key === 'warning') return `Usual days are running out: needs ${s.makeup} make-up ${s.makeup === 1 ? 'day' : 'days'}.`;
  return `${s.need} more ${s.need === 1 ? 'day' : 'days'} to the goal.`;
}

// ---- The list --------------------------------------------------------------

function choreWhy(t, now, dayStart, dayEnd) {
  if (t.overdue) return lateLabel(t, now);
  if (t.stale) {
    const back = availableAgainAt({ ...t, done: true });
    const n = back ? daysBetween(back, now) : 0;
    return `Ready again ${n} ${n === 1 ? 'day' : 'days'} ago`;
  }
  if (!t.due) return 'Any time';
  if (t.start && daysBetween(t.start, t.due) > 0) return `${fmt.weekday(t.start)} to ${fmt.weekday(t.due)}, by ${fmt.time(t.due)}`;
  if (t.due >= dayStart && t.due < dayEnd) return `Due by ${fmt.time(t.due)}`;
  return `Due ${fmt.weekday(t.due)}`;
}

// How many days a chore hasn't been done: days late, or days since a
// repeating chore was ready again.
function daysMissed(t, now) {
  if (t.overdue) return daysLate(t, now);
  if (t.stale) {
    const back = availableAgainAt({ ...t, done: true });
    return back ? Math.max(0, daysBetween(back, now)) : 0;
  }
  return 0;
}

// Everything on a kid's list today, in order: the habits they picked (always
// first, above High chores), High chores (always on it, including ones moved
// up after days not done), the chores they picked, and anything already done
// today. Each item has its level, minutes,
// why line and rank. Chores they could pick come back as `options`, and
// items moved to tomorrow as `moved`.
//   chores: tasks from taskView (late, ready again and due today), one copy each
//   picked: habit ids and chore keys the kid added for today
export function buildList({ person, people, chores, habits, picked, moved = [], settings, today, now, dayStart, dayEnd }) {
  const items = [], options = [];
  const name = id => (people.find(p => p.id === id) || {}).name || 'someone else';
  for (const t of chores) {
    if (t.later) continue;
    const key = choreKey(t);
    const s = itemSettings(settings, key, 'chore', t.title);
    const missed = daysMissed(t, now);
    let level = s.level;
    let sub = -missed;
    let why = choreWhy(t, now, dayStart, dayEnd);
    let urgent = t.overdue || t.stale;
    if (s.esc && missed >= s.esc && !t.done) {
      level = 0;
      sub = -20 - missed;
      why += ' · moved up to High';
      urgent = true;
    }
    const done = t.done || t.pending;
    if (done && t.onlyOne && t.doneBy && t.doneBy !== person.id) why = `Done by ${name(t.doneBy)}`;
    const item = {
      kind: 'chore', key, id: t.id, task: t, title: t.title, notes: t.notes, pts: taskValue(t),
      done, level, mustDo: level === 0, mins: s.mins, why, urgent, dueToday: !!(t.overdue || (t.due && t.due < dayEnd)),
      rank: [level, sub, t.due ? t.due.getTime() : Infinity]
    };
    if (done || level === 0 || picked.includes(key)) items.push(item);
    else options.push(item);
  }
  const key = dayKey(today);
  for (const h of habits) {
    const doneToday = !!h.days[key];
    if (!doneToday && !picked.includes(h.id)) continue;
    const s = itemSettings(settings, habitKey(h), 'habit', h.name);
    const w = habitWeek(h, today);
    const why = doneToday && !picked.includes(h.id) ? 'Done today'
      : w.goal ? `Your pick · ${w.count} of ${w.goal} days this week` : 'Your pick · extra stars';
    items.push({
      kind: 'habit', key: habitKey(h), id: h.id, habit: h, title: h.name, pts: habitPoints(h),
      // Medium habits rank above every chore; a Low or Optional habit ranks
      // first among the items of its own level (and is locked like them).
      done: doneToday, level: s.level, mine: true, mins: s.mins, why,
      rank: s.level === 1 ? [-1, 0, h.order ?? 99] : [s.level, -1000, h.order ?? 99]
    });
  }
  const cmp = (a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2] || a.title.localeCompare(b.title);
  items.sort(cmp);
  options.sort(cmp);
  const movedItems = items.filter(i => moved.includes(i.key) && !i.done);
  return { items: items.filter(i => !movedItems.includes(i)), moved: movedItems, options };
}

// How the open items compare with the time: 'over' when they are more than
// `cap` (the time bank left), 'extra' when more than the `free` time left
// before 6:00 PM, else 'ok'. Both are only warnings: everything the kid picked
// stays on the list. `overflow` is always empty now (nothing moves to
// tomorrow on its own) and is kept for older callers.
export function layoutDay(items, cap, free = Infinity) {
  // Everything the kid picked stays on the list, even past the bank.
  const overflow = [];
  const used = items.filter(x => !x.done).reduce((n, i) => n + i.mins, 0);
  return { overflow, fit: used > cap ? 'over' : used > free ? 'extra' : 'ok', mins: used };
}

// The plan's warnings before the list starts: habits that would miss their
// goal (or need make-up days) if skipped today, things that won't fit, and
// plans that run into extra time.
export function planWarnings({ habits, picked, today, layout, dt, time, options = [] }) {
  const out = [];
  for (const c of options) {
    if (c.level > 1 || !c.dueToday) continue;
    out.push({ tone: 'amber', text: c.task.overdue
      ? `${c.title} is already late. If you skip it, it stays late.`
      : `${c.title} is due today. If you skip it, it will be late tomorrow.` });
  }
  for (const h of habits) {
    if (picked.includes(h.id) || h.days[dayKey(today)]) continue;
    const now0 = habitNow(h, today);
    if (!now0.goal || !now0.todayOk) continue;
    const skip = habitIfSkipped(h, today);
    if (skip.key === 'missed' && now0.key !== 'missed') {
      out.push({ tone: 'red', text: `If you skip ${h.name} today, you can’t reach its goal of ${now0.goal} days this week.` });
    } else if (skip.key === 'warning' && now0.key !== 'warning' && now0.todayUsual) {
      out.push({ tone: 'amber', text: `If you skip ${h.name} today, you’ll need make-up days after its usual days.` });
    }
  }
  if (layout.fit === 'over') {
    out.push({ tone: 'amber', text: `Your plan is ${fmtMins(layout.mins)}, more than your time bank. That’s OK, the times are only estimates. Do your habits and High ones first.` });
  } else if (layout.fit === 'extra') {
    out.push({ tone: 'amber', text: dt && dt.free <= 0
      ? `It’s past ${clockAP(time.target)}. That’s OK, you can still do your list.`
      : `Your plan is ${fmtMins(layout.mins)}, more than the free time you have before ${clockAP(time.target)}. That’s OK, you can keep going after, but try to be done by then.` });
  }
  return out;
}

// Whether the Low and Optional items are open: once High and Medium are all
// done, or when there isn't enough time left for the smallest one still open.
export function lockState(items, minsLeft) {
  const first = items.filter(i => i.level <= 1);
  const open = first.filter(i => !i.done);
  const smallest = open.length ? Math.min(...open.map(i => i.mins)) : 0;
  const byDone = open.length === 0;
  const byTime = !byDone && minsLeft < smallest;
  return { byDone, byTime, unlocked: byDone || byTime };
}

export const planDocId = (personId, day) => `${personId}_${day}`;
export const yesterdayKey = today => dayKey(addDays(startOfDay(today), -1));
