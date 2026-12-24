/**
 * v11 P2 — 20 关任务脚本（简报 5 段 / 无线电 / NPC 台词 / 玩家选择 / 分级评价 / 复玩挑战）
 * 规则：同一句台词只能挂一个事件（本文件按 level+event 唯一）；所有文本中英成对。
 * 校验见 tests/v11-p2-narrative.ts。
 */
export type MissionEvent =
  | 'mission_start'
  | 'approach'
  | 'target_found'
  | 'weather_worsen'
  | 'progress_update'
  | 'winch_attached'
  | 'winch_high_tension'
  | 'vehicle_moving'
  | 'vehicle_freed'
  | 'person_loaded'
  | 'flipped'
  | 'rolled_back'
  | 'rescued'
  | 'mission_success'
  | 'mission_fail';

export const MISSION_EVENTS: MissionEvent[] = [
  'mission_start', 'approach', 'target_found', 'weather_worsen', 'progress_update',
  'winch_attached', 'winch_high_tension', 'vehicle_moving', 'vehicle_freed', 'person_loaded',
  'flipped', 'rolled_back', 'rescued', 'mission_success', 'mission_fail',
];

export type ChallengeId = 'time' | 'low_damage' | 'no_collision' | 'multi_target' | 'combo_rescue' | 'weather';
export const CHALLENGE_IDS: ChallengeId[] = ['time', 'low_damage', 'no_collision', 'multi_target', 'combo_rescue', 'weather'];

export type SpeakerId = 'dispatch' | 'partner' | 'npc' | 'ranger' | 'guide' | 'driver' | 'radio';

export interface Bilingual { zh: string; en: string }
export interface RadioLine { on: MissionEvent; speaker: SpeakerId; zh: string; en: string }
export interface NpcLine { when: 'waiting' | 'assessed' | 'following' | 'aboard' | 'rescued'; speaker: SpeakerId; zh: string; en: string }
export interface MissionChoice { prompt: Bilingual; options: { label: Bilingual; strategy: string }[]; feedback: Bilingual }

export interface MissionScript {
  id: number;
  incident: Bilingual;
  scene: Bilingual;
  radio: RadioLine[];
  npc: NpcLine[];
  choice: MissionChoice;
  ending: { three: Bilingual; two: Bilingual; one: Bilingual };
  challenges: ChallengeId[];
}

const R = (on: MissionEvent, speaker: SpeakerId, zh: string, en: string): RadioLine => ({ on, speaker, zh, en });
const N = (when: NpcLine['when'], speaker: SpeakerId, zh: string, en: string): NpcLine => ({ when, speaker, zh, en });
const B = (zh: string, en: string): Bilingual => ({ zh, en });

export const MISSION_SCRIPTS: Record<number, MissionScript> = {
  1: {
    id: 1,
    incident: B('镇口有一位散步的居民滑倒失温，需要有人开车过去看看。', 'A resident slipped near the town edge and is getting cold. Someone needs to drive out and check on them.'),
    scene: B('直线雪道通往镇口，路边有两位路标旗；能见度良好。', 'A straight snow track leads to the town edge with two marker flags; visibility is good.'),
    radio: [
      R('mission_start', 'dispatch', '新来的，今天第一次出勤：沿大路一直开，看到挥手的人就停车。', 'Rookie, first call today: follow the main road and stop when you see someone waving.'),
      R('approach', 'dispatch', '目标就在前面了，减速靠边，别让铲刀扫到人。', 'Target just ahead — slow down, pull over, and keep the blade clear of them.'),
      R('person_loaded', 'partner', '人上车了，掉头回镇上的安全点就行。', 'They are in the cab. Turn around and head for the safe point in town.'),
    ],
    npc: [
      N('waiting', 'npc', '我……我脚扭了，站不太起来，你能过来吗？', 'I… I twisted my ankle. I can’t really stand. Can you come over?'),
      N('rescued', 'npc', '谢谢，车里真暖和。', 'Thank you. It’s so warm in here.'),
    ],
    choice: { prompt: B('到现场后先做什么？', 'What do you do first on arrival?'), options: [{ label: B('先下车检查伤情', 'Get out and check them first'), strategy: 'assess' }, { label: B('直接把人扶上车', 'Help them straight into the truck'), strategy: 'rush' }], feedback: B('你说得对，先检查再动手更稳。', 'You chose well — check first, then move.') },
    ending: { three: B('第一次出勤就很稳，雪地救援靠的就是这份细心。', 'A steady first call. Careful habits are what snow rescue is built on.'), two: B('人救回来了，下次把动作再快一点。', 'They are safe. Next time, tighten up the pace.'), one: B('任务完成，但你还需要熟悉基本流程。', 'Mission done, but the basics still need practice.') },
    challenges: ['low_damage'],
  },
  2: {
    id: 2,
    incident: B('镇外两处同时有人呼救，一人在坡上，一人在林缘。', 'Two calls for help at once outside town: one on the slope, one at the forest edge.'),
    scene: B('两处呼救点相距约百米，雪层松软，需要来回接送。', 'The two spots are about a hundred metres apart in soft snow. You will need two trips.'),
    radio: [
      R('target_found', 'dispatch', '第一位在坡上，第二位在林缘——你决定先救谁，但两个都要带回来。', 'One on the slope, one at the tree line — your call who’s first, but both come home.'),
      R('progress_update', 'dispatch', '好消息，第一位已经上车，别停下，继续找第二位。', 'Good news: the first one is aboard. Don’t stop — go find the second.'),
      R('rescued', 'dispatch', '两位都到位了，镇上的热汤已经给你们留好。', 'Both accounted for. Hot soup is waiting for you in town.'),
    ],
    npc: [
      N('waiting', 'npc', '我朋友还在那边，他比我更怕冷……', 'My friend is still over there. He feels the cold worse than I do…'),
      N('assessed', 'npc', '我腿有点麻，慢慢走可以。', 'My leg is a bit numb, but I can walk slowly.'),
    ],
    choice: { prompt: B('先送谁？', 'Who do you bring back first?'), options: [{ label: B('先送重伤者', 'Take the more serious one first'), strategy: 'triage' }, { label: B('就近先送', 'Take whoever is closest'), strategy: 'nearest' }], feedback: B('顺序没有唯一答案，但心里要有轻重。', 'There is no single right order, but triage should guide you.') },
    ending: { three: B('两处呼救一个没落下，节奏漂亮。', 'Both calls answered without missing a beat.'), two: B('两位都救到了，路上可以再省些时间。', 'Both saved — you can shave some time off the route.'), one: B('人救到了，但来回折腾了不少。', 'They are safe, though the back-and-forth cost you.') },
    challenges: ['multi_target', 'time'],
  },
  3: {
    id: 3,
    incident: B('一位老人守在山屋等暖炉物资，雪把门口堵了一半。', 'An elderly resident is waiting at a cabin for stove supplies; snow has half-buried the door.'),
    scene: B('山屋前可侧方停车，物资箱在院口，需要下车搬运。', 'You can pull up beside the cabin. The crate sits at the gate and must be carried on foot.'),
    radio: [
      R('mission_start', 'dispatch', '这次不止是救人：把暖炉物资也带进院子，两件事都要办。', 'This one is more than a rescue: get the stove supplies into the yard too. Both matter.'),
      R('target_found', 'partner', '老人门只开了条缝，物资箱挺沉，慢慢搬别磕了。', 'The door is only cracked open, and the crate is heavy — carry it steady.'),
      R('progress_update', 'dispatch', '物资到了门口，老人气色好多了。', 'Supplies by the door, and the resident already looks better.'),
    ],
    npc: [
      N('waiting', 'npc', '炉子灭了两天了，我还以为没人记得我这老头子。', 'The stove’s been out two days. I thought everyone forgot this old man.'),
      N('rescued', 'npc', '屋里终于暖起来了。', 'It’s finally warm in here.'),
    ],
    choice: { prompt: B('先搬物资还是先扶老人？', 'Crate first or the resident first?'), options: [{ label: B('先确认老人状态', 'Check the resident first'), strategy: 'assess' }, { label: B('先把物资搬到门口', 'Take the crate to the door first'), strategy: 'cargo_first' }], feedback: B('先看人是对的，物资晚一分钟不会坏。', 'Checking on the person first is right — the crate can wait a minute.') },
    ending: { three: B('人暖了，屋子也暖了，这才叫救援。', 'A warm person in a warm cabin — that is what rescue means.'), two: B('老人和物资都安顿好了，搬运再多练练。', 'Resident and supplies are both settled; polish the carrying pace.'), one: B('任务完成，只是手忙脚乱了一阵。', 'Done, though you were juggling a bit.') },
    challenges: ['multi_target'],
  },
  4: {
    id: 4,
    incident: B('冰湖边缘有人遛狗时滑进湖边的雪沟，位置紧贴冰面。', 'Someone walking their dog slid into a snow ditch right at the lake’s icy edge.'),
    scene: B('去程要横过一段冰面，刹车距离明显变长；伤者在湖岸雪沟里。', 'The approach crosses an icy stretch where braking takes much longer; the casualty is in the shore ditch.'),
    radio: [
      R('approach', 'dispatch', '前面就是冰面，别急着踩死刹车，放慢点顺着打方向。', 'Ice ahead — do not stamp on the brakes. Slow down and steer smoothly.'),
      R('target_found', 'partner', '人看到了，离冰面很近，停车别滑过头。', 'I see them, very close to the ice. Stop before you slide past.'),
      R('person_loaded', 'radio', '已接上，冰面路段慢回程。', 'On board. Take the icy stretch slow on the way back.'),
    ],
    npc: [
      N('waiting', 'npc', '我的狗掉头跑了……你们先把我拉起来吧。', 'My dog ran off… please just get me up first.'),
      N('assessed', 'npc', '就是冷，骨头应该没事。', 'Just freezing. I don’t think anything’s broken.'),
    ],
    choice: { prompt: B('回程走冰面还是绕林边？', 'Ice or the tree line for the return?'), options: [{ label: B('冰面直走，更快', 'Straight across the ice — faster'), strategy: 'ice' }, { label: B('绕林边，更稳', 'Around the tree line — safer'), strategy: 'safe' }], feedback: B('记住：冰面上的时间不算快的。', 'Remember: time on ice does not count as fast.') },
    ending: { three: B('冰边救人一滴不差，刹车踩得很有分寸。', 'Textbook ice-edge rescue — your braking was measured.'), two: B('人救到了，冰面上还能再稳一点。', 'Saved them. A little more composure on the ice would help.'), one: B('完成了，但冰面明显让你手忙脚乱。', 'Done, though the ice clearly kept you busy.') },
    challenges: ['low_damage'],
  },
  5: {
    id: 5,
    incident: B('一辆轿车滑出路边陷进雪堆，司机被困车内。', 'A sedan slid off the road into a snowbank with the driver still inside.'),
    scene: B('轿车彻底趴窝，需要把车拉出来拖到安全区，司机才能脱身。', 'The sedan is stuck fast. It has to be winched out and towed to the safe zone.'),
    radio: [
      R('mission_start', 'dispatch', '第一次用绞盘：下车检查车况，清一清轮子上的雪，再从车尾挂缆。', 'First winch call: hop out, inspect the car, clear the snow off its wheels, then hook up at your tail.'),
      R('winch_attached', 'partner', '挂上了，慢慢收缆，别一下子绷太狠。', 'Hooked up. Reel it in gently — don’t shock the line.'),
      R('vehicle_freed', 'dispatch', '车动了！拖到安全区就算成功。', 'It’s moving! Tow it to the safe zone and you’re done.'),
    ],
    npc: [
      N('waiting', 'driver', '我油门踩到底轮子都在原地转，快把我拉出去！', 'I’m flooring it and the wheels just spin. Get me out of here!'),
      N('rescued', 'driver', '总算出来了，这雪比我想的厚多了。', 'Finally out. This snow is way deeper than I thought.'),
    ],
    choice: { prompt: B('挂缆前先做什么？', 'Before hooking up, what do you do?'), options: [{ label: B('下车检查并铲开轮雪', 'Get out, inspect, shovel the wheels'), strategy: 'prep' }, { label: B('直接挂缆硬拉', 'Hook up and yank it straight out'), strategy: 'force' }], feedback: B('先准备再拉，绞盘能省不少力。', 'Prepare before you pull — the winch works far less on cleared wheels.') },
    ending: { three: B('检查、铲雪、挂缆一气呵成，车拉得很干净。', 'Inspect, shovel, hook — a clean pull from start to finish.'), two: B('车出来了，准备步骤还能再紧凑些。', 'The car is out. The prep steps can be tighter next time.'), one: B('拉出来了，不过绞盘用得很吃力。', 'It’s out, though the winch had to work hard for it.') },
    challenges: ['time'],
  },
  6: {
    id: 6,
    incident: B('三处路障堵死进村唯一的路，路中间还有一辆被雪埋的车。', 'Three obstacles block the only road into the village, plus a snow-buried car in the middle.'),
    scene: B('路障包括倒木和雪堆，需要停车评估后逐个清理，路上还要救出一个人。', 'Fallen timber and snow piles — stop, assess, clear them one by one, and bring out one survivor on the way.'),
    radio: [
      R('approach', 'dispatch', '前面三处障碍，急不得，一处一处清，别硬顶。', 'Three obstacles ahead. Take them one at a time — don’t just ram through.'),
      R('progress_update', 'partner', '第一处通了，前面还有两处，稳住。', 'First one’s clear. Two more ahead — steady.'),
      R('rescued', 'dispatch', '路通了人也出来了，村里可以过冬了。', 'Road open, survivor out. The village can get through winter now.'),
    ],
    npc: [
      N('waiting', 'npc', '我在路边等了好久，前面的树倒下来把路全挡住了。', 'I’ve waited ages at the roadside. The fallen trees blocked everything.'),
      N('following', 'npc', '我跟着你走，你慢一点。', 'I’ll follow you — please go slow.'),
    ],
    choice: { prompt: B('先清路障还是先救路边的人？', 'Clear the road first or the person first?'), options: [{ label: B('先救人', 'Person first'), strategy: 'person_first' }, { label: B('先清障', 'Road first'), strategy: 'road_first' }], feedback: B('顺序会影响节奏，记得听伤员的状态。', 'Order changes the rhythm — listen to the casualty’s condition.') },
    ending: { three: B('三处障碍加一名伤员，条理清清楚楚。', 'Three obstacles and one survivor, handled in perfect order.'), two: B('任务完成，清障动作还能再利索一点。', 'Mission complete; clearing can be a touch crisper.'), one: B('都清完了，只是时间花得有点多。', 'All cleared, but it took a while.') },
    challenges: ['multi_target', 'low_damage'],
  },
  7: {
    id: 7,
    incident: B('冰封湖面上有辆作业车打滑停在湖心，车上有人。', 'A work truck slipped and stopped mid-way across the frozen lake with someone aboard.'),
    scene: B('冰面抓地极差，拖车时要防侧滑；作业车陷得不深但很重。', 'Grip on the ice is poor and towing risks sliding; the truck is not deep but it is heavy.'),
    radio: [
      R('mission_start', 'dispatch', '冰湖拖救：防滑电控和雪地胎能帮上忙，油门一定要细。', 'Ice-lake recovery: traction control and tyres help, but feather that throttle.'),
      R('winch_high_tension', 'partner', '钢缆拉力到顶了，回一点，让它自己挪。', 'Line tension is maxed — ease off and let the truck creep.'),
      R('vehicle_freed', 'dispatch', '挪到岸边了，冰面这一段干得漂亮。', 'It’s on the shore. Nicely done on the ice.'),
    ],
    npc: [
      N('waiting', 'driver', '我不敢乱动，怕冰裂，你们快来吧。', 'I don’t dare move in case the ice cracks. Please hurry.'),
      N('rescued', 'driver', '下次冰面我宁可绕路。', 'Next time I’ll take the long way around the ice.'),
    ],
    choice: { prompt: B('拖车路线？', 'Which tow line?'), options: [{ label: B('最短直线拖到岸边', 'Shortest straight line to shore'), strategy: 'straight' }, { label: B('沿弧线慢慢带过去', 'Ease along an arc to shore'), strategy: 'arc' }], feedback: B('冰面上多走十米，换来的是不打滑。', 'Ten extra metres on ice buys you a truck that doesn’t slide.') },
    ending: { three: B('冰面上拖得又稳又准，钢缆张力控制得极好。', 'Rock-steady on ice — the line tension was handled beautifully.'), two: B('车到岸了，冰面上还能更轻一点油门。', 'Truck’s ashore; feather the throttle a bit more on ice.'), one: B('拖出来了，但中途打滑了好几次。', 'It’s out, but you slid more than once.') },
    challenges: ['weather', 'low_damage'],
  },
  8: {
    id: 8,
    incident: B('冰路尽头等着两批物资：食品和药品，需要分两趟送达。', 'Two crates wait at the end of an icy road — food and medicine — needing two delivery runs.'),
    scene: B('物资在仓库门口，卸货点在路口两侧，冰面路段往返都要走。', 'Crates sit at the depot; drop-offs are on both sides of the junction, across the ice every trip.'),
    radio: [
      R('mission_start', 'dispatch', '两趟活：拿一批送一批，别贪快把货摔了。', 'Two runs: one crate at a time, and don’t drop the goods rushing.'),
      R('progress_update', 'partner', '第一批送到了，去拉第二批。', 'First crate delivered — go grab the second.'),
      R('rescued', 'dispatch', '两批物资全到，沿途的人今晚能安心了。', 'Both crates delivered. People along the road can breathe tonight.'),
    ],
    npc: [
      N('waiting', 'npc', '药品那箱别晃太厉害，里面是玻璃瓶。', 'Go easy with the medicine crate — glass bottles inside.'),
      N('rescued', 'npc', '太好了，这下够撑过这场雪了。', 'Great, this will get us through the snowfall.'),
    ],
    choice: { prompt: B('先送哪批？', 'Which crate first?'), options: [{ label: B('先送药品', 'Medicine first'), strategy: 'med_first' }, { label: B('先送食品', 'Food first'), strategy: 'food_first' }], feedback: B('按现场情况决定，没有固定答案。', 'Decide from the scene — there is no fixed answer.') },
    ending: { three: B('两趟往返一点没乱，冰路走得漂亮。', 'Two clean round trips along an icy road.'), two: B('物资都到了，冰面上还能再省点时间。', 'All delivered; some time can still be saved on the ice.'), one: B('送到了，就是来回耽误得有点久。', 'Delivered, though the trips dragged on.') },
    challenges: ['time', 'multi_target'],
  },
  9: {
    id: 9,
    incident: B('护林员巡林时陷进深雪区，脚冻得走不动路。', 'A ranger patrol got caught in deep snow with feet too cold to walk.'),
    scene: B('去程要穿过一大片深雪，动力会被拖住；目标在林子深处。', 'The route crosses a wide deep-snow drift that drags on your power; the target is deep in the trees.'),
    radio: [
      R('approach', 'dispatch', '前面是深雪带，稳住油门别停，一停就陷住。', 'Deep snow ahead — keep steady throttle, don’t let it stop or you’ll bog down.'),
      R('target_found', 'ranger', '我在这儿！腿冻麻了，走不动。', 'Over here! My legs are numb, I can’t walk.'),
      R('person_loaded', 'dispatch', '人接上了，沿原路退出去。', 'They’re aboard — back out the way you came.'),
    ],
    npc: [
      N('waiting', 'ranger', '我巡这片林二十年，头一次冻成这样。', 'I’ve patrolled this forest for twenty years and never been this cold.'),
      N('assessed', 'ranger', '我还撑得住，就是别让我自己走太远。', 'I can hold on. Just don’t make me walk too far.'),
    ],
    choice: { prompt: B('深雪里怎么开？', 'How do you drive the deep snow?'), options: [{ label: B('低速大扭矩稳住走', 'Low gear, high torque, keep rolling'), strategy: 'crawl' }, { label: B('冲过去', 'Charge through'), strategy: 'charge' }], feedback: B('深雪不吃蛮力，吃的是平稳。', 'Deep snow rewards smoothness, not brute force.') },
    ending: { three: B('深雪来回都没陷住，护林员说你开得像老手。', 'No bogging down in deep snow — the ranger says you drive like a veteran.'), two: B('人救到了，深雪里还能再稳点。', 'Ranger’s safe; a little steadier in the snow would be ideal.'), one: B('救出来了，只是深雪里折腾了几次。', 'Out, after a few struggles in the deep snow.') },
    challenges: ['low_damage'],
  },
  10: {
    id: 10,
    incident: B('两名登山客失联，信号最后出现在林间窄道附近。', 'Two hikers are missing; their last signal was near a narrow forest trail.'),
    scene: B('林间窄道只适合小车通过，滑行和加速好的车才能及时赶到。', 'The narrow trail favours a light, quick vehicle that can slip through in time.'),
    radio: [
      R('mission_start', 'dispatch', '窄林道大车进不去，换雪地摩托，抢时间。', 'The trail is too tight for the big rigs — take the snowmobile and make up time.'),
      R('approach', 'dispatch', '前面树密，慢一点，两个目标都在附近。', 'Trees get thick ahead. Slow down — both targets are close.'),
      R('rescued', 'dispatch', '两人都带回来了，失联名单清空。', 'Both accounted for. Missing list cleared.'),
    ],
    npc: [
      N('waiting', 'npc', '我们手机没电了，只能靠喊。', 'Our phones died. All we could do was shout.'),
      N('following', 'npc', '我朋友走不动了，你得先看看他。', 'My friend can’t walk. You need to check on him first.'),
    ],
    choice: { prompt: B('先带谁？', 'Who goes first?'), options: [{ label: B('先救走不动的那位', 'The one who can’t walk'), strategy: 'triage' }, { label: B('两人一起走', 'Take both together'), strategy: 'together' }], feedback: B('先解决最危险的，这就是优先级。', 'Tackle the most at-risk first — that is priority.') },
    ending: { three: B('两人一个没漏，速度也压到了极限。', 'Both found, with the clock pushed to the limit.'), two: B('都救回来了，赶路还能再果断些。', 'Both back; be a bit bolder on the way out.'), one: B('找到了，但花的时间有点久。', 'Found them, but it took a while.') },
    challenges: ['time', 'multi_target'],
  },
  11: {
    id: 11,
    incident: B('一名游客从观景台摔下，重伤失温，需要急救包稳定后转运。', 'A tourist fell from the viewing deck — seriously injured and hypothermic, needing first aid before transport.'),
    scene: B('伤者需要先急救稳定，再用担架抬上车；急救包必须随车携带。', 'Stabilise with first aid, then carry on the stretcher; the medical kit must be equipped.'),
    radio: [
      R('mission_start', 'dispatch', '重伤员，别急着搬，先急救稳定再用担架。', 'Serious casualty — don’t move them yet. Stabilise first, then the stretcher.'),
      R('target_found', 'partner', '情况不太对，人半躺着，马上用急救包。', 'This looks bad — they’re half-lying down. Get the medical kit now.'),
      R('person_loaded', 'radio', '伤者已固定，走稳一点。', 'Casualty secured. Drive smoothly.'),
    ],
    npc: [
      N('waiting', 'npc', '我……我胸口疼，站不起来。', 'My… my chest hurts. I can’t stand up.'),
      N('assessed', 'npc', '别让我自己走，好吗？', 'Don’t make me walk. Please.'),
    ],
    choice: { prompt: B('先急救还是先往车上抬？', 'First aid first or straight to the truck?'), options: [{ label: B('先急救稳定', 'Stabilise first'), strategy: 'med' }, { label: B('马上抬上车', 'Lift them in now'), strategy: 'rush' }], feedback: B('对，重伤员先稳定再搬动。', 'Right — stabilise a serious casualty before moving them.') },
    ending: { three: B('急救、担架、固定一步不错，伤员情况稳住了。', 'First aid, stretcher, secure — flawless, and the casualty is stable.'), two: B('伤员送医了，急救过程还能再快一点。', 'Casualty delivered; first aid could be a touch quicker.'), one: B('人送到了，但中间耽误了关键时间。', 'Delivered, but critical time was lost.') },
    challenges: ['low_damage'],
  },
  12: {
    id: 12,
    incident: B('林区一辆厢式货车陷进深雪，车重且离安全区较远。', 'A box van is stuck in deep forest snow — heavy, and far from the safe zone.'),
    scene: B('深雪拖重车，需要大绞盘和耐心；先检查车轮并清雪会省很多力。', 'Deep-snow towing of a heavy van calls for a strong winch and patience; prep the wheels first.'),
    radio: [
      R('mission_start', 'dispatch', '厢式车不轻，先检查再铲雪，然后慢收缆。', 'That van is no featherweight. Inspect, shovel, then reel slowly.'),
      R('winch_attached', 'partner', '挂好了，注意张力，别把钢缆绷断了。', 'Hooked on. Watch the tension — don’t snap the line.'),
      R('vehicle_freed', 'dispatch', '动了！拖着它回安全区。', 'It’s rolling! Tow it back to the safe zone.'),
    ],
    npc: [
      N('waiting', 'driver', '我这一车年货……人先出去，车也得出去。', 'A whole van of goods… get me out, and the van too.'),
      N('rescued', 'driver', '谢了兄弟，今天差点在林子里过夜。', 'Thanks, pal. I was almost spending the night in these woods.'),
    ],
    choice: { prompt: B('拖车时怎么给油？', 'How do you feed the throttle while towing?'), options: [{ label: B('匀速慢拖', 'Slow and steady'), strategy: 'steady' }, { label: B('油门到底一把拉', 'Full throttle yank'), strategy: 'force' }], feedback: B('拖重车拼的是稳，不是猛。', 'Towing heavy loads is about steady, not sudden.') },
    ending: { three: B('重车拖得四平八稳，钢缆一点没惊。', 'A heavy tow, calm as can be — the line never flinched.'), two: B('车拖出来了，深雪里还能再稳些。', 'Van’s out; a steadier line in deep snow next time.'), one: B('拖出来了，但张力告警响了好几次。', 'Out, though the tension alarm went off more than once.') },
    challenges: ['low_damage', 'weather'],
  },
  13: {
    id: 13,
    incident: B('夜间有两人在观景公路附近失联，天已经全黑。', 'Two people are missing near the scenic road after dark.'),
    scene: B('夜间能见度低，需要开探照灯，先在路肩找到两人再送安全点。', 'Visibility is low at night. Use the search light, find both on the shoulder, then deliver them.'),
    radio: [
      R('mission_start', 'dispatch', '夜间出动，探照灯开着，别开太快错过路边的人。', 'Night call. Keep the search light on and don’t drive so fast you miss them.'),
      R('target_found', 'partner', '右边有反光！靠边停车。', 'Reflection on the right! Pull over.'),
      R('rescued', 'dispatch', '两人都上车了，夜间任务完成得不错。', 'Both aboard. Solid work on a night call.'),
    ],
    npc: [
      N('waiting', 'npc', '我们手机没信号，看到你们的灯才敢往前走。', 'No signal at all. We only dared walk toward your lights.'),
      N('assessed', 'npc', '就是黑，没看清路摔了一下。', 'It was just dark — I tripped and didn’t see the edge.'),
    ],
    choice: { prompt: B('先照哪边？', 'Which side do you light first?'), options: [{ label: B('先照路肩', 'Light the shoulder first'), strategy: 'light_shoulder' }, { label: B('先照树林', 'Light the tree line first'), strategy: 'light_trees' }], feedback: B('夜里先看近处路肩，这是老规矩。', 'At night, check the near shoulder first — old habit.') },
    ending: { three: B('夜里两个人一个没漏，灯打得很准。', 'Two found in the dark — your light was spot on.'), two: B('任务完成，夜里赶路还能再稳一些。', 'Done; night driving can be a little steadier.'), one: B('人找到了，只是夜里多绕了几圈。', 'Found them, after a few extra loops in the dark.') },
    challenges: ['time'],
  },
  14: {
    id: 14,
    incident: B('暴风雪里一辆车被雪墙困在岭口，司机无法自行脱身。', 'A vehicle is boxed in by snow walls at the ridge pass in a blizzard with the driver trapped.'),
    scene: B('能见度极低、强风把雪吹成墙；先到岭口，清障并与被困司机配合脱困。', 'White-out conditions and wind-blown snow walls. Reach the pass, clear the blockage and free the driver.'),
    radio: [
      R('mission_start', 'dispatch', '暴风雪救援，风很大，能见度差，沿着路标开。', 'Blizzard call. Strong wind and poor visibility — follow the marker flags.'),
      R('weather_worsen', 'dispatch', '风更大了，减一点速，别让侧风把你推下路肩。', 'Wind’s picking up. Slow down so it doesn’t shove you off the shoulder.'),
      R('vehicle_freed', 'dispatch', '车脱困了，暴风雪里这一趟干得漂亮。', 'Vehicle’s free. Beautiful work in a blizzard.'),
    ],
    npc: [
      N('waiting', 'driver', '雪墙越来越高，我车窗都快看不见了。', 'The snow walls keep rising. I can barely see out the window.'),
      N('rescued', 'driver', '还以为今天要交代在岭上了。', 'I thought the ridge had me today.'),
    ],
    choice: { prompt: B('风雪里怎么走？', 'How do you push through the blizzard?'), options: [{ label: B('贴路标低速前进', 'Low speed along the flags'), strategy: 'flags' }, { label: B('凭记忆直冲', 'Sprint from memory'), strategy: 'charge' }], feedback: B('风雪里路标就是命。', 'In a blizzard, the flags are your lifeline.') },
    ending: { three: B('暴风雪里零失误，这就是雪地救援的标准答案。', 'Zero mistakes in a blizzard — the textbook answer.'), two: B('任务完成，风雪里还能再稳点。', 'Done; a little steadier in the storm.'), one: B('完成了，但暴风雪明显拖慢了节奏。', 'Done, though the storm slowed everything down.') },
    challenges: ['weather', 'low_damage'],
  },
  15: {
    id: 15,
    incident: B('两名滑雪者在山道下坡处失联，坡底还有一辆轿车滑进沟里。', 'Two skiers are missing below the mountain road, and a sedan has slid into the ditch at the bottom.'),
    scene: B('三人三处目标：先沿山道找滑雪者，再处理坡底轿车。', 'Three targets in one call: find the skiers along the road, then deal with the sedan in the ditch.'),
    radio: [
      R('mission_start', 'dispatch', '连续救援：两名滑雪者加一辆轿车，注意连击节奏，别断。', 'Back-to-back call: two skiers plus a sedan. Keep the chain going.'),
      R('progress_update', 'partner', '滑雪者都找到了，轿车在坡底沟里，轮子空转。', 'Both skiers found. The sedan is in the ditch below, wheels spinning.'),
      R('vehicle_freed', 'dispatch', '轿车也出来了，这一趟节奏太顺了。', 'Sedan’s out too — what a run.'),
    ],
    npc: [
      N('waiting', 'npc', '我们滑出雪道了，雪板断了一只。', 'We slid off the piste and snapped a ski.'),
      N('following', 'npc', '我朋友脚踝肿了，走慢点。', 'My friend’s ankle is swelling — go slow.'),
    ],
    choice: { prompt: B('先找滑雪者还是先拖车？', 'Skiers first or the sedan?'), options: [{ label: B('先找人再拖车', 'Find the people, then tow'), strategy: 'person_first' }, { label: B('先拖车清路', 'Clear the car first'), strategy: 'road_first' }], feedback: B('人都安全了，路再清也不迟。', 'People first — the road can wait.') },
    ending: { three: B('三人连续救援一气呵成，连击没断过。', 'Three in a row without breaking the chain.'), two: B('都处理完了，连击中断了几次。', 'All handled, though the chain broke a few times.'), one: B('都救到了，节奏还可以更顺。', 'Everyone’s safe; the rhythm can be smoother.') },
    challenges: ['multi_target', 'combo_rescue'],
  },
  16: {
    id: 16,
    incident: B('暴风雪中诊所药品告急，一批急救物资必须在时限内送到。', 'A clinic is running out of medicine in the blizzard — urgent supplies must arrive before the clock runs out.'),
    scene: B('时间很紧，取货点离出发近，但卸货点在风雪深处；要用履带车。', 'Tight clock: the pickup is close but the drop-off is deep in the storm. A tracked vehicle is needed.'),
    radio: [
      R('mission_start', 'dispatch', '限时送药！取货点就在前面，装好直接往深处开。', 'Time-critical medicine run! Pickup is just ahead — load up and head deep.'),
      R('progress_update', 'partner', '药装好了，别磕到，往诊所冲。', 'Medicine loaded. Keep it steady and get it to the clinic.'),
      R('rescued', 'dispatch', '药到了，诊所那边说谢谢你们。', 'Medicine delivered. The clinic says thank you.'),
    ],
    npc: [
      N('waiting', 'npc', '这箱药不能受颠，里面有需要冷藏的针剂。', 'Don’t shake this crate — there are refrigerated vials inside.'),
      N('rescued', 'npc', '总算来了，病人等这个等了一晚上。', 'Finally here. Our patient waited all night for this.'),
    ],
    choice: { prompt: B('雪深路滑，怎么开？', 'Deep snow, slick track — how do you drive?'), options: [{ label: B('稳中求快，别急刹', 'Fast but smooth, no hard braking'), strategy: 'smooth' }, { label: B('踩到底抢时间', 'Floor it for time'), strategy: 'rush' }], feedback: B('急刹会把药箱甩出去，稳才是快。', 'Hard braking throws the crate — smooth is fast.') },
    ending: { three: B('限时内把药稳准送到，一点没洒。', 'Supplies delivered on time and intact.'), two: B('送到了，路上还能再抠几秒。', 'Delivered; a few seconds left on the table.'), one: B('赶上了，但一路惊险。', 'You made it, just barely.') },
    challenges: ['time', 'weather'],
  },
  17: {
    id: 17,
    incident: B('山顶雪墙封住了道，一名向导重伤困在墙后，需要推雪堆破障。', 'A snow wall blocks the summit trail with a badly hurt guide behind it; snow mounds must be pushed through.'),
    scene: B('沿途有多处积雪堆，破开才能开路；重伤向导需要急救包和担架。', 'Several snow mounds block the way. The injured guide needs the medical kit and stretcher.'),
    radio: [
      R('mission_start', 'dispatch', '前面雪墙，先推雪堆开路，别硬撞。', 'Snow walls ahead — push the mounds open, don’t ram them.'),
      R('target_found', 'guide', '我在这儿……腿被压住了，动不了。', 'Over here… my leg’s pinned. I can’t move.'),
      R('person_loaded', 'radio', '向导已固定，慢慢下山。', 'Guide secured. Easy on the descent.'),
    ],
    npc: [
      N('waiting', 'guide', '这条路我带过几十次，第一次被雪墙困住。', 'I’ve guided this trail dozens of times. First time a snow wall got me.'),
      N('assessed', 'guide', '我撑得住，你们按流程走。', 'I can hold on. Follow your procedure.'),
    ],
    choice: { prompt: B('先清雪还是先找人？', 'Clear snow first or find the guide first?'), options: [{ label: B('先清出通路再救人', 'Clear a path, then rescue'), strategy: 'clear_first' }, { label: B('翻过雪墙找人', 'Climb over to the guide'), strategy: 'climb' }], feedback: B('先把路打开，担架才过得去。', 'Open the road first — the stretcher has to get through.') },
    ending: { three: B('雪墙、重伤、担架，样样都到位。', 'Snow wall, serious injury, stretcher — everything handled.'), two: B('向导送医了，破障还能再快些。', 'Guide delivered; the breaching can be quicker.'), one: B('任务完成，但路上花了不少时间。', 'Done, but it ate a lot of time.') },
    challenges: ['low_damage', 'multi_target'],
  },
  18: {
    id: 18,
    incident: B('一辆重型车在极限坡道上陷住，普通绞盘根本拉不动。', 'A heavy vehicle is stuck on an extreme slope that only a heavy-duty winch can pull out.'),
    scene: B('坡道接近极限，车辆很重；必须用拖车满级绞盘，先检查、铲雪再挂缆。', 'Extreme slope, heavy load: a fully upgraded tow-truck winch is required. Inspect, shovel, then hook.'),
    radio: [
      R('mission_start', 'dispatch', '重载极限牵引，这是拖车的主场，绞盘必须拉满。', 'Heavy recovery — this is tow-truck territory. Your winch has to be maxed.'),
      R('winch_high_tension', 'partner', '张力快满了，稳住，一毫米一毫米地收。', 'Tension is near max. Hold steady — reel it millimetre by millimetre.'),
      R('vehicle_freed', 'dispatch', '重型车出来了！这一拉够吹一年。', 'The heavy rig is out! You’ll be telling this one for a year.'),
    ],
    npc: [
      N('waiting', 'driver', '我拉了十吨货，坡太陡，后轮全陷了。', 'Ten tonnes of cargo, too steep a slope — rear wheels are buried.'),
      N('rescued', 'driver', '这绞盘可以，回头我请你们吃饭。', 'Now that’s a winch. Dinner’s on me.'),
    ],
    choice: { prompt: B('牵引策略？', 'Pull strategy?'), options: [{ label: B('先清雪再分段收缆', 'Shovel first, then reel in stages'), strategy: 'prep' }, { label: B('直接满力拉', 'Full pull right away'), strategy: 'force' }], feedback: B('分段收缆，钢缆才不会被一下绷断。', 'Reel in stages so the line doesn’t snap.') },
    ending: { three: B('重载极限牵引一次成功，张力控制得像教科书。', 'A textbook heavy recovery — tension controlled to the last knot.'), two: B('车拖出来了，中间有几次张力告警。', 'Out, with a few tension alarms along the way.'), one: B('拉出来了，但相当吃力。', 'Out, but it was a real fight.') },
    challenges: ['low_damage'],
  },
  19: {
    id: 19,
    incident: B('三个点位同时告急：物资、被困人员和一辆陷雪车，需要同步施救。', 'Three sites at once — supplies, a stranded person and a stuck vehicle — all needing attention.'),
    scene: B('多点救援考验规划：先把最紧急的人救出来，再处理车辆和物资。', 'Multi-site rescue tests planning: get the person first, then the vehicle and the supplies.'),
    radio: [
      R('mission_start', 'dispatch', '多点救援，先排优先级：人、车、物资，但都别落下。', 'Multi-site call. Prioritise: person, vehicle, supplies — but don’t drop any of them.'),
      R('progress_update', 'partner', '人员上车了，接下来去拖车。', 'The person is aboard. Next stop: the stuck vehicle.'),
      R('rescued', 'dispatch', '三个点全部处理完毕，这才叫多点救援。', 'All three sites cleared. That’s a real multi-site rescue.'),
    ],
    npc: [
      N('waiting', 'npc', '我先来的，但他们那边的车好像也动不了。', 'I was here first, but their truck looks stuck too.'),
      N('rescued', 'npc', '谢谢你们把每个人都放在心上。', 'Thank you for not forgetting any of us.'),
    ],
    choice: { prompt: B('优先级怎么排？', 'How do you prioritise?'), options: [{ label: B('人 → 车 → 物资', 'Person → vehicle → supplies'), strategy: 'person_first' }, { label: B('车 → 人 → 物资', 'Vehicle → person → supplies'), strategy: 'vehicle_first' }], feedback: B('人永远是第一优先级。', 'People always come first.') },
    ending: { three: B('三点同步推进，一个没落，节奏满分。', 'Three sites in sync, nothing dropped — perfect pacing.'), two: B('全部完成，中间换了几次顺序。', 'All done, though you switched order a few times.'), one: B('都处理了，只是浪费了一些来回。', 'All handled, with some wasted back-and-forth.') },
    challenges: ['multi_target', 'combo_rescue'],
  },
  20: {
    id: 20,
    incident: B('暴风雪夜，山顶多车多人被困，这是本季最大的一次综合救援。', 'Blizzard night on the summit: multiple vehicles and people trapped — the season’s biggest call.'),
    scene: B('暴风雪、深雪、重伤员、重车、物资全部叠加，需要合理分配时间与绞盘。', 'Blizzard, deep snow, a serious casualty, a heavy vehicle and supplies all at once. Manage time and winch carefully.'),
    radio: [
      R('mission_start', 'dispatch', '终极救援：把所有手段都用上，先确保人不冻坏。', 'Final call: use everything you’ve got. Make sure nobody freezes first.'),
      R('weather_worsen', 'dispatch', '风雪还在加大，剩下的目标按优先级来。', 'The storm is still building. Work the remaining targets by priority.'),
      R('rescued', 'dispatch', '全部完成！整个镇子都看着你们的车灯回来。', 'All done! The whole town watched your headlights come home.'),
    ],
    npc: [
      N('waiting', 'guide', '我带的人都在附近，先把重伤的送下去。', 'The people I was guiding are close by. Get the badly hurt one down first.'),
      N('rescued', 'npc', '雪这么大，你们还是来了。', 'In this snow, you still came.'),
    ],
    choice: { prompt: B('最后一块怎么排？', 'How do you sequence the final push?'), options: [{ label: B('先救人，再车，最后物资', 'People, then vehicles, then supplies'), strategy: 'person_first' }, { label: B('先清出主路再全面施救', 'Open the main road first'), strategy: 'road_first' }], feedback: B('越乱越要按优先级，别被风雪带跑。', 'When it gets chaotic, stick to priorities — don’t let the storm rush you.') },
    ending: { three: B('暴风雪夜全员生还，你就是这条山路的守护者。', 'Everyone came home on a blizzard night. You are the keeper of this mountain road.'), two: B('终极救援完成，过程惊险但结果圆满。', 'Final rescue complete — a rough ride with a good ending.'), one: B('完成了，但这场暴风雪给你上了一课。', 'Done, but the blizzard taught you a lesson.') },
    challenges: ['weather', 'multi_target', 'combo_rescue'],
  },
};

/** 简报固定 5 段（第 4 段“救援目标”由关卡数据实时生成；第 5 段是出发按钮） */
export function buildBriefing(levelId: number) {
  const s = MISSION_SCRIPTS[levelId];
  if (!s) return null;
  return {
    incident: s.incident,
    scene: s.scene,
    radio: s.radio,
    choice: s.choice,
    ending: s.ending,
    challenges: s.challenges,
  };
}

/** 校验脚本完整性（测试用） */
export function validateScripts(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const seenZh = new Map<string, string>();
  const seenEn = new Map<string, string>();
  for (let id = 1; id <= 20; id++) {
    const s = MISSION_SCRIPTS[id];
    if (!s) { errors.push(`L${id}: missing script`); continue; }
    if (s.id !== id) errors.push(`L${id}: id mismatch ${s.id}`);
    if (!s.incident.zh || !s.incident.en || !s.scene.zh || !s.scene.en) errors.push(`L${id}: briefing text incomplete`);
    if (s.radio.length < 3) errors.push(`L${id}: radio < 3 (${s.radio.length})`);
    const evs = new Set(s.radio.map((r) => r.on));
    if (evs.size !== s.radio.length) errors.push(`L${id}: duplicate radio event`);
    for (const r of s.radio) if (!MISSION_EVENTS.includes(r.on)) errors.push(`L${id}: bad event ${r.on}`);
    if (s.npc.length < 2) errors.push(`L${id}: npc < 2`);
    if (!s.choice || s.choice.options.length < 2) errors.push(`L${id}: choice needs >=2 options`);
    if (!s.ending.three.zh || !s.ending.two.en || !s.ending.one.zh) errors.push(`L${id}: ending incomplete`);
    if (!s.challenges.length || s.challenges.some((c) => !CHALLENGE_IDS.includes(c))) errors.push(`L${id}: bad challenges`);
    // 台词不得跨事件/跨关复用
    for (const r of s.radio) {
      if (seenZh.has(r.zh)) errors.push(`L${id}: duplicate zh line also in ${seenZh.get(r.zh)}`);
      if (seenEn.has(r.en)) errors.push(`L${id}: duplicate en line also in ${seenEn.get(r.en)}`);
      seenZh.set(r.zh, `L${id}/${r.on}`);
      seenEn.set(r.en, `L${id}/${r.on}`);
    }
    for (const n of s.npc) {
      if (seenZh.has(n.zh)) errors.push(`L${id}: duplicate zh npc line also in ${seenZh.get(n.zh)}`);
      if (seenEn.has(n.en)) errors.push(`L${id}: duplicate en npc line also in ${seenEn.get(n.en)}`);
      seenZh.set(n.zh, `L${id}/npc/${n.when}`);
      seenEn.set(n.en, `L${id}/npc/${n.when}`);
    }
  }
  return { ok: errors.length === 0, errors };
}