// Mochi's daily home rehab: done once a day by Charles or Steffanie, no stars.
// Each day's ticks are stored in rehab/{YYYY-MM-DD} (see docs/data-model.md),
// so the list starts fresh every morning. The ids are stored, so keep them
// stable; the titles and details can change freely. `links` are how-to videos
// or guides (opened in a new tab) and `tip` is a short note, both shown under "How to".
export const REHAB_EXERCISES = [
  { id: 'warmup', title: 'Warm-up', detail: 'Warm compress on hips and lower back, 10 min' },
  { id: 'sit-to-stand', title: 'Sit-to-stand next to a wall', detail: '3–5 reps. Add 1 rep a week if he handles it well',
    links: [
      { label: 'Mississippi State videos: "Sit to Stand" and "Assisted Sit to Stand"', url: 'https://www.vetmed.msstate.edu/clinics-locations/emergency-referral-center/rehabilitation-center/therapy-homework-videos' },
      { label: 'Down-to-stand, a harder version for later (Canine Arthritis Resources)', url: 'https://caninearthritis.org/video/2908-2/' }
    ] },
  { id: 'weight-shift', title: 'Weight shifting', detail: 'Gentle side-to-side pushes on hips, hold 3–5 sec, 5 each side',
    tip: 'Keep the push very gentle. Ask the rehab therapist to show you in person.',
    links: [
      { label: 'Mississippi State videos: "Weight Shifting"', url: 'https://www.vetmed.msstate.edu/clinics-locations/emergency-referral-center/rehabilitation-center/therapy-homework-videos' },
      { label: 'VCA proprioception guide (text)', url: 'https://vcahospitals.com/know-your-pet/exercises-to-improve-proprioception' }
    ] },
  { id: 'cavaletti', title: 'Cavaletti poles', detail: 'Low poles about 1 body length apart, 3 slow passes',
    tip: 'Keep the poles flat on the floor at first.',
    links: [
      { label: 'Karen Pryor Academy cavaletti video, with a homemade setup', url: 'https://karenpryoracademy.com/?p=11438' }
    ] },
  { id: 'cushion', title: 'Stand on cushion', detail: 'Cushion or folded blanket, 10–30 sec, 3 times',
    links: [
      { label: 'Tripawds balance pad therapy video', url: 'https://gear.tripawds.com/2018/03/22/tripawds-exercise-ideas' },
      { label: 'Mississippi State videos: "Front Paws on Step" (similar idea)', url: 'https://www.vetmed.msstate.edu/clinics-locations/emergency-referral-center/rehabilitation-center/therapy-homework-videos' }
    ] },
  { id: 'figure-eights', title: 'Wide figure-eights on leash', detail: '2–3 loops',
    tip: "An owner's demo, not a professional's.",
    links: [
      { label: 'Tripawds forum: figure-eights around two cones', url: 'https://tripawds.com/forums/hopping-around/exercise-rehabcore-work-for-tripawders/rss/' }
    ] },
  { id: 'prom', title: 'Passive range of motion', detail: 'Bicycle legs while lying on his side, 10 reps per back leg',
    links: [
      { label: 'PetAbility hind leg demo (YouTube)', url: 'https://www.youtube.com/watch?v=Npf-EuVNBz0' },
      { label: 'Washington State vet school demo', url: 'https://hospital.vetmed.wsu.edu/2021/05/25/passive-range-of-motion-exercises/' }
    ] },
  { id: 'massage', title: 'Massage', detail: 'Back leg muscles and along both sides of the spine (not on it), 5 min',
    tip: 'No video yet. Ask the rehab therapist to show you where to stay away from along the spine.' },
];

export const MOCHI = { color: '#B45309', soft: '#FEF0DC' };
