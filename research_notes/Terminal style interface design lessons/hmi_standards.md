# HMI standards and design philosophies from military, aviation and process control, and what transfers to a four-pane staff data-entry app

**Read this first: how far each finding was verified.** In this session the page-fetch tool could not reach any of the primary hosts (hcibib.org, hf.tc.faa.gov, colorusage.arc.nasa.gov, www.dote.osd.mil, process.honeywell.com all failed to resolve; they are outside the session's allowed network domains). Everything below therefore rests on web-search result extracts, not on reading the full documents. Each finding carries one of these tags:

- **[extract]** wording came back in a search extract attributed to the primary document or a mirror of it. Likely accurate; section number often not confirmed.
- **[secondary]** the claim comes from a summary, vendor blog, student resource or commentary, not the primary document.
- Items I know of from general background but could not confirm against any source in this session are listed only under **Gaps**, marked "recalled, not verified", with the place to check. Do not present those as sourced.

Target app throughout: a browser app with a fixed four-pane workspace (entry form, preview, table, command line), used by Army staff to enter and review tabular planning data quickly, sometimes in small or half-width windows.

---

## 1. MIL-STD-1472 (G/H), MIL-HDBK-759, and Smith & Mosier 1986 (ESD-TR-86-278): data entry, command language, feedback, response time, consistency

### Takeaway
The military lineage is consistent on four points that transfer directly: entry is committed only by an explicit ENTER-type action, every entry gets positive accept/reject feedback, keystroke echo is near-instant (0.1 to 0.2 s) with a progress indication once anything exceeds 1 s, and control procedures are kept consistent in preference to clever shortcuts. Exact MIL-STD-1472H clause numbers could not be confirmed in this session.

### Cited Findings

**Smith & Mosier, "Guidelines for Designing User Interface Software", ESD-TR-86-278, MITRE for USAF Electronic Systems Division, August 1986**

- The report contains 944 guidelines across six functional areas, of which Data Entry (section 1) and Sequence Control (section 3) are two; the others are Data Display (2), User Guidance (4), Data Transmission (5), Data Protection (6). [secondary for the count] — [NN/g, "Sixty Guidelines From 1986 Revisited"](https://www.nngroup.com/articles/sixty-guidelines-from-1986-revisited/); section pages at [hcibib.org/sam/1.html](https://hcibib.org/sam/1.html), [hcibib.org/sam/3.html](https://hcibib.org/sam/3.html); full PDF mirror at [archive.org](https://ia801401.us.archive.org/28/items/bitsavers_mitreESDTe86278GuidelinesforDesigningUserInterface_655706/ESD-TR-86-278_Guidelines_for_Designing_User_Interface_Software_Aug86.pdf)
- Explicit ENTER: "Always require a user to take an explicit ENTER action to initiate processing of entered data; do not initiate processing as a side effect of some other action." [extract; guideline number not confirmed, sits in section 1.0 Data Entry: General] — [Smith & Mosier section 1](https://hcibib.org/sam/1.html)
- The same rule recurs in Sequence Control: "If data entry is involved, then require a user to take an explicit ENTER action to signal data entry, rather than simply selecting CONTINUE." [extract] — [Smith & Mosier section 3](http://hcibib.org/sam/3.html)
- Consistency over shortcuts: the Sequence Control introduction states that "perhaps the most frequent mistake made by designers of user interface software is to provide smart shortcuts instead of consistent control procedures." [extract] — [Smith & Mosier section 3](https://hcibib.org/sam/3.html)
- Guideline 3.0/13, "Wording Consistent with User Guidance": "When the computer displays a file name, that name should be shown in a format that would be acceptable if the name were included in a command entry; do not display a capitalized name if the computer will not accept a capitalized entry." [extract] — [Smith & Mosier section 3](http://hcibib.org/sam/3.html)
- Abbreviations for data entry: "When defining abbreviations or other codes to shorten data entry, choose them to be distinctive..." (extract truncated); the section also advises asking the user to resolve an abbreviation the computer cannot recognise. [extract, truncated] — [Smith & Mosier section 1](https://hcibib.org/sam/1.html)
- General consistency principle from the authors' framework: "Similar sequences of actions should be used under all conditions; similar delimiters, abbreviations, and so on should be used." [extract, via a secondary restatement] — [Facilitating data entry (1library)](https://1library.net/article/facilitating-data-entry-guidelines-principles-andtheories.q50jv87z)

**MIL-STD-1472G (11 January 2012; Change 1 later) and MIL-STD-1472H (current revision), "Human Engineering" design criteria standard**

- Explicit completion: "data entry shall require an explicit completion action, such as pressing an ENTER key." [extract; revision ambiguous between G, G Chg 1 and H draft] — [MIL-STD-1472G (ergodoc mirror)](https://ergodoc.com/docs/MIL-STD-1472G%20Human%20Engineering%20(2012).pdf); [MIL-STD-1472G Chg 1 (archive.org)](https://ia802805.us.archive.org/33/items/mil-std-1472-g-chg-1/MIL-STD-1472G-CHG1.pdf)
- Skipping a field: "advancing through a field (i.e., leaving blank) for which no entry is desired shall require an explicit action such as TAB or ENTER keystrokes." [extract] — [MIL-STD-1472G](https://ergodoc.com/docs/MIL-STD-1472G%20Human%20Engineering%20(2012).pdf)
- Entry feedback: the standard calls for "positive feedback to the user of the acceptance or rejection of a data entry." [extract] — [MIL-STD-1472G](https://ergodoc.com/docs/MIL-STD-1472G%20Human%20Engineering%20(2012).pdf)
- Response-time table: a "Key print" row at 0.2 s (key depression until the character appears), "key response" at 0.1 s, and "XY entry" and "pointing" at 0.2 s. [extract from an archived copy; the search could not tie the table to a specific revision or table number] — [MIL-STD-1472G Chg 1 (archive.org)](https://ia802805.us.archive.org/33/items/mil-std-1472-g-chg-1/MIL-STD-1472G-CHG1.pdf)
- Display response: "display response time shall be not more than 100 milliseconds" and "if computer response time will exceed 1.0 second, the user shall be given feedback..." (second sentence truncated in the extract). [extract] — [MIL-STD-1472G (cvgstrategy mirror)](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf)
- Structure: in the G revision the computer-interface material sits under section 5.2, with sub-sections including 5.2.11 Feedback and 5.2.12 Forms and Data Entry; in H, a compliance audit by a DoD-facing design system cites Section 5.17 (Information Systems). The numbering differs between revisions, so cite by revision. [secondary] — [NIST IR 7889 (2014)](https://nvlpubs.nist.gov/nistpubs/ir/2014/NIST.IR.7889.pdf); [Astro UXDS MIL-STD-1472 compliance page](https://astrouxds.com/compliance/mil-std-1472)
- In the older F revision, section 5.2 is "Visual displays", and the D revision carried a dedicated "System Response Time" paragraph (4.7 in the cited contents page), showing that response time has been a first-class requirement across revisions. [secondary, from contents listings] — [DENIX MIL-STD-1472F page](https://denix.osd.mil/soh/references/military-standards/mil-std-1472f-human-engineering)

### Inferences (testable design implications)
- **Explicit commit.** Nothing in the entry form or command line changes stored data as a side effect of focus change, tab, or pane switch. Test: tab through every field of a new row and click into another pane; the table and saved data are unchanged until Enter (or the stated commit action) is pressed.
- **Accept/reject feedback on every commit.** Test: every commit produces, within 1 s, a visible confirmation naming what was accepted (for example the row id) or a rejection that names the field and the reason; no commit ends silently.
- **Keystroke echo budget.** Test with a performance trace on the lowest-spec target machine and a realistic table size (for example 2,000 rows): key press to character painted at or under 100 ms at the 95th percentile, never over 200 ms; any operation over 1 s shows a progress or "working" indicator.
- **Skip is explicit, not accidental.** Test: optional fields are skipped by Tab only; a required field left blank blocks commit with a message, and the cursor lands in that field.
- **One procedure, not shortcuts that vary by context.** Test: the same key commits in the form and in the command line; the same key cancels in both; a checklist of control keys shows no key with two meanings across the four panes.
- **Echo what you accept.** Test: any identifier or code the app displays (unit names, column names, command names) can be typed back into the command line exactly as displayed, in either case, and is accepted.
- **Abbreviations are distinctive and recoverable.** Test: no two command or code abbreviations differ by a single character; an ambiguous or unknown abbreviation produces a list of candidates rather than an error or a silent guess.

### Gaps
- MIL-STD-1472H clause numbers and exact wording for abbreviations, command language, function keys, menus, colour coding, character height, display density, labelling, and grouping of controls by function, sequence and frequency were not retrieved. Official copies: DLA ASSIST (quicksearch.dla.mil) or everyspec.com. Recalled, not verified: the standard groups controls and displays by function, sequence of use and frequency/importance; requires colour coding to be redundant with another code; and sets character height by visual angle (commonly cited as roughly 16 to 20+ minutes of arc for reading text).
- Smith & Mosier guideline numbers for the items most relevant here were not confirmed. Recalled, not verified (check at hcibib.org/sam/1.html and /3.html): 1.0/3 "Feedback During Data Entry"; 1.0/4 "Fast Response"; 1.0/1 "Data Entered Only Once"; upper and lower case treated as equivalent in entry; no leading zeros required; default values displayed; 3.0/14 "Feedback for Control Entries"; section 3.1.5 on command language (consistent syntax, minimal punctuation, abbreviation by simple truncation rule, recognition of misspellings, a consistently placed command entry area); section 3.5 on CANCEL/UNDO and confirmation of destructive entries; section 1.5 on tabular data entry.
- MIL-HDBK-759 (Human Engineering Design Guidelines handbook) and other DoD HFE guidance were not searched for in the time available; no findings.

---

## 2. ISA-101 and High Performance HMI (Hollifield et al., PAS; ASM Consortium), with the Nova Chemicals evidence

### Takeaway
Process-control practice says: keep the normal state visually quiet (muted grey, little colour), reserve colour for abnormal states, show values in context, and organise displays in a four-level hierarchy from overview to detail. The one controlled comparison usually cited (ASM Consortium with NOVA Chemicals) reports operators detecting problems before the alarm far more often and resolving them faster; the detailed numbers come second-hand.

### Cited Findings
- The standard is ANSI/ISA-101.01-2015, "Human Machine Interfaces for Process Automation Systems", covering design, implementation and maintenance of HMIs across their lifecycle; the High Performance HMI approach is attributed to the ASM Consortium's work and "The High Performance HMI Handbook" (Hollifield, Oliver, Nimmo, Habibi; PAS). [secondary] — [TDL, "ISA-101 explained"](https://www.tdl-ia.com/insights/isa-101-hmi-design-philosophy-style-guide-display-hierarchy.html); [ENCO, "High Performance HMI: ISA-101 Design Principles"](https://enco.au/articles/high-performance-hmi)
- Core principles as summarised: the approach "uses a muted grey background, reserves colour for abnormal conditions and alarms, shows values with analogue indicators against their normal range, builds trends into the overview, and organises screens in a hierarchy around the operator's tasks." [secondary] — [ENCO](https://enco.au/articles/high-performance-hmi)
- Rationale for grey: "a neutral grey background keeps the normal state quiet so that the colours reserved for alarms stand out." [secondary] — [Induqora, practical guide](https://www.induqora.com/blog/high-performance-hmi-design-isa-101-guide)
- Four-level hierarchy: Level 1 area overview, Level 2 process unit control, Level 3 process unit detail, Level 4 support and diagnostic displays. [secondary] — [TDL](https://www.tdl-ia.com/insights/isa-101-hmi-design-philosophy-style-guide-display-hierarchy.html)
- ISA-101 itself does not prescribe specific colours; sources disagree on the grey (one says "typically 60–70% gray", another RGB 192,192,192, a third "light-to-medium gray" in well-lit rooms). Treat exact values as style-guide choices, not standard requirements. [secondary; sources conflict] — [Industrial Monitor Direct](https://industrialmonitordirect.com/blogs/knowledgebase/isa-101-high-performance-hmi-design-principles-color-strategy); [plcprogramming.io](https://plcprogramming.io/blog/high-performance-hmi-isa-101)
- NOVA Chemicals / ASM study: run by the ASM Consortium and NOVA Chemicals at the Joffre site, comparing an ASM-style operator interface in one unit with a traditional interface. Reported results: with the ASM interface operators detected the event before the alarm 48% of the time (described as a 38% improvement over traditional), and successfully handled the abnormal situation 96% of the time (a 26% improvement). Another citation gives 41% faster resolution (citing Errington 2005). Primary reference: Bullemer, Reising, Hajdukiewicz & Errington (2004), internal ASM publication; also Errington, DeMaere & Wade (2005) and Errington, Reising & Harris (2006). [secondary; whether "38%" and "26%" are percentage points or relative change was not confirmed] — [ASM Consortium presentation, Nov 2007](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/presentations/November%2016%202007%20-%20Effective%20Automation%20to%20Improve%20Operator%20Performance.pdf); [Errington, DeMaere & Wade, AIChE 2005](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/publications/April%2019%202005%20-%20Supporting%20Key%20Console%20Operator%20Interactions%20through%20the%20Control%20System%20Interface.pdf)
- The 2005 NOVA paper describes design choices such as keeping key variables near the controller they belong to. [extract] — [Errington, DeMaere & Wade 2005](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/publications/April%2019%202005%20-%20Supporting%20Key%20Console%20Operator%20Interactions%20through%20the%20Control%20System%20Interface.pdf)
- Practitioner caution: ASM compliance "goes deeper than screen color selection" (title of a Control Engineering article); grey screens alone are not the method. [secondary] — [Control Engineering](https://www.controleng.com/creating-an-asm-compliant-hmi-goes-deeper-than-screen-color-selection/)

### Inferences (testable design implications)
- **Colour means something is wrong or needs action.** Test: take a screenshot of the app with a valid, fully saved data set; convert to greyscale; nothing important is lost and no saturated colour was present. Then introduce one validation error: it is the only saturated colour on screen.
- **Count the colour meanings.** Test: a written colour table exists (for example error, warning, unsaved change, selection); every coloured element in the UI maps to exactly one row; no decorative use.
- **Hierarchy maps onto the four panes.** Table = overview (Level 1/2: the whole data set and its state), form = detail of one record (Level 3), command output and help = support/diagnostic (Level 4). Test: a user can answer "how many rows have problems, and which?" from the table pane alone, without opening any row.
- **Values in context instead of bare digits.** Test: where a field has an expected range or a required/complete state, the table shows the deviation (marker, bar, or flag) so an out-of-range value is found without reading every number; time a scan task with and without.
- **Related fields stay together.** Test: fields a user must compare or enter together sit adjacent in the form and in adjacent table columns; the half-width layout keeps those groups intact when it reflows.

### Gaps
- The ISA-101 standard text is paywalled; clause numbers were not obtained. All ISA-101 statements above are from vendor or consultancy summaries.
- Hollifield's handbook text and its own before/after test figures were not retrieved. The baseline figures for the NOVA study (often quoted as roughly 10% detection before alarm and 70% success for the traditional interface) are recalled or implied, not verified.
- "Analog over digits" and "limit clutter" were confirmed only as summary phrases, with no quantified density limit.

---

## 3. Aviation: dark and quiet cockpit, FAA HF-STD-001, NASA colour and typography guidance, mode awareness, sterile cockpit

### Takeaway
Aviation practice adds two ideas beyond the process-control ones: silence means normal (indicators light only on exception), and the user must always be able to see what mode the system is in. FAA and NASA guidance give usable numbers for text size, colour count and contrast, and insist colour never be the only code.

### Cited Findings

**Airbus "lights out" / dark cockpit**
- Airbus cockpit design follows ten high-level design requirements covering operational and human-factors considerations; the overhead panel follows a "light out philosophy": with no lights lit, "the systems are ready and fit to fly." [extract from an Airbus briefing hosted by ICAO] — [Airbus philosophy briefing, ICAO AFI FOSAS 2017](https://www2023.icao.int/ESAF/Documents/meetings/2017/AFI%20FOSAS%202017/Day%201%20Docs/Day_1_2_Airbuspihlo.pdf)
- Summary of indicator meanings: extinguished = normal operation; white = a manual override or abnormal switch position. [secondary, an individual's summary, treat as illustrative] — [LinkedIn article, "The Ergonomics of Annunciation – Airbus 'Lights Out' vs. Boeing 'Quiet and Dark'"](https://il.linkedin.com/in/aviv-ziso)
- Airbus's operational Golden Rules are high-level guidance on how crews work with automated aircraft; the glass-cockpit design is described as supporting the task order fly, navigate, communicate, manage. [extract] — [Airbus Flight Operations Briefing Note, Operations Golden Rules (FAA-hosted)](https://www.faa.gov/sites/faa.gov/files/2022-11/AirbusSafetyLib_-FLT_OPS-SOP-SEQ03%20-%20Ops%20Golden%20Rules.pdf); [Airbus Safety First, "What about Golden Rules for pilots"](https://flightsafety.airbus.com/2019/04/05/what-about-golden-rules-for-pilots/)

**FAA Human Factors Design Standard, HF-STD-001B (30 December 2016) and related FAA reports**
- HF-STD-001B: "Color-coding shall be used only if ambient illumination is adequate to differentiate the colors." [extract; paragraph number not confirmed] — [HF-STD-001B full text](https://hf.tc.faa.gov/publications/2016-12-human-factors-design-standard/full_text.pdf)
- Redundant coding: "Color coding shall be supported by a redundant means of coding (e.g., shape, position, function) for all operationally significant indications"; and use "a maximum of 5 ± 2 colors where meaning must be remembered." [extract, from FAA multifunction display guidelines, a different FAA document from HF-STD-001] — [FAA, Human Factors Design Guidelines for Multifunction Displays (DOT/FAA/AM-01/17)](https://www.faa.gov/sites/faa.gov/files/data_research/research/med_humanfacs/oamtechreports/0117.pdf)
- "Color coding should always be redundant with another form of coding." [extract] — [FAA, "Moving Toward an Air Traffic Control Display Standard" (2008)](https://hf.tc.faa.gov/publications/2008-moving-toward-an-air-traffic-control-display-standard/full_text.pdf)
- Character size: "the preferred character size for readability is 20-22 min of arc and the preferred size for color discrimination is 30 min of arc." [extract] — [FAA, "Human Factors Criteria for Displays: A Human Factors Design Standard Update of Chapter 5" (2007)](https://hf.tc.faa.gov/publications/2007-human-factors-criteria-for-displays/full_text.pdf)

**NASA Ames Color Usage Research Lab site** (site is frozen; its authors have left NASA and it is no longer supported)
- Blue: "Pure blue should not be used for fine detail or background" is given as a common rule; the reason is that the blue primary has only about 1/10 the luminance of the green primary. Blue can be used "if care is taken to achieve adequate luminance contrast", for example a pale blue on black. [extract] — [NASA Ames Color Usage, Blue](https://colorusage.arc.nasa.gov/blue_2.php)
- Luminance contrast matters more than hue for legibility: symbols at the same luminance as their background are "perceptually less securely located in space and time" than symbols with higher luminance contrast, worst where symbol and background differ only in the blue channel. [extract] — [NASA Ames Color Usage, design issues](https://colorusage.arc.nasa.gov/issues.php)
- The site treats labelling with colour as "a good use of color" and has a dedicated page of examples. [extract of page description only] — [NASA Ames Color Usage, specific guidelines](https://colorusage.arc.nasa.gov/guidelines_specific.php)

**Degani, "On the Typography of Flight-Deck Documentation", NASA Contractor Report 177605, December 1992**
- Recommendations as listed in a Smithsonian summary: sans-serif fonts are usually more legible than serif; long chunks of text should be set in lower case; the x-height of a font used for important flight-deck documentation "should not be below 0.10 inch"; horizontal spacing between characters "should be 25% of the overall size and not less than one stroke width"; use black characters on a white background for most documentation (black on white or yellow recommended; avoid black on dark red, green or blue). [secondary summary of the report's numbered list] — [Smithsonian, "Here Are NASA's Top 19 Typography Tips"](https://www.smithsonianmag.com/smart-news/here-are-nasas-top-19-typography-tips-180947788/); report record at [NASA NTRS 19930010781](https://ntrs.nasa.gov/citations/19930010781)
- Caveat: a 2024 PACDEFF paper (Schmid, Thompson, Sargent) revisiting the report finds some recommendations "were based on misconceptions due to inconsistent terminology and now obsolete technologies"; check before applying to screens. [secondary] — [PACDEFF 2024 listing](https://chihuahua-raccoon-2shj.squarespace.com/pacdeff2024)

**Mode awareness (Sarter & Woods)**
- "Lack of mode awareness" is named as one of the most critical problems of cockpit automation, also described as "automation surprises", citing Sarter & Woods (1995); mode errors were studied empirically in Sarter & Woods (1994, 1995). [secondary, Andre 1997 chapter citing the originals] — [Andre, "Do You Know What Mode You're In?"](https://www3.fmb.unesp.br/sete2021/pluginfile.php/20273/mod_assign/intro/Doyouknowwhatmode.pdf)
- Sarter, Woods & Billings, "Automation surprises", in Handbook of Human Factors and Ergonomics (1997) is the review reference. [secondary, bibliographic record] — [FLOSS bibliography record](https://floss.syr.edu/bibcite/reference/6865)

### Inferences (testable design implications)
- **Quiet when normal.** Test: with valid data and nothing pending, the status area shows no badges, banners or counters; each indicator that appears can be traced to a specific condition the user should act on. Count indicators on the idle screen: target zero.
- **Colour is never the only code.** Test: view the app through a colour-blindness simulator and in greyscale; every error, warning and unsaved state is still identifiable by icon, text or position.
- **Small, fixed colour vocabulary.** Test: no more than about five colours carry a meaning the user must remember (FAA figure 5 ± 2); each has a legend entry in help.
- **Text size by visual angle, not pixels.** 20 to 22 minutes of arc at a 60 cm viewing distance is about 3.5 to 3.8 mm character height. Test: measure rendered table and form text on the smallest target display at 100% zoom and in the half-width layout; body text does not fall below that; text that carries colour meaning is larger or bolder (FAA prefers 30 arcmin for colour discrimination, about 5.2 mm at 60 cm).
- **No pure blue for small text; check luminance contrast.** Test: automated contrast check on every text/background pair in both themes; no saturated blue (#00F-like) text on dark backgrounds.
- **Mode is always visible.** If the command line or form has modes (insert vs edit an existing row, filter active, selection scope, bulk vs single), the current mode is shown persistently next to where the user types. Test: hide the rest of the screen, show a user only the command line region, and ask "what will Enter do now?"; they can answer. Also: no mode changes without a user action, and Escape always returns to one known base state.
- **Mixed case for running text, capitals only for short labels.** Test: help text, messages and descriptions are sentence case; no all-capital paragraphs.

### Gaps
- Boeing "quiet and dark" versus Airbus philosophy: only one informal secondary source surfaced; no Boeing primary document found. Recalled, not verified: both manufacturers use the dark-when-normal idea for overhead panels; the commonly drawn contrast is about automation authority (Airbus hard envelope protection, Boeing pilot final authority), which bears on how much a tool should override user input.
- HF-STD-001B Chapter 5 (Displays and printers) and the computer-human interface chapter: paragraph numbers, the response-time table and reserved meanings of red/yellow/green were not retrieved (hf.tc.faa.gov unreachable).
- NASA colour site numeric guidance (luminance contrast targets for text, number of label colours) was not retrieved; the "specific guidelines" page would have it.
- Sarter & Woods (1995), "How in the world did we ever get into that mode? Mode error and awareness in supervisory control", Human Factors 37(1): title and findings recalled but not confirmed against the paper in this session.
- Sterile cockpit rule (14 CFR 121.542, no non-essential activity in critical phases of flight, below 10,000 ft): not searched; recalled, not verified. The transferable idea would be suppressing non-essential notifications while the user is mid-entry.
- Degani & Wiener on checklist design (1990/1993) not searched.

---

## 4. Situation awareness (Endsley), proximity compatibility (Wickens & Carswell), Wickens' 13 principles, ecological interface design

### Takeaway
The academic principles converge on: organise the screen around the user's goals rather than around data sources, give an always-present overview, put things that must be mentally combined close together (and things that must be read separately apart), and keep the cost of getting to information low. Full verbatim lists were not retrieved.

### Cited Findings
- Endsley & Jones, "Designing for Situation Awareness: An Approach to User-Centered Design" (CRC Press; first edition 2003 with Bolté, third edition 2024) sets out 50 design principles in categories including general SA, uncertainty, complexity, alarms, automation and team SA. [secondary] — [Routledge, third edition page](https://www.routledge.com/Designing-for-Situation-Awareness-An-Approach-to-User-Centered-Design-Third-Edition/Endsley-Jones/p/book/9781032482118); [DiVA thesis evaluating SA-oriented design](https://www.diva-portal.org/smash/get/diva2:823781/FULLTEXT01.pdf)
- Named principles confirmed in secondary sources: organise information around goals (principle 1); support global SA, giving a high-level overview of the situation related to the goals (principle 4); make key elements salient; "use information filtering carefully" (principle 8). [secondary] — [PMC, "Cognitive States Matter: Design Guidelines for Driving Situation Awareness in Smart Vehicles"](https://pmc.ncbi.nlm.nih.gov/articles/PMC7287818/); [AutoUI'16 workshop slides, "Designing for SA"](https://situationawarenesssite.files.wordpress.com/2016/07/04-designing-for-sa.pdf)
- Proximity compatibility principle (Wickens 1987; Wickens & Carswell, Human Factors 1995): when a task requires integrating several information sources, performance is best when those sources are displayed in close proximity; for tasks needing focused attention on one item, close proximity or integration can hurt. Wickens & Andre (1988) found object displays "facilitate information integration, but disrupt focused attention on the individual dimensions of the object." [secondary and abstract-level] — [Semantic Scholar record, Wickens & Carswell 1995](https://www.semanticscholar.org/paper/The-Proximity-Compatibility-Principle:-Its-and-to-Wickens-Carswell/50590aa7af50e6ffe6f284c5a339619f6c4075d4); [Wickens & Andre 1988, Proc. HFES](https://journals.sagepub.com/doi/abs/10.1177/154193128803201906)
- Wickens' 13 principles of display design (from Wickens, Gordon/Lee, Liu, "An Introduction to Human Factors Engineering") are grouped as perceptual (1–5), mental-model, attention-based and memory principles; the attention group includes "minimize information access cost", "proximity compatibility" and "principle of multiple resources". Numbering differs between secondary sources. [secondary, student resources] — [Quizlet set](https://quizlet.com/126389273/wickens-13-principles-of-display-design-flash-cards/); [blog summary of Wickens, Gordon & Liu heuristics](http://userexperienceexperience.blogspot.com/2009/11/design-heuristics-by-wicken-gordon-liu.html)

### Inferences (testable design implications)
- **Preview next to its source.** The preview pane exists so the user can compare what they typed with what it becomes; that is an integration task, so form and preview should be adjacent and aligned, and remain adjacent in the half-width layout. Test: at half width, the preview of the field being edited is visible without scrolling or switching tabs.
- **Table rows are focused-attention items.** Test: adjacent rows are separable (rules or banding strong enough to track a row across the full width at the smallest size), and the row being edited is marked by more than colour.
- **Overview always present.** Test: at every window size the user can see, without navigating, the record count, the number of invalid or incomplete rows, and whether there are unsaved changes.
- **Low information access cost.** Test: from the keyboard, moving between any two of the four panes takes one key chord; reaching a given row takes one command; count keystrokes for the five most frequent tasks and set a ceiling.
- **Filter with a visible flag.** Because filtering hides information (Endsley principle 8), any active filter or hidden column is shown persistently with a count of what is hidden. Test: apply a filter, then show the screen to a second user; they can tell the table is filtered and how many rows are hidden.
- **Organise the form by the staff task, not the data schema.** Test: field order matches the order in which the planning product is normally filled in or briefed, confirmed with two or more real users.

### Gaps
- Verbatim text of Endsley's 50 principles and of Wickens' 13 principles was not retrieved; the lists above are partial and second-hand. Recalled, not verified, for Wickens' 13: make displays legible; avoid absolute judgement limits; top-down processing; redundancy gain; discriminability (similarity causes confusion); pictorial realism; moving part; minimise information access cost; proximity compatibility; multiple resources; replace memory with visual information (knowledge in the world); predictive aiding; consistency.
- Ecological interface design (Vicente & Rasmussen 1992) was not searched; no findings. Recalled, not verified: it aims to show the constraints and relationships of the work domain so that problems can be handled at the skill- and rule-based levels, supporting knowledge-based reasoning only when needed.

---

## 5. Control room / nuclear: NUREG-0700 on soft controls, command entry, feedback

### Takeaway
NRC guidance on soft (on-screen) controls centres on the fact that software controls lose the physical feedback of hardware, so the interface must show the user that the right input was received and what it did.

### Cited Findings
- NUREG-0700 Rev. 3, "Human-System Interface Design Review Guidelines" (U.S. NRC, 2020): "Visual or auditory feedback should be provided to indicate that the system has received a control input." [extract from the Rev. 3 public-comment draft; guideline number not confirmed] — [NUREG-0700 Rev. 3 draft (ML18158A333)](https://www.nrc.gov/docs/ML1815/ML18158A333.pdf); final at [NRC NUREG-0700 Rev. 3 page](https://www.nrc.gov/reading-rm/doc-collections/nuregs/staff/sr0700/r3/index)
- Menu/command completion feedback: "Completion of the action commanded by the menu item will be sufficient feedback, provided that the action has a result that is visible to the user. However, if the completion of the menu item has no visible result, a message should communicate the additional feedback that the command was completed." [extract] — [NUREG-0700 Rev. 3 draft](https://www.nrc.gov/docs/ML1815/ML18158A333.pdf)
- Section 7 (Soft Control System) distinguishes arrangements of the input field relative to the selection display: integral with it (Fig. 7.2), a window within it (Fig. 7.3), or on a separate display device (Fig. 7.4). [extract of figure titles only] — [NUREG-0700 Rev. 3 draft](https://www.nrc.gov/docs/ML1815/ML18158A333.pdf)
- Technical basis, NUREG/CR-6635 (BNL, 2000), "Soft Controls: Technical Basis and Human Factors Review Guidance": the interface should provide feedback "so that the operator can verify that the proper input was made"; soft controls often lack the spatial, tactile and kinesthetic feedback of hardwired controls. [extract] — [NUREG/CR-6635](https://www.nrc.gov/docs/ml0037/ML003705030.pdf)
- Rev. 3 Part II covers alarm, safety parameter display, group-view display, soft control, computer-based procedure, automation and communication systems. [extract] — [NUREG-0700 Rev. 3 draft](https://www.nrc.gov/docs/ML1815/ML18158A333.pdf)

### Inferences (testable design implications)
- **Every command acknowledges, even when nothing visible changes.** Test: run each command line command against data where it has no visible effect (for example a sort already in that order, a save with no changes, a filter matching everything); each still prints a one-line result.
- **Show which object the input applies to.** The command line and form act on a selection made elsewhere (the table), which is the NUREG "input field separate from selection display" case. Test: the target (row id, selection count, or "all rows") is displayed beside the input before the user commits, and updates when the selection changes.
- **Verify-then-commit for wide effects.** Test: any command that changes more than one row states the count before applying, and the preview pane shows the result first.

### Gaps
- The specific soft-control guidelines on confirmation, interlocks, mode indication, and interface-management load ("keyhole" effect, secondary-task burden) were not retrieved; the final Rev. 3 PDF at nrc.gov is the place to check section 7.
- NUREG-0700 guidance on command-language entry (in its user-interface interaction section) was not retrieved.

---

## 6. Army mission command software: what made staff tools slow or error-prone

### Takeaway
Official test reports repeatedly found Army command post software suitable for simple tasks but cumbersome for complex ones, with training and usability, more than raw capability, as the stated reasons for "not suitable" verdicts; staff fall back on workarounds when tools are hard to use.

### Cited Findings
- CPCE (Command Post Computing Environment), DOT&E FY2019 report on the IOT&E: simple tasks seemed intuitive to soldiers, while more complex tasks were cumbersome. [extract summary] — [DOT&E FY2019 CPCE](https://www.dote.osd.mil/Portals/97/pub/reports/FY2019/army/2019cpce.pdf)
- CPCE Increment 1 FOT&E, DOT&E FY2022: operationally effective but not operationally suitable due to problems with reliability, training and usability. [extract summary] — [DOT&E FY2022 CPCE](https://www.dote.osd.mil/Portals/97/pub/reports/FY2022/army/2022cpce.pdf); also reported by [DefenseScoop](https://defensescoop.com/?p=62925)
- JBC-P (Joint Battle Command–Platform), DOT&E FY2013: not operationally suitable after IOT&E, citing training that left units unable to use its full capabilities; FY2014: soldiers and leaders still could not use all features, with a recommendation for more hands-on and extended leader training. [extract summary] — [DOT&E FY2013 JBC-P](https://www.dote.osd.mil/Portals/97/pub/reports/FY2013/army/2013jbc-p.pdf); [DOT&E FY2014 JBC-P](https://www.dote.osd.mil/Portals/97/pub/reports/FY2014/army/2014jbc-p.pdf)
- DOT&E January 2015 multi-service operational test report: signal soldiers struggled with the complexity of mission command applications, and the unit was not manned to handle them. [extract summary] — [DOT&E report (National Security Archive copy)](https://nsarchive.gwu.edu/sites/default/files/documents/4999268/Director-of-Operational-Test-and-Evaluation.pdf)
- Army human-systems integration report on network integration evaluations: command post staff routinely had to "work the workarounds"; many individual systems "were neither user friendly nor sufficiently reliable"; many personnel "had not been adequately trained individually or as a set (system-of-systems)." [extract] — [DTIC ADA621983, "Human-Systems Integration (HSI) and the Network Integration Evaluations"](https://apps.dtic.mil/sti/pdfs/ADA621983.pdf)
- ARL-linked paper on cognitive load in networked mission command: battle staff need to know how to use CPOF and other systems "as tools to do their jobs better", i.e. the gap is task-level use, not button-level training. [extract] — [DTIC AD1010221, "Mitigating Cognitive Load in Network-Enabled Mission Command"](https://apps.dtic.mil/sti/pdfs/AD1010221.pdf)
- Combat training centre observations, FY20: battle staffs often had limited user-level training on mission command information systems and could not fully use fielded digital systems, falling back on workarounds that did not scale. [extract] — [Center for Army Lessons Learned, FY20 Mission Command Training in Large-Scale Combat Operations](https://api.army.mil/e2/c/downloads/2023/01/31/bc32e5bb/18085.pdf)
- Opinion (serving-officer commentary, 2020): "despite over a decade of refinement, CPOF remains obtuse and of limited utility" and "a CPOF briefing is hardly better than a PowerPoint slide deck; it is often worse." [secondary, opinion] — [Small Wars Journal, "Fixing the Information Faucet"](https://smallwarsjournal.com/2020/11/03/fixing-information-faucet-army-mission-command-systems-need-fundamental-change-so-units/)
- Army response in one case: Command Web was designed to minimise training burden by reusing a standard interface that mimics CPOF's functionality and naming conventions. [secondary, Army news release, about 2011] — [army.mil, "Army rolls out web-based mission command"](https://www.army.mil/article/65253/army_rolls_out_web_based_mission_command)

### Inferences (testable design implications)
- **The benchmark is the workaround.** Staff revert to spreadsheets and slides when the tool is slower. Test: time a representative task (enter 20 rows, correct 3, produce the reviewable table) in the app against the same task in a spreadsheet with the same users; the app must be at least as fast after a short introduction.
- **Complex tasks, not simple ones, are where tools fail.** Test: usability sessions must include the multi-step cases (bulk change, correcting a mistake made ten rows ago, importing then reconciling), not just single-row entry; record completion without help.
- **Usable with little training and after a gap.** Staff rotate and train rarely. Test: a user who has not seen the app for four weeks completes the core task without the manual; every command is discoverable from the command line itself (help, completion, examples) so recall is not required.
- **Use the staff's own terms.** Test: field names, command names and abbreviations match doctrinal terms and the names used in the unit's existing spreadsheets; a terminology review with users finds no invented vocabulary.
- **Never lose work.** Reliability was a named cause of unsuitability. Test: kill the browser tab mid-entry; on reopen, committed rows and the in-progress entry are recovered.

### Gaps
- The DOT&E PDFs were not opened, so specific usability observations (which CPCE tasks were cumbersome, survey scores such as System Usability Scale results) are not captured. dote.osd.mil must be reachable to get them.
- No DOT&E or ARL usability study specific to CPOF was found; no RAND study was found. Findings on CPOF here are commentary and CTC observations.
- No source found that measured data-entry error rates or time-on-task for Army staff planning tools.

---

## 7. Response time limits and echo of actions (Miller 1968; Nielsen)

### Takeaway
The widely used 0.1 s / 1 s / 10 s limits line up with the MIL-STD-1472 figures in section 1, but they are rules of thumb descended from Miller's 1968 essay rather than fresh experimental thresholds.

### Cited Findings
- Nielsen's three limits: about 0.1 s is the limit for the user feeling the system reacted instantaneously (they caused the result directly); about 1 s is the limit for the user's flow of thought staying uninterrupted, though the delay is noticed; about 10 s is the limit for keeping the user's attention on the task. [secondary restatement of Nielsen, "Usability Engineering", 1993] — [NN/g, "Response Times: The 3 Important Limits"](https://www.nngroup.com/articles/response-times-3-important-limits/) (search returned the equivalent pages [timeframes](https://www.nngroup.com/alertbox/timeframes.html) and [website response times](https://www.nngroup.com/articles/website-response-times/))
- Nielsen states the limits rest on research from decades earlier and have not changed. [secondary] — [NN/g, Website Response Times](https://www.nngroup.com/articles/website-response-times/)
- Critique: Nielsen took the numbers from Miller (1968), "Response time in man-computer conversational transactions" (AFIPS Fall Joint Computer Conference), without new research, and Miller's paper is largely essay, not empirical study. [secondary, blog critique] — [Web Performance Calendar](https://calendar.perfplanet.com/?p=2273)
- Miller (1968) is also cited for a 2-second upper bound on response time for some conversational transactions. [secondary] — [University of Regensburg paper citing Miller](https://epub.uni-regensburg.de/29640/1/881.full.pdf)
- Shneiderman's 1984 review "Response Time and Display Rate in Human Performance with Computers" (ACM Computing Surveys) is the standard survey of the experimental evidence. [bibliographic; content not retrieved] — [Shneiderman 1984](https://www.cs.umd.edu/users/ben/papers/Shneiderman1984Response.pdf)
- Cross-check with the military standard: key echo 0.1 to 0.2 s, display response not more than 100 ms, feedback required when response exceeds 1.0 s (see section 1). [extract] — [MIL-STD-1472G](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf)

### Inferences (testable design implications)
- **Three budgets, written into the test suite.** (a) Typing, cursor movement, pane focus change: under 100 ms. (b) Commit a row, run a command, re-render preview and table: under 1 s, with no spinner needed. (c) Import, export, bulk operations: progress shown within 1 s, percent or count if over about 10 s, and cancellable. Test: automated timing on the lowest-spec target machine with a large realistic data set; fail the build on regression.
- **Preview must not block typing.** Test: with preview rendering artificially slowed to 2 s, keystroke echo in the form stays under 100 ms.
- **Echo the interpreted command, not just the typed one.** Test: after an abbreviated command, the output line shows the full command as understood and its effect (for example rows changed), so a misread abbreviation is caught immediately.

### Gaps
- Miller's original paper was not retrieved; the per-transaction limits he lists are known here only through secondary sources.
- Shneiderman's finding that faster response can raise error rates in some tasks is recalled, not verified.

---

## Cross-cutting note for the report writer
- Points with support from three or more independent traditions (strongest candidates for firm recommendations): explicit commit plus immediate accept/reject feedback (Smith & Mosier, MIL-STD-1472, NUREG-0700); colour reserved for exceptions and never the sole code (ISA-101/ASM, Airbus, FAA); consistent procedures over context-dependent shortcuts (Smith & Mosier, Wickens' consistency principle as recalled, ASM); visible mode and target of action (Sarter & Woods, NUREG soft controls); sub-second response with progress beyond 1 s (MIL-STD-1472, Miller/Nielsen).
- Weakest-sourced areas in these notes: MIL-STD-1472H clause text, ISA-101 clause text, Endsley and Wickens full lists, Boeing philosophy, sterile cockpit, ecological interface design, MIL-HDBK-759. These should be either verified against the primary documents or presented as commonly reported rather than quoted.
- To close the gaps, these hosts need to be allowed in the session's network settings: hcibib.org, hf.tc.faa.gov, colorusage.arc.nasa.gov, www.dote.osd.mil, process.honeywell.com (and likely www.nrc.gov, apps.dtic.mil, everyspec.com, ntrs.nasa.gov, which were not attempted after the first failures).
