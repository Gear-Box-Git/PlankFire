import { getRelaySockets, joinRoom } from 'trystero';
import { deaf, type Link } from './link';

let leaving: Promise<void> = Promise.resolve();

/**
 * Direct lines between browsers (WebRTC). To find each other, people with the same code leave sealed notes on
 * public Nostr relays, which nobody has to run or pay for; from then on nothing goes through a third party.
 */
export async function openLine(code: string): Promise<Link & { found(): boolean }> {
  await leaving; // the same room cannot be entered while we are still on the way out

  const relay = testRelay();
  const room = joinRoom({
    appId: 'plankfire-bridge-war',
    password: `plankfire ${code}`,
    identity: 'none', // two windows on one machine are two people
    relayConfig: { ...(relay ? { urls: [relay] } : { redundancy: 8 }), warnOnRelayFailure: false },
  }, code);
  const talk = room.makeAction<string>('plank');
  const on = deaf();
  room.onPeerJoin(({ peerId }) => on.join(peerId));
  room.onPeerLeave(({ peerId }) => on.leave(peerId));
  room.onError(e => { if (e.code === 'peer-connect-failed') on.blocked(); });
  talk.onMessage((text, { peerId }) => {
    let msg: unknown;
    try { msg = JSON.parse(text); } catch { return; }
    on.message(msg, peerId);
  });
  return room.getSelf().then(self => ({
    me: self.peerId, on,
    peers: () => Object.keys(room.getPeers()),
    // Written out at once: the match goes on changing while the message is on its way.
    send: (msg, to) => { talk.send(JSON.stringify(msg), to ? { target: to } : {}).catch(() => {}); },
    close: () => { leaving = new Promise(done => setTimeout(() => void room.leave().catch(() => {}).then(done), 400)); }, // let the goodbye out first
    /** Can we reach the places where people leave their notes? */
    found: () => Object.values(getRelaySockets()).some(s => s.readyState === WebSocket.OPEN),
  }));
}

/** Tests bring their own relay with ?relay=ws://localhost:… Other machines are not accepted there. */
function testRelay(): string | null {
  const at = new URLSearchParams(location.search).get('relay');
  return at && /^ws:\/\/(localhost|127\.0\.0\.1):\d+$/.test(at) ? at : null;
}
