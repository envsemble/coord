import type { ThemeDefinition } from '@envsemble/envui/theme-bootstrap';

// The site's envUI theme, which ThemePreferenceProvider and the head's startup script both take (plain
// data, as defineTheme makes it, so the Vite config reads it without loading envUI). The site is dark only.
export const siteTheme: Readonly<ThemeDefinition> = Object.freeze({});
