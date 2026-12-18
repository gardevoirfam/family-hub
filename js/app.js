import { esc, avatar, colorsFor, icons } from './ui.js';
import { startOfDay, addDays, dayKey, fmt } from './dates.js';
import { renderLogin } from './views/login.js';
import { renderHome, tickClock } from './views/home.js';
import { renderPerson } from './views/person.js';
import { renderKid, kidModel, tickCountdown } from './views/kid.js';
import { plannerParentSections, TAKEN } from './views/planner-parents.js';
import { plannerSettings, plannerKids, planWarnings, ESCALATE_STEPS, itemSettings, choreKey } from './planner.js';
import { renderRewards } from './views/rewards.js';
import { renderRehab, paw } from './views/rehab.js';
import { renderParents, claimDraft, lateTaskDraft } from './views/parents.js';
import { taskChange, habitChange, claimChange, decideChange, approveClaimChange, maxUnits, rewardType, claimLabel, adjustChange, approveHabitChange, parentHabitDayChange, canParentSet, approveTaskChange, unlockStatus, taskPeople, taskState, opensAt, canTick, weekStart, setStreakPauses } from './points.js';
import { hashPin } from './pin.js';
import { loadWeather } from './weather.js';

const root = document.getElementById('app');
const demo = new URLSearchParams(location.search).has('demo');

const state = {
  user: undefined,
  people: [],
  events: [],
  tasks: [],
  rewards: [],
  claims: [],
  // Every claim for a locked reward, to count the unlocked claims used.
  unlockClaims: [],
  // Everyone's habits, for the Parents dialog.
  allHabits: [],
  pendingTasks: [],
  parentPin: { pinHash: '', pinSalt: '' },
  digest: null,
  // Today's Mochi rehab ticks: exercise id -> when it was done.
  rehab: { done: {}, loading: true },
  weather: null,
  openEvent: null,
  claimer: null,
  // How many units of a per-unit reward (such as screen time) are picked, by reward id.
  claimQty: {},
  // The Parents dialog. Unlocking lasts until it is closed.
  parents: { open: false, unlocked: false, pin: '', pinError: false, log: [], edits: {}, habitPerson: null, habitWeek: 0 },
  // The kids' planner settings (planner/settings), with defaults filled in.
  planner: plannerSettings(null),
  // Everyone's pointsLog from the last week, while Parent controls are open.
  parentLog: null,
  // The kid page's "check your plan" box.
  kidUi: { warnOpen: false },
  loading: { people: true, events: true, tasks: true, rewards: true },
  error: '',
  day: dayKey(),
  login: { error: '', busy: false, username: '' },
  // The person page's own data, loaded while that page is open.
  focus: { id: null, tasks: [], habits: [], log: null, plan: null, yesterdayPlan: null, loading: { tasks: true, habits: true, plan: true } },
  toast: ''
};

let source;
let unsubs = [];
// The listener for locked rewards' claims, and which rewards it covers.
let unlockUnsub = null;
let unlockKey = null;
let focusUnsubs = [];
let parentLogUnsub = null;
let toastTimer = null;
let shell = null;

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (parts[0] === 'person' && parts[1]) return { name: 'person', id: parts[1] };
  if (parts[0] === 'rewards') return { name: 'rewards' };
  if (parts[0] === 'rehab') return { name: 'rehab' };
  if (parts[0] === 'parents') return { name: 'parents' };
  return { name: 'home' };
}

function dayBounds() {
  const dayStart = startOfDay();
  return { today: dayStart, dayStart, dayEnd: addDays(dayStart, 1) };
}

function onDataError(err) {
  console.error(err);
  state.error = err && err.code === 'permission-denied'
    ? "This login isn't allowed to read the hub's data yet. A grown-up needs to publish the database rules."
    : "Couldn't load the hub's data. It will retry on its own.";
  render();
}

function stopListeners() {
  unsubs.forEach(u => u());
  unsubs = [];
  if (unlockUnsub) unlockUnsub();
  unlockUnsub = null;
  unlockKey = null;
}

// Follows the claims of whichever rewards are locked behind habits.
function syncUnlockClaims() {
  const ids = state.rewards.filter(r => r.unlock).map(r => r.id).sort();
  const key = ids.join(',');
  if (key === unlockKey) return;
  if (unlockUnsub) unlockUnsub();
  unlockKey = key;
  unlockUnsub = source.watchRewardClaims(ids, list => {
    state.unlockClaims = list;
    render();
  }, onDataError);
}

// keepData shows what's already on screen while fresh data loads, so a
// refresh doesn't flash "Loading…".
function startListeners({ keepData = false } = {}) {
  stopListeners();
  if (!keepData) state.loading = { people: true, events: true, tasks: true, rewards: true };
  state.error = '';
  const { dayStart, dayEnd } = dayBounds();
  state.day = dayKey(dayStart);
  unsubs.push(source.watchPeople(list => {
    state.people = list
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((p, i) => ({ ...p, ...colorsFor(p, i) }));
    state.loading.people = false;
    render();
  }, onDataError));
  unsubs.push(source.watchEvents(dayStart, list => {
    state.events = list;
    state.loading.events = false;
    render();
  }, onDataError));
  unsubs.push(source.watchTasks(dayStart, dayEnd, list => {
    state.tasks = list;
    state.loading.tasks = false;
    render();
  }, onDataError));
  unsubs.push(source.watchRewards(list => {
    state.rewards = list;
    state.loading.rewards = false;
    syncUnlockClaims();
    render();
  }, onDataError));
  unsubs.push(source.watchPendingTasks(list => {
    state.pendingTasks = list;
    render();
  }, onDataError));
  unsubs.push(source.watchAllHabits(list => {
    state.allHabits = list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    render();
  }, onDataError));
  unsubs.push(source.watchClaims(list => {
    state.claims = list;
    render();
  }, onDataError));
  unsubs.push(source.watchDigest(digest => {
    state.digest = digest;
    render();
  }, onDataError));
  // A new document each day, so the checklist starts fresh every morning.
  unsubs.push(source.watchRehab(state.day, done => {
    state.rehab = { done, loading: false };
    render();
  }, onDataError));
  unsubs.push(source.watchPlanner(x => {
    state.planner = plannerSettings(x);
    render();
  }, onDataError));
  unsubs.push(source.watchStreakPauses(list => {
    setStreakPauses(list);
    render();
  }, onDataError));
  unsubs.push(source.watchParentSettings(settings => {
    state.parentPin = settings;
    render();
  }, onDataError));
}

function stopFocus() {
  focusUnsubs.forEach(u => u());
  focusUnsubs = [];
  state.focus = { id: null, tasks: [], habits: [], log: null, plan: null, yesterdayPlan: null, loading: { tasks: true, habits: true, plan: true } };
}

// Keeps the person page's listeners in step with the route.
function syncFocus(route, { refresh = false } = {}) {
  const id = route.name === 'person' ? route.id : null;
  if (id === state.focus.id && !refresh) return;
  if (id && id === state.focus.id) {
    // Same person: resubscribe for fresh data but keep what's on screen.
    focusUnsubs.forEach(u => u());
    focusUnsubs = [];
  } else {
    stopFocus();
  }
  if (!id) return;
  state.focus.id = id;
  focusUnsubs.push(source.watchPersonTasks(id, list => {
    if (state.focus.id !== id) return;
    state.focus.tasks = list;
    state.focus.loading.tasks = false;
    render();
  }, onDataError));
  focusUnsubs.push(source.watchHabits(id, list => {
    if (state.focus.id !== id) return;
    state.focus.habits = list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    state.focus.loading.habits = false;
    render();
  }, onDataError));
  // Today's plan, and yesterday's (for anything moved to today).
  const today = startOfDay();
  focusUnsubs.push(source.watchPlan(id, dayKey(today), plan => {
    if (state.focus.id !== id) return;
    state.focus.plan = plan;
    state.focus.loading.plan = false;
    render();
  }, onDataError));
  focusUnsubs.push(source.watchPlan(id, dayKey(addDays(today, -1)), plan => {
    if (state.focus.id !== id) return;
    state.focus.yesterdayPlan = plan;
    render();
  }, onDataError));
  // This week and the four full weeks before it, for the weekly stars.
  focusUnsubs.push(source.watchPointsLog(addDays(weekStart(new Date()), -28), ({ first, entries }) => {
    if (state.focus.id !== id) return;
    state.focus.log = { first, entries: entries.filter(e => e.personId === id) };
    render();
  }, onDataError));
}

function showToast(text) {
  state.toast = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = ''; render(); }, 2600);
}

async function save(change, okToast) {
  try {
    await source.commit(change);
    if (okToast) showToast(okToast);
    refreshData();
  } catch (err) {
    console.error(err);
    showToast("That didn't save. Try again.");
    render();
  }
}

const LOCKED = () => ({ open: false, unlocked: false, pin: '', pinError: false, log: [], edits: {}, habitPerson: null, habitWeek: 0 });

// Locks Parent controls (the Parents page goes back to its PIN pad) and
// closes the PIN popup used to delete a task.
function closeParents() {
  state.parents = LOCKED();
  stopParentLog();
  render();
}

// The last week of everyone's ticks, for Recent ticks in Parent controls.
function startParentLog() {
  stopParentLog();
  parentLogUnsub = source.watchPointsLog(addDays(startOfDay(), -8), ({ entries }) => {
    state.parentLog = entries;
    render();
  }, onDataError);
}
function stopParentLog() {
  if (parentLogUnsub) parentLogUnsub();
  parentLogUnsub = null;
  state.parentLog = null;
}

function kids() {
  return plannerKids(state.people, state.allHabits, state.planner);
}

// Everything kidModel needs for the kid whose page is open.
function kidArgs(person) {
  const now = new Date();
  return {
    ...dayBounds(), now, person, people: state.people,
    tasks: state.focus.tasks, habits: state.focus.habits, events: state.events,
    settings: state.planner, plan: state.focus.plan, yesterdayPlan: state.focus.yesterdayPlan
  };
}

// Saves a change to one planner item's settings (shared chores have one key).
function savePlannerItem(key, kind, title, patch) {
  const current = itemSettings(state.planner, key, kind, title);
  return save({ plannerSettings: { items: { [key]: { ...current, ...patch } } } });
}

// Starts (or goes back to) the kid's list (layout.overflow is empty now, so
// nothing moves to tomorrow); planning before the plan-by time earns the planning stars once.
function startList(person, force) {
  const args = kidArgs(person);
  const m = kidModel(args);
  const warnings = planWarnings({ habits: state.focus.habits, picked: m.picked, today: args.today, layout: m.layout, dt: m.planDt, time: m.time, options: m.options });
  if (warnings.length && !force) {
    state.kidUi.warnOpen = true;
    render();
    return;
  }
  const plan = state.focus.plan;
  const overflow = m.layout.overflow;
  const moved = [...new Set([...m.moved, ...overflow.map(i => i.key)])];
  // Picked habits are saved by id and chores by key.
  const picked = m.picked.filter(id => !overflow.some(i => (i.kind === 'habit' ? i.id : i.key) === id));
  const change = { plan: { personId: person.id, day: dayKey(args.today), picked, moved, planning: false } };
  if (!plan || !plan.startedAt) change.plan.start = true;
  const t = m.time;
  let toast = '';
  if (t.planStars > 0 && !(plan && plan.planStars) && m.nowMin < t.planBy) {
    change.plan.planStars = t.planStars;
    change.person = { id: person.id, points: person.points + t.planStars, streak: person.streak };
    change.logs = [{ personId: person.id, delta: t.planStars, reason: 'Planned the day' }];
    toast = `Planned before ${fmt.time(new Date(2000, 0, 1, 0, t.planBy))}! +${t.planStars} ${t.planStars === 1 ? 'star' : 'stars'}`;
  }
  state.kidUi.warnOpen = false;
  return save(change, toast || (overflow.length ? `${overflow.length} moved to tomorrow. Let's go!` : "Let's go!"));
}

async function pressPinKey(key) {
  const p = state.parents;
  if (key === 'Clear') p.pin = '';
  else if (key === 'Delete') p.pin = p.pin.slice(0, -1);
  else if (p.pin.length < 4) p.pin += key;
  p.pinError = false;
  render();
  if (p.pin.length === 4) {
    const entered = p.pin;
    const hash = await hashPin(entered, state.parentPin.pinSalt);
    if (state.parents.pin !== entered) return;
    if (hash !== state.parentPin.pinHash) {
      state.parents = { ...state.parents, pin: '', pinError: true };
      render();
      return;
    }
    // The PIN was asked for to delete a swiped task: delete it and close.
    const removal = state.parents.removal;
    if (removal) {
      closeParents();
      return save({ tasks: removal.ids.map(tid => ({ id: tid, remove: true })) }, `Deleted “${removal.title}”.`);
    }
    state.parents = { ...state.parents, unlocked: true, pin: '' };
    startParentLog();
    render();
  }
}

async function handleAction(el) {
  const { action, id } = el.dataset;
  const personById = pid => state.people.find(p => p.id === pid);

  if (action === 'sign-out') {
    if (confirm('Sign out of Family Hub? A grown-up will need the password to sign back in.')) await source.signOut();
    return;
  }
  // On the Parents page, Lock (or Cancel on the PIN pad) locks it and goes home;
  // in the delete-task PIN popup it just closes the popup.
  if (action === 'close-parents') {
    const onPage = !state.parents.open && parseRoute().name === 'parents';
    closeParents();
    if (onPage) location.hash = '#/home';
    return;
  }
  // Deleting a task a row was swiped open for takes the parent PIN.
  if (action === 'delete-task') {
    closeSwipe();
    const ids = el.dataset.ids ? el.dataset.ids.split(',') : [id];
    state.parents = { open: true, unlocked: false, pin: '', pinError: false, log: [], edits: {}, habitPerson: null, habitWeek: 0,
      removal: { ids, title: el.dataset.title || 'this task' } };
    render();
    return;
  }
  if (action === 'toggle-event') {
    state.openEvent = state.openEvent === id ? null : id;
    render();
    return;
  }
  if (action === 'pin-key') return pressPinKey(id);
  if (action === 'pick-claimer') {
    state.claimer = id;
    render();
    return;
  }
  if (action === 'claim-qty') {
    const reward = state.rewards.find(r => r.id === id);
    const person = personById(state.claimer) || state.people[0];
    if (!reward || !person) return;
    const n = (state.claimQty[id] || 1) + Number(el.dataset.delta);
    state.claimQty[id] = Math.max(1, Math.min(n, maxUnits(reward, person)));
    render();
    return;
  }
  if (action === 'keep') {
    const reward = state.rewards.find(r => r.id === id);
    const person = personById(state.claimer) || state.people[0];
    if (!reward || !reward.weekly || !person) return;
    const kept = reward.keptBy.includes(person.id);
    const keptBy = kept ? reward.keptBy.filter(p => p !== person.id) : [...reward.keptBy, person.id];
    return save({ rewardKeep: { id, keptBy } }, kept ? 'Okay, it will go after this week.' : 'Kept! It stays after this week.');
  }
  if (action === 'claim') {
    const reward = state.rewards.find(r => r.id === id);
    const person = personById(state.claimer) || state.people[0];
    if (!reward || !person) return;
    // A locked reward needs an unlocked claim left.
    if (reward.unlock) {
      const lock = unlockStatus(reward, person, state.allHabits, state.unlockClaims);
      if (lock && lock.left < 1) return;
    }
    const type = rewardType(reward);
    if (type === 'flexible') {
      if (person.points <= 0) return;
      return save(claimChange(reward, person), 'Claimed! A parent will set the stars.');
    }
    if (type === 'perUnit') {
      const max = maxUnits(reward, person);
      if (max < 1) return;
      const qty = Math.min(Math.max(1, state.claimQty[id] || 1), max);
      state.claimQty[id] = 1;
      return save(claimChange(reward, person, qty), 'Claimed! A parent will OK it soon.');
    }
    if (person.points < reward.cost) return;
    return save(claimChange(reward, person), 'Claimed! A parent will OK it soon.');
  }
  if (action === 'claim-edit' && state.parents.unlocked) {
    const claim = state.claims.find(c => c.id === id);
    if (!claim || claim.status !== 'pending') return;
    const draft = { ...claimDraft(claim, state.parents.edits) };
    const field = el.dataset.field === 'quantity' ? 'quantity' : 'each';
    draft[field] = Math.max(field === 'quantity' ? 1 : 0, draft[field] + Number(el.dataset.delta));
    state.parents.edits = { ...state.parents.edits, [id]: draft };
    render();
    return;
  }
  if (action === 'approve-claim' && state.parents.unlocked) {
    const claim = state.claims.find(c => c.id === id);
    if (!claim || claim.status !== 'pending') return;
    const person = personById(claim.personId);
    const { quantity, each } = claimDraft(claim, state.parents.edits);
    const change = approveClaimChange(claim, person, quantity, each);
    if (person && person.points - change.delta < 0) return;
    const total = quantity * each;
    const settled = { ...claim, quantity, each, cost: total };
    state.parents.log = [`${person ? person.name : 'Someone'}: ${claimLabel(settled)} approved, ${total} ${total === 1 ? 'star' : 'stars'}`, ...state.parents.log].slice(0, 4);
    return save(change);
  }
  if (action === 'adjust' && state.parents.unlocked) {
    const person = personById(id);
    if (!person) return;
    const change = adjustChange(person, Number(el.dataset.delta));
    if (!change.delta) return;
    const sign = change.delta > 0 ? '+' : '−';
    state.parents.log = [`${person.name}: ${sign}${Math.abs(change.delta)} ${Math.abs(change.delta) === 1 ? "star" : "stars"} (now ${change.person.points})`, ...state.parents.log].slice(0, 4);
    return save(change);
  }
  if ((action === 'late-task-edit' || action === 'late-task-full' || action === 'late-task-none') && state.parents.unlocked) {
    const task = state.pendingTasks.find(t => t.id === id);
    if (!task || !task.pendingAt) return;
    const now = lateTaskDraft(task, state.parents.edits);
    const each = action === 'late-task-full' ? task.points
      : action === 'late-task-none' ? 0
      : Math.max(0, now + Number(el.dataset.delta));
    state.parents.edits = { ...state.parents.edits, ['task:' + id]: { each } };
    render();
    return;
  }
  if (action === 'decide-task' && state.parents.unlocked) {
    const task = state.pendingTasks.find(t => t.id === id);
    if (!task || !task.pendingAt) return;
    const people = taskPeople(task, personById);
    if (!people.length) return;
    const approve = el.dataset.status === 'approved';
    const change = approveTaskChange(task, people, approve, new Date(), lateTaskDraft(task, state.parents.edits));
    const names = people.map(p => p.name).join(' and ');
    state.parents.log = [`${names}: ${task.title} ${approve ? `approved, +${change.delta} ${change.delta === 1 ? 'star' : 'stars'}${people.length > 1 ? ' each' : ''}` : 'not approved'}`, ...state.parents.log].slice(0, 4);
    return save(change);
  }
  if (action === 'decide-habit' && state.parents.unlocked) {
    const habit = state.allHabits.find(h => h.id === id);
    const day = el.dataset.day;
    const person = habit && personById(habit.personId);
    if (!habit || !person || habit.days[day] !== 'pending') return;
    const approve = el.dataset.status === 'approved';
    const change = approveHabitChange(habit, person, day, approve);
    state.parents.log = [`${person.name}: ${habit.name} ${approve ? `approved, +${change.delta} stars` : 'not approved'}`, ...state.parents.log].slice(0, 4);
    return save(change);
  }
  if (action === 'habit-person' && state.parents.unlocked) {
    state.parents.habitPerson = id;
    render();
    return;
  }
  if (action === 'habit-week' && state.parents.unlocked) {
    state.parents.habitWeek = id === '1' ? 1 : 0;
    render();
    return;
  }
  if (action === 'parent-habit-day' && state.parents.unlocked) {
    const habit = state.allHabits.find(h => h.id === id);
    const day = el.dataset.day;
    const person = habit && personById(habit.personId);
    if (!habit || !person || !day) return;
    const [y, m, d] = day.split('-').map(Number);
    const date = new Date(y, m - 1, d, 12);
    if (!canParentSet(habit, date)) return;
    // Tapping a checked square unchecks it; any other square (empty, or
    // waiting for OK) gets checked.
    const done = habit.days[day] !== true;
    const change = parentHabitDayChange(habit, state.allHabits.filter(h => h.personId === person.id), person, day, done);
    const n = Math.abs(change.delta);
    const stars = `${n} ${n === 1 ? 'star' : 'stars'}`;
    state.parents.log = [`${person.name}: ${habit.name} ${done ? 'checked' : 'unchecked'} for ${fmt.weekday(date)}, ${done ? '+' : '−'}${stars}`, ...state.parents.log].slice(0, 4);
    return save(change);
  }
  if (action === 'remove-reward' && state.parents.unlocked) {
    const reward = state.rewards.find(r => r.id === id);
    if (!reward || !reward.active) return;
    if (!confirm(`Remove “${reward.title}” from the rewards?`)) return;
    state.parents.log = [`Removed reward: ${reward.title}`, ...state.parents.log].slice(0, 4);
    return save({ rewardRemove: { id } }, `Removed “${reward.title}”.`);
  }
  if (action === 'decide' && state.parents.unlocked) {
    const claim = state.claims.find(c => c.id === id);
    if (!claim || claim.status !== 'pending') return;
    const status = el.dataset.status;
    const person = personById(claim.personId);
    const who = person ? person.name : 'Someone';
    state.parents.log = [`${who}: ${claimLabel(claim)} ${status === 'approved' ? 'approved' : claim.cost ? `declined, ${claim.cost} stars returned` : 'declined'}`, ...state.parents.log].slice(0, 4);
    return save(decideChange(claim, person, status));
  }

  if (action === 'take-back' && state.parents.unlocked) {
    const entry = (state.parentLog || []).find(e => e.id === id);
    const person = entry && personById(entry.personId);
    if (!entry || !person) return;
    const amount = Math.min(entry.delta, person.points);
    state.parents.log = [`${person.name}: took back ${amount} ${amount === 1 ? 'star' : 'stars'} for ${entry.reason}`, ...state.parents.log].slice(0, 4);
    return save({
      person: { id: person.id, points: person.points - amount, streak: person.streak },
      // Logged even when 0 stars could be taken, so the tick shows as taken back.
      logs: [{ personId: person.id, delta: -amount, reason: TAKEN + entry.reason }]
    });
  }
  if (action === 'catch-done' && state.parents.unlocked) {
    const task = state.tasks.find(t => t.id === id);
    if (!task || task.done) return;
    const who = el.dataset.person ? personById(el.dataset.person) : null;
    const people = who ? [who] : taskPeople(task, personById);
    if (!people.length) return;
    const change = taskChange(task, people, true);
    if (task.onlyOne) change.task.doneBy = people[0].id;
    state.parents.log = [`${people.map(p => p.name).join(' and ')}: ${task.title} marked done, +${change.delta}`, ...state.parents.log].slice(0, 4);
    return save(change);
  }
  if (action === 'catch-skip' && state.parents.unlocked) {
    state.parents.log = [`Skipped: ${el.dataset.title || 'a chore'}`, ...state.parents.log].slice(0, 4);
    return save({ tasks: [{ id, remove: true }] });
  }
  if (action === 'planner-kid' && state.parents.unlocked) {
    state.parents.plannerKid = id;
    render();
    return;
  }
  if (action === 'planner-time' && state.parents.unlocked) {
    const k = el.dataset.k;
    const t = state.planner.time;
    if (!(k in t)) return;
    const v = Math.max(0, Math.min(k === 'planStars' ? 5 : 24 * 60, t[k] + Number(el.dataset.delta) * Number(el.dataset.step || 1)));
    return save({ plannerSettings: { time: { ...t, [k]: v } } });
  }
  if ((action === 'planner-level' || action === 'planner-mins' || action === 'planner-esc') && state.parents.unlocked) {
    const key = el.dataset.key;
    if (!key) return;
    const kind = key.startsWith('habit:') ? 'habit' : 'chore';
    const habit = kind === 'habit' && state.allHabits.find(h => 'habit:' + h.id === key);
    const task = kind === 'chore' && state.tasks.find(t => choreKey(t) === key);
    const title = habit ? habit.name : task ? task.title : '';
    const cur = itemSettings(state.planner, key, kind, title);
    if (action === 'planner-level') return savePlannerItem(key, kind, title, { level: Number(el.dataset.level) });
    if (action === 'planner-mins') return savePlannerItem(key, kind, title, { mins: Math.max(5, Math.min(180, cur.mins + 5 * Number(el.dataset.delta))) });
    const i = ESCALATE_STEPS.indexOf(cur.esc);
    return savePlannerItem(key, kind, title, { esc: ESCALATE_STEPS[(i + 1) % ESCALATE_STEPS.length] });
  }

  if (action === 'toggle-rehab') {
    const day = dayKey();
    if (day !== state.day) return refreshData();
    const done = !state.rehab.done[id];
    return save({ rehab: { day, id, done } });
  }

  const person = personById(state.focus.id);
  if (!person) return;
  if (action === 'pick-habit') {
    const habit = state.focus.habits.find(h => h.id === id);
    if (!habit || habit.days[dayKey()]) return;
    const m = kidModel(kidArgs(person));
    const on = !m.picked.includes(id);
    const picked = on ? [...m.picked, id] : m.picked.filter(x => x !== id);
    // Adding a habit back brings it back from tomorrow too.
    const moved = m.moved.filter(k => k !== 'habit:' + id);
    state.kidUi.warnOpen = false;
    return save({ plan: { personId: person.id, day: dayKey(), picked, moved } });
  }
  if (action === 'pick-chore') {
    const key = el.dataset.key;
    if (!key) return;
    const m = kidModel(kidArgs(person));
    const picked = m.picked.includes(key) ? m.picked.filter(x => x !== key) : [...m.picked, key];
    state.kidUi.warnOpen = false;
    return save({ plan: { personId: person.id, day: dayKey(), picked, moved: m.moved.filter(k => k !== key) } });
  }
  if (action === 'start-list') return startList(person, false);
  if (action === 'start-anyway') return startList(person, true);
  if (action === 'close-warn') {
    state.kidUi.warnOpen = false;
    render();
    return;
  }
  if (action === 'change-plan') {
    const m = kidModel(kidArgs(person));
    return save({ plan: { personId: person.id, day: dayKey(), picked: m.picked, moved: m.moved, planning: true } });
  }
  if (action === 'locked-item') {
    showToast('Do the High and Medium ones first');
    return render();
  }
  if (action === 'toggle-task') {
    const task = state.focus.tasks.find(t => t.id === id);
    if (!task) return;
    // A task can't be ticked before its day (or window) starts.
    const status = taskState(task);
    // A shared task pays everyone on it; an only-one task pays whoever ticks it
    // (and unticking takes the stars back from that person).
    const people = taskPeople(task, personById, person, status === 'open');
    if (status === 'later') {
      showToast(`${task.title} can be done from ${fmt.weekday(opensAt(task))}`);
      return render();
    }
    // Ticking an open task does it; ticking a done or waiting one undoes that.
    const change = taskChange(task, people, status === 'open');
    if (task.onlyOne) change.task.doneBy = status === 'open' ? person.id : null;
    const names = people.map(p => p.name).join(' and ');
    if (change.pending) showToast(`${task.title}: waiting for a grown-up to OK it`);
    else if (change.delta > 0) showToast(`Nice work, ${names}! +${change.delta} ${change.delta === 1 ? 'star' : 'stars'}${people.length > 1 ? ' each' : ''}`);
    return save(change);
  }
  if (action === 'toggle-habit') {
    const habit = state.focus.habits.find(h => h.id === id);
    if (!habit || !canTick(habit, new Date())) return;
    const done = !habit.days[dayKey()];
    const change = habitChange(habit, state.focus.habits, person, done);
    if (change.pending) showToast(`${habit.name}: waiting for a grown-up to OK it`);
    else if (change.bonus) showToast(`${habit.name} goal met this week! +${change.delta} stars`);
    else if (done) showToast(`${habit.name} done! +${change.delta} stars`);
    return save(change);
  }
}

// The forecast only refetches once it is a while old, so calling this often is cheap.
function refreshWeather() {
  loadWeather(weather => {
    state.weather = weather;
    render();
  });
}

// Re-reads everything from the server. Listeners already stream changes; this
// is a belt-and-braces refresh on tab switches, after taps and on wake-up.
function refreshData() {
  if (!state.user) return;
  refreshWeather();
  startListeners({ keepData: true });
  syncFocus(parseRoute(), { refresh: true });
}

function navHtml(route) {
  const personBtns = state.people.map(p => {
    const active = route.name === 'person' && route.id === p.id;
    const style = active ? `background:${p.soft};color:${p.color}` : '';
    return `<a class="nav-btn" href="#/person/${encodeURIComponent(p.id)}" style="${style}" ${active ? 'aria-current="page"' : ''}>${avatar(p, 42)}${esc(p.name)}</a>`;
  }).join('');
  const link = (name, href, icon, label) =>
    `<a class="nav-btn ${route.name === name ? 'active' : ''}" href="${href}" ${route.name === name ? 'aria-current="page"' : ''}>${icon}${label}</a>`;
  return `
    <div class="logo dark">FH</div>
    ${link('home', '#/home', icons.home, 'Home')}
    ${personBtns}
    ${link('rehab', '#/rehab', paw(26), 'Mochi Rehab')}
    ${link('rewards', '#/rewards', icons.gift, 'Rewards')}
    <div class="nav-spacer"></div>
    <a class="nav-btn small ${route.name === 'parents' ? 'active' : ''}" href="#/parents" ${route.name === 'parents' ? 'aria-current="page"' : ''}>${icons.lock}Parents</a>
    <button type="button" class="nav-btn small" data-action="sign-out">${icons.signOut}Sign out</button>`;
}

function mainHtml(route) {
  const now = new Date();
  const banner = state.error ? `<div class="empty form-error" role="alert" style="margin-bottom:20px">${esc(state.error)}</div>` : '';
  if (route.name === 'person') {
    if (state.loading.people) return banner + '<div class="empty">Loading…</div>';
    const person = state.people.find(p => p.id === route.id);
    if (person && kids().some(k => k.id === person.id)) {
      return banner + renderKid({
        ...kidArgs(person), log: state.focus.log, openNotes: state.openEvent, ui: state.kidUi,
        loading: state.focus.loading, planLoading: state.focus.loading.plan
      });
    }
    return banner + renderPerson({
      now, ...dayBounds(),
      person: state.people.find(p => p.id === route.id),
      people: state.people,
      tasks: state.focus.tasks, habits: state.focus.habits, log: state.focus.log, loading: state.focus.loading,
      openNotes: state.openEvent
    });
  }
  if (route.name === 'parents') {
    return banner + `<div class="card parents-page">${renderParents(parentsArgs())}</div>`;
  }
  if (route.name === 'rehab') {
    return banner + renderRehab({ ...state.rehab, now });
  }
  if (route.name === 'rewards') {
    return banner + renderRewards({
      people: state.people, rewards: state.rewards, claims: state.claims,
      unlockClaims: state.unlockClaims, habits: state.allHabits,
      claimer: state.claimer, claimQty: state.claimQty, loading: state.loading
    });
  }
  return banner + renderHome({ now, ...dayBounds(), ...state });
}

function ensureShell() {
  if (shell) return shell;
  root.innerHTML = `
    <div class="shell">
      <nav class="nav" aria-label="Main"></nav>
      <main class="main" id="main"></main>
    </div>
    <div class="offline" role="status" hidden>Offline. Showing saved info.</div>
    <div class="toast" role="status" hidden></div>
    <div class="overlay"></div>`;
  shell = {
    nav: root.querySelector('.nav'),
    main: root.querySelector('.main'),
    offline: root.querySelector('.offline'),
    toast: root.querySelector('.toast'),
    overlay: root.querySelector('.overlay')
  };
  return shell;
}

function render() {
  if (state.user === undefined) return;
  if (!state.user) {
    shell = null;
    renderLogin(root, { ...state.login, onSubmit: handleSignIn });
    return;
  }
  const s = ensureShell();
  const route = parseRoute();
  syncFocus(route);
  setHtml(s.nav, navHtml(route));
  setHtml(s.main, mainHtml(route));
  s.offline.hidden = navigator.onLine;
  s.toast.hidden = !state.toast;
  s.toast.textContent = state.toast;
  if (state.parents.open) {
    // The dialog itself stays put so its scroll position survives updates.
    if (!s.overlay.firstElementChild) {
      s.overlay.innerHTML = '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Parent controls"></div></div>';
    }
    setHtml(s.overlay.querySelector('.dialog'), renderParents(parentsArgs()));
  } else if (s.overlay.firstElementChild) {
    s.overlay.innerHTML = '';
  }
}

// What the Parents page (or the delete-task PIN popup) shows.
function parentsArgs() {
  return { ...state.parents, people: state.people, claims: state.claims, rewards: state.rewards, allHabits: state.allHabits, pendingTasks: state.pendingTasks, hasPin: !!state.parentPin.pinHash,
    planner: state.parents.unlocked ? plannerParentSections({
      people: state.people, kids: kids(), plannerKid: state.parents.plannerKid, settings: state.planner,
      tasks: state.tasks, habits: state.allHabits, events: state.events, logEntries: state.parentLog, now: new Date()
    }) : undefined };
}

// Replaces an element's content only when it changed. The hub re-renders every
// minute and on each data update, and rebuilding a scrolling area under a
// finger freezes scrolling on the iPad.
function setHtml(el, html) {
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

async function handleSignIn(username, password) {
  if (!username || !password) {
    state.login = { busy: false, username, error: 'Enter the username and password.' };
    render();
    return;
  }
  state.login = { busy: true, username, error: '' };
  render();
  try {
    await source.signIn(username, password);
    state.login = { busy: false, username: '', error: '' };
  } catch (err) {
    state.login = { busy: false, username, error: err.message };
    render();
  }
}

async function boot() {
  try {
    ({ source } = demo ? await import('./source-demo.js') : await import('./source-firebase.js'));
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="boot"><div class="card" style="max-width:480px"><h2>Can't start Family Hub</h2><p class="note" style="margin-top:10px">Check the internet connection, then reload the page.</p></div></div>`;
    return;
  }
  source.onAuth(user => {
    const wasSignedIn = !!state.user;
    state.user = user;
    if (user && !wasSignedIn) { startListeners(); refreshWeather(); }
    if (!user) {
      stopListeners();
      stopFocus();
      state.parents = { open: false, unlocked: false, pin: '', pinError: false, log: [], edits: {}, habitPerson: null, habitWeek: 0 };
      state.people = []; state.events = []; state.tasks = [];
    }
    render();
  });
  if (demo && !state.user) await source.signIn('demo');
}

// One click handler for every [data-action] button in the signed-in app.
root.addEventListener('click', e => {
  // The click that ends a swipe does nothing, and a tap on a row that is
  // swiped open just closes it again.
  if (swipe.moved) { swipe.moved = false; return; }
  if (swipe.open && !e.target.closest('.task-delete')) {
    const inOpenRow = swipe.open.contains(e.target);
    closeSwipe();
    if (inOpenRow) return;
  }
  const btn = e.target.closest('[data-action]');
  if (btn && shell) handleAction(btn);
});

// Swipe a task row left to uncover its Delete button. Vertical drags still
// scroll the page (the rows allow pan-y only), and a short drag snaps back.
const SWIPE_OPEN = 104;
const swipe = { row: null, x: 0, y: 0, dx: 0, dragging: false, moved: false, open: null };

function setOffset(row, dx, animate) {
  const card = row.querySelector('.task');
  card.style.transition = animate ? 'transform 0.18s ease' : 'none';
  card.style.transform = dx ? `translateX(${dx}px)` : '';
  row.classList.toggle('swiping', dx !== 0);
}

function closeSwipe() {
  if (swipe.open && swipe.open.isConnected) setOffset(swipe.open, 0, true);
  swipe.open = null;
}

root.addEventListener('pointerdown', e => {
  const row = e.target.closest('.task-swipe');
  if (!row || e.target.closest('.task-delete') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  swipe.row = row;
  swipe.x = e.clientX;
  swipe.y = e.clientY;
  swipe.dx = 0;
  swipe.dragging = false;
  swipe.moved = false;
});

root.addEventListener('pointermove', e => {
  const row = swipe.row;
  if (!row) return;
  const start = row === swipe.open ? -SWIPE_OPEN : 0;
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  if (!swipe.dragging) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe.row = null; return; }
    if (Math.abs(dx) < 10) return;
    swipe.dragging = true;
    if (swipe.open && swipe.open !== row) closeSwipe();
  }
  swipe.dx = Math.max(-SWIPE_OPEN * 1.4, Math.min(0, start + dx));
  setOffset(row, swipe.dx, false);
});

function endSwipe() {
  const row = swipe.row;
  swipe.row = null;
  if (!row || !swipe.dragging) return;
  swipe.moved = true;
  // Forget the drag if no click follows it (for example a cancelled touch).
  setTimeout(() => { swipe.moved = false; }, 400);
  if (swipe.dx < -SWIPE_OPEN / 2) {
    setOffset(row, -SWIPE_OPEN, true);
    swipe.open = row;
  } else {
    setOffset(row, 0, true);
    if (swipe.open === row) swipe.open = null;
  }
}
root.addEventListener('pointerup', endSwipe);
root.addEventListener('pointercancel', endSwipe);

window.addEventListener('hashchange', () => {
  state.toast = '';
  // Leaving (or coming back to) the Parents page locks it again.
  if (state.parents.unlocked || state.parents.pin) closeParents();
  state.kidUi.warnOpen = false;
  refreshData();
  render();
  if (shell) shell.main.scrollTop = 0;
});
window.addEventListener('online', render);
window.addEventListener('offline', render);

// The iPad stays open for days: refresh the greeting and roll "today" over at midnight.
// Coming back to the app (screen on, or switching back from another app)
// reloads the page, which picks up new versions of the app and fresh data.
// A short glance away only refreshes the data. While the hub sits open, it
// also reloads every hour once nobody has touched it for a couple of minutes.
// Reloads only happen while signed in and online, so they never leave a blank page.
const RELOAD_AFTER_HIDDEN = 60 * 1000;
const RELOAD_EVERY = 60 * 60 * 1000;
const IDLE_BEFORE_RELOAD = 2 * 60 * 1000;
const loadedAt = Date.now();
let lastTouch = Date.now();
let hiddenAt = null;

['pointerdown', 'keydown', 'scroll'].forEach(type =>
  window.addEventListener(type, () => { lastTouch = Date.now(); }, { capture: true, passive: true }));

function canReload() {
  return state.user && navigator.onLine && !demo && !state.parents.open && !state.parents.unlocked;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    // Screen off locks the parent controls again.
    if (state.parents.open || state.parents.unlocked) closeParents();
    return;
  }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = null;
  if (away > RELOAD_AFTER_HIDDEN && canReload()) location.reload();
  else refreshData();
});

setInterval(() => {
  if (!state.user) return;
  if (Date.now() - loadedAt > RELOAD_EVERY && Date.now() - lastTouch > IDLE_BEFORE_RELOAD && canReload()) {
    location.reload();
    return;
  }
  refreshWeather();
  if (dayKey() !== state.day) {
    startListeners();
    stopFocus();
  }
  render();
}, 60 * 1000);

setInterval(() => { tickClock(); tickCountdown(root); }, 1000);

boot();
