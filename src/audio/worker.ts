import { make, type Ask } from './maker';

/** Makes sounds away from the frame loop, one after another in the order asked. */
const here = self as unknown as { onmessage: (m: MessageEvent<{ key: string; ask: Ask }>) => void; postMessage: (m: unknown, give: Transferable[]) => void };
here.onmessage = m => { const samples = make(m.data.ask); here.postMessage({ key: m.data.key, samples }, [samples.buffer]); };
