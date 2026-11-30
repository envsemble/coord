// Settings › Appearance: the app's theme, the operating system's, light or dark, as three tiles side
// by side, each a picture of Coord's window in that theme with its name under it; the tile chosen is
// ringed. Each picture is drawn in envUI's own theme for it (a nested Theme), so it shows the real
// colours; System shows light and dark side by side. The tiles are one group of pressed buttons; the
// arrow keys move between them. Main keeps the choice for every window and applies it as Electron's
// native theme; envUI follows it through prefers-color-scheme.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Card, Theme, type ColorScheme } from '@envsemble/envui';
import { themePreferences, type ThemePreference } from '../../shared/contract';
import { api } from '../api';

const labels: Record<ThemePreference, string> = { system: 'System', light: 'Light', dark: 'Dark' };

/** The theme to choose, read when Settings shows it (another window may have changed it). */
export function ThemeChoice() {
  const [preference, setPreference] = useState<ThemePreference | null>(null);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    api.theme().then(value => { if (live) setPreference(value); }, () => { if (live) setPreference('system'); });
    return () => { live = false; };
  }, []);
  const choose = (next: ThemePreference) => {
    const previous = preference;
    setPreference(next);
    api.setTheme(next).catch(() => setPreference(previous));
  };
  // Left and right move between the tiles, as in a toolbar.
  const move = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const tiles = [...group.current?.querySelectorAll<HTMLButtonElement>('button.theme-tile') ?? []];
    const at = tiles.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    tiles[(at + (event.key === 'ArrowRight' ? 1 : tiles.length - 1)) % tiles.length]?.focus();
  };
  return <div ref={group} role="group" aria-label="Theme" className="theme-choice" onKeyDown={move}>
    {themePreferences.map(value => <Card key={value} background="default" padding={2} className="theme-tile" data-theme-option={value}
      aria-pressed={preference === value} onClick={() => choose(value)}>
      <span className="theme-preview" aria-hidden="true">{value === 'system' ? <><Window scheme="light" /><Window scheme="dark" /></> : <Window scheme={value} />}</span>
      <span className="theme-tile-name">{labels[value]}</span>
    </Card>)}
  </div>;
}

/**
 * A small picture of Coord's window in one scheme: a side panel of pills, a page of lines with a
 * floating panel of coloured dots, and a field at the bottom with its button.
 */
function Window({ scheme }: { scheme: ColorScheme }) {
  return <Theme theme={scheme} className="theme-preview-window" render={<span />}>
    <span className="theme-preview-side"><span className="is-wide" /><span /><span /><span /></span>
    <span className="theme-preview-page">
      <span className="theme-preview-title" />
      <span className="theme-preview-line" />
      <span className="theme-preview-line is-short" />
      <span className="theme-preview-panel"><span data-dot="1" /><span data-dot="2" /><span data-dot="3" /></span>
      <span className="theme-preview-field"><span className="theme-preview-send" /></span>
    </span>
  </Theme>;
}
