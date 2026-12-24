/**
 * v14 P2 — 地形高度场（纯函数，Blender terrain_gen.py 与运行时共用的唯一真源）
 *
 * 对应关系：
 *   - RescueWorld.groundHeightAt(x, z) 委托到这里（物理/摆放/碰撞全部读它）
 *   - tools/blender/terrain_gen.py 用完全相同的公式在 Blender 里生成 14 套骨架地形 GLB
 *   - tests/v14-terrain.ts 用同一函数校验 GLB 顶点高度与高度图契约
 * 注意：任何公式改动必须同步改 Python 侧并重跑 terrain_gen.py + tests/v14-terrain.ts。
 */

export interface TerrainHillParams {
  hillAmp: number;
  hillFreq: number;
  hillPhase: number;
}

export const WORLD_LAKE = { x: 48, z: 22, rx: 19, rz: 16 } as const;
export const WORLD_SUMMIT = { x: 54, z: -52 } as const;
export const WORLD_SIZE = 180;
export const WORLD_HALF = WORLD_SIZE / 2;

export function terrainHeightAt(x: number, z: number, hill?: TerrainHillParams | null): number {
  // Rising mountain pass & summit in northeast (x > 10, z < -22)
  let h = 0;
  const summitDist = Math.hypot(x - 54, z + 52);
  if (summitDist < 48) {
    const t = 1 - summitDist / 48;
    h += t * t * 5.2;
  }

  // Gentle north ridge slope
  if (z < -30) {
    const t = Math.min(1, (-30 - z) / 55);
    h += t * t * 2.2;
  }

  // Outer perimeter valley bowl rise (beyond playable radius ~72m)
  const r = Math.hypot(x, z);
  if (r > 72) {
    const t = (r - 72) / 28;
    h += t * t * 7.5;
  }

  // Slight flat depression for frozen lake
  const lx = (x - 48) / 19;
  const lz = (z - 22) / 16;
  if (lx * lx + lz * lz < 1.0) {
    h = Math.min(h, -0.04);
  }

  // v11 P3: skeleton-specific rolling hills, masked to zero around town / base / lake / forest core / main roads
  if (hill && hill.hillAmp > 0) {
    const ramp = (d: number, r0: number, r1: number) => Math.max(0, Math.min(1, (d - r0) / (r1 - r0)));
    let mask = ramp(r, 24, 38);
    mask *= ramp(Math.hypot(x + 38, z - 34), 16, 28);
    mask *= ramp(Math.hypot((x - 48) / 1.5, z - 22), 14, 24);
    mask *= ramp(Math.hypot(x + 46, z + 32), 8, 20);
    mask *= ramp(Math.min(Math.abs(z), Math.abs(x), Math.abs(z - 34)), 6, 14);
    mask *= ramp(74 - r, 0, 10);
    if (mask > 0) {
      const freq = hill.hillFreq;
      const phase = hill.hillPhase;
      const wave =
        Math.sin(x * freq + phase) * Math.cos(z * freq * 0.85 + phase * 1.7) +
        0.35 * Math.sin((x + z) * freq * 1.9 + phase);
      h += hill.hillAmp * mask * wave;
    }
  }
  return h;
}