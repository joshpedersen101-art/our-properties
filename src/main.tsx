import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './lib/install'; // catch Android's install event as early as possible
import './lib/updates'; // pick up new versions automatically
import './hooks/useTheme'; // set light/dark before the first paint
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
