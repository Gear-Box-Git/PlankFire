import { describe, expect, it } from 'vitest';
import { cleanOrder } from '../src/net/messages';
import { newCode, readCode } from '../src/net/session';
import { Hub } from './hub';
import { agree, only, Person, play, room } from './people';

describe('the lobby', () => {
  it('seats people, passes choices round, and turns away one too many', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    expect(a.s.room!.seats.map(s => [s.name, s.company])).toEqual([['ann', 'tallow'], ['bob', 'tallow']]);
    b.s.setCompany('ironwrights');
    hub.run(100); hub.run(100);
    expect(a.s.room!.seats[1].company).toBe('ironwrights');
    expect(b.s.room).toEqual(a.s.room);
    const c = new Person(hub, 'cat', false);
    hub.run(100); hub.run(100);
    expect(c.s.trouble).toBe('full');
  });

  it('keeps names apart and lets people change sides', () => {
    const hub = new Hub(), a = new Person(hub, 'a', true, 'Moss'), b = new Person(hub, 'b', false, 'Moss');
    a.s.setKind('pairs');
    hub.run(100); hub.run(100);
    expect(a.s.room!.seats.map(s => s.name)).toEqual(['Moss', '', 'Moss 2', '']);
    b.s.sit(1);
    hub.run(100); hub.run(100);
    expect(b.s.seat).toBe(1);
    b.s.sit(0); // taken
    hub.run(100); hub.run(100);
    expect(b.s.seat).toBe(1);
  });

  it('reads codes the way people type them', () => {
    const c = newCode();
    expect(readCode(` ${c.slice(0, 3).toLowerCase()}-${c.slice(3)} `)).toBe(c);
    expect(readCode('ABC')).toBe(null);
  });
});

describe('a battle over the net', () => {
  it('stays the same on both machines over an uneven line', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    let k = 1;
    hub.delay = () => 30 + ((k = (k * 16807) % 2147483647) % 120);
    a.s.begin(11);
    play(hub, 150);
    expect(agree(a, b)).toBeGreaterThan(280);
    expect(a.world!.state.players.every(p => p.stats.laid > 5)).toBe(true);
    expect(a.world!.state.tick - b.world!.state.tick).toBeLessThan(12);
  }, 20000);

  it('runs at full speed for a guest', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(3);
    play(hub, 60);
    expect(b.world!.state.tick).toBeGreaterThan(1185);
  });

  it('plays four seats with computers in the empty ones', () => {
    const { hub, people: [a, b, c] } = room(['ann', 'bob', 'cat'], 'pairs');
    a.s.begin(5);
    play(hub, 90);
    expect(agree(a, b)).toBeGreaterThan(170);
    expect(agree(b, c)).toBeGreaterThan(170);
    expect(a.world!.state.players.map(p => p.team)).toEqual([0, 0, 1, 1]);
    expect(a.world!.state.players.every(p => p.stats.laid > 2)).toBe(true);
  });

  it('mends a copy that has gone wrong', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(8);
    play(hub, 20);
    b.world!.state.players[0].timber += 5;
    play(hub, 10);
    expect(b.world!.state.players[0].timber).toBeLessThan(a.world!.state.players[0].timber + 5);
    b.prints.clear();
    play(hub, 20);
    expect(agree(a, b)).toBeGreaterThan(35);
  });

  it('waits for somebody whose machine stops for a moment', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(8);
    play(hub, 5);
    b.asleep = true;
    play(hub, 8);
    expect(a.world!.state.tick).toBeLessThan(230);
    expect(a.match!.waiting).toBe('Waiting for bob');
    b.asleep = false;
    play(hub, 10);
    expect(a.match!.waiting).toBe(null);
    expect(agree(a, b)).toBeGreaterThan(30);
  });

  it('refuses nonsense from the other side', () => {
    expect(cleanOrder({ do: 'axe', cell: 3 })).toEqual({ do: 'axe', cell: 3 });
    for (const bad of [null, [], { cell: 3 }, { do: 'axe', cell: { a: 1 } }, { do: 'axe', cell: NaN }, { do: 'x'.repeat(99) }]) expect(cleanOrder(bad)).toBe(null);
  });
});

describe('when somebody goes', () => {
  it('gives a duel to the one who stays', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(2);
    play(hub, 5);
    a.s.close(); // the host walks out
    play(hub, 1);
    expect(b.forfeit).toBe(0);
  });

  it.each(['ann', 'bob'])('holds a duel while the line is down, and goes on when it is back (seen by %s)', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(2);
    play(hub, 10);
    hub.sever('ann', 'bob');
    play(hub, 10);
    const at = a.world!.state.tick;
    expect(a.match!.waiting).toBe('Waiting for bob');
    expect(b.match!.waiting).toBe('Waiting for ann');
    hub.mend('ann', 'bob');
    play(hub, 10);
    expect(a.world!.state.tick).toBeGreaterThan(at + 120);
    expect([a.match!.hosting, b.match!.hosting].filter(Boolean).length).toBe(1);
    a.prints.clear();
    play(hub, 10);
    expect(agree(a, b)).toBeGreaterThan(15);
    expect([a.forfeit, b.forfeit]).toEqual([-1, -1]);
  });

  it('ends a duel when the other does not come back', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(2);
    play(hub, 5);
    hub.sever('ann', 'bob', true); // no word of it: only silence
    play(hub, 50);
    expect([a.forfeit, b.forfeit]).toEqual([1, 0]);
  });

  it('lets somebody who restarted the game come back to their side', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(2);
    play(hub, 10);
    hub.sever('ann', 'bob');
    only(p => p !== b);
    play(hub, 3);
    const again = new Person(hub, 'bob-again', false, 'bob');
    play(hub, 20);
    expect(again.plan!.me).toBe(1);
    expect(agree(a, again)).toBeGreaterThan(25);
    b.s.close();
  });

  it('passes the battle to another when the host of four goes', () => {
    const { hub, people: [a, b, c] } = room(['ann', 'bob', 'cat'], 'four');
    a.s.begin(4);
    play(hub, 15);
    a.s.close();
    only(p => p !== a);
    play(hub, 30);
    expect(b.match!.hosting).toBe(true);
    expect(c.match!.leader).toBe('bob');
    expect(agree(b, c)).toBeGreaterThan(75);
    expect(b.news.join()).toContain('ann has left');
    const laid = b.world!.state.players[0].stats.laid;
    play(hub, 30);
    expect(b.world!.state.players[0].stats.laid).toBeGreaterThan(laid); // the computer plays on for them
  });
});

describe('a line that breaks for one of three', () => {
  it.each([3, 20])('brings them back to the battle the others went on with (%i seconds)', secs => {
    const { hub, people: [a, b, c] } = room(['ann', 'bob', 'cat'], 'four');
    a.s.begin(4);
    play(hub, 10);
    const cut = (f: 'sever' | 'mend') => { hub[f]('ann', 'bob'); hub[f]('bob', 'cat'); };
    cut('sever');
    play(hub, secs);
    const before = a.world!.state.players[0].stats.laid + c.world!.state.players[2].stats.laid;
    cut('mend');
    play(hub, 12);
    expect([a, b, c].map(p => p.match!.hosting)).toEqual([true, false, false]);
    expect(b.world!.state.players[0].stats.laid + b.world!.state.players[2].stats.laid).toBeGreaterThanOrEqual(before);
    for (const p of [a, b, c]) p.prints.clear();
    play(hub, 10);
    expect(agree(a, b)).toBeGreaterThan(15);
    expect(agree(a, c)).toBeGreaterThan(15);
  });

  it('merges two halves that both have a new host', () => {
    const { hub, people: [a, b, c] } = room(['ann', 'bob', 'cat'], 'four');
    a.s.begin(4);
    play(hub, 5);
    hub.sever('bob', 'cat');
    a.s.close();
    only(p => p !== a);
    play(hub, 4);
    expect([b.match!.hosting, c.match!.hosting]).toEqual([true, true]);
    hub.mend('bob', 'cat');
    play(hub, 15);
    expect([b, c].filter(p => p.match!.hosting).length).toBe(1);
    for (const p of [b, c]) p.prints.clear();
    play(hub, 8);
    expect(agree(b, c)).toBeGreaterThan(12);
  });
});

describe('coming in while a battle is on', () => {
  it('takes back somebody who left and typed the code again, at the same address', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob', 'cat'], 'four');
    a.s.begin(4);
    play(hub, 8);
    b.s.close();
    only(p => p !== b);
    play(hub, 2);
    const again = new Person(hub, 'bob', false);
    play(hub, 10);
    expect(again.plan?.me).toBe(1);
    expect(agree(a, again)).toBeGreaterThan(10);
  });

  it('keeps a rival’s chair for them, and gives nobody a burnt hall', () => {
    const { hub, people: [a] } = room(['ann', 'bob']);
    a.s.begin(4);
    const eve = new Person(hub, 'eve', false);
    play(hub, 4);
    hub.sever('ann', 'bob');
    play(hub, 5);
    expect(eve.plan).toBe(null);
    hub.mend('ann', 'bob');
    play(hub, 5);
    expect(a.match!.waiting).toBe(null);
  });

  it('listens to nobody outside the battle', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(4);
    const eve = new Person(hub, 'eve', false);
    play(hub, 4);
    const forged = { ...a.world!.state, tick: 0 };
    for (const msg of [{ t: 'whole', term: 99, state: forged, seats: a.match!.seats }, { t: 'seats', term: 99, seats: [] }, { t: 'whole' }, { t: 'tail', turns: [{ n: 5, orders: [[0, { do: 'discard', slot: 0 }]] }] }, { t: 'turn', turn: null }, { t: 'room', room: { kind: 'x' } }, null, 7])
      eve.s.link.send(msg as object);
    b.s.link.send({ t: 'ack', n: -1e9 });
    b.s.link.send({ t: 'whole', term: 99, state: { ...a.world!.state, players: [{ timber: '<img>' }, {}] }, seats: a.match!.seats });
    const at = a.world!.state.tick;
    play(hub, 5);
    expect(a.world!.state.tick).toBeGreaterThan(at + 80);
    expect(agree(a, b)).toBeGreaterThan(10);
  });
});

describe('after a battle', () => {
  it('waits for somebody still at the end screen, and lets in whoever was turned away', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    const cat = new Person(hub, 'cat', false);
    a.s.begin(2);
    play(hub, 3);
    expect(cat.s.trouble).toBe('full');
    a.world!.state.players[1].hall = b.world!.state.players[1].hall = 0;
    play(hub, 2);
    a.s.finish();
    play(hub, 1);
    expect(a.s.gathered).toBe(false);
    a.s.setKind('four');
    play(hub, 1);
    expect(cat.s.room).toEqual(a.s.room);
    b.s.finish();
    play(hub, 1);
    expect(a.s.gathered).toBe(true);
    expect(b.s.room).toEqual(a.s.room);
    expect(a.s.people).toBe(3);
  });

  it('brings both back to the lobby for another', () => {
    const { hub, people: [a, b] } = room(['ann', 'bob']);
    a.s.begin(2);
    play(hub, 3);
    a.world!.state.players[1].hall = b.world!.state.players[1].hall = 0;
    play(hub, 2);
    expect([a.world!.state.winner, b.world!.state.winner]).toEqual([0, 0]);
    b.s.finish();
    a.s.finish();
    hub.run(200); hub.run(200);
    expect(b.s.room).toEqual(a.s.room);
    expect(a.s.people).toBe(2);
    a.s.begin(9);
    play(hub, 5);
    expect(agree(a, b)).toBeGreaterThan(6);
    expect(b.world!.state.tick).toBeGreaterThan(60);
  });
});
