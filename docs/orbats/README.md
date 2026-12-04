# Orders of battle

Ready-made orders of battle to bring into the app with **Orders of battle › Import ORBAT…** (D56).
Each unit holds only its own equipment; the app adds up the units under it (D55, `docs/WORKBOOK.md`).

| File | What |
|---|---|
| `21_MECH_APC_BDE_master.xlsx` | 21 MECH APC BDE as an app workbook: 185 units, brigade down to platoon, with their own equipment, strength, battle book page and notes |
| `ORBAT_21_MECH_APC_BDE.csv` | The same order of battle as CSV (the ORBAT columns, no strength, page or notes). Use it when a download unpacks the `.xlsx` into a folder of XML files. Import it as it is: opening it in Excel and saving turns the 20-digit symbol codes into numbers |
| `olvana-equipment-table-checked.csv` | The equipment table, each row checked against the battle book (`Battle book pages`, `Check`) |
| `olvana-systems.csv` | The equipment catalogue for **Systems › Import CSV…** (D63): each system's role and range, so units get their range rings from their equipment. Only systems the battle book gives a range for (two from the equipment table, marked unverified); EW, radars without a range, UAVs and command vehicles are left out |
| `build-21-mech-apc-bde.mjs` | Builds the workbook and the CSV: `node docs/orbats/build-21-mech-apc-bde.mjs` |

## 21 MECH APC BDE

The battle book's 714 Combined Arms Brigade (Medium) (Olvana Ground Forces Battle Book, AY25: the
brigade p.52 and p.114, its battalions pp.64-71, companies and batteries pp.74-108). Battalions are
numbered left to right from the brigade chart: 1-21 SSB, 2-21 to 5-21 CA BN, 6-21 REC BN, 7-21 FA BN,
8-21 AD BN, 9-21 OSB; companies `N/B-21`. The brigade HQ (`HQ/21 MECH APC BDE`) is directly under the
brigade (p.52: "HQ CA-Bde", drawn in the SSB column). Symbols are 2525D with the app's extension where the
standard has no code (D54): the firepower companies combine artillery, anti-tank and air defence; the
service support units are a frame with SS (OS for the OSB). Mechanized infantry is infantry with
modifier 1 Armored and modifier 2 Wheeled (`…1211005851`).

Every symbol was checked against the chart on p.52. As there:

- the HQ is the frame with its top bar (command and control, modifier 1 98 *headquarters element*);
- supply is the plain bar (`163400`, Supply in 2525D; Change 1 reserves the code, milsymbol draws it);
- the AD battalion and its SHORAD battery are the missile in the dome (`130102`); the SPAAG batteries
  the main gun system (`130101`), all with wheels where the chart has them;
- CML is CBRN with modifier 1 Chemical (the C).

Two draw a little differently from the chart, as 2525D and milsymbol draw them: the SPAAG batteries'
gun mark (a line at the left, not a small double bar in the middle), and the TAP's TA (above the dot,
where 2525D puts modifier 1, not below it).

Where the battle book disagrees with itself, the choice made is in the unit's notes:

- **DESERT VICTORY change:** the fourth CA battalion is a tank battalion, `4-21 TANK BN` (the order's
  "24 TANK BN"), built as the book's heavy tank CA-Bn (p.65: MBT 44, IFV 14, ATGM 6, ARV 3, APC 4,
  MTR 6, MANPAD 6). Assumed: Type-96B tanks (p.76 allows Type-96B, Type-99A2 or VT4) and the
  brigade's ZBL-08 for its rifle company. The battalion's own 2 MBT are the 44 less three companies of 14.
- p.114's brigade totals count three CA battalions for assault guns and mortars (AG 51, MTR 18);
  with four they are 65 and 24. Its ZBL-08 family total (249) is one more than its units hold (248).
- Hunter SHH100 ×2 and DJI Matrice ×3 per CA battalion are on p.114 but on no company page: they
  are the battalion's own here (the 714 spreadsheet gave them to the firepower company).
- The target acquisition platoon has 2 SLC-2E (p.114); p.68 says 1.
- SPAAG batteries have 6 guns each (the battalion's 18 in 3 batteries, p.69 and p.114); the battery
  page (p.101) shows 18 guns and 6 QW-18 per battery.
- The EW company's equipment is the OSB page's (p.70); the generic EW company page (p.108) differs.
- The two recon troops split the battalion's 20 ZBL-08R evenly (the book gives the battalion total).

### Platoons

The combat, reconnaissance, fires and air defence companies go down to platoon (`P/C/B-21`, such as
`2/1/4-21`), so a battalion's threat model can place platoons and a brigade's can split a company (the
UAS company's two platoons, a recon troop's three). The book's company pages (pp.74-108) draw the
platoons but give equipment for the company only, so **every platoon split is an assumption**, said in
the platoon's notes. A company holds only what its platoons do not (its HQ's vehicles), so every company,
battalion and brigade total is what it was before the platoons were added.

| Company | Platoons | Company keeps |
|---|---|---|
| Mech rifle (IFV 14) | 3 rifle × 3, weapons × 4 (mortar, anti-tank, AGL, sniper sections) | 1 |
| Tank (MBT 14), assault gun (AG 14) | 3 × 4. The charts draw 3 to a platoon, which does not reach 14 | 2 |
| Firepower (medium), as charted on p.64 and p.86 | 2 mortar (3 tubes each), weapons (ATGM 6, AGL 6), MANPAD (6): 2 APC each. Fire support platoon (observers, fire direction): 1 APC | 1 APC |
| Firepower (tank battalion), as charted on p.65 | 2 mortar (3 tubes each), weapons (ATGM 6), MANPAD (6): 1 APC each. Fire support platoon: none | none |
| Recon troop (REC 10) | 3 × 3 | 1 |
| Battlefield surveillance | 3, one radar type (× 4) each | none |
| UAS (recon battalion) | 2 × (CH-91 2, DJI Matrice 3) | none |
| UAS (SSB) | 2 × 8 H16-V12 | none |
| Howitzer and rocket batteries, anti-tank company (9) | 3 × 3 | none |
| SPAAG and SHORAD batteries (6) | 3 × 2 | none |

Not split: the service support, engineer, EW, chemical, command and security companies, the FA
battalion's UAS company (4 CH-91) and the battalion recon and target acquisition platoons.

With a strength set on the order of battle (D81) each platoon's count is rounded on its own, so the
brigade lands a little differently from the same percentage before the platoons were added.

The equipment table: 13 of its 17 systems match the book where it gives a value. The ZBL-08C, ZBL-08R,
ZSL-08 and QW-18 have no system card in the book or the equipment poster (the poster is the same
material as the book's pp.143-160), so their rows are unverified; details such as laser range finders
and drone crews are not in the book. See the `Check` column.
