import { ACTIONS, bind, keyOf, label, type Action } from '../game/keys';
import { saveSettings, settings } from '../game/settings';
import { BUILD_ORDER, el } from '../ui/hud';
import { heading, type Screen } from './menus';

/** Choose the keys. Click one, then press the key it should be. */
export const keyboard: Screen = (s, m) => {
  s.classList.add('broad');
  const note = el('p', '', 'Click a key, then press the one you want. The arrows, Space and Esc always work too.');
  const grid = el('div', 'keys');
  const paint = () => {
    buttons.forEach((b, i) => (b.textContent = label(names[i])));
    // The battle under the menu shows its keys too.
    document.querySelectorAll<HTMLElement>('[data-key]').forEach(e => (e.textContent = label(e.dataset.key as Action)));
  };
  const names = (Object.keys(ACTIONS) as Action[]).filter(a => !a.startsWith('build') || BUILD_ORDER[Number(a[5]) - 1]);
  const buttons = names.map(a => {
    const line = el('label'), text = el('span');
    text.textContent = ACTIONS[a][1];
    const b = m.button('', () => {
      m.grab(e => {
        const k = e && keyOf(e);
        if (k && k !== 'escape') {
          note.textContent = bind(a, k) ? `${ACTIONS[a][1]} is now ${label(a)}.` : 'That key is needed for something else.';
          saveSettings();
        }
        paint();
      });
      b.textContent = 'Press a key';
    });
    line.append(text, b);
    grid.append(line);
    return b;
  });
  paint();
  s.append(heading('Keys'), note, grid, m.row(
    m.backButton(),
    m.button('Put the usual keys back', () => { m.ungrab(); settings.keys = {}; saveSettings(); paint(); note.textContent = 'The usual keys are back.'; }),
  ));
};
