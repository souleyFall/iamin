import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource-variable/doto';
import { createRoot } from 'react-dom/client';
import { applyTheme, initialTheme } from '../src/lib/theme';
import '../src/styles/tokens.css';
import '../src/styles/app.css';
import './demo.css';
import { Demo, installDemo } from './demo';

applyTheme(initialTheme());
installDemo();

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');
createRoot(root).render(<Demo />);
