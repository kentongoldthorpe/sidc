// COA Builder tutorial. This folder sits beside coa-builder.html; delete the folder and the app has
// no tutorial, put it back and it has one. To write your own, change the lessons below.
//
// A step:  say   what to do
//          type  a command to type in the terminal (optional)
//          done  how the app can tell it is done (optional; without it the step is read, then Next)
//                { shown: 'Systems' }                             that sheet is shown
//                { ran: 'help' }                                  that command was run
//                { sheet: 'Systems', row: { name: 'Tank gun' } }  a row with those cells
//                { sheet: 'Systems', rows: 3 }                    at least that many rows
//                { sheet: 'COA_1_units' }                         the sheet is there
//                add applied: true for "in the workbook, not only as an edit"; { all: [ … ] } for several
window.COA_BUILDER_TUTORIAL = {
  format: 'coa-builder/tutorial',
  title: 'From an order to a COA',
  intro: 'About 25 minutes. You copy an enemy course of action out of a practice order into tables: weapons, kinds of unit, the units with their tasks and grids, and the control measures. Everything in the practice order is invented.',
  order: 'tutorial/practice-order.html',
  lessons: [
    {
      title: 'The screen',
      minutes: 2,
      steps: [
        { say: 'Open the practice order (the link above) in another tab or print it. Every fact you type comes from it.' },
        { say: 'Four quarters that never move. Top left: a form for one row. Under it: the command line, with what was done listed below it, newest first. Top right: a picture of the row. Under that: the sheet, a table.' },
        { say: 'Click in the command line (F6 goes round the panes), type help and press Enter. Every command is listed under it.', type: 'help', done: { ran: 'help' } },
        { say: 'A workbook is a set of sheets. List them.', type: 'sheets', done: { ran: 'sheets' } },
        { say: 'Go to the Systems sheet. Type "go sys" and press Tab: it finishes the name. Then Enter. Words can be cut short where nothing else starts the same ("g sys" does it too), and ? lists what can come next.', type: 'go Systems', done: { shown: 'Systems' } },
      ],
    },
    {
      title: 'Weapons (range rings)',
      minutes: 4,
      steps: [
        { say: 'Paragraph 1c of the order lists the weapons. Each is a row in Systems. A unit that has one gets its range ring on the map. Add the tank gun with one command.', type: 'add name=Tank gun role=direct maxRange=2.5 km', done: { sheet: 'Systems', row: { name: 'Tank gun' } } },
        { say: 'The row is in the sheet, coloured as an edit. Nothing is changed in the workbook yet. Now use the form instead: in the top left type ATGM, direct and 4 km in Name, Role and Maximum range, then press Add this row. Watch the command line while you type: the form writes its own command there, so the form and the command are the same thing.', done: { sheet: 'Systems', row: { name: 'ATGM' } } },
        { say: 'Add the mortar. It fires indirect and has a minimum range.', type: 'add name=Mortar role=indirect maxRange=7 km minRange=500', done: { sheet: 'Systems', row: { name: 'Mortar' } } },
        { say: 'Click the Tank gun row in the sheet. The picture (top right) draws its ring. To change a cell, click it and type.', done: null },
        { say: 'Put the edits in the workbook: type apply. A list of what will change opens. Read it, then press Apply.', type: 'apply', done: { sheet: 'Systems', rows: 3, applied: true } },
      ],
    },
    {
      title: 'Kinds of unit',
      minutes: 4,
      steps: [
        { say: 'A type is a kind of unit: its symbol and its equipment, written once and used by every unit of that kind. Go to Types.', type: 'go Types', done: { shown: 'Types' } },
        { say: 'The symbol is written in words: a side, a kind, a size. Equipment is a system\'s name, x, and how many.', type: 'add name=Tank platoon sidc=hostile armor platoon equipment=Tank gun x3', done: { sheet: 'Types', row: { name: 'Tank platoon' } } },
        { say: 'Type this one as far as "sidc=hostile armor company hq" and look at the preview before you press Enter: use set instead of add to fill the form without adding.', type: 'set name=Company HQ sidc=hostile armor company hq equipment=Tank gun x1', done: { ran: 'set' } },
        { say: 'The picture (top right) shows the symbol. Now add it: add with nothing after it adds the form as it stands.', type: 'add', done: { sheet: 'Types', row: { name: 'Company HQ' } } },
        { say: 'The antitank platoon. (A unit with two kinds of equipment has them separated by a semicolon: Tank gun x3; ATGM x1.)', type: 'add name=AT platoon sidc=hostile antitank platoon equipment=ATGM x3', done: { sheet: 'Types', row: { name: 'AT platoon' } } },
        { say: 'The mortar platoon.', type: 'add name=Mortar platoon sidc=hostile mortar platoon equipment=Mortar x2', done: { sheet: 'Types', row: { name: 'Mortar platoon' } } },
        { say: 'The battalion headquarters has no weapons in the order.', type: 'add name=Battalion HQ sidc=hostile armor battalion hq', done: { sheet: 'Types', row: { name: 'Battalion HQ' } } },
        { say: 'Apply.', type: 'apply', done: { sheet: 'Types', rows: 5, applied: true } },
      ],
    },
    {
      title: 'A course of action',
      minutes: 2,
      steps: [
        { say: 'Each course of action is a row in COAs. Adding one makes its own sheets: units, lines, areas and points.', type: 'go COAs', done: { shown: 'COAs' } },
        { say: 'Add the course of action.', type: 'add name=COA 1', done: { sheet: 'COAs', row: { name: 'COA 1' } } },
        { say: 'Apply. The new sheets appear in the Sheet list.', type: 'apply', done: { sheet: 'COA_1_units', applied: true } },
      ],
    },
    {
      title: 'Units, tasks and grids',
      minutes: 7,
      steps: [
        { say: 'Paragraph 1b of the order is the enemy\'s units: where each is, what it is to do and why. Go to the units of COA 1.', type: 'go COA_1_units', done: { shown: 'COA_1_units' } },
        { say: 'Start at the top: the battalion headquarters. The type gives it its symbol.', type: 'add label=1 BN type=Battalion HQ mgrs=11S NV 5400 2400', done: { sheet: 'COA_1_units', row: { label: '1 BN' } } },
        { say: 'The company headquarters is under the battalion: higherFormation names the unit above it.', type: 'add label=A CO higherFormation=1 BN type=Company HQ task=Defend purpose=Hold the high ground east of PL RED mgrs=11S NV 4800 2300', done: { sheet: 'COA_1_units', row: { label: 'A CO' } } },
        { say: 'First platoon, with its task and purpose from the order.', type: 'add label=1/A higherFormation=A CO type=Tank platoon task=Block purpose=Stop movement east on the north road mgrs=11S NV 4500 2700', done: { sheet: 'COA_1_units', row: { label: '1/A' } } },
        { say: 'Second platoon. Press the Up arrow in the command line to bring the last command back, then change what differs.', type: 'add label=2/A higherFormation=A CO type=Tank platoon task=Block purpose=Stop movement east on the centre road mgrs=11S NV 4500 2300', done: { sheet: 'COA_1_units', row: { label: '2/A' } } },
        { say: 'Third platoon.', type: 'add label=3/A higherFormation=A CO type=Tank platoon task=Block purpose=Stop movement east on the south road mgrs=11S NV 4550 1900', done: { sheet: 'COA_1_units', row: { label: '3/A' } } },
        { say: 'The antitank platoon.', type: 'add label=AT/1 BN higherFormation=1 BN type=AT platoon task=Destroy purpose=Destroy armour in EA FOX mgrs=11S NV 4750 2550', done: { sheet: 'COA_1_units', row: { label: 'AT/1 BN' } } },
        { say: 'The mortar platoon.', type: 'add label=MORT/1 BN higherFormation=1 BN type=Mortar platoon task=Suppress purpose=Fire on EA FOX mgrs=11S NV 5100 2200', done: { sheet: 'COA_1_units', row: { label: 'MORT/1 BN' } } },
        { say: 'Make a mistake on purpose: this type is not in Types. The terminal says what is wrong and adds nothing.', type: 'add label=X type=Rocket platoon', done: { ran: 'add label=X' } },
        { say: 'Find a unit: type /3/A (a slash, then the text). The sheet goes to the cell.', type: '/3/A', done: { ran: '/3/A' } },
        { say: 'Apply. Seven units.', type: 'apply', done: { sheet: 'COA_1_units', rows: 7, applied: true } },
      ],
    },
    {
      title: 'Control measures',
      minutes: 4,
      steps: [
        { say: 'Paragraph 1d of the order gives the control measures. Lines are in their own sheet.', type: 'go COA_1_line', done: { shown: 'COA_1_line' } },
        { say: 'A phase line: its kind is PL, its points are grids separated by semicolons. Watch the picture draw it.', type: 'add label=PL RED kind=PL points=11S NV 4000 2800; 11S NV 4000 2300; 11S NV 4000 1800', done: { sheet: 'COA_1_line', row: { label: 'PL RED' } } },
        { say: 'Areas.', type: 'go COA_1_polygon', done: { shown: 'COA_1_polygon' } },
        { say: 'An engagement area: its corners in order.', type: 'add label=EA FOX kind=EA points=11S NV 4100 2600; 11S NV 4400 2600; 11S NV 4400 2000; 11S NV 4100 2000', done: { sheet: 'COA_1_polygon', row: { label: 'EA FOX' } } },
        { say: 'Points.', type: 'go COA_1_point', done: { shown: 'COA_1_point' } },
        { say: 'A checkpoint.', type: 'add label=CP 1 kind=CP mgrs=11S NV 4250 2300', done: { sheet: 'COA_1_point', row: { label: 'CP 1' } } },
        { say: 'Apply.', type: 'apply', done: { all: [{ sheet: 'COA_1_line', rows: 1, applied: true }, { sheet: 'COA_1_polygon', rows: 1, applied: true }, { sheet: 'COA_1_point', rows: 1, applied: true }] } },
      ],
    },
    {
      title: 'See it, and keep it',
      minutes: 2,
      steps: [
        { say: 'Each sheet has its own picture. Go back to the units of COA 1: the picture (top right) is the map, with only COA 1 on it. The units are at their grids with their symbols and range rings, and the control measures are drawn. The tabs on the sheet quadrant (Units, Lines, Areas, Points) are the sheets of COA 1. Expand gives the map the whole screen, with a column to switch each layer on or off.', type: 'go COA_1_units', done: { shown: 'COA_1_units' } },
        { say: 'Nothing is kept until you save. The workbook name at the top left opens its menu: New field desk, pick an empty folder, and the app writes one CSV file per sheet there. Those files are the work; the app is a way to see and fill them.' },
        { say: 'For speed later: type vim on for vim keys in the sheet (vim off to stop). Alt+] and Alt+[ go through the screens: all four, the input side, the data side, each pane alone, then the picture alone (the map, expanded). tutorial opens or closes this bar. That is the whole loop: order, tables, apply, map.' },
      ],
    },
  ],
};
