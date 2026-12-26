/** Full screen, in the desktop window and in a browser. */
interface Desktop { fullScreen(on: boolean): void; quit(): void }
export const desktop = (globalThis as { plankfireDesktop?: Desktop }).plankfireDesktop ?? null;

export const canFill = !!desktop || !!globalThis.document?.fullscreenEnabled;
export const isFull = () => (desktop ? innerHeight >= screen.height : !!document.fullscreenElement);

export async function fill(on: boolean) {
  if (desktop) { desktop.fullScreen(on); return; }
  try {
    if (!on) { await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen();
    // Otherwise Esc, which opens the menu, would also leave full screen. Holding it still does.
    await (navigator as { keyboard?: { lock?(keys: string[]): Promise<void> } }).keyboard?.lock?.(['Escape']);
  } catch { /* the browser said no */ }
}
