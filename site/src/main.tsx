import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemePreferenceProvider } from '@envsemble/envui';
import { useStoredThemePreference } from '@envsemble/envui/theme-storage';
import { App } from './App.tsx';
import { siteTheme, siteThemeStorage } from './theme.ts';
import './site.css';

/** envUI's theme for the whole document: the system's light or dark until the visitor picks one in the header. */
function Root() {
  const storedTheme = useStoredThemePreference(siteThemeStorage);
  return <ThemePreferenceProvider theme={siteTheme} {...storedTheme}><App /></ThemePreferenceProvider>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);
