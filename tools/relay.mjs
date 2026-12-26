// A tiny Nostr relay for tests: remembers recent events and passes them on. Usage: node tools/relay.mjs [port]
import { WebSocketServer } from 'ws';

export function relay(port) {
  const server = new WebSocketServer({ port, host: '127.0.0.1' });
  const subs = new Map(), recent = [];
  const wants = (filters, e) => filters.some(f =>
    (!f.kinds || f.kinds.includes(e.kind)) && (!f.since || e.created_at >= f.since) &&
    (!f['#x'] || e.tags.some(t => t[0] === 'x' && f['#x'].includes(t[1]))));
  server.on('connection', ws => {
    const mine = new Map();
    subs.set(ws, mine);
    ws.on('close', () => subs.delete(ws));
    ws.on('message', data => {
      const [type, a, ...rest] = JSON.parse(data);
      const say = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
      if (type === 'REQ') { mine.set(a, rest); for (const e of recent) if (wants(rest, e)) say(['EVENT', a, e]); say(['EOSE', a]); }
      if (type === 'CLOSE') mine.delete(a);
      if (type === 'EVENT') {
        recent.push(a);
        if (recent.length > 500) recent.shift();
        say(['OK', a.id, true, '']);
        for (const [other, list] of subs) for (const [id, filters] of list) if (wants(filters, a) && other.readyState === 1) other.send(JSON.stringify(['EVENT', id, a]));
      }
    });
  });
  return server;
}

if (import.meta.filename === process.argv[1]) { const port = Number(process.argv[2] ?? 7777); relay(port); console.log(`relay on ws://localhost:${port}`); }
