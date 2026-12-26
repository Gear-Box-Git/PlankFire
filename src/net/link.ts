/**
 * A line to the other people in a room. Everybody has a direct line to everybody else.
 * Messages are plain data, and arrive whole or not at all. Nothing above this file knows how they travel.
 */
export interface Link {
  /** Our own address in the room. */
  readonly me: string;
  /** Everyone we can reach at this moment, without ourselves. */
  peers(): string[];
  /** Send to one person, or to everybody. */
  send(msg: object, to?: string): void;
  close(): void;
  on: LinkEvents;
}

export interface LinkEvents {
  join(peer: string): void;
  leave(peer: string): void;
  message(msg: unknown, from: string): void;
  /** Somebody was found, but no direct line to them could be opened. */
  blocked(): void;
}

export const deaf = (): LinkEvents => ({ join() {}, leave() {}, message() {}, blocked() {} });
