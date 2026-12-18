# Family Hub data model

All data lives in Cloud Firestore in the `familyhub-10926` project. The Claude task
login creates and edits content; the iPad login reads it and makes small writes.
The Firestore rules (kept privately) enforce exactly which fields the iPad may change.

Fields are named `points` (and the log `pointsLog`), but the app shows them to the family as **stars**. Any text the task writes that people see (reward details, messages) should say stars.

Dates are Firestore `Timestamp`s. Document ids are free-form unless noted; short
readable ids (for example `maya`) make the data easier to work with.

## `people/{personId}`

| Field    | Type   | Notes |
|----------|--------|-------|
| `name`   | string | Shown in the nav and on cards. |
| `order`  | number | Sort order in the nav (lowest first). |
| `color`  | string | Optional `#RRGGBB`. A palette color is used when missing. |
| `soft`   | string | Optional light tint `#RRGGBB` for backgrounds. Derived from `color` when missing. |
| `points` | int    | Current balance. The iPad may change it (never below 0). |
| `streak` | int    | Longest current habit streak, in weeks. The iPad may change it. |

## `tasks/{taskId}`

| Field      | Type      | Notes |
|------------|-----------|-------|
| `personId` | string    | Id of a `people` document. Leave empty for a shared job. |
| `personIds`| string[]  | Optional. For a shared job, everyone it belongs to, e.g. `["evelyn", "wesley"]`. It shows on each of their pages and one tick gives every one of them the full points. |
| `title`    | string    | |
| `notes`    | string    | Optional instructions. On the person page the task shows a "How to" hint; tapping the task's text opens them. Line breaks are kept. |
| `start`    | timestamp | Optional. When the job opens, for a job with a window such as Friday to Sunday. It shows under Today for every day of the window. |
| `due`      | timestamp | When the task is due (the end of the window). On time means done before this. Leave it out for an any-time or repeating task (full points whenever it's done). |
| `points`   | int       | Full value. Since December 2026 (honor system) a late tick pays full points right away; parents take stars back by hand if needed. |
| `done`     | bool      | **Must be set** (use `false` for new tasks); the home page queries on it. The iPad may change it. |
| `doneAt`   | timestamp | Set when ticked done, `null` otherwise. The iPad may change it. |
| `cooldownDays` | number | Optional. Makes a **repeating** task: it has no `due`, can be done any time, and after each completion it rests for this many days (fractions allowed) before it can be done again. One document is reused; every completion is in `pointsLog`. Once it has been ready again for 3 days without being done, the app shows it in red at the top as "Not done in a while" (`STALE_DAYS` in js/points.js). |
| `onlyOne` | bool | Optional, for a shared task. Only one of `personIds` does it: whoever ticks it gets the stars, and it shows as done ("Done by Evelyn") for the others. |
| `doneBy` | string | Set by the iPad on an `onlyOne` task: the id of the person who ticked it (cleared when unticked or not approved). Approval pays only this person. |
| `needsApproval` | bool | Ignored since December 2026 (honor system): ticks pay right away. Older ticks still waiting in `pendingAt` can be approved in the Parents panel. |
| `pendingAt` | timestamp | Only on ticks made before December 2026 that are still waiting for approval; `null` otherwise. New ticks never set it. |
| `award`    | int       | The stars each person got for a late tick (full points when ticked, or what a parent chose for an older pending one). `null` otherwise. |
| `removedAt` | timestamp | Set by the iPad when a parent swipes the task away (with the PIN). The app hides it from then on. The document is kept so the chore schedule and calendar sync don't make it again; to bring it back, clear this field. |
| `choreId`  | string    | Set on jobs made from the chore schedule (see `settings/schedule`). Their id is `<choreId>-<due date>`. The app shows only the earliest open copy of a task, so while one is late and not ticked it stays as the single task until it's done. `generate` keeps making upcoming copies (the next one shows once the late one is ticked) and hides (sets `removedAt` on) only copies that go late behind an open late one. |
| `readyId`  | string    | Set on tasks made from a calendar event (schedule `ready` rules). Their id is `ready-<personId>-<calendar event id>` (before the event) or `packup-<personId>-<calendar event id>` (after it). |
| `eventId`  | string    | The `events` document a "be ready" task belongs to. |

## `habits/{habitId}`

| Field      | Type   | Notes |
|------------|--------|-------|
| `personId` | string | Id of a `people` document. |
| `name`     | string | |
| `order`    | number | Optional sort order on the person page. |
| `points`   | int    | Optional. Points per tick (default 2). |
| `perWeek`  | int    | Optional. Ticks needed per Monday-to-Sunday week, 0 to 7 (0: an optional habit with no weekly goal, no bonus or streak; ticks still earn points) (default: every day, or every day in `weekdays`). It is a goal, not a limit: ticks past it still earn their points (the bonus is paid once, when the goal is met). Each habit has its own streak: weeks in a row in which it met its goal (shown with a flame next to the habit). |
| `weekdays` | string[] | Optional. The days the habit is for, e.g. `["sat"]` or `["mon", "wed", "fri"]`. It can only be ticked on those days; other days are blank. Without it, every day. `perWeek` defaults to the number of these days. |
| `usual`    | string[] | Optional. The habit's usual days, e.g. `["mon", "tue", "wed", "thu", "fri"]` for homework. Ticks on other days still count (make-up days). Parent controls warn when the goal now needs make-up days, and mark it critical or red alert when the week can't spare a day or the goal can't be met. Without it, every day it is for. |
| `needsApproval` | bool | Ignored since December 2026 (honor system): ticks pay right away. Older `"pending"` days can still be approved or declined in the Parents panel. |
| `bonus`    | int    | Optional. Extra points earned by the tick that meets this habit's weekly goal (default 0, no bonus). Doubled (not compounding) when the habit also met its goal the week before, e.g. 4, 8, 8. Unticking that day takes it back. |
| `days`     | map    | Keys are local dates `YYYY-MM-DD`, value `true` when done (or `"pending"` while waiting for approval), or `"saved"` on older days that were filled in with a streak save (removed in December 2026; those days still count toward the goal, streak and bonus). In Parent controls a parent can check or uncheck any day from last Monday through today on the same squares the person page uses; that gives or takes back its points and any weekly bonus (logged as "... (checked by a parent) (YYYY-MM-DD)" or "... (unchecked by a parent) (YYYY-MM-DD)"). A parent's check is never `"pending"`, and checking a pending day approves it. The iPad may change it. |

## `events/{eventId}`

| Field    | Type      | Notes |
|----------|-----------|-------|
| `title`  | string    | |
| `place`  | string    | Optional second line (a place or a note like "Bring the blue book"). |
| `notes`  | string    | Optional details shown when the event is tapped on the home page, such as gear to bring. Line breaks are kept. |
| `start`  | timestamp | Start time. For all-day events use local midnight and set `allDay`. |
| `allDay` | bool      | Optional. |
| `end`    | timestamp | Optional end time of a timed event. |
| `who`    | string[]  | Person ids. Empty (or `["all"]`) means everyone. |
| `source` | string    | `calendar` for events copied from Google Calendar (id `cal-<calendar event id>`). The copy step updates and removes only these. |

## `rewards/{rewardId}`

Written with `tools/hubtask.py rewards set FILE` (a JSON list of these, each with its `id`).

| Field    | Type   | Notes |
|----------|--------|-------|
| `title`  | string | |
| `detail` | string | |
| `type`   | string | `fixed` (default), `flexible` or `perUnit`. |
| `cost`   | int    | `fixed`: points needed. `flexible`: optional starting suggestion for the parent (default 0). `perUnit`: points per unit. |
| `unit`   | string | `perUnit` only: what one unit is, e.g. `15 minutes`. |
| `unitMinutes` | int | Optional, `perUnit` only: minutes in one unit, so totals read "1 hour 15 minutes". |
| `maxQty` | int    | Optional, `perUnit` only: most units in one claim (default 20). |
| `order`  | int    | Optional sort order on the Rewards page (then by cost). |
| `weekly` | bool   | Optional. `true` for the 4 rotating "This week's rewards" slots, shown in their own group at the top of the Rewards page. The weekly reward routine replaces these every Monday and leaves the others alone. |
| `keptBy` | array  | Optional. Person ids who tapped Keep on a weekly reward. The iPad may change it. On Monday the weekly reward routine makes a kept reward permanent (drops `weekly` and `keptBy`) instead of rotating it out. |
| `unlock` | map    | Optional. Locks the reward behind weekly habit goals; see **Locked rewards** below. |
| `active` | bool   | Hidden when `false`. A parent can remove a kept reward (id starting `wk-`, no longer weekly) in Parent controls, which sets this to `false`. |

- **fixed**: claiming spends `cost` right away; declining gives it back.
- **flexible** (e.g. a Pokémon pack): claiming spends nothing. In the Parents panel a
  grown-up sets the points to take, then approves; the points come off then.
- **perUnit** (e.g. screen time, 1 point = 15 minutes): the kid picks how many units and
  claiming spends `quantity × cost`. When approving, a grown-up can change the quantity
  and the points per unit; the difference is taken or given back.

**Locked rewards.** `unlock` is
`{ since: "YYYY-MM-DD", perWeek: 1, habits: [{ habit: "homework", times: "goal", label: "Homework" }, ...] }`.
`habit` is the part of the habit id after the person (`homework` matches `evelyn-homework`);
`times` is how many approved ticks (or saved days) that habit needs in the week, or `"goal"`
for the habit's own weekly goal; `label` is the name shown on the card. Each Monday-to-Sunday
week from `since` in which a person meets every goal earns `perWeek` claims (default 1), as soon
as the last goal is met. Unused claims carry over to later weeks; every claim of the reward that
is not declined uses one up. The card is greyed out with the goals and this week's progress
until the person has a claim left, and hidden for anyone who has none of its habits.

## `claims/{claimId}`

Created by the iPad when someone claims a reward.

| Field       | Type      | Notes |
|-------------|-----------|-------|
| `personId`  | string    | |
| `rewardId`  | string    | |
| `title`     | string    | Copied from the reward. |
| `cost`      | int       | Points spent so far (0 for a flexible claim until approved); the final amount once approved. |
| `type`      | string    | `flexible` or `perUnit`; missing for fixed claims. |
| `quantity`  | int       | Flexible and per-unit claims: units asked for (1 for flexible); the approved amount once approved. |
| `each`      | int       | Flexible and per-unit claims: points per unit (for flexible, the points). |
| `unit`, `unitMinutes` | string, int | Per-unit claims: copied from the reward. |
| `status`    | string    | `pending`, then `approved` or `denied`. |
| `createdAt` | timestamp | |
| `decidedAt` | timestamp | Set when a parent decides. |

## `pointsLog/{entryId}`

Append-only history written next to every point change.

The person page sums it into points earned this week and the average per week over the previous 4 full weeks (Monday to Sunday). Entries whose `reason` starts with `Claimed`, `Returned` or `Reward` are reward spending and don't count as earned.

| Field      | Type      | Notes |
|------------|-----------|-------|
| `personId` | string    | |
| `delta`    | int       | Positive or negative. |
| `reason`   | string    | For example "Feed the cat (on time)". |
| `at`       | timestamp | |

## `settings/{settingId}`

App settings, written by the Claude task login.

`settings/parent`: `pinHash` (hex SHA-256 of `<pinSalt>:<pin>`) and `pinSalt` (random hex). Unlocks the Parents controls on the iPad.

`settings/schedule`: the repeating chores. `tools/hubtask.py generate` turns it into
`tasks`, and `tools/hubtask.py schedule set FILE` replaces it after checking it.

```json
{
  "timezone": "America/Toronto",
  "chores": [
    { "id": "laundry", "title": "Laundry", "personIds": ["evelyn", "wesley"], "points": 10,
      "repeat": "weekly", "opens": "fri 00:00", "due": "sun 20:00" },
    { "id": "dishwasher", "title": "Unload the dishwasher", "personIds": ["wesley"], "points": 5,
      "repeat": "daily", "due": "19:00", "days": ["mon", "wed", "fri"] }
  ]
}
```

- `id`: lowercase letters, digits and dashes; used in each job's id.
- `repeat`: `daily` (optional `days` limits it to those weekdays) or `weekly`.
- `due`: `HH:MM` for daily chores, `<day> HH:MM` for weekly ones. `opens` (weekly only) gives the job a window, such as Friday to Sunday.
- `paused`: optional; `true` stops new copies without deleting the chore.
- `onlyOne`: optional; `true` makes each copy an only-one task (one person does it and gets the stars; see `tasks.onlyOne`).
- `notes`: optional instructions copied onto each copy (see `tasks.notes`).

`ready` (optional, in the same document): "be ready" tasks made from calendar events.
Each time `tools/hubtask.py events set` copies the calendar, every upcoming timed event
whose title contains one of a rule's `match` words gets one task per person in
`personIds` (only those the event names in `who`, when it names any), due
`minutesBefore` (default 30) before it starts. A rule with `minutesAfter` instead
makes a task that opens when the event ends and is due that many minutes later; the
end comes from the event's `end`, else its start plus the rule's `durationMinutes`
(no task when neither is known). Closures ("No Taekwondo – ...") and
all-day events are skipped. The tasks move with their event and are removed when it
goes away, unless they are already ticked.

```json
"ready": [
  { "id": "ready-tkd", "title": "Be ready for Taekwondo", "match": ["taekwondo", "tkd"],
    "personIds": ["evelyn", "wesley"], "points": 1, "minutesBefore": 30 },
  { "id": "packup-tkd", "title": "Put away your Taekwondo things", "match": ["taekwondo", "tkd"],
    "personIds": ["evelyn", "wesley"], "points": 1, "minutesAfter": 60, "durationMinutes": 45 }
]
```

`settings/streaks`: `pauses`, a list of `{ from, to }` days (`"YYYY-MM-DD"`, `to` optional = still going), for example a school holiday. Any Monday-to-Sunday week touching a pause never breaks a habit streak: if the goal is met it still adds a week and the bonus is still doubled; if not, the week is skipped.

`settings/digest`: the weekly summary shown at the bottom of the home page, written
by the Weekly Digest routine with `tools/hubtask.py digest set FILE`. The card is
hidden when there are no sections.

```json
{
  "title": "Week of Sun Oct 4",
  "updatedAt": "<timestamp, set by the script>",
  "sections": [
    { "heading": "Heads up", "items": [{ "when": "Fri Oct 9", "text": "No school: PA day" }] },
    { "heading": "Usual schedule", "items": [{ "when": "Mon & Thu, 5pm", "text": "Taekwondo" }] },
    { "heading": "Action items", "items": [{ "when": "", "text": "Register for School Cash Online" }] }
  ]
}
```

## `planner/settings`

The kids' planner (the kid page: plan the day, then work the list). Written by the iPad from Parent controls, or by the task login.

| Field   | Type   | Notes |
|---------|--------|-------|
| `time`  | map    | Minutes after midnight unless noted: `from` (930, school days start 3:30 PM), `target` (1080, try to be done by 6:00 PM every day; a goal, not a cutoff), `to` (no longer used), `buffer` (15 min to get ready before an activity), `weekend` (150 min of task time on Sat and Sun), `planBy` (540, plan before 9:00 AM for stars), `planStars` (1). Missing fields use these defaults. |
| `items` | map    | Per chore or habit: `{ level, mins, esc }`. Keys: `chore:<choreId or title>|<sorted personIds>` (one key for a shared chore) or `habit:<habit id>`. `level` 0 High, 1 Medium (default), 2 Low, 3 Optional. `mins` default 10 for chores, 20 for habits (or the minutes in the name, e.g. "Practice piano 30 minutes"). `esc`: days not done (late, or ready again) before a chore moves up to High; 0 never. Habits picked by the kid always count as Medium. |
| `kids`  | string[] | Optional. Who gets the planner page. Default: everyone with habits. |

A kid's task time each day is a time bank to use any time; `target` is the time to try to be done by, and kids can keep working after it. School days: the free time from `from` to `target` minus their calendar events (an event counts for a kid when `who` names them or names no one) and `buffer` before each. Weekends: `weekend` minutes. The bank goes down by the minutes of each item ticked. A plan longer than the bank, or than the free time left before `target`, only gets a warning; picked items always stay on the list.

## `plans/{personId}_{YYYY-MM-DD}`

One kid's plan for one day, written by the iPad.

| Field       | Type      | Notes |
|-------------|-----------|-------|
| `personId`, `day` | string | Match the document id. |
| `picked`    | string[]  | Habit ids and chore keys (`chore:...`, see `items`) the kid added for today. High chores (and chores moved up to High) are always on the list; other chores are only on it when picked. |
| `moved`     | string[]  | Planner item keys (see `items` above) that didn't fit and moved to tomorrow. Habits and chores moved here start out picked the next day. |
| `planning`  | bool      | True while the kid went back to change a started plan. |
| `startedAt` | timestamp | When the list was first started. |
| `planStars` | int       | Stars given for planning before `planBy` (once a day, also in pointsLog as "Planned the day"). |

Parents take stars back for a tick in Parent controls; that writes a pointsLog entry with reason `Taken back: <the tick's reason>`.

## `rehab/{day}`

Mochi's daily rehab checklist (the Mochi Rehab tab), one document per day named
`YYYY-MM-DD` in the iPad's local time, so the list starts fresh each morning. No stars.
The exercises themselves are listed in `js/rehab.js`. The iPad creates and updates these.

| Field  | Type   | Notes |
|--------|--------|-------|
| `day`  | string | Same as the document id. |
| `done` | map    | Exercise id (e.g. `warmup`) -> timestamp it was ticked. Unticking removes the key. |

## `roles/{uid}`

One document per login, named by its User UID from Firebase console > Authentication.
Created by hand in the console; the app can't write here.

| Field  | Type   | Notes |
|--------|--------|-------|
| `role` | string | `hub` for the iPad, `task` for the Claude task. |
