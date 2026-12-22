// The short "getting started" list on Today for a new member. Every tick comes
// from what is really saved (a pool, a test, a dose, some equipment), so it is
// right on any device and nothing has to be ticked by hand.

export const START_DAYS = 30; // same length as the free trial

export function startSteps({ pool = null, hasTest = false, plan = null, events = [], equipment = [] } = {}) {
  const litres = Number(pool?.volumeL) || 0;
  const dosed = events.some((e) => e.type === 'dose');
  // A good first test with nothing to add counts: there was no job to do.
  const nothingToDo = hasTest && plan?.swim?.tone === 'good' && plan.steps?.length === 0;
  return [
    litres > 0
      ? { id: 'pool', title: 'Set up your pool', done: true, note: `${litres.toLocaleString('en-AU')} L` }
      : { id: 'pool', title: "Add your pool's litres", done: false, view: 'setup', note: "Doses can't be worked out without it" },
    { id: 'test', title: 'Test your water', done: hasTest, view: 'tests', note: 'By photo, by voice or typed in' },
    {
      id: 'job', title: nothingToDo && !dosed ? 'No jobs from this test' : 'Do your first job', done: dosed || nothingToDo,
      view: hasTest ? 'plan' : null, note: hasTest ? 'See what to add, and how much' : 'Your test shows what to add',
    },
    { id: 'gear', title: 'Add your pump and filter', done: equipment.length > 0, view: 'equipment', note: 'See when each one needs looking after' },
  ];
}

/** Only for new members, until everything is done or they hide it. */
export function showsStartList({ joined, hidden = false, steps = [], now = Date.now() } = {}) {
  const at = Date.parse(joined ?? '');
  if (hidden || !Number.isFinite(at) || now - at > START_DAYS * 86400000) return false;
  return steps.some((s) => !s.done);
}
