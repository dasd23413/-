import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { preloadModels } from './game/ModelLibrary';
import { preloadTerrainLibrary } from './game/TerrainLibrary';
import { preloadSnowMaterialLibrary } from './game/SnowMaterialLibrary';
import { preloadEnvAssets } from './game/AssetLibrary';

// v9: GLB model assets are preloaded before the first render so rigs can build synchronously.
// v14 P2: Blender 地形（14 套骨架）+ 双层山脊 GLB 同样在首帧前加载完成（零运行时回退）。
// v14 P3: 章节雪地 PBR 贴图（albedo/normal/roughness ×5 章）同批预加载。
Promise.allSettled([
  preloadModels().catch((err) => console.error('[models] preload failed — falling back to legacy procedural rigs', err)),
  preloadTerrainLibrary(),
  preloadSnowMaterialLibrary(),
  preloadEnvAssets(),
]).finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});