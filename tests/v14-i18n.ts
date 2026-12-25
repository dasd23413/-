/**
 * v14 P7 — localization & UI asset contract:
 *  - all 20 levels carry enName + enSubtitle (non-empty, different from zh)
 *  - all 5 chapters carry enDescription
 *  - zh/en i18n dictionaries share the exact same keys
 *  - fonts are self-hosted (public/fonts/*.woff2 + @font-face), index.html has no external font CDN
 */
import fs from 'node:fs';
import path from 'node:path';
import { LEVELS, CHAPTERS, levelTitle, levelSubtitle, levelDescription, chapterTitle, chapterDescription } from '../src/game/levels';
import { zh, en, t, setLocale, getLocale } from '../src/i18n';
import { EN_TEXT, tr } from '../src/i18n/gameText';
import { VEHICLE_LIST, PAINT_OPTIONS, UPGRADE_META, EQUIPMENT_LIST, BASE_UPGRADE_LIST } from '../src/game/vehicles';

const ROOT = process.cwd();
let pass = 0;
let fail = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { pass++; } else { fail++; console.error('  FAIL:', msg); }
}

ok(LEVELS.length === 20, `expected 20 levels, got ${LEVELS.length}`);
ok(CHAPTERS.length === 5, `expected 5 chapters, got ${CHAPTERS.length}`);

for (const l of LEVELS) {
  ok(!!l.enName && l.enName.trim().length >= 3, `L${l.id} missing enName`);
  ok(!!l.enSubtitle && l.enSubtitle.trim().length >= 3, `L${l.id} missing enSubtitle`);
  ok(l.enName !== l.name, `L${l.id} enName equals zh name`);
  ok(l.enSubtitle !== l.subtitle, `L${l.id} enSubtitle equals zh subtitle`);
  ok(/^[\x20-\x7E·–—]+$/.test(l.enName || ''), `L${l.id} enName has non-ASCII: ${l.enName}`);
  ok(/^[\x20-\x7E·–—]+$/.test(l.enSubtitle || ''), `L${l.id} enSubtitle has non-ASCII: ${l.enSubtitle}`);
  ok(levelTitle(l, 'zh') === l.name && levelTitle(l, 'en') === l.enName, `L${l.id} levelTitle mismatch`);
  ok(levelSubtitle(l, 'zh') === l.subtitle && levelSubtitle(l, 'en') === l.enSubtitle, `L${l.id} levelSubtitle mismatch`);
  ok(!!l.enDescription && l.enDescription.trim().length >= 30, `L${l.id} missing enDescription`);
  ok(levelDescription(l, 'en') === l.enDescription && levelDescription(l, 'zh') === l.description, `L${l.id} levelDescription mismatch`);
}
for (const c of CHAPTERS) {
  ok(!!c.enDescription && c.enDescription.trim().length >= 20, `ch${c.id} missing enDescription`);
  ok(chapterTitle(c, 'en') === c.enName && chapterTitle(c, 'zh') === c.name, `ch${c.id} chapterTitle mismatch`);
  ok(chapterDescription(c, 'en') === c.enDescription, `ch${c.id} chapterDescription en mismatch`);
}

const zk = Object.keys(zh).sort();
const ek = Object.keys(en).sort();
ok(zk.length === ek.length, `i18n key count zh=${zk.length} en=${ek.length}`);
for (const k of zk) ok((en as Record<string, string>)[k] !== undefined, `en missing key ${k}`);
ok(t('title.quick', { n: 3, name: 'Test' }, 'en').includes('Test'), 't() interpolation failed');

const fonts = ['outfit-latin.woff2', 'outfit-latin-ext.woff2', 'jakarta-latin.woff2', 'jakarta-latin-ext.woff2'];
for (const f of fonts) {
  const p = path.join(ROOT, 'public/fonts', f);
  ok(fs.existsSync(p), `font missing: ${f}`);
  if (fs.existsSync(p)) ok(fs.statSync(p).size > 8000, `font too small: ${f}`);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'index.html still references external font CDN');
const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
ok(/@font-face/.test(css) && css.includes("url('/fonts/outfit-latin.woff2')") && css.includes("url('/fonts/jakarta-latin.woff2')"), 'index.css missing local @font-face');
ok(css.includes('--sr-fs-28') && css.includes('--sr-stroke') && css.includes('--sr-panel'), 'design tokens missing');

// ---- v15 P10：src/ui 硬编码中文静态检查 ----
// 玩家可见文案必须走 t()；以下情况豁免：注释、i18n-exempt 标记（品牌字 / DEV 测试面板）、
// 同一行内联双语（zh/en 对象对 或 loc === 'en' 三目分支）。
const uiDir = path.join(ROOT, 'src/ui');
const uiFiles = fs.readdirSync(uiDir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
const cjkLeaks: string[] = [];
for (const f of uiFiles) {
  const lines = fs.readFileSync(path.join(uiDir, f), 'utf8').split('\n');
  let exempt = false;
  lines.forEach((line, i) => {
    if (line.includes('i18n-exempt:start')) exempt = true;
    const skip =
      exempt ||
      line.includes('i18n-exempt') ||
      /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line) ||
      (line.includes("zh:") && line.includes("en:")) ||
      /loc === 'en'|locale === 'en'/.test(line);
    if (!skip && /[\u4e00-\u9fff]/.test(line)) cjkLeaks.push(`${f}:${i + 1}: ${line.trim().slice(0, 90)}`);
    if (line.includes('i18n-exempt:end')) exempt = false;
  });
}
ok(cjkLeaks.length === 0, `src/ui hard-coded Chinese outside i18n (${cjkLeaks.length} lines):\n      ${cjkLeaks.slice(0, 20).join('\n      ')}`);

// ---- v15 P11：数据层双语契约（英文模式清零中文） ----
// 1) levels 里的目标/障碍/物资/清雪区/额外目标/建议文案全部能被 tr() 翻成英文
const CJK = /[\u4e00-\u9fff]/;
const ASCII = /^[\x20-\x7E·–—×→]+$/;
const prevLocale = getLocale();
setLocale('en');
{
  const samples: [string, string][] = [];
  const add = (w: string, s?: string) => { if (s && CJK.test(s)) samples.push([w, s]); };
  for (const l of LEVELS) {
    l.strandedPeople?.forEach((p) => add(`L${l.id}.strandedPeople.label`, p.label));
    l.strandedVehicles?.forEach((p) => add(`L${l.id}.strandedVehicles.label`, p.label));
    l.obstacles?.forEach((p) => add(`L${l.id}.obstacles.label`, p.label));
    l.cargos?.forEach((p) => add(`L${l.id}.cargos.label`, p.label));
    l.clearZones?.forEach((p) => add(`L${l.id}.clearZones.label`, p.label));
    add(`L${l.id}.extraGoalLabel`, l.extraGoalLabel);
    l.requirements?.advice?.forEach((a) => add(`L${l.id}.requirements.advice`, a));
  }
  ok(samples.length >= 90, `expected >= 90 zh data-layer strings, got ${samples.length}`);
  const missing = [...new Set(samples.filter(([, s]) => CJK.test(tr(s))).map(([w, s]) => `${w}: ${s}`))];
  ok(missing.length === 0, `data-layer zh strings without EN translation (${missing.length}):\n      ${missing.slice(0, 20).join('\n      ')}`);
  // 2) en 模式下 tr 必须真的翻译；zh 模式下 tr 必须原样返回
  const anyZh = samples[0]?.[1] ?? '被困轿车';
  ok(tr(anyZh) !== anyZh && !CJK.test(tr(anyZh)), `tr() did not translate in en mode: ${anyZh} -> ${tr(anyZh)}`);
  // 3) 动态模板：模拟层横幅 / 失败诊断
  for (const s of [
    '成功拖救「被困轿车」！', '载员已满（3 人），需要先送达一批', '清理 积雪堆',
    '牵引力不足：需要 6.50t，当前 4.00t —— 升级液压绞盘或装备重型绞盘',
    '检查结果：受困护林员 轻度失温/扭伤 —— 可搀扶随行，带到车尾上车', '卸下物资',
    '车辆翻覆，耐久清零（180 秒内未翻正）', '已带上 2 名获救人员，开车送往绿色安全区！',
    '货厢已满（3 批），先送达一批再回来装', '车辆已抢修！剩余维修次数：1',
    '受困护林员 · 按住动作键急救稳定（后担架转运） (40%)', '积雪堆 · 按住动作键挂缆 (65%)',
  ]) {
    ok(!CJK.test(tr(s)), `tr() left CJK for dynamic string: ${s} -> ${tr(s)}`);
  }
  // 清雪区动态目标标签：清理 <label> 必须整句无中文
  for (const l of LEVELS) {
    (l.clearZones || []).forEach((cz) => {
      const out = tr(`清理 ${cz.label}`);
      ok(!CJK.test(out), `clear-zone label not translated: 清理 ${cz.label} -> ${out}`);
    });
  }
  // 4) 车辆 / 涂装 / 升级 / 装备 / 基地设施的英文字段齐全
  for (const v of VEHICLE_LIST) {
    ok(!!v.enName && ASCII.test(v.enName), `vehicle ${v.id} enName missing/non-ASCII`);
    ok(!!v.enRole && ASCII.test(v.enRole), `vehicle ${v.id} enRole missing/non-ASCII`);
    ok(!!v.enDescription && ASCII.test(v.enDescription), `vehicle ${v.id} enDescription missing/non-ASCII`);
  }
  for (const p of PAINT_OPTIONS) ok(!!p.enName && ASCII.test(p.enName), `paint ${p.name} enName missing/non-ASCII`);
  for (const u of UPGRADE_META) {
    ok(!!u.enName && ASCII.test(u.enName), `upgrade ${u.key} enName missing`);
    ok(!!u.enDesc && ASCII.test(u.enDesc), `upgrade ${u.key} enDesc missing`);
  }
  for (const e of EQUIPMENT_LIST) {
    ok(!!e.enName && !!e.enRole && ASCII.test(e.enRole), `equipment ${e.id} enName/enRole missing`);
    ok(!!e.enEffectText && ASCII.test(e.enEffectText), `equipment ${e.id} enEffectText missing`);
  }
  for (const b of BASE_UPGRADE_LIST) {
    ok(!!b.enName && ASCII.test(b.enName), `base ${b.key} enName missing`);
    ok(!!b.enRole && ASCII.test(b.enRole), `base ${b.key} enRole missing`);
    ok(!!b.enEffectText && ASCII.test(b.enEffectText(2)), `base ${b.key} enEffectText missing`);
  }
  // 5) 称号 7 档（存档层 getDriverRank）在 EN_TEXT 里有对应英文
  for (const title of ['见习救援员', '小镇除雪手', '山路护航员', '冰原拖救师', '暴雪先锋', '极地队长', '雪山传奇指挥官']) {
    ok(!!EN_TEXT[title] && ASCII.test(tr(title)), `driver rank title not translated: ${title}`);
  }
  // 6) 词典值不得残留中文
  const badValues = Object.entries(EN_TEXT).filter(([, v]) => CJK.test(v));
  ok(badValues.length === 0, `EN_TEXT values contain CJK (${badValues.length}): ${badValues.slice(0, 5).map(([k]) => k).join(', ')}`);
  setLocale('zh');
  ok(tr(anyZh) === anyZh, `tr() must be identity in zh mode: ${tr(anyZh)}`);
  setLocale(prevLocale);
}

console.log(`V14 I18N/UI: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);