import { applySettings, saveSettings, settings } from '../game/settings';
import { heading, type Screen } from './menus';

export const options: Screen = (s, m) => {
  const change = (f: () => void) => { f(); saveSettings(); applySettings(); };
  s.append(
    heading('Settings'),
    m.slider('Sound', settings.volume, v => change(() => (settings.volume = v))),
    m.slider('Music', settings.music, v => change(() => (settings.music = v))),
    m.pick('Pixels', [[1, 'Fine'], [2, 'Classic'], [3, 'Chunky']], () => settings.pixel, v => change(() => (settings.pixel = v))),
    m.pick('First-battle tips', [[true, 'On'], [false, 'Off']], () => !settings.taught, v => change(() => (settings.taught = !v))),
    m.row(m.backButton()),
  );
};
