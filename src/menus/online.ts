import type { Battle } from '../game/battle';
import { LINEUPS, type Lineup } from '../game/lineup';
import { liveries, panelColor } from '../game/livery';
import { saveSettings, settings } from '../game/settings';
import type { Match } from '../net/match';
import { cleanName, type Room } from '../net/messages';
import { newCode, readCode, Session, type Trouble } from '../net/session';
import { COMPANIES, MAPS, type CompanyId, type MapStyle } from '../sim/rules';
import { el } from '../ui/hud';
import { tally } from './ended';
import { heading, type Menus, type Mode, type Screen } from './menus';
import { newSeed } from './seed';

let session: Session | null = null;
let online = () => true; // can we reach the meeting places?
let since = 0; // when we began to look for the room
let company: CompanyId = 'ironwrights';
let fate: 'forfeit' | 'lost' | null = null;
let attempt = 0;

const typed = (value: string, cls = '') => { const i = el('input', `text ${cls}`); i.type = 'text'; i.value = value; i.autocomplete = 'off'; i.spellcheck = false; return i; };
const line = (text: string, cls = '') => { const p = el('p', cls); p.textContent = text; return p; };

function hangUp() {
  attempt++;
  session?.close();
  session = null;
}

// ---- opening a room, or joining one ----

const door: Screen = (s, m) => {
  const name = typed(settings.name), code = typed('', 'code'), note = line('');
  name.maxLength = 16;
  code.maxLength = 9;
  code.placeholder = 'CODE';
  code.setAttribute('aria-label', 'Room code');
  const go = (join: string | null) => {
    settings.name = name.value.trim() ? cleanName(name.value) : '';
    saveSettings();
    void connect(m, join);
  };
  const join = () => { const c = readCode(code.value); if (c) go(c); else note.textContent = 'A room code has six letters and digits. Ask whoever opened the room.'; };
  code.onkeydown = e => { if (e.key === 'Enter') join(); };
  const label = el('label');
  label.append('Your name', name);
  const make = m.button('Open a room', () => go(null), 'big');
  if (settings.name) make.dataset.first = ''; else name.dataset.first = '';
  s.append(heading('Play with others'), label, el('h3', '', 'Start a room and send its code to your friends'), make,
    el('h3', '', 'Or join a friend'), m.row(code, m.button('Join', join)), note, m.row(m.backButton()));
};

const wait: Screen = (s, m) => {
  m.onLeave(() => { if (!session) attempt++; });
  s.append(heading('Opening the line'), line('One moment.'), m.row(m.backButton('Stop')));
};

async function connect(m: Menus, join: string | null) {
  hangUp();
  const mine = attempt, code = join ?? newCode();
  m.open(wait);
  try {
    const { openLine } = await import('../net/trystero');
    const link = await openLine(code);
    if (mine !== attempt) { link.close(); return; }
    online = link.found;
    since = Date.now();
    session = new Session(link, code, { name: cleanName(settings.name), company }, !join, {
      changed: () => queueMicrotask(() => redraw(m)), // not while a button of the old screen is still at work
      start: (plan, match) => begin(m, plan, match),
      news: (text, good) => m.host.battle().hud.say(text, good),
      forfeit: seat => { fate = 'forfeit'; m.host.battle().finish(true, seat); },
      vacated() {},
      lost: () => { fate = 'lost'; const b = m.host.battle(); b.finish(false, b.me); },
    });
    m.replace(lobby);
  } catch (e) {
    console.warn(e);
    if (mine === attempt) m.replace(noLine);
  }
}

const noLine: Screen = (s, m) => { s.append(heading('No line'), line('This computer or browser cannot open a line to other people. A current version of Chrome, Edge, Firefox or Safari can, and so can the desktop game.'), m.row(m.backButton())); };

// ---- the room ----

let drawn = false; // the lobby is the screen on top
let drawing = false;
function redraw(m: Menus) {
  if (!drawn) return;
  drawing = true;
  try { m.refresh(); } finally { drawing = false; }
}

const TROUBLE: Record<Exclude<Trouble, null>, [string, string]> = {
  version: ['Different versions', 'Your game and theirs are not the same version. Both of you need the newest one.'],
  full: ['No room left', 'Every seat in that room is taken. If one comes free, you will be let in.'],
  blocked: ['No way through', 'Your friend is there, but one of your networks does not allow a direct line. It often works if one of you changes to another network, such as a phone hotspot.'],
  closed: ['The room has closed', 'Whoever opened it has left.'],
};

const lobby: Screen = (s, m) => {
  const me = session;
  if (!me) { m.back(); return; }
  drawn = true;
  m.onLeave(() => { drawn = false; if (!drawing && !me.match) hangUp(); });
  if (me.trouble) {
    const [head, text] = TROUBLE[me.trouble];
    s.append(heading(head), line(text), m.row(m.backButton()));
    return;
  }
  if (me.idle) { s.append(heading('Waiting for the others'), line('They are still in the last battle. The room opens again when they are done.'), m.row(m.backButton('Leave'))); return; }
  const room = me.room;
  if (!room) { looking(s, m, me); return; }

  const lead = me.hosting, seat = me.seat;
  const code = el('div', 'bigcode');
  code.textContent = `${me.code.slice(0, 3)} ${me.code.slice(3)}`;
  const copy = m.button('Copy', () => { navigator.clipboard?.writeText(me.code).then(() => (copy.textContent = 'Copied'), () => {}); });
  s.classList.add('broad');
  const left = el('div'), right = el('div'), both = el('div', 'lobby');
  both.append(left, right);
  s.append(heading('Your room'), m.row(code, copy, line('Friends choose “Play with others” and type this code.')), both);

  if (lead) {
    left.append(
      m.pick<Lineup>('Battle', (Object.keys(LINEUPS) as Lineup[]).filter(k => LINEUPS[k].teams.length >= me.people).map(k => [k, LINEUPS[k].name] as const), () => room.kind, k => me.setKind(k), k => LINEUPS[k].blurb),
    );
    if (room.seats.some(q => !q.peer) && room.kind !== 'duel')
      left.append(m.pick<Room['level']>('The computer fills empty seats', [['gentle', 'Gentle'], ['steady', 'Steady'], ['fierce', 'Fierce']], () => room.level, v => me.set({ level: v })));
    left.append(m.pick<MapStyle | 'any'>('Islands', [['any', 'Any'], ...(Object.keys(MAPS.styles) as MapStyle[]).map(k => [k, MAPS.styles[k].name] as const)], () => room.style, v => me.set({ style: v })));
  } else left.append(el('h3', '', LINEUPS[room.kind].name), line(LINEUPS[room.kind].blurb));

  const seats = el('div', 'seats'), colours = liveries(room.seats);
  // Partners stand under each other.
  const order = room.kind === 'pairs' ? [0, 2, 1, 3] : room.seats.map((_, i) => i);
  for (const i of order) {
    const q = room.seats[i], b = m.button('', () => (q.away ? me.unseat(i) : me.sit(i)), `${i === seat ? 'me' : ''} ${q.peer ? '' : 'empty'}`);
    b.style.background = panelColor(colours[i]);
    b.disabled = !!q.peer && !(lead && q.away);
    b.textContent = q.peer ? q.name + (i === seat ? ' (you)' : '') : room.kind === 'duel' ? 'Waiting for a rival' : 'Computer';
    const under = el('small');
    under.textContent = q.away ? `Still at the end of the last battle${lead ? '. Click to go on without them' : ''}` : !q.peer && room.kind === 'duel' ? 'Send them the code' : COMPANIES[q.company].name + (!q.peer && room.kind === 'pairs' ? '. Click to sit here' : '');
    b.append(under);
    seats.append(b);
  }
  right.append(seats, m.pick<CompanyId>('Your company', (Object.keys(COMPANIES) as CompanyId[]).map(c => [c, COMPANIES[c].name.replace(/^The | Company$/g, '')] as const), () => room.seats[seat]?.company ?? company, c => { company = c; me.setCompany(c); }, c => COMPANIES[c].blurb));
  if (!lead) {
    s.append(line(`${room.seats.find(q => q.peer === me.leader)?.name ?? 'The host'} starts the battle.`), m.row(m.backButton('Leave')));
    return;
  }
  const go = m.button('Start the battle', () => me.begin(newSeed()), 'big');
  go.disabled = me.people < 2 || !me.gathered;
  if (go.disabled) s.append(line(me.people < 2 ? 'The battle can start when somebody has joined.' : 'The battle can start when everybody is back.'));
  else go.dataset.first = '';
  s.append(m.row(go, m.backButton('Leave')));
};

/** We have a code, and nobody has answered yet. */
function looking(s: HTMLElement, m: Menus, me: Session) {
  const text = line('');
  const tell = () => {
    const secs = (Date.now() - since) / 1000;
    text.textContent = secs < 12 ? 'This takes a few seconds.'
      : !online() ? 'The internet cannot be reached from here, or it blocks the places where players meet. Still trying.'
      : 'Nobody has answered. Check the code, and that your friend still has the room open. Still trying.';
  };
  const clock = setInterval(tell, 1000);
  m.onLeave(() => clearInterval(clock));
  tell();
  s.append(heading(`Looking for room ${me.code.slice(0, 3)} ${me.code.slice(3)}`), text, m.row(m.backButton('Stop')));
}

// ---- the battle ----

function begin(m: Menus, plan: Battle['plan'], match: Match) {
  fate = null;
  m.start(plan, match);
  const battle = m.host.battle();
  // A window out of sight draws nothing, but the others are waiting for it.
  let last = performance.now();
  const beat = setInterval(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (m.host.battle() !== battle) { clearInterval(beat); if (session?.match === match) hangUp(); }
    else if (document.hidden && !battle.over) battle.advance(dt);
  }, 500);
}

export const versus: Mode = {
  id: 'online',
  name: 'Play with others',
  blurb: 'Against friends, or with them, over the internet.',
  open: door,
  live: true,
  left: hangUp,
  // If others fight on without us, let one of them run the battle now.
  finished: () => session?.match?.leave(),
  ended: (battle, won) => (s, m) => {
    let staying = false;
    m.onLeave(() => { if (!staying) hangUp(); });
    s.append(heading(fate === 'lost' ? 'The line is gone' : won ? 'Victory' : 'Defeat'));
    s.append(line(fate === 'lost' ? 'Nobody else could be reached, so the battle could not go on.'
      : fate === 'forfeit' ? 'Your rival has left the battle, and the sky is yours.'
      : won ? 'The rival hall is ash, and they are sailing home on their own roofs.'
      : 'Your hall has burnt down. The roofs make good boats.'), tally(battle));
    if (session) {
      const again = m.button('Back to the room', () => { staying = true; session!.finish(); m.home(); m.open(lobby); }, 'big');
      again.dataset.first = '';
      s.append(again);
    }
    s.append(m.row(m.button('Main menu', () => m.home())));
  },
};
