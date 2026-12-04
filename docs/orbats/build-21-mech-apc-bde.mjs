// The master ORBAT for 21 MECH APC BDE (the battle book's 714 Combined Arms Brigade (Medium)),
// each unit with ONLY its own equipment (D55), built through the app's own engine. Writes, next to
// this script, the workbook and a CSV of the same order of battle (docs/orbats/README.md):
//   node docs/orbats/build-21-mech-apc-bde.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createApplication } from '../../src/application/create-application.js';
import { InMemoryDocumentRepository } from '../../src/adapters/persistence/in-memory-document-repository.js';
import { MilsymbolRenderer } from '../../src/adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from '../../src/adapters/system/system-clock.js';
import { CryptoIdGenerator } from '../../src/adapters/system/crypto-id-generator.js';
import { createEnvelope } from '../../src/shared/envelope.js';
import { workbookBytes } from '../../src/adapters/files/workbook-apply.js';
import { readEquipmentText, rollUp, equipmentText } from '../../src/domain/equipment.js';
import { writeCsv } from '../../src/adapters/files/csv.js';
import { ORBAT_COLUMNS, orbatRow } from '../../src/adapters/files/workbook.js';
const HERE = new URL('.', import.meta.url);

const ms = createRequire(import.meta.url)('../../vendor/milsymbol/milsymbol.js');
const clock = new SystemClock();
const app = createApplication({ clock, ids: new CryptoIdGenerator(globalThis.crypto), symbolRenderer: new MilsymbolRenderer(ms), documentRepository: new InMemoryDocumentRepository() });
let n = 0;
const raw = async (kind, type, payload) => (await (kind === 'command' ? app.dispatch : app.query)(createEnvelope({ kind, type, v: 1, payload, meta: { source: 'script' } }, { id: `s-${++n}`, now: clock.now() }))).payload;
const client = { send: (t, p) => raw('command', t, p), ask: (t, p = {}) => raw('query', t, p) };

// Hostile land units: echelon plt 14, coy 15, bn 16, bde 18.
const ECH = { plt: '14', coy: '15', bn: '16', bde: '18' };
const sidc = (ech, entity, m1 = '00', m2 = '00', ext = '') => `10061000${ECH[ech]}${entity}${m1}${m2}${ext}`;
const W = '51';
const SYM = {
  mechInf: (e) => sidc(e, '121100', '58', W), armor: (e) => sidc(e, '120500'), atArmd: (e) => sidc(e, '120400', '58', W),
  fireSpt: (e) => sidc(e, '130300', '00', '00', '+C:120400+C:130100'), recon: (e) => sidc(e, '121300', '58', W),
  miRadar: (e) => sidc(e, '151000', '50'), uas: (e) => sidc(e, '121900'), ss: (e) => sidc(e, '000000', '00', '00', '+T:SS'),
  os: (e) => sidc(e, '000000', '00', '00', '+T:OS'), fa: (e) => sidc(e, '130300'), faWh: (e) => sidc(e, '130300', '00', W),
  mrl: (e) => sidc(e, '130300', '41', W), ta: (e) => sidc(e, '130300', '67'), adMsl: (e) => sidc(e, '130102'),
  // As on the chart (p.52): guns and missiles in the AD dome; HQ with its top bar (modifier 1 98: headquarters
  // element); supply the plain bar (163400: Supply in 2525D, reserved in its Change 1, drawn by milsymbol).
  adGunWh: (e) => sidc(e, '130101', '00', W), adMslWh: (e) => sidc(e, '130102', '00', W), hq: (e) => sidc(e, '110000', '98'),
  supply: (e) => sidc(e, '163400'), maint: (e) => sidc(e, '161100'), med: (e) => sidc(e, '161300'),
  engCbt: (e) => sidc(e, '140700', '09'), ew: (e) => sidc(e, '150500'), cbrn: (e) => sidc(e, '140100', '07'), // modifier 1: chemical (the C)
  signal: (e) => sidc(e, '111000'), security: (e) => sidc(e, '141700'),
  mtr: (e) => sidc(e, '130802'), // mortar, self-propelled wheeled
};
const BDE = '21 MECH APC BDE';
const units = [];
// add(label, sidc, higher, info, own equipment, strength, battle book page(s), note)
const add = (label, code, higher, info, own = '', strength = '', ref = '', notes = '') => units.push({
  label, sidc: code, modifiers: { ...(higher ? { higherFormation: higher } : {}), ...(info ? { additionalInformation: info } : {}) },
  details: { ...(own ? { equipment: readEquipmentText(own) } : {}), ...(strength ? { strength } : {}), ...(ref ? { reference: ref } : {}), ...(notes ? { notes } : {}) },
});
const BB = (p) => `Olvana Battle Book (AY25) p.${p}`;
// Platoons under a company. The book's company pages draw the platoons but give equipment only for the
// company, so each split is an assumption, said in the platoon's notes; a company keeps what its platoons
// do not hold, and every total above it stays as it was.
const SPLIT = 'The book gives the company total only; this split is an assumption.';
const plts = (coy, rows, ref) => rows.forEach(([name, code, info, own, notes = SPLIT]) => add(`${name}/${coy}`, code, coy, info, own, '', BB(ref), notes));
const three = (coy, sym, info, own, ref, notes) => plts(coy, [1, 2, 3].map((p) => [p, sym('plt'), info, own, notes]), ref);
const rifleCoy = (coy, bn, ref) => {
  add(coy, SYM.mechInf('coy'), bn, 'MECH RIFLE COY', 'IFV, ZBL-08 x1', '181 pers', BB(ref), 'Own: the company HQ’s IFV. 14 in all: three rifle platoons of 3 (one a squad), 4 in the weapons platoon (one a section), 1 HQ, as the chart on p.74 draws them.');
  three(coy, SYM.mechInf, 'RIFLE PLT', 'IFV, ZBL-08 x3', ref, 'Three squads, an IFV each (p.74). ' + SPLIT);
  plts(coy, [['WPN', SYM.mechInf('plt'), 'WEAPONS PLT', 'IFV, ZBL-08 x4', 'Mortar (60mm x3), anti-tank (Red Arrow 73 x3), grenade launcher (35mm AGL) and sniper sections, an IFV each (p.74). ' + SPLIT]], ref);
};
const firepowerCoy = (coy, bn, own, ref, agl, notes) => {
  // The book's charts (p.64, p.65, p.86): two mortar platoons, a weapons platoon (anti-tank, and in the
  // medium battalion grenade launchers), a MANPAD platoon and a fire support platoon (observers, fire direction).
  const apc = agl ? 2 : 1;
  add(coy, SYM.fireSpt('coy'), bn, 'FIREPOWER COY', own, agl ? '118 pers' : '', BB(ref), notes);
  const by = 'Platoons as the chart draws them (p.64, p.65, p.86); the book gives equipment for the company only, so the split between platoons, and of the APCs, is an assumption.';
  plts(coy, [
    [1, SYM.mtr('plt'), 'MORTAR PLT', `MTR, PLL-05 (120mm) x3; APC, ZSL-08 x${apc}`, by],
    [2, SYM.mtr('plt'), 'MORTAR PLT', `MTR, PLL-05 (120mm) x3; APC, ZSL-08 x${apc}`, by],
    [3, SYM.mechInf('plt'), 'WEAPONS PLT', `ATGM, PF-98 x6; ${agl ? 'AGL, QLZ-04 x6; ' : ''}APC, ZSL-08 x${apc}`, by],
    [4, SYM.adMslWh('plt'), 'MANPAD PLT', `MANPAD, QW-18 x6; APC, ZSL-08 x${apc}`, by],
    ['FSP', SYM.fireSpt('plt'), 'FIRE SPT PLT', agl ? 'APC, ZSL-08 x1' : '', 'Observer and fire direction sections (p.86). ' + by],
  ], ref);
};

add(BDE, SYM.mechInf('bde'), '', 'MEDIUM CA BDE (714)', '', '', BB('52, 114'), 'Brigade totals are the sum of its units (the roll-up). Battle book p.114 totals list AG 51 and MTR 18, which count three battalions, not four: the four-battalion totals are AG 65 and MTR 24. For DESERT VICTORY the fourth battalion is a tank battalion (4-21 TANK BN), so this brigade has MBT 44 and AG 51 (42 in its three medium battalions, 9 in the FA battalion).');
add('HQ/21 MECH APC BDE', SYM.hq('coy'), BDE, 'BDE HQ', '', '', BB('52'), 'Under the brigade (p.52: HQ CA-Bde), drawn in the SSB column.');

// 1-21 Service Support Battalion
add('1-21 SSB', SYM.ss('bn'), BDE, 'SERVICE SPT BN', '', '', BB('52, 71, 114'));
add('SPLY/1-21', SYM.supply('coy'), '1-21 SSB', 'SUPPLY COY', '', '', BB('71'));
add('MNT/1-21', SYM.maint('coy'), '1-21 SSB', 'MAINT COY', '', '', BB('71'));
add('MED/1-21', SYM.med('coy'), '1-21 SSB', 'MEDICAL COY', '', '', BB('71'));
add('UAS/1-21', SYM.uas('coy'), '1-21 SSB', 'UAS COY', '', '', BB('71, 114'), 'p.114 lists 16 H16-V12 under the service support battalion; the UAS company is its only UAS unit. They are in its two platoons (p.71).');
plts('UAS/1-21', [1, 2].map((p) => [p, SYM.uas('plt'), 'UAS PLT', 'UAV, H16-V12 x8']), '71');

// 2-21, 3-21 and 5-21 Combined Arms Battalions (Medium)
for (const b of [2, 3, 5]) {
  const bn = `${b}-21 CA BN`;
  add(bn, SYM.mechInf('bn'), BDE, 'CA BN (MEDIUM)', 'ACV, ZBL-08C x2; Hunter, SHH100 x2; UAV, DJI Matrice x3', '', BB('64, 114'),
    'Own: the HQ’s 2 ACV (p.64), and the 2 Hunter SHH100 and 3 DJI Matrice p.114 lists for the battalion without giving them to a company.');
  for (const c of [1, 2, 3]) rifleCoy(`${c}/${b}-21`, bn, '74');
  add(`4/${b}-21`, SYM.atArmd('coy'), bn, 'ASSAULT GUN COY', 'AG, ZTL-11 (105mm) x2', '53 pers', BB('80'), 'Own: the company HQ’s 2 guns. 14 in all: three platoons of 4 and 2 HQ (the chart on p.80 draws three to a platoon, which does not reach 14).');
  three(`4/${b}-21`, SYM.atArmd, 'ASSAULT GUN PLT', 'AG, ZTL-11 (105mm) x4', '80');
  firepowerCoy(`5/${b}-21`, bn, 'APC, ZSL-08 x1', '86', true, 'Own: 1 APC (HQ). In all APC 10, MTR 6, AGL 6, ATGM 6, MANPAD 6 (p.86), in its five platoons.');
  add(`REC/${b}-21`, SYM.recon('plt'), bn, 'RECON PLT', 'REC, ZBL-08R x3', '', BB('64, 114'), 'p.64 lists these 3 as ARV; p.114 as REC, ZBL-08R.');
  add(`SSC/${b}-21`, SYM.ss('coy'), bn, 'SERVICE SPT COY', '', '', BB('64'));
}

// 4-21 Tank Battalion: the unit's own change to the book's 714 CA-Bde (DESERT VICTORY: the order's "24 TANK BN",
// the striking force). Built as the book's heavy tank CA-Bn (p.65).
{
  const bn = '4-21 TANK BN';
  add(bn, SYM.armor('bn'), BDE, 'CA BN (HEAVY - TANK)', 'MBT, Type-96B x2', '', BB('65'),
    'Replaces the fourth medium CA battalion (the unit’s decision for DESERT VICTORY; the order calls it 24 TANK BN). Organised as the heavy tank CA-Bn, p.65: MBT 44, IFV 14, ATGM 6, ARV 3, APC 4, MTR 6, MANPAD 6. Own: the 2 MBT the three companies of 14 do not account for. Assumptions: Type-96B (p.76 allows Type-96B, Type-99A2 or VT4); the rifle company keeps the brigade’s ZBL-08.');
  for (const c of [1, 2, 3]) {
    add(`${c}/4-21`, SYM.armor('coy'), bn, 'TANK COY', 'MBT, Type-96B x2', '53 pers', BB('76'), 'Own: the company HQ’s 2 tanks. 14 in all: three platoons of 4 and 2 HQ (the chart on p.76 draws three to a platoon, which does not reach 14).');
    three(`${c}/4-21`, SYM.armor, 'TANK PLT', 'MBT, Type-96B x4', '76');
  }
  rifleCoy('4/4-21', bn, '65, 74');
  firepowerCoy('5/4-21', bn, '', '65', false, 'Counts from the heavy tank CA-Bn totals (p.65: APC 4, MTR 6, ATGM 6, MANPAD 6); the systems are the brigade’s. The 4 APC are one to each mortar, weapons and MANPAD platoon.');
  add('REC/4-21', SYM.recon('plt'), bn, 'RECON PLT', 'REC, ZBL-08R x3', '', BB('65'), 'p.65 lists these 3 as ARV.');
  add('SSC/4-21', SYM.ss('coy'), bn, 'SERVICE SPT COY', '', '', BB('65'));
}

// 6-21 Reconnaissance Battalion
add('6-21 REC BN', SYM.recon('bn'), BDE, 'RECON BN', '', '', BB('67, 114'));
for (const c of [1, 2]) {
  add(`${c}/6-21`, SYM.recon('coy'), '6-21 REC BN', 'RECON TROOP', 'REC, ZBL-08R x1', '', BB('67, 114'), 'The battalion’s 20 ZBL-08R split evenly between its two troops (the book gives only the battalion total): 10 each, three platoons of 3 (p.67 draws three platoons) and 1 HQ, the troop’s own.');
  three(`${c}/6-21`, SYM.recon, 'RECON PLT', 'REC, ZBL-08R x3', '67', 'The book gives the battalion total only; this split is an assumption.');
}
add('3/6-21', SYM.miRadar('coy'), '6-21 REC BN', 'BATTLEFIELD SURV COY', '', '', BB('67, 114'), 'RDR BS 903A 4, JY-17A 4, ST-312 4 (p.67), in its three platoons.');
plts('3/6-21', [[1, 'BS 903A'], [2, 'JY-17A'], [3, 'ST-312']].map(([p, r]) => [p, SYM.miRadar('plt'), `SURV PLT (${r})`, `RDR, ${r} x4`, 'p.67 draws three platoons and lists four each of three radars: one radar type to a platoon is an assumption.']), '67');
add('4/6-21', SYM.uas('coy'), '6-21 REC BN', 'UAS COY', '', '', BB('67, 114'), 'p.67 lists UAV 4 only; p.114 adds 6 DJI Matrice. In its two platoons (p.67 draws two and a maintenance section).');
plts('4/6-21', [1, 2].map((p) => [p, SYM.uas('plt'), 'UAS PLT', 'UAV, CH-91 x2; UAV, DJI Matrice x3', 'Half the company each (p.67 draws two platoons); an assumption.']), '67');
add('SSC/6-21', SYM.ss('coy'), '6-21 REC BN', 'SERVICE SPT COY', '', '', BB('67'));

// 7-21 Artillery Battalion
add('7-21 FA BN', SYM.fa('bn'), BDE, 'ARTILLERY BN', '', '', BB('68, 114'));
const firing = 'Three firing platoons of 3 (p.%: three platoons and a fire support platoon, 9 in the battery).';
for (const c of [1, 2, 3]) {
  add(`${c}/7-21`, SYM.faWh('coy'), '7-21 FA BN', 'SP HOW BTRY', '', '126 pers', BB('91'), 'SPG, PLL-09 x9 (p.91), in its three firing platoons.');
  three(`${c}/7-21`, SYM.faWh, 'HOW PLT', 'SPG, PLL-09 (122mm) x3', '91', firing.replace('%', '91'));
}
add('4/7-21', SYM.mrl('coy'), '7-21 FA BN', 'LIGHT ROCKET BTRY', '', '126 pers', BB('96'), 'MRL, Type-90B x9 (p.96), in its three firing platoons.');
three('4/7-21', SYM.mrl, 'ROCKET PLT', 'MRL, Type-90B (122mm) x3', '96', firing.replace('%', '96'));
add('5/7-21', SYM.atArmd('coy'), '7-21 FA BN', 'ANTI-TANK COY', '', '41 pers', BB('83'), 'AG, ZTL-11 x9 (p.83), in its three platoons.');
three('5/7-21', SYM.atArmd, 'ANTI-TANK PLT', 'AG, ZTL-11 (105mm) x3', '83', 'Three platoons of 3, as the chart on p.83 draws them.');
add('UAS/7-21', SYM.uas('coy'), '7-21 FA BN', 'UAS COY', 'UAV, CH-91 x4', '', BB('68, 114'), 'p.68 calls it a UAS company; the 714 spreadsheet calls it a platoon.');
add('SSC/7-21', SYM.ss('coy'), '7-21 FA BN', 'SERVICE SPT COY', '', '', BB('68'));
add('TAP/7-21', SYM.ta('plt'), '7-21 FA BN', 'TARGET ACQ PLT', 'RDR, SLC-2E x2', '', BB('68, 114'), 'p.114 lists 2 SLC-2E; p.68 lists RDR 1. Check which is right.');

// 8-21 Air Defense Battalion
add('8-21 AD BN', SYM.adMsl('bn'), BDE, 'AIR DEFENSE BN', '', '', BB('69, 114'));
for (const c of [1, 2, 3]) {
  add(`${c}/8-21`, SYM.adGunWh('coy'), '8-21 AD BN', 'SPAAG BTRY', '', '', BB('69, 101, 114'),
    'Battalion total 18 AA in 3 batteries (p.69, p.114) = 6 each, in three platoons of 2. The battery page (p.101) shows 18 AA and 6 QW-18 per battery, which does not match.');
  three(`${c}/8-21`, SYM.adGunWh, 'SPAAG PLT', 'AA, ZBL-08AA (35mm) x2', '101', 'p.101 draws three platoons; 2 guns each from the battery’s 6. An assumption.');
}
add('4/8-21', SYM.adMslWh('coy'), '8-21 AD BN', 'SHORAD BTRY', '', '73 pers', BB('105'), 'SHORAD, HQ-17A x6 (p.105), in its three platoons.');
three('4/8-21', SYM.adMslWh, 'SHORAD PLT', 'SHORAD, HQ-17A x2', '105', 'Three platoons of 2 launchers, as the chart on p.105 draws them.');
add('SSC/8-21', SYM.ss('coy'), '8-21 AD BN', 'SERVICE SPT COY', '', '', BB('69'));

// 9-21 Operational Support Battalion
add('9-21 OSB', SYM.os('bn'), BDE, 'OPERATIONAL SPT BN', '', '', BB('70'));
add('EN/9-21', SYM.engCbt('coy'), '9-21 OSB', 'ENGINEER COY', 'Bridge, Hz 21/24 x2; Bridge, GQL-111 x1; MINE, GBL-131 x2; TMBV, GSL-133 x2; TMPEV, GCZ-112 x2', '', BB('70'));
add('EW/9-21', SYM.ew('coy'), '9-21 OSB', 'EW COY', 'EW, DZ-9300 x4; EW, JN-1601 x2; EW, JN-1105A x2; EW, TDK-038 x2', '73 pers', BB('70, 108'),
  'Equipment from the OSB page (p.70). The generic EW company page (p.108) differs: DZ-9300 3, JN-1601 1, JN-1105A 3, TDK-038 3, R-330ZH 3.');
add('CML/9-21', SYM.cbrn('coy'), '9-21 OSB', 'CHEM DEFENSE COY', '', '', BB('70'));
add('C&C/9-21', SYM.signal('coy'), '9-21 OSB', 'COMMAND & COMMS COY', '', '', BB('70'));
add('SEC/9-21', SYM.security('coy'), '9-21 OSB', 'SECURITY (MP) COY', '', '', BB('70'));
add('SSC/9-21', SYM.ss('coy'), '9-21 OSB', 'SERVICE SPT COY', '', '', BB('70'));

const r = await client.send('orbat.create', { name: BDE, units });
if (!r.ok) { console.error(JSON.stringify(r.error, null, 1).slice(0, 3000)); process.exit(1); }
const s = await client.ask('settings.get');
await client.send('settings.update', { expectedRevision: s.value?.revision ?? 0, marking: { text: 'UNCLASSIFIED', color: '#007a33' } });
writeFileSync(new URL('21_MECH_APC_BDE_master.xlsx', HERE), await workbookBytes(client, { savedAt: new Date().toISOString() }));
// The CSV: the ORBAT sheet's columns without ids (Import ORBAT… names it after the file).
writeFileSync(new URL('ORBAT_21_MECH_APC_BDE.csv', HERE), writeCsv(ORBAT_COLUMNS.slice(0, -1), r.value.units.map((u) => orbatRow(u).slice(0, -1))));
const totals = rollUp(r.value.units);
for (const l of ['21 MECH APC BDE', '2-21 CA BN', '4-21 TANK BN', '6-21 REC BN', '7-21 FA BN', '8-21 AD BN', '9-21 OSB']) console.log(l, '=>', equipmentText(totals.get(l.toLowerCase()).equipment));
console.log(r.value.units.length, 'units');
