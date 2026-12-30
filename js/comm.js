// Text commentary. {p} is the player, {q} the other player, {t} their team.
const COMM = {
  goal: ['{p} buries it! What a moment for {t}!', 'It is in! {p} with the finish!', '{p} makes no mistake. {t} have the goal!', 'The net ripples and {p} is off celebrating!'],
  late: ['Unbelievable! {p} scores right at the end!', 'Drama! {p} has done it with the clock running out!'],
  head: ['{p} rises highest and heads it in!', 'Towering header from {p}!'], long: ['From miles out! {p} with a thunderbolt!', '{p} lets fly from distance, and it flies in!'], curl: ['Look at the bend on that from {p}!', '{p} curls it beyond the keeper. Beautiful!'], penGoal: ['{p} sends it home from the spot!'],
  against: ['{p} scores. {t} punish you there.', 'That hurts. {p} finds the net for {t}.', '{p} gets away and finishes. Heads up.'],
  shot: ['{p} shoots!', '{p} has a go!', 'Here is {p}, looking for the corner!', '{p} pulls the trigger!'], fk: ['{p} over the free kick, up and over the wall...'],
  save: ['Brilliant stop by {p}!', '{p} gets a strong hand to it!', '{p} at full stretch. Superb!'], hold: ['{p} gathers it cleanly.', 'Safe hands from {p}.'],
  close: ['Inches wide from {p}!', 'So close! {p} cannot believe it.'], wide: ['{p} drags it off target.', 'Well over from {p}.'],
  cut: ['{p} reads it and steps in.', 'Cut out by {p}.', '{p} sees that pass coming.'], tackle: ['Strong challenge from {p} on {q}.', '{p} takes it off {q}.', '{p} wins it fair and square.'], slide: ['Perfectly timed slide by {p}!', '{p} slides in and gets the ball!'],
  through: ['{p} is in behind!', 'That splits the defence, and {p} is away!', 'Lovely ball. {p} has space to run into!'], cross: ['It is swung in towards {p}...', 'Dangerous delivery, {p} is waiting...'],
  flow: ['{t} are passing it around nicely.', 'Patient stuff from {t}.', '{t} are making them chase shadows.'],
  step: ['{p} with the step-overs!'], spin: ['{p} spins away from trouble!'], nutmeg: ['Straight through the legs of {q}! {p}!'], elastic: ['{p} with the elastico. {q} is left standing!'], rainbow: ['Rainbow flick from {p}! Over the head of {q}!'],
  block: ['{p} throws a body in front of it!'], off: ['{p} went too early. Offside.', 'The flag is up against {p}.'], bar: ['It crashes off the bar!', 'The woodwork saves them!'], corner: ['Corner to {t}.', '{t} have a corner. Bodies forward.'],
  pen: ['Penalty! {p} brings down {q} in the box!'], foul: ['{p} catches {q}. Free kick.', 'Late from {p}. The referee gives it.'], start: ['We are under way!', 'And the match begins!'], end10: ['Ten minutes left. Who wants it more?'], level: ['All square with time running out.']
};
const Comm = {
  last: 0, used: {},
  line(k, v = {}) { const l = COMM[k]; let i = Math.floor(Math.random() * l.length); if (l.length > 1 && this.used[k] === i) i = (i + 1) % l.length; this.used[k] = i; return l[i].replace(/\{(\w)\}/g, (_, x) => v[x] || ''); }
};
