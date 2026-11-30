import type { ThemeDefinition } from '@envsemble/envui/theme-bootstrap';
import type { ThemeStorageOptions } from '@envsemble/envui/theme-storage';

// The site's envUI theme, which ThemePreferenceProvider and the head's startup script both take (plain
// data, as defineTheme makes it, so the Vite config reads it without loading envUI), and where the
// visitor's choice of light or dark is kept: localStorage, read before the first paint.
export const siteTheme: Readonly<ThemeDefinition> = Object.freeze({});
export const siteThemeStorage: Readonly<ThemeStorageOptions> = Object.freeze({ storageKey: 'coord-site-theme' });
