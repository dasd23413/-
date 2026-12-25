/**
 * v15 P11 — 数据层英文文案
 *
 * 模拟层（RescueSimulation）、关卡数据（levels.ts）、存档称号（SaveManager）里的中文文案仍以中文
 * 作为唯一事实来源（测试、存档、判定逻辑都依赖这些字符串）；这里提供一张「中文 → 英文」词典 +
 * 模板规则，在 **显示边界**（HUD 快照 / 结算弹窗 / 出发简报）把文案换成英文，中文模式原样返回。
 *
 * · 精确匹配：`tr('被困司机')`
 * · 模板匹配：`tr('成功拖救「被困司机」！')` → `Recovered "Stranded Driver"!`（捕获组递归翻译）
 * · 未命中：原样返回（缺译时显示中文，不会崩）
 */
import { getLocale } from './index';

/** 精确词典（中文原文 → 英文） */
export const EN_TEXT: Record<string, string> = {
  // ── 关卡目标 / 单位（RescueSimulation.computeObjectives）──
  推散积雪堆: 'Push snow mounds',
  清理道路障碍: 'Clear road obstacles',
  拖救被困车辆: 'Recover stuck vehicles',
  护送受困人员: 'Escort survivors',
  配送应急物资: 'Deliver emergency supplies',
  个: '',
  处: '',
  辆: '',
  人: '',
  批: '',
  '任务结束': 'Mission over',
  '拖救安全区': 'Recovery safe zone',
  '救援送达点': 'Rescue drop-off',
  '物资卸货点': 'Cargo dropoff',
  '积雪堆': 'Snow mound',

  // ── 关卡内目标名（levels.ts 的 label）──
  '被困司机': 'Stranded Driver',
  '倒伏松树': 'Fallen Pine',
  '行人 A': 'Pedestrian A',
  '行人 B': 'Pedestrian B',
  '保暖物资箱': 'Warm Supply Crate',
  '护林站值班员': 'Ranger Station Officer',
  '湖畔钓客': 'Lakeside Angler',
  '被困轿车': 'Stuck Sedan',
  '受损路障': 'Damaged Barricade',
  '硬雪墙': 'Hard Snow Wall',
  '养路工': 'Road Worker',
  '冰面SUV': 'Lakeside SUV',
  '融雪盐包': 'Road Salt Packs',
  '山路应急箱': 'Mountain Road Emergency Crate',
  '路障': 'Roadblock',
  '受困护林员': 'Trapped Ranger',
  '登山客 A': 'Hiker A',
  '登山客 B': 'Hiker B',
  '森林倒树': 'Fallen Forest Tree',
  '重伤游客': 'Critically Hurt Tourist',
  '同行伙伴': 'Companion',
  '倒树 A': 'Fallen Tree A',
  '林业厢式车': 'Forestry Van',
  '值班员 A': 'Duty Officer A',
  '值班员 B': 'Duty Officer B',
  '失控面包车': 'Runaway Van',
  '滑雪者 A': 'Skier A',
  '滑雪者 B': 'Skier B',
  '山路轿车': 'Mountain Road Sedan',
  '应急药品包': 'Emergency Medicine Pack',
  '气象研究员': 'Weather Researcher',
  '山道硬雪墙': 'Mountain Hard Snow Wall',
  '登山向导': 'Mountain Guide',
  '重型补给卡车': 'Heavy Supply Truck',
  '医疗补给': 'Medical Supplies',
  '森林越野车': 'Forest Off-roader',
  '峰顶倒树': 'Summit Fallen Tree',
  '科考队长': 'Expedition Leader',
  '雪山运输车': 'Alpine Transport Truck',

  // ── 关卡额外目标（extraGoalLabel）──
  '车身损伤低于 20%': 'Vehicle damage under 20%',
  '完好配送（损伤 < 18%）': 'Intact delivery (damage < 18%)',
  '冰面低损伤 (< 20%)': 'Low damage on ice (< 20%)',
  '拖救损伤低于 20%': 'Recovery damage under 20%',
  '冰面损伤低于 18%': 'Ice damage under 18%',
  '车身损伤低于 18%': 'Vehicle damage under 18%',
  '安全护送（损伤 < 20%）': 'Safe escort (damage < 20%)',
  '快速搜救（损伤 < 20%）': 'Fast search & rescue (damage < 20%)',
  '损伤低于 22%': 'Damage under 22%',
  '夜间低损伤 (< 20%)': 'Low damage at night (< 20%)',
  '暴雪低损伤 (< 22%)': 'Low damage in blizzard (< 22%)',
  '损伤低于 24%': 'Damage under 24%',
  '损伤低于 18%': 'Damage under 18%',
  '高山低损伤 (< 20%)': 'Low damage at altitude (< 20%)',
  '重卡拖救损伤 < 22%': 'Heavy truck recovery damage < 22%',
  '损伤低于 25%': 'Damage under 25%',
  '极限损伤低于 25%': 'Final rescue damage under 25%',

  // ── 关卡准备建议（levels.ts 的 requirements.advice）──
  '教学关：开到伤员旁停车 → 点「下车」→ 步行靠近按住动作键救助 → 回车送绿色安全区': 'Tutorial: pull up beside the casualty → tap Exit → walk close and hold Action → drive them to the green safe zone',
  '雪开始变厚：升级「雪地轮胎」至 2 级（130 金币）降低深雪阻力': 'Snow is getting deeper: upgrade Snow Tires to Lv.2 (130 coins) to cut deep-snow drag',
  '装备「防滑链」也能降低雪阻': 'Equipping Snow Chains also reduces snow drag',
  '至少使用可载 1 批物资的车辆（重型铲雪车即可）': 'Use a vehicle that carries at least 1 supply load (the snowplow works)',
  '注意车身耐久，避免撞击建筑与石柱': 'Watch your durability — avoid buildings and stone pillars',
  '冰面湿滑：升级「防滑电控」或装备「防滑链」': 'Icy surface: upgrade Anti-Slip or equip Snow Chains',
  '升级雪地轮胎至 2 级降低湖畔深雪阻力': 'Upgrade Snow Tires to Lv.2 to cut deep-snow drag by the lake',
  '轿车重 1.0 吨，需要 1.55t 牵引力：购买「重型救援拖车」（450 金币）': 'The sedan weighs 1.0 t and needs 1.55 t of pull: buy the Heavy Tow Truck (450 coins)',
  '或升级液压绞盘并装备「重型绞盘」': 'Or upgrade the Hydraulic Winch and equip the Heavy Winch',
  '冰雪路面抓地不足：装备「防滑链」（260 金币）或升级「防滑电控」至 3 级': 'Not enough grip on ice: equip Snow Chains (260 coins) or upgrade Anti-Slip to Lv.3',
  '铲雪车清理硬雪墙效率最高': 'The snowplow clears hard snow walls fastest',
  'SUV 重 1.25 吨，需要 1.94t 牵引力：液压绞盘升到 3 级，或 2 级 + 装备重型绞盘': 'The SUV weighs 1.25 t and needs 1.94 t of pull: Hydraulic Winch Lv.3, or Lv.2 + Heavy Winch',
  '冰面抓地：装备「防滑链」或升级「防滑电控」': 'Ice grip: equip Snow Chains or upgrade Anti-Slip',
  '需要 2 批载货量：重型救援拖车或履带雪地车': 'Needs 2 cargo loads: Heavy Tow Truck or Tracked Snowcat',
  '冰路抓地：装备「防滑链」或升级「防滑电控」至 3 级': 'Ice road grip: equip Snow Chains or upgrade Anti-Slip to Lv.3',
  '雪深没轮：使用履带雪地车（雪阻仅 4%）或极速雪地摩托': 'Wheel-deep snow: use the Tracked Snowcat (4% drag) or the Blizzard Scout',
  '其他车辆需把「雪地轮胎」升到 4 级': 'Other vehicles need Snow Tires Lv.4',
  '需要一次载 2 人：极速雪地摩托 / 履带雪地车 / 重型救援拖车': 'Needs to carry 2 at once: Blizzard Scout / Tracked Snowcat / Heavy Tow Truck',
  '深雪路况：履带车、雪地摩托，或把雪地轮胎升到 4 级': 'Deep snow: tracked vehicle, snowmobile, or Snow Tires Lv.4',
  '重伤员必须携带「急救医疗包」（420 金币）才能救治': 'Critical casualties need the Medical Kit (420 coins)',
 '装备槽只有 1 个？先升级基地「整备车库」（200 金币）开第 2 个槽': 'Only 1 equipment slot? Upgrade the Garage Bay (200 coins) to open a 2nd slot',
  '厢式车重 1.4 吨，需要 2.17t 牵引力：拖车液压绞盘升到 3 级，或 2 级 + 重型绞盘': 'The van weighs 1.4 t and needs 2.17 t of pull: tow truck Hydraulic Winch Lv.3, or Lv.2 + Heavy Winch',
  '深雪林道：履带雪地车（或雪地轮胎 4 级）更稳': 'Deep forest tracks: Tracked Snowcat (or Snow Tires Lv.4) is steadier',
  '夜间能见度低：装备「强光探照灯」（300 金币）': 'Low night visibility: equip the Search Light (300 coins)',
  '需一次载 2 人：雪地摩托 / 重型拖车 / 履带雪地车': 'Must carry 2 at once: Blizzard Scout / Heavy Tow Truck / Tracked Snowcat',
  '面包车重 1.5 吨，需要 2.33t 牵引力：液压绞盘升到 4 级，或 3 级 + 装备重型绞盘': 'The van weighs 1.5 t and needs 2.33 t of pull: Hydraulic Winch Lv.4, or Lv.3 + Heavy Winch',
  '暴雪深雪带横跨去程：雪地轮胎升到 3 级或装备防滑链，降低深雪减速': 'Blizzard deep-snow belt on the way out: Snow Tires Lv.3 or Snow Chains to cut the slowdown',
  '同时载 2 人 + 拖车：推荐履带雪地车（3 座），拖车则需把液压绞盘升到 2 级': '2 passengers + towing: Tracked Snowcat (3 seats) recommended; the tow truck needs Hydraulic Winch Lv.2',
  '夜间暴雪：装备「强光探照灯」；再带「急救医疗包」可加快救治': 'Night blizzard: equip the Search Light; bring the Medical Kit to treat faster',
  '暴雪夜长距离运输：履带雪地车（耐久 140）或重型拖车（150）；雪地摩托耐久太低': 'Long blizzard-night haul: Tracked Snowcat (140 durability) or Heavy Tow Truck (150); the snowmobile is too fragile',
  '装备「强光探照灯」照亮雪路': 'Equip the Search Light to light the snow road',
  '重伤向导必须携带「急救医疗包」（420 金币）': 'The badly hurt guide requires the Medical Kit (420 coins)',
  '深雪坡道：履带雪地车（雪阻 4%）或雪地摩托；其他车辆需把雪地轮胎升到 5 级': 'Deep-snow slope: Tracked Snowcat (4% drag) or snowmobile; other vehicles need Snow Tires Lv.5',
  '重卡重 1.85 吨，需要 2.87t 牵引力：拖车液压绞盘升到 5 级，或 4 级 + 装备重型绞盘': 'The heavy truck weighs 1.85 t and needs 2.87 t of pull: tow truck Hydraulic Winch Lv.5, or Lv.4 + Heavy Winch',
  '履带车需 5 级绞盘 + 重型绞盘 + 拖车绳': 'Tracked rover needs Winch Lv.5 + Heavy Winch + Tow Strap',
  '多点同时救援：推荐履带雪地车（3 座、深雪雪阻 4%）；拖车需把液压绞盘升到 3 级': 'Multi-site rescue: Tracked Snowcat recommended (3 seats, 4% deep-snow drag); the tow truck needs Hydraulic Winch Lv.3',
  '夜间行动：装备「强光探照灯」': 'Night op: equip the Search Light',
  '运输车重 1.8 吨，需要 2.79t 牵引力：拖车液压绞盘 5 级，或 4 级 + 重型绞盘；履带车需 5 级 + 重型绞盘': 'The truck weighs 1.8 t and needs 2.79 t of pull: tow truck Hydraulic Winch Lv.5, or Lv.4 + Heavy Winch; tracked rover needs Lv.5 + Heavy Winch',
  '同步携带「急救医疗包」与「强光探照灯」：需先把基地「整备车库」升到 2 级开第 2 个装备槽': 'Carry both the Medical Kit and Search Light: upgrade the Garage Bay to Lv.2 for a 2nd slot',

  // ── 模拟层横幅（showBanner）静态文案 ──
  '未能翻正 —— 车辆翻覆，耐久清零': 'Flip failed — vehicle rolled over, durability wiped',
  '已放弃翻正 —— 车辆翻覆，耐久清零': 'Flip abandoned — vehicle rolled over, durability wiped',
  '车辆已翻正！回填 28% 耐久，继续出发': 'Vehicle upright! 28% durability restored — keep going',
  '车辆已复位至任务起点': 'Vehicle reset to the start point',
  '已断开绞盘钢缆': 'Winch cable detached',
  '雪堆已推散！': 'Snow mound cleared!',
  '车辆翻覆！按住动作键收缆翻正（3:00 内），或放弃救援': 'Rolled over! Hold Action to winch-flip within 3:00, or abandon the rescue',
  '绞盘过载！钢缆已自动脱开——避开障碍或调整车位后再连接': 'Winch overload! Cable auto-detached — clear obstacles or reposition, then reattach',
  '已下车：可步行救助人员 / 搬运物资 / 车尾挂缆': 'On foot: help survivors / haul supplies / hook the winch at the rear',
  '已上车，继续驾驶': 'Back in the cab — keep driving',
  '先把车开到货点旁再搬运': 'Drive next to the cargo first',
  '重伤员需要装备「急救医疗包」才能救治': 'Critical casualties require the Medical Kit',
  '停车 → 下车走到物资点按住动作键搬运': 'Stop → step out, walk to the cargo and hold Action to load',
  '按住动作键 1.2 秒解缆': 'Hold Action for 1.2 s to detach',

  // ── 模拟层交互标签（contextAction）──
  '解开绞盘': 'Detach winch',
  '牵引力不足': 'Not enough pull',
  '挂上绞盘': 'Attach winch',
  '搬运物资': 'Haul supplies',
  // v15 P11 — dropoff_cargo HUD action label (sim line ~1655)
  '卸下物资': 'Unload supplies',
  '货厢已满': 'Cargo full',
  '需要急救包': 'Medical kit required',
  '检查伤情': 'Check condition',
  '急救重伤员': 'Treat critical casualty',
  '救助受困人员': 'Rescue stranded person',
  '检查被困车辆': 'Inspect stuck vehicle',
  '清理车轮积雪': 'Clear wheel snow',
  '上车': 'Get in',
  '步行搜救中': 'Searching on foot',
  '绞盘翻正': 'Winch flip',
  '收紧绞盘': 'Reel winch',
  '牵引中...': 'Pulling…',
  '按住拉近车辆': 'Hold to pull the vehicle in',
  '可挂缆': 'Ready to hook',
  '送达人员': 'Drop off survivors',
  '点击安全下车': 'Tap to drop off safely',
  '卸货区': 'Dropoff zone',
  '发现受困人员': 'Survivor spotted',
  '物资装车点': 'Cargo pickup',
  '抢修车辆': 'Repair vehicle',
  '清理障碍': 'Clear obstacle',
  '强力铲雪': 'Power plow',
  '冷却中': 'Cooling down',
  '推开前方积雪': 'Push snow ahead',
  '工具待命': 'Tools standby',
  '靠近目标触发': 'Approach a target',
  '把车开进卸货绿圈，再下车卸货': 'Drive into the green dropoff circle, then step out',
  '先送达一批物资再回来装': 'Deliver a batch first, then come back',
  '把车开到货箱旁，再搬上车': 'Drive next to the crate, then load it',
  '重伤员需要装备「急救医疗包」': 'Critical casualties need the Medical Kit',
  '回到驾驶座': 'Back to the driver seat',
  '靠近受困人员后按住动作键': 'Approach a survivor and hold Action',
  '停车 → 下车走到绿圈内按住动作键卸货': 'Stop → step out, walk into the circle and hold Action to unload',
  '停车后点「下车」，步行靠近按住动作键救助': 'Stop, tap Exit, walk close and hold Action to help',
  '停车 → 下车走到货箱旁按住动作键装车': 'Stop → step out, walk to the crate and hold Action to load',
  '铲雪车高效': 'plow is fastest',
  '拖车/履带车高效': 'tow truck / tracked rover fastest',
  '按住清理': 'hold to clear',
  '按住动作键收缆翻正': 'Hold Action to winch-flip',
  '按住维修': 'Hold to repair',
  '按住动作键检查状态': 'hold Action to assess',
  '按住动作键急救稳定（后担架转运）': 'hold Action to stabilise (stretcher after)',
  '按住动作键搀扶随行': 'hold Action to help them walk',
  '轻点动作键查看陷雪情况': 'tap Action to inspect how stuck it is',
  '按住动作键铲开驱动轮积雪': 'hold Action to shovel wheel snow',
  '按住动作键卸货': 'hold Action to unload',
  '按住动作键装车': 'hold Action to load',
  '按住动作键挂缆': 'hold Action to hook',
  '按住收紧绞盘并拖至绿圈': 'Hold to reel the winch and tow it into the green circle',

  // ── 模拟层失败诊断（finish）──
  '车辆翻覆，耐久清零（180 秒内未翻正）': 'Vehicle rolled over, durability wiped (not flipped back in 180 s)',
  '车辆翻覆，耐久清零（放弃翻正）': 'Vehicle rolled over, durability wiped (flip abandoned)',
  '车辆耐久耗尽': 'Vehicle durability depleted',
  '超时未完成：': 'Timed out, unfinished: ',
  '救援超时': 'Rescue timed out',
  '未完成：': 'Unfinished: ',
  '任务失败': 'Mission failed',
  '；未完成：': '; unfinished: ',
  '、': ', ',

  // ── 存档称号（SaveManager.getDriverRank）──
  '见习救援员': 'Rookie Rescuer',
  '小镇除雪手': 'Town Snowplow Hand',
  '山路护航员': 'Mountain Road Escort',
  '冰原拖救师': 'Icefield Recovery Specialist',
  '暴雪先锋': 'Blizzard Vanguard',
  '极地队长': 'Polar Captain',
  '雪山传奇指挥官': 'Alpine Legend Commander',
};

/**
 * 模板规则：中文里的 `{n}`/`{x}` 在模板里对应正则捕获组位置（{1} 第一个捕获组，递归翻译）。
 * 顺序即优先级，越具体越靠前。
 */
const PATTERNS: [RegExp, string][] = [
  // 成功 / 进度横幅
  [/^成功拖救「(.+)」！$/, 'Recovered "{1}"!'],
  [/^「(.+)」已完成急救：用担架抬到车尾自动装车！$/, '"{1}" stabilised — stretcher them to the rear to load!'],
  [/^「(.+)」已获救，带回车上！$/, '"{1}" rescued — bring them back to the vehicle!'],
  [/^已把「(.+)」搬上车，前往绿色卸货点！$/, '"{1}" loaded — head to the green dropoff!'],
  [/^已送达「(.+)」！$/, 'Delivered "{1}"!'],
  [/^已挂钩「(.+)」！回到车上按住收紧绞盘并拖至绿圈$/, 'Hooked "{1}"! Get back in, hold to reel, and tow it into the green circle'],
  [/^已接上「(.+)」，送往绿色安全点！$/, '"{1}" on board — head to the green safe point!'],
  [/^已安全送达「(.+)」！$/, '"{1}" delivered safely!'],
  [/^障碍「(.+)」已清除！$/, 'Obstacle "{1}" cleared!'],
  [/^载员已满（(\d+) 人），需要先送达一批$/, 'Passenger seats full ({1}) — drop off a batch first'],
  [/^已带上 (\d+) 名获救人员，开车送往绿色安全区！$/, 'Picked up {1} survivor(s) — drive to the green safe zone!'],
  [/^伤员「(.+)」已抬上车，开车送往安全区！$/, '"{1}" is aboard — drive to the safe zone!'],
  [/^检查结果：(.+) 陷雪 (\d+)% · 先清理驱动轮积雪再挂缆$/, 'Inspection: {1} stuck {2}% — clear the wheel snow before hooking'],
  [/^已清理「(.+)」驱动轮积雪：脱困阻力 −25%，去车尾挂缆$/, 'Cleared snow from "{1}" wheels: 25% less resistance — hook up at the rear'],
  [/^检查结果：(.+) 重伤失温 —— 继续急救稳定，再用担架转运$/, 'Inspection: {1} critical hypothermia — keep treating, then stretcher them'],
  [/^检查结果：(.+) 轻度失温\/扭伤 —— 可搀扶随行，带到车尾上车$/, 'Inspection: {1} mild hypothermia/sprain — they can walk, bring them to the rear'],
  [/^货厢已满（(\d+) 批），先送达一批再回来装$/, 'Cargo full ({1}) — deliver a batch first'],
  [/^车辆已抢修！剩余维修次数：(\d+)$/, 'Vehicle repaired! Repairs left: {1}'],
  [/^(.+) 连续救援×(\d+) 节奏加成\+([\d.]+)$/, '{1} rescue chain ×{2}, flow bonus +{3}'],
  [/^牵引力不足：需要 ([\d.]+)t，当前 ([\d.]+)t —— 升级液压绞盘或装备重型绞盘$/, 'Not enough pull: need {1}t, have {2}t — upgrade the Hydraulic Winch or equip the Heavy Winch'],
  [/^清理 (.+)$/, 'Clear {1}'],
  // 交互副标签
  [/^按住动作键 1\.2 秒解缆 \((\d+)%\)$/, 'Hold Action 1.2 s to detach ({1}%)'],
  [/^(.+) 需 ([\d.]+)t \/ 当前 ([\d.]+)t$/, '{1} needs {2}t / current {3}t'],
  [/^(.+) · 按住动作键 1\.2 秒挂缆 \((\d+)%\)$/, '{1} · hold Action 1.2 s to hook ({2}%)'],
  [/^(.+) · 按住动作键卸货 \((\d+)%\)$/, '{1} · hold Action to unload ({2}%)'],
  [/^(.+) · 按住动作键装车 \((\d+)%\)$/, '{1} · hold Action to load ({2}%)'],
  [/^(.+) · 按住动作键检查状态 \((\d+)%\)$/, '{1} · hold Action to assess ({2}%)'],
  [/^(.+) · 按住动作键急救稳定（后担架转运） \((\d+)%\)$/, '{1} · hold Action to stabilise (stretcher after) ({2}%)'],
  [/^(.+) · 按住动作键搀扶随行 \((\d+)%\)$/, '{1} · hold Action to help them walk ({2}%)'],
  [/^(.+) · 轻点动作键查看陷雪情况$/, '{1} · tap Action to inspect how stuck it is'],
  [/^(.+) · 按住动作键铲开驱动轮积雪 \((\d+)%\)$/, '{1} · hold Action to shovel wheel snow ({2}%)'],
  [/^按住动作键收缆翻正 · 剩余 (\d+):(\d+) \((\d+)%\)$/, 'Hold Action to winch-flip · {1}:{2} left ({3}%)'],
  [/^停车后点「下车」，走到车尾按住动作键挂缆（(.+)）$/, 'Stop, tap Exit, walk to the rear and hold Action to hook ({1})'],
  [/^按住维修 · 剩余 (\d+) 次 \((\d+)%\)$/, 'Hold to repair · {1} left ({2}%)'],
  [/^(.+) · (.+) \((\d+)%\)$/, '{1} · {2} ({3}%)'],
  [/^(.+) · 按住动作键挂缆 \((\d+)%\)$/, '{1} · hold Action to hook ({2}%)'],
];

function fill(tpl: string, m: RegExpMatchArray): string {
  return tpl.replace(/\{(\d)\}/g, (_, d: string) => tr(m[Number(d)] ?? ''));
}

/** 把数据层中文文案翻译成当前语言（仅英文模式下翻译；未命中词典时原样返回） */
export function tr(s: string): string {
  if (!s || getLocale() !== 'en') return s;
  const exact = EN_TEXT[s];
  if (exact !== undefined) return exact;
  for (const [re, tpl] of PATTERNS) {
    const m = s.match(re);
    if (m) return fill(tpl, m);
  }
  return s;
}