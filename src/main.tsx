import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { preloadModels } from './game/ModelLibrary';

// v9: GLB model assets are preloaded before the first render so rigs can build synchronously.
preloadModels()
  .catch((err) => console.error('[models] preload failed — falling back to legacy procedural rigs', err))
  .finally(() => {
    createRoot(document.getElementById('root')!).render(<App />);
  });