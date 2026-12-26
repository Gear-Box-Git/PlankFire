import { describe, expect, it } from 'vitest';
import { agree, play, room } from './people';

describe('a bad evening', () => {
  it.each([37, 43, 63, 80, 109, 121])('ends with everybody in one battle, however the lines break (%i)', seed => {
    const names = ['ann', 'bob', 'cat', 'dan'], { hub, people } = room(names, 'four');
    let k = seed * 7919;
    const roll = (n: number) => (k = (k * 16807) % 2147483647) % n;
    hub.delay = () => 20 + roll(150);
    people[0].s.begin(seed);
    play(hub, 5);
    for (let i = 0; i < 6; i++) {
      const a = names[roll(4)], b = names[(names.indexOf(a) + 1 + roll(3)) % 4];
      hub.sever(a, b, roll(3) === 0);
      if (roll(2)) people[roll(4)].asleep = true;
      play(hub, 2 + roll(16));
      people.forEach(p => (p.asleep = false));
      hub.mend(a, b);
      play(hub, 1 + roll(5));
    }
    play(hub, 25);
    const playing = people.filter(p => !p.lost);
    for (const p of people) p.prints.clear();
    const at = playing.map(p => p.world!.state.tick);
    play(hub, 15);
    expect(people.map(p => p.lost)).toEqual([false, false, false, false]);
    expect(people.filter(p => p.match!.hosting).length).toBe(1);
    playing.forEach((p, i) => expect(p.world!.state.tick).toBeGreaterThan(at[i] + 200));
    for (const p of playing.slice(1)) expect(agree(playing[0], p)).toBeGreaterThan(20);
    expect(people[0].match!.seats.map(s => s.peer)).toEqual(names);
  }, 20000);
});
