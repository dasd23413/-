# Blender 建模脚本（Snow Rescue v9）

全部脚本用 Blender 4.2 无头运行，**必须带 `--factory-startup`**：

```powershell
& "D:\tools\blender\blender-4.2.3-windows-x64\blender.exe" -b --factory-startup -P tools/blender/<script>.py
```

导出成功会打印 `[export] <绝对路径> meshes=<n> tris=<n> objects=<n>`，随后跑 `npm run test:rigs` 与 `npx tsx tests/model-stats.ts` 校验。

| 脚本 | 产出 | 说明 |
| --- | --- | --- |
| `lib_modeling.py` | 公共库 | `mat / loft / loft_rings / revolve_x / box / cyl / arch / join / empty / solidify / export_glb`，以及 `build_wheel()`（tire / rim / rim_up / chain 四个子节点） |
| `snowplow.py` | `public/models/vehicles/snowplow.glb` | 重型铲雪车，节点契约见 `docs/model-spec.md` §3 |
| `tow_truck.py` | `public/models/vehicles/tow_truck.glb` | 6 轮拖车 + 吊臂 + 前铲 |
| `tracked_rover.py` | `public/models/vehicles/tracked_rover.glb` | 履带车：4 sprocket + 8 roller、blade_mesh / blade_wings / beacon / winch_drum |
| `snowmobile.py` | `public/models/vehicles/snowmobile.glb` | 雪地摩托：steer 轴带 ski、驾驶员合体网格、tunnel_props |
| `upgrade_parts.py` | `public/models/upgrades/{winch,engine,sensor,blade_wings}.glb` | 节点 `<part>_lv<N>`，挂接点见 VehicleModels 的 `anchor_*` |

## 约定与坑

- 节点名 / 材质名以 `docs/model-spec.md` 为准；材质名未映射会打印 `[<id>] unmapped material`。
- **重名后缀**：Blender 导出重名对象会自动带 `001/002` 后缀，运行时用 `childByPrefix(parent, 'chain')` / `childByPrefix(parent,'rim_up')` 按前缀找。
- **join 前先烘焙变换**：`upgrade_parts.part()` 先把每个部件的位移+旋转写进顶点、归零变换再 join，否则网格会按首个部件的原点整体偏移（P2 踩过：翼板偏 0.9m）。
- **坐标**：Blender (x, y, z) → three (x, z, −y)，车头朝 Blender −Y。
- 预算：单车型 GLB ≤ 25,000 tris；three 侧 mesh 数 snowplow ≤ 46、其余 ≤ 56（`tests/rigs.ts` 断言）。
- 轮子用 `build_wheel(..., rim_up=True, chain=True)`；lv3+ 才显示 `rim_up`，不常驻 draw call。
| `characters.py` | `public/models/characters/{rescue_worker,stranded_person}.glb` | 17 骨骼 + 13 动画片段（Idle/Walk/Run/Crouch/AttachHook/Repair/Treat/CarryWalk/Board/Alight/Wave/Shiver/SitGround），节点/材质契约见 `docs/model-spec.md` §5.2 |
| `equipment.py` | `public/models/equipment/equip_{heavy_winch,snow_chains,tow_strap,search_light,repair_kit,medical_kit,stretcher}.glb` | 7 件装备（绞盘/防滑链/拖车绳/探照灯/维修包/急救箱/担架），契约见 §5.3 |

## P3 备注（角色/动画脚本坑）

- **蒙皮 + 动画导出**：Armature 必须是每个网格的父级并挂 Armature modifier；actions 用 NLA 或所有 action push 到 NLA track 后导出，`export_animations=True`、`export_animation_mode='ACTIONS'`，否则 GLB 里 0 clip（`test:rigs` 的 13 clips 断言会直接报）。
- **朝向**：角色面向 Blender −Y；three 侧拿到是 +Z，和车辆同向，不要再补 π。
- **材质按实例染色**：受困人 `coat` 是共享材质，必须在运行时 `clone()` 后再改 `color`，否则同屏两人同色。
- **frustumCulled**：SkinnedMesh 导出包围盒是绑定姿态的，走动/抬担架后可能被视锥误剔 → spawn 时 `frustumCulled = false`。
