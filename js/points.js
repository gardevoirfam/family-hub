// Point rules from the Rewards page: full points on time; a late task shows
// full points too, but waits for a parent, who can lower them (down to 0);
// each habit's own points per tick (2 if not set), plus the habit's own bonus
// (if any) the moment it meets its weekly goal (Monday to Sunday). The bonus is
// doubled when the habit is on a streak (it also met its goal the week before).
// Streak saves were removed (2026-12); older "saved" days still count.
import { startOfDay, addDays, dayKey, daysBetween } from './dates.js';

export const HABIT_POINTS = 2;

// Extra points when a habit meets its weekly goal (0 if not set).
export function habitBonus(habit) {
  return Number.isInteger(habit.bonus) && habit.bonus > 0 ? habit.bonus : 0;
}

// Points for one tick of a habit.
export function habitPoints(habit) {
  return Number.isInteger(habit.points) && habit.points >= 0 ? habit.points : HABIT_POINTS;
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// The days of the week (0 = Sunday) a habit can be ticked on. A habit with
// `weekdays` (e.g. ["sat"]) only counts on those days; otherwise every day.
export function habitDays(habit) {
  const list = Array.isArray(habit.weekdays)
    ? habit.weekdays.map(d => WEEKDAYS.indexOf(String(d).toLowerCase().slice(0, 3))).filter(n => n >= 0)
    : [];
  return list.length ? [...new Set(list)] : [0, 1, 2, 3, 4, 5, 6];
}

export function habitOnDay(habit, d) {
  return habitDays(habit).includes(new Date(d).getDay());
}

// Ticks needed per week: perWeek if set, else one per allowed day. perWeek 0
// is an optional habit with no weekly goal (no bonus or streak, ticks still
// earn stars).
export function habitGoal(habit) {
  const max = habitDays(habit).length;
  if (habit.perWeek === 0) return 0;
  return Number.isInteger(habit.perWeek) ? Math.min(max, Math.max(1, habit.perWeek)) : max;
}

// Monday of the week containing d.
export function weekStart(d = new Date()) {
  const x = startOfDay(d);
  return addDays(x, -((x.getDay() + 6) % 7));
}

// Ticks in the Monday-to-Sunday week starting `monday`. A tick on a habit
// that needs a grown-up's OK is "pending" until approved; it counts toward the
// goal for display, but only approved ticks earn points. A day
// saved with points ("saved") counts like an approved tick.
export function weekCount(habit, monday, { approvedOnly = false } = {}) {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    const v = habit.days[dayKey(d)];
    if ((approvedOnly ? v === true || v === 'saved' : v) && habitOnDay(habit, d)) n++;
  }
  return n;
}

// Whether a habit can be ticked on day d: it must be one of its days. The
// weekly goal is not a limit: ticks past it still earn their stars. A ticked
// day can always be unticked.
export function canTick(habit, d) {
  if (habit.days[dayKey(d)]) return true;
  return habitOnDay(habit, d);
}

function goalMet(habit, monday) {
  const goal = habitGoal(habit);
  return goal > 0 && weekCount(habit, monday, { approvedOnly: true }) >= goal;
}

// What a job is worth: its full points, or for a late one the stars a parent
// gave (`award`). Late ones finished before parents could set stars paid 0.
export function taskValue(task) {
  if (Number.isInteger(task.award)) return task.award;
  if (task.done && task.doneAt && isLate(task, task.doneAt)) return 0;
  return task.points;
}

// Whole days a task is past its due day (0 when it was due earlier today).
export function daysLate(task, now = new Date()) {
  return task.due ? Math.max(0, daysBetween(task.due, now)) : 0;
}

// "3 days late", "1 day late", or "Late" for one due earlier today.
export function lateLabel(task, now = new Date()) {
  const n = daysLate(task, now);
  return n === 0 ? 'Late' : `${n} ${n === 1 ? 'day' : 'days'} late`;
}

function isLate(task, at) {
  return !!task.due && at > task.due;
}

// Streak pauses (settings/streaks, e.g. a school holiday): a list of
// { from, to } days ("YYYY-MM-DD"; no `to` means still going). A week that
// touches a pause never breaks a streak: if the goal is met it still adds a
// week (and the bonus is still doubled), if not it is simply skipped.
let streakPauses = [];
export function setStreakPauses(list) {
  streakPauses = (Array.isArray(list) ? list : [])
    .filter(x => x && typeof x.from === 'string')
    .map(x => ({ from: x.from, to: typeof x.to === 'string' && x.to ? x.to : '9999-12-31' }));
}

// Whether the Monday-to-Sunday week starting `monday` touches a pause.
export function weekPaused(monday) {
  if (!streakPauses.length) return false;
  const first = dayKey(monday);
  const last = dayKey(addDays(monday, 6));
  return streakPauses.some(x => x.from <= last && x.to >= first);
}

// Whether the streak was alive coming into the week starting `monday`: the
// nearest earlier week that isn't a missed paused week met its goal.
function streakBefore(habit, monday) {
  let m = addDays(monday, -7);
  for (let i = 0; i < 60 && !goalMet(habit, m) && weekPaused(m); i++) m = addDays(m, -7);
  return goalMet(habit, m);
}

// Weeks in a row (ending this week, or last week if this week's goal isn't
// met yet) in which this habit met its weekly goal. Missed weeks during a
// pause are skipped rather than ending the streak.
export function habitStreak(habit, today = new Date()) {
  let monday = weekStart(today);
  if (!goalMet(habit, monday)) monday = addDays(monday, -7);
  let n = 0;
  for (let i = 0; i < 520; i++) {
    if (goalMet(habit, monday)) n++;
    else if (!weekPaused(monday)) break;
    monday = addDays(monday, -7);
  }
  return n;
}

// A person's longest current habit streak (saved on the person as `streak`).
export function bestStreak(habits, today = new Date()) {
  return habits.reduce((n, h) => Math.max(n, habitStreak(h, today)), 0);
}

// The bonus for meeting the goal in the week starting `monday`: the habit's
// bonus, doubled if it also met its goal the week before (4, 8, 8, ...),
// looking past missed weeks during a pause.
export function weekBonus(habit, monday) {
  const base = habitBonus(habit);
  return base && streakBefore(habit, monday) ? base * 2 : base;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// A repeating task (one with cooldownDays) can be done again once its cooldown
// has passed since it was last done.
export function isRepeating(task) {
  return task.cooldownDays > 0;
}

export function availableAgainAt(task) {
  return isRepeating(task) && task.done && task.doneAt
    ? new Date(task.doneAt.getTime() + task.cooldownDays * DAY_MS)
    : null;
}

// When a dated task can first be ticked: the start of its window, or the
// start of the day it's due. Tasks with no due date can be ticked any time.
export function opensAt(task) {
  if (task.start) return task.start;
  return task.due ? startOfDay(task.due) : null;
}

// How a task stands right now: "pending" (ticked, waiting for a grown-up's
// OK), "done" (done, or resting in its cooldown), "later" (not open yet, e.g.
// tomorrow's task) or "open" (can be ticked).
export function taskState(task, now = new Date()) {
  if (task.pendingAt) return 'pending';
  if (!task.done) {
    const opens = opensAt(task);
    return opens && now < opens ? 'later' : 'open';
  }
  const again = availableAgainAt(task);
  return again && now >= again ? 'open' : 'done';
}

// A repeating task counts as stale once it has been ready again for this many
// days without being done.
export const STALE_DAYS = 3;

function isStale(task, now) {
  const back = isRepeating(task) && task.doneAt
    ? task.doneAt.getTime() + task.cooldownDays * DAY_MS : null;
  return back !== null && now.getTime() - back >= STALE_DAYS * DAY_MS;
}

// A task as the pages show it right now: a repeating task whose cooldown has
// passed reads as not done, and `pending` / `later` / `againAt` are filled in.
// `overdue` is an open task past its due time; `stale` is an open repeating
// task that has been ready again for STALE_DAYS or more.
export function taskView(task, now = new Date()) {
  const state = taskState(task, now);
  const open = state === 'open';
  return {
    ...task, done: state === 'done', pending: state === 'pending', later: state === 'later', againAt: state === 'done' ? availableAgainAt(task) : null,
    overdue: open && isLate(task, now), stale: open && isStale(task, now)
  };
}

// Who gets the stars for a task. A shared task pays everyone on it; an
// only-one task (onlyOne) pays just the person who ticked it (doneBy), or
// `ticker` when it's being ticked now. `byId` looks a person up by id.
export function taskPeople(task, byId, ticker = null, ticking = false) {
  if (task.onlyOne) {
    const by = !ticking && task.doneBy ? byId(task.doneBy) : null;
    const who = by || ticker;
    if (who) return [who];
    // Ticked before it became only-one (no doneBy): approving pays everyone on it.
  }
  const people = task.personIds.map(byId).filter(Boolean);
  return people.length || !ticker ? people : [ticker];
}

// Builds the change for ticking or unticking a task. A shared task pays every
// person on it the full value, so `people` is everyone the task belongs to.
// Honor system (2026-12): ticks pay right away, with no grown-up's OK, even
// for needsApproval or late tasks. A late tick pays full stars, saved as
// `award`; parents take stars back by hand if they need to. Ticks still
// "pending" from before can be approved in Parent controls (approveTaskChange).
export function taskChange(task, people, done, now = new Date()) {
  if (done && isLate(task, now)) {
    return pointsForTask(task, people, true, now, null, task.points, false);
  }
  if (task.pendingAt && !done) {
    return { task: { id: task.id, clearPending: true }, logs: [], delta: 0 };
  }
  return pointsForTask(task, people, done, done ? now : (task.doneAt || now), null);
}

// `doneAt` is the completion time to save (null means now, by the server).
// `award` is the points a grown-up chose for a late task (null: the rules).
function pointsForTask(task, people, done, at, doneAt, award = null, byParent = true) {
  // Unticking takes back what ticking gave.
  const late = isLate(task, at);
  const value = award ?? taskValue(task);
  const reason = `${task.title} (${done ? (late ? (value && byParent && award !== null ? 'late, stars given by a parent' : 'late') : 'on time') : 'unticked'})`;
  const changes = people.map(person => {
    const delta = done ? value : -Math.min(value, person.points);
    return { person, delta };
  });
  return {
    // Only late tasks a parent approved carry `award` (cleared when unticked).
    task: { id: task.id, done, doneAt: done ? doneAt : null, clearPending: !!task.pendingAt,
      ...(done && award !== null ? { award } : !done && Number.isInteger(task.award) ? { award: null } : {}) },
    people: changes.map(({ person, delta }) => ({ id: person.id, points: person.points + delta, streak: person.streak })),
    logs: changes.filter(c => c.delta).map(({ person, delta }) => ({ personId: person.id, delta, reason })),
    delta: done ? value : -value
  };
}

// A grown-up's answer to a pending task. Approving pays everyone on it, as if
// it was done when it was ticked (so it isn't late if ticked on time, and its
// cooldown starts then). A late task pays `award` points each (full points
// if the parent didn't change them). Declining puts it back to open.
export function approveTaskChange(task, people, approve, now = new Date(), award = null) {
  if (!approve) return { task: { id: task.id, clearPending: true, ...(task.doneBy ? { doneBy: null } : {}) }, logs: [], delta: 0 };
  const at = task.pendingAt || now;
  const late = isLate(task, at);
  return pointsForTask(task, people, true, at, at, late ? Math.max(0, award ?? task.points) : null);
}

// Whether a pending task was ticked after it was due.
export function tickedLate(task) {
  return !!task.pendingAt && isLate(task, task.pendingAt);
}

// Copies of the same task for the same people: one chore from the schedule,
// one before/after-event rule, or tasks with the same title.
export function taskKey(task) {
  return `${task.choreId || task.readyId || task.title}|${[...(task.personIds || [])].sort().join(',')}`;
}

// Each task once. When the same task has several copies not done yet, the
// one due first shows (a late one stays until it's done), and later copies
// stay hidden while it's open. Once it's ticked and waiting for OK, the next
// copy shows, unless that one is late too (a late duplicate). Expects tasks
// from taskView.
export function uniqueTasks(tasks) {
  const unfinished = t => !t.done && t.due;
  const first = new Map();
  for (const t of tasks.filter(unfinished)) {
    const k = taskKey(t);
    if (!first.has(k) || t.due < first.get(k).due) first.set(k, t);
  }
  return tasks.filter(t => {
    if (!unfinished(t) || t.pending) return true;
    const f = first.get(taskKey(t));
    return f === t || (f.pending && !t.overdue);
  });
}

// The points (and bonus, if this tick meets the weekly goal) for setting or
// clearing an approved tick on `day`. A parent's change (`byParent`) to an earlier week
// can also start or end the streak that doubles the next week's bonus, so that
// extra is given or taken back too.
function habitPointsChange(habit, habits, person, done, day, today, { byParent = false } = {}) {
  const monday = weekStart(day);
  const key = dayKey(day);
  const mark = done || undefined;
  const next = habits.map(h => h.id === habit.id
    ? { ...h, days: { ...h.days, [key]: mark } }
    : h);
  const self = next.find(h => h.id === habit.id) || { ...habit, days: { ...habit.days, [key]: mark } };
  const before = goalMet(habit, monday);
  const after = goalMet(self, monday);
  const logs = [];
  const value = habitPoints(habit);
  let delta = done ? value : -value;
  const what = byParent ? `${habit.name} (${done ? 'checked' : 'unchecked'} by a parent)` : `${habit.name} (${done ? 'done' : 'unticked'})`;
  logs.push({ personId: person.id, delta, reason: byParent ? `${what} (${key})` : what });
  // A habit's bonus is earned by the tick that meets its weekly goal, and
  // taken back if that tick is undone. On a streak it's doubled.
  const streakBonus = weekBonus(habit, monday);
  const onStreak = streakBonus > habitBonus(habit);
  let bonus = 0;
  if (done && !before && after) bonus = streakBonus;
  if (!done && before && !after) bonus = -streakBonus;
  if (bonus) {
    logs.push({ personId: person.id, delta: bonus, reason: `${habit.name} weekly goal${onStreak ? ' (streak x2)' : ''}${bonus < 0 ? ' (unticked)' : ''}` });
    delta += bonus;
  }
  const nextMonday = addDays(monday, 7);
  if (byParent && before !== after && habitBonus(habit) && nextMonday <= weekStart(today) && goalMet(self, nextMonday)) {
    const extra = after ? habitBonus(habit) : -habitBonus(habit);
    logs.push({ personId: person.id, delta: extra, reason: `${habit.name} streak x2 ${after ? 'added' : 'taken back'} (${dayKey(nextMonday)} week)` });
    delta += extra;
  }
  // Points never go below zero.
  // Takes the shortfall off the last entries first.
  let shortBy = Math.min(0, person.points + delta);
  for (let i = logs.length - 1; shortBy < 0 && i >= 0; i--) {
    const cut = Math.max(shortBy, Math.min(0, logs[i].delta));
    logs[i].delta -= cut;
    delta -= cut;
    shortBy -= cut;
  }
  return {
    person: { id: person.id, points: person.points + delta, streak: bestStreak(next, today) },
    logs: logs.filter(l => l.delta),
    delta,
    bonus: bonus > 0
  };
}

// Builds the change for ticking or unticking today's square of a habit. Honor
// system: needsApproval is ignored and ticks pay right away. Unticking a day
// still "pending" from before just clears it.
export function habitChange(habit, habits, person, done, today = new Date()) {
  const day = dayKey(today);
  const current = habit.days[day];
  if (current === 'pending') {
    return { habit: { id: habit.id, day, done: false, value: 'pending' }, logs: [], delta: 0, pending: false };
  }
  return { habit: { id: habit.id, day, done }, ...habitPointsChange(habit, habits, person, done, today, today) };
}

// A grown-up's answer to a pending tick on `day` (a YYYY-MM-DD key):
// approving pays the points (and bonus), declining clears the tick.
export function approveHabitChange(habit, person, day, approve, today = new Date()) {
  if (!approve) return { habit: { id: habit.id, day, done: false }, logs: [], delta: 0 };
  const [y, m, d] = day.split('-').map(Number);
  const change = habitPointsChange(habit, [habit], person, true, new Date(y, m - 1, d, 12), today);
  // The saved streak needs all of a person's habits, which aren't loaded here.
  change.person.streak = person.streak;
  return { habit: { id: habit.id, day, done: true }, ...change };
}

// Whether a parent can check or uncheck day d of a habit: any day it's for
// from last Monday through today, except a save. A day still waiting for OK
// counts as unchecked, so checking it approves it.
export function canParentSet(habit, d, today = new Date()) {
  const v = habit.days[dayKey(d)];
  if (v === 'saved' || !habitOnDay(habit, d)) return false;
  return startOfDay(d) <= startOfDay(today) && startOfDay(d) >= addDays(weekStart(today), -7);
}

// A parent checking or unchecking a day (a YYYY-MM-DD key): gives or takes
// back its stars, the weekly bonus as the goal is met or no longer met, and
// updates the streak. Parents' ticks never wait for OK. `habits` are all of
// the person's habits.
export function parentHabitDayChange(habit, habits, person, day, done, today = new Date()) {
  const [y, m, d] = day.split('-').map(Number);
  return { habit: { id: habit.id, day, done }, ...habitPointsChange(habit, habits, person, done, new Date(y, m - 1, d, 12), today, { byParent: true }) };
}

// Reward types: "fixed" costs `cost` points; "flexible" has its points set by a
// parent when approving (`cost` is only the starting suggestion); "perUnit"
// costs `cost` points per unit (for example 1 point per 15 minutes) and can be
// claimed several units at a time.
export function rewardType(reward) {
  return reward.type === 'flexible' || reward.type === 'perUnit' ? reward.type : 'fixed';
}

// "45 minutes", "1 hour 30 minutes", or "3 × 15 minutes".
export function unitAmount(quantity, unit, unitMinutes) {
  if (unitMinutes > 0) {
    const total = quantity * unitMinutes;
    const h = Math.floor(total / 60);
    const m = total % 60;
    const parts = [];
    if (h) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
    if (m || !h) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
    return parts.join(' ');
  }
  return `${quantity} × ${unit || 'unit'}`;
}

// What a claim is for, such as "Screen time, 45 minutes".
export function claimLabel(claim) {
  return claim.type === 'perUnit'
    ? `${claim.title}, ${unitAmount(claim.quantity, claim.unit, claim.unitMinutes)}`
    : claim.title;
}

// The most units someone can claim at once with their points.
export function maxUnits(reward, person) {
  const each = Math.max(1, reward.cost);
  const cap = reward.maxQty > 0 ? reward.maxQty : 20;
  return Math.max(0, Math.min(cap, Math.floor(person.points / each)));
}

// Claiming spends the points now (nothing yet for a flexible reward, whose
// points a parent sets when approving); a parent approves or declines later.
export function claimChange(reward, person, quantity = 1) {
  const type = rewardType(reward);
  const claim = { personId: person.id, rewardId: reward.id, title: reward.title };
  let cost = reward.cost;
  if (type === 'flexible') {
    cost = 0;
    Object.assign(claim, { type, quantity: 1, each: Math.max(0, reward.cost) });
  } else if (type === 'perUnit') {
    cost = quantity * reward.cost;
    Object.assign(claim, { type, quantity, each: reward.cost, unit: reward.unit, unitMinutes: reward.unitMinutes });
  }
  claim.cost = cost;
  return {
    claimCreate: claim,
    person: { id: person.id, points: person.points - cost, streak: person.streak },
    logs: cost ? [{ personId: person.id, delta: -cost, reason: `Claimed: ${claimLabel(claim)}` }] : []
  };
}

// Declining gives back whatever was spent; approving a fixed reward changes nothing else.
export function decideChange(claim, person, status) {
  const change = { claimUpdate: { id: claim.id, status }, logs: [] };
  if (status === 'denied' && person && claim.cost) {
    change.person = { id: person.id, points: person.points + claim.cost, streak: person.streak };
    change.logs.push({ personId: person.id, delta: claim.cost, reason: `Returned: ${claimLabel(claim)}` });
  }
  return change;
}

// Approving a flexible or per-unit claim with the amount the parent settled on:
// the difference from what was already spent is taken or given back.
export function approveClaimChange(claim, person, quantity, each) {
  const total = quantity * each;
  const final = { ...claim, quantity, each, cost: total };
  const change = { claimUpdate: { id: claim.id, status: 'approved', cost: total, quantity, each }, logs: [], delta: total - claim.cost };
  if (change.delta && person) {
    change.person = { id: person.id, points: person.points - change.delta, streak: person.streak };
    change.logs.push({
      personId: person.id,
      delta: -change.delta,
      reason: change.delta > 0 ? `Reward: ${claimLabel(final)}` : `Returned (changed by a parent): ${claimLabel(final)}`
    });
  }
  return change;
}

// A parent's manual adjustment. Points never go below zero.
export function adjustChange(person, delta) {
  const applied = Math.max(delta, -person.points);
  return {
    person: { id: person.id, points: person.points + applied, streak: person.streak },
    logs: applied ? [{ personId: person.id, delta: applied, reason: 'Parent adjustment' }] : [],
    delta: applied
  };
}

// Point changes from claiming or giving back rewards, and streak saves, are
// spending, not earning.
const SPENDING = /^(Claimed|Returned|Reward|Streak save)\b/;

// Points earned this week (Monday to Sunday) and the average per week over the
// previous `weeks` full weeks, from one person's pointsLog entries. Ticks,
// unticks, bonuses and parent adjustments count; rewards don't. Weeks before
// the hub's first log entry (`since`) are left out of the average; with no
// full week yet, the average is null.
export function weeklyPoints(logs, today, since, weeks = 4) {
  const monday = weekStart(today);
  const first = since ? weekStart(since) : monday;
  const totals = [...Array(weeks + 1)].fill(0);
  for (const log of logs) {
    if (!log.at || SPENDING.test(log.reason || '')) continue;
    const i = Math.round((monday - weekStart(log.at)) / (7 * 24 * 60 * 60 * 1000));
    if (i >= 0 && i <= weeks) totals[i] += log.delta;
  }
  const counted = totals.slice(1).filter((_, i) => addDays(monday, -7 * (i + 1)) >= first);
  return {
    thisWeek: totals[0],
    average: counted.length ? Math.round(counted.reduce((a, b) => a + b, 0) / counted.length) : null
  };
}

// ---- Locked rewards --------------------------------------------------------
//
// A reward with `unlock` is earned week by week. Each Monday-to-Sunday week
// (from `unlock.since`) in which a person meets every habit goal in
// `unlock.habits` earns `unlock.perWeek` claims (default 1). Unused claims
// carry over; a claim that is not declined uses one up. Each goal names a
// habit by the part of its id after the person (`homework` matches
// `evelyn-homework`) and how many approved ticks it needs that week: a number,
// or "goal" for the habit's own weekly goal.

function parseDay(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

// How many ticks a goal needs.
function unlockNeed(goal, habit) {
  if (goal.times === 'goal') return habit ? Math.max(1, habitGoal(habit)) : 1;
  return Math.max(1, Number(goal.times) || 1);
}

// The person's habit for one goal, if they have it.
function unlockHabit(goal, person, habits) {
  return habits.find(h => h.personId === person.id && (h.id === `${person.id}-${goal.habit}` || h.id === goal.habit));
}

// Whether a week starting `monday` met every goal.
function unlockWeekMet(reward, person, habits, monday) {
  return reward.unlock.habits.every(g => {
    const h = unlockHabit(g, person, habits);
    return h && weekCount(h, monday, { approvedOnly: true }) >= unlockNeed(g, h);
  });
}

// Where a person stands with a locked reward, or null if it has no lock.
// `applies` is false for someone with none of its habits (it is hidden for them).
export function unlockStatus(reward, person, habits, claims, today = new Date()) {
  const u = reward.unlock;
  if (!u || !Array.isArray(u.habits) || !u.habits.length || !person) return null;
  const mine = habits.filter(h => h.personId === person.id);
  const thisWeek = weekStart(today);
  const goals = u.habits.map(g => {
    const h = unlockHabit(g, person, mine);
    const need = unlockNeed(g, h);
    const have = h ? weekCount(h, thisWeek, { approvedOnly: true }) : 0;
    const waiting = h ? weekCount(h, thisWeek) - have : 0;
    return { label: g.label || (h ? h.name : g.habit), need, have, waiting, met: !!h && have >= need, missing: !h };
  });
  const perWeek = Math.max(1, Number(u.perWeek) || 1);
  const since = weekStart(parseDay(u.since) || thisWeek);
  let earned = 0;
  for (let m = since; m <= thisWeek; m = addDays(m, 7)) {
    if (unlockWeekMet(reward, person, mine, m)) earned += perWeek;
  }
  const used = claims.filter(c => c.rewardId === reward.id && c.personId === person.id && c.status !== 'denied').length;
  return {
    applies: goals.some(g => !g.missing),
    goals,
    metThisWeek: goals.every(g => g.met),
    earned,
    used,
    left: Math.max(0, earned - used)
  };
}
