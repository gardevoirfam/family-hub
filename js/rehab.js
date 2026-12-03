// Mochi's daily home rehab: done once a day by Charles or Steffanie, no stars.
// Each day's ticks are stored in rehab/{YYYY-MM-DD} (see docs/data-model.md),
// so the list starts fresh every morning. The ids are stored, so keep them
// stable; the titles and details can change freely.
export const REHAB_EXERCISES = [
  { id: 'warmup', title: 'Warm-up', detail: 'Warm compress on hips and lower back, 10 min' },
  { id: 'sit-to-stand', title: 'Sit-to-stand next to a wall', detail: '3–5 reps. Add 1 rep a week if he handles it well' },
  { id: 'weight-shift', title: 'Weight shifting', detail: 'Gentle side-to-side pushes on hips, hold 3–5 sec, 5 each side' },
  { id: 'cavaletti', title: 'Cavaletti poles', detail: 'Low poles about 1 body length apart, 3 slow passes' },
  { id: 'cushion', title: 'Stand on cushion', detail: 'Cushion or folded blanket, 10–30 sec, 3 times' },
  { id: 'figure-eights', title: 'Wide figure-eights on leash', detail: '2–3 loops' },
  { id: 'prom', title: 'Passive range of motion', detail: 'Bicycle legs while lying on his side, 10 reps per back leg' },
  { id: 'massage', title: 'Massage', detail: 'Back leg muscles and along both sides of the spine (not on it), 5 min' }
];

export const MOCHI = { color: '#B45309', soft: '#FEF0DC' };
