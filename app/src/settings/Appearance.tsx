// Settings › Appearance: the app's theme, the operating system's, light or dark, each a radio with its
// name over a small picture of the window in it; clicking the picture chooses it. Each picture is drawn in envUI's own theme for it (a nested
// Theme), so it shows the real colours; System shows light and dark side by side. Main keeps the
// choice for every window and applies it as Electron's native theme; envUI follows it through
// prefers-color-scheme.
import { useEffect, useState } from 'react';
import { Radio, RadioGroup, Theme, type ColorScheme } from '@envsemble/envui';
import { themePreferences, type ThemePreference } from '../../shared/contract';
import { api } from '../api';

const labels: Record<ThemePreference, string> = { system: 'System', light: 'Light', dark: 'Dark' };
const details: Record<ThemePreference, string> = {
  system: 'Follows your computer',
  light: 'Always light',
  dark: 'Always dark',
};

/** The theme to choose, read when Settings shows it (another window may have changed it). */
export function ThemeChoice() {
  const [preference, setPreference] = useState<ThemePreference | null>(null);
  useEffect(() => {
    let live = true;
    api.theme().then(value => { if (live) setPreference(value); }, () => { if (live) setPreference('system'); });
    return () => { live = false; };
  }, []);
  const choose = (value: string) => {
    const next = value as ThemePreference, previous = preference;
    setPreference(next);
    api.setTheme(next).catch(() => setPreference(previous));
  };
  return <RadioGroup aria-label="Theme" orientation="horizontal" className="theme-choice" value={preference} onValueChange={choose}>
    {themePreferences.map(value => <Radio key={value} value={value} className="theme-option" data-theme-option={value}
      label={<span className="theme-option-text">
        <span className="theme-option-name">{labels[value]}</span>
        <span className="theme-option-detail">{details[value]}</span>
        <span className="theme-preview" aria-hidden="true">{value === 'system' ? <><Window scheme="light" /><Window scheme="dark" /></> : <Window scheme={value} />}</span>
      </span>} />)}
  </RadioGroup>;
}

/** A small picture of Coord's window in one scheme: the title bar, the files beside the page, and lines of text. */
function Window({ scheme }: { scheme: ColorScheme }) {
  return <Theme theme={scheme} className="theme-preview-window" render={<span />}>
    <span className="theme-preview-bar" />
    <span className="theme-preview-body">
      <span className="theme-preview-side"><span /><span /><span /></span>
      <span className="theme-preview-page"><span className="theme-preview-title" /><span /><span /><span className="theme-preview-accent" /></span>
    </span>
  </Theme>;
}
