import { canFill, fill, isFull } from '../game/screen';
import { applySettings, saveSettings, settings } from '../game/settings';
import { keyboard } from './keyboard';
import { heading, type Screen } from './menus';

export const options: Screen = (s, m) => {
  const change = (f: () => void) => { f(); saveSettings(); applySettings(); };
  const onOff = [[true, 'On'], [false, 'Off']] as const;
  const level = (name: string, key: 'volume' | 'music' | 'effects' | 'ambience') => {
    const l = m.slider(name, settings[key], v => change(() => (settings[key] = v)));
    if (key === 'volume' || key === 'effects') l.addEventListener('change', () => m.host.sound.click()); // to hear how loud it is now
    return l;
  };
  s.classList.add('broad', 'columns');
  s.append(
    heading('Settings'),
    level('Everything', 'volume'), level('Music', 'music'), level('Effects', 'effects'), level('Wind and fire', 'ambience'),
    m.pick('Sound', onOff, () => !settings.mute, v => change(() => (settings.mute = !v))),
    m.pick('Pixels', [[1, 'Fine'], [2, 'Classic'], [3, 'Chunky']], () => settings.pixel, v => change(() => (settings.pixel = v))),
    m.pick('Size of text and buttons', [[0.85, 'Small'], [1, 'Usual'], [1.2, 'Large']], () => settings.size, v => change(() => (settings.size = v))),
  );
  if (canFill) {
    const full = m.pick('Full screen', onOff, isFull, v => { settings.full = v; saveSettings(); void fill(v); });
    const look = () => full.dispatchEvent(new Event('repaint')); // it changes a moment later, or by F11
    for (const e of ['fullscreenchange', 'resize']) addEventListener(e, look);
    m.onLeave(() => { for (const e of ['fullscreenchange', 'resize']) removeEventListener(e, look); });
    s.append(full);
  }
  s.append(
    m.pick('Scrolling', [[0.6, 'Slow'], [1, 'Medium'], [1.7, 'Fast']], () => settings.scroll, v => change(() => (settings.scroll = v))),
    m.pick('Scroll at the edge of the screen', onOff, () => settings.edge, v => change(() => (settings.edge = v))),
    m.pick('Shaking and flashing', onOff, () => settings.shake, v => change(() => (settings.shake = v))),
    m.pick('First-battle tips', onOff, () => !settings.taught, v => change(() => (settings.taught = !v))),
    m.row(m.backButton(), m.button('Keys', () => m.open(keyboard))),
  );
};
