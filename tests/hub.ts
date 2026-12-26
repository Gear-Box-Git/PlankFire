import { deaf, type Link } from '../src/net/link';

/** Lines between people on one machine, with made-up delays and faults: for tests. Time moves when `run` is called. */
export class Hub {
  now = 0;
  delay: () => number = () => 40;
  private links = new Map<string, Link>();
  private cut = new Set<string>();
  private post: { at: number; id: number; from: string; to: string; text: string }[] = [];
  private last = new Map<string, number>();
  private count = 0;
  private closing: { me: string; at: number }[] = [];

  join(me: string): Link {
    const link: Link = {
      me, on: deaf(),
      peers: () => [...this.links.keys()].filter(p => p !== me && this.open(me, p)),
      send: (msg, to) => {
        const text = JSON.stringify(msg);
        for (const p of to ? [to] : link.peers()) {
          if (!this.links.has(p) || !this.open(me, p)) continue;
          // A line never swaps two messages.
          const line = `${me}>${p}`, at = Math.max(this.now + this.delay(), this.last.get(line) ?? 0);
          this.last.set(line, at);
          this.post.push({ at, id: this.count++, from: me, to: p, text });
        }
      },
      close: () => { this.closing.push({ me, at: this.now + 400 }); }, // as the real one does, to let the goodbye out
    };
    const others = link.peers();
    this.links.set(me, link);
    for (const p of others) this.links.get(p)!.on.join(me);
    return link;
  }

  private key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  private open = (a: string, b: string) => !this.cut.has(this.key(a, b));

  /** Break the line between two people. With `quiet`, neither is told. */
  sever(a: string, b: string, quiet = false) {
    this.cut.add(this.key(a, b));
    this.post = this.post.filter(m => !(this.key(m.from, m.to) === this.key(a, b)));
    if (quiet) return;
    this.links.get(a)?.on.leave(b);
    this.links.get(b)?.on.leave(a);
  }

  mend(a: string, b: string) {
    this.cut.delete(this.key(a, b));
    this.links.get(a)?.on.join(b);
    this.links.get(b)?.on.join(a);
  }

  run(ms: number) {
    this.now += ms;
    const due = this.post.filter(m => m.at <= this.now).sort((a, b) => a.at - b.at || a.id - b.id);
    this.post = this.post.filter(m => m.at > this.now);
    for (const c of this.closing.filter(c => c.at <= this.now)) {
      this.links.delete(c.me);
      for (const [p, l] of this.links) if (this.open(c.me, p)) l.on.leave(c.me);
    }
    this.closing = this.closing.filter(c => c.at > this.now);
    for (const m of due) if (this.open(m.from, m.to)) this.links.get(m.to)?.on.message(JSON.parse(m.text), m.from);
  }
}
