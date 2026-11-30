import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemePreferenceProvider } from '@envsemble/envui';
import { App } from './App.tsx';
import { siteTheme } from './theme.ts';
import './site.css';

/** envUI's dark theme for the whole document: the site is dark only. */
createRoot(document.getElementById('root')!).render(<React.StrictMode>
  <ThemePreferenceProvider theme={siteTheme} preference="dark"><App /></ThemePreferenceProvider>
</React.StrictMode>);
