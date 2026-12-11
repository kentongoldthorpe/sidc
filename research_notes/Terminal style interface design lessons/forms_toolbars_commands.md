# Forms, toolbars, action selectors, command palettes and command grammars

Research notes for a keyboard-and-form-driven data-entry web app (four fixed panes: entry form, preview, sheet, terminal; a top bar with a sheet selector and about eight action buttons).

**Method caveat for the report writer.** In this session, direct page fetches were blocked by the network allowlist (nngroup.com, uxmatters.com, lukew.com, w3.org and baymard.com all failed to resolve). Everything below comes from web-search result summaries and snippets of the cited pages, not from reading the full pages. Numbers are reported as the search summaries gave them. Where a figure reached me only through a secondary source, I say so. Evidence type is tagged on each finding: **[controlled study]**, **[usability testing, qualitative]**, **[telemetry]**, **[guidance]** (practitioner or vendor guideline) or **[opinion]**.

---

## 1. Buttons versus a dropdown/select for a small set of frequent actions

### Takeaway
The evidence runs against moving frequent actions behind a selector: hiding controls measurably lowers discovery and use, and every major guideline says overflow menus are for secondary, infrequent actions only. No controlled study compares "eight buttons" with "one action select" directly, so the verdict rests on adjacent studies (hidden navigation, menu vs toolbar vs shortcut efficiency) plus consistent guidance.

### Cited Findings
- **[controlled study]** NN/g (Pernice and Budiu, study run December 2015): 179 participants, six websites, desktop and smartphone. Hiding the main navigation "nearly halves discoverability", lengthens task time and raises perceived difficulty. The penalty was larger on desktop than on phones. When navigation is hidden, people are less likely to use it and use it later in the task. — [NN/g, Hamburger Menus and Hidden Navigation Hurt UX Metrics](https://www.nngroup.com/articles/hamburger-menus/); [NN/g methodology page](https://www.nngroup.com/articles/hidden-navigation-methodology/); [NN/g video summary](https://www.nngroup.com/videos/hamburger-menus/)
- A secondary write-up reports the drop as "20%" rather than "almost half". The two figures conflict, and I could not read the primary article to resolve it; quote the NN/g wording with that caveat. — [Smart Insights](https://www.smartinsights.com/digital-marketing-strategy/are-hamburger-menus-hidden-navigation-good-for-ux/)
- **[guidance]** NN/g on contextual and overflow menus: "Users are less likely to find or use actions hidden in contextual menus, especially if they are expecting those actions to be visible by default. Burying key actions frustrates users who perform the task frequently." Hidden menus should be for secondary actions, should group actions that belong to the same object, and the same actions should be reachable another way. — [NN/g, Contextual Menus guidelines](https://www.nngroup.com/articles/contextual-menus-guidelines/)
- **[usability testing]** NN/g found kebab (vertical dots) and meatball (horizontal dots) icons were generally recognised as "more options" on both mobile and desktop, provided they follow its guidelines. So a "More" overflow is recognisable; the cost is the extra step and lower use, not confusion about the icon. — [NN/g, Overflow Menu Icons video](https://www.nngroup.com/videos/overflow-menu-icons/)
- **[guidance]** NN/g on dropdown lists: for few options, prefer controls that expose every choice at once and need one click (radio buttons for values); what counts as "few" depends on context. A glossary summarising NN/g separates dropdown *menus* (commands) from dropdown *lists* (one value for a form field). — [NN/g, Dropdown list](https://nngroup.com/articles/dropdown-list); [NN/g, Drop-down menus](https://www.nngroup.com/articles/drop-down-menus/)
- **[guidance]** GOV.UK Design System: the select "should only be used as a last resort in public-facing services because research shows that some users find selects very difficult to use". Observed problems (reported by the UK Parliament design system, citing GOV.UK research): users could not close the select, tried to type into it, and confused focused items with selected items. — [GOV.UK Design System, Select](https://design-system.service.gov.uk/components/select); [UK Parliament design system, Select](https://designsystem.parliament.uk/forms/select/)
- **[guidance]** Baymard advises against drop-downs with fewer than about 5 or more than about 10 options (numbers illustrative; scoped to e-commerce checkout). Large drop-downs are hard to scan and cause selection errors. — [Baymard, Drop-down usability](https://baymard.com/blog/drop-down-usability)
- **[guidance]** Other thresholds vary: Alberta government uses a dropdown only for 7 or more options; UCL suggests 5 to 15 items. — [Alberta.ca, Drop-down list](https://alberta.ca/drop-down-list); [UCL design system, Dropdown](https://www.ucl.ac.uk/brand-and-experience/experience/ucl-design-system/components/dropdown)
- **[controlled study, reported via citing papers]** Lane, Napier, Peres and Sandor (2005), "Hidden Costs of Graphical User Interfaces", International Journal of Human-Computer Interaction 18(2), 133-144: once learned, drop-down menus are less efficient than icon toolbars, and toolbars are less efficient than keyboard shortcuts; visible menus and toolbars are easier to learn than shortcuts, and many users never make the transition. — [dblp record](https://dblp.uni-trier.de/rec/journals/ijhci/LaneNPS05.html); summary of the result in [ShoCons paper, SciTePress 2019](https://www.scitepress.org/Papers/2019/84945/84945.pdf)
- **[guidance]** NN/g on split buttons: a label part triggers a default action and an arrow part opens related alternatives. Use them only when a strong default exists ("if users only notice the default option, will that serve the majority of situations?"); the label must name the default command, not a category. Vendor systems add: 1 to 4 close variants; unrelated actions belong in a menu, not a split button. — [NN/g, Split buttons](https://www.nngroup.com/articles/split-buttons/); [Vercel Geist, Split button](https://vercel.com/geist/split-button); [Vonage Vivid, Split button](https://vivid.vonage.com/components/split-button/guidelines/)
- **[guidance]** Priority+ pattern (named by Michael Scharnagl, popularised by Brad Frost): show the most important items, put the rest behind a "more" link; as the viewport narrows, the lowest-priority items move behind "more". Frost was initially sceptical but endorses it for the visibility it keeps; the cost is that the designer must rank the items. — [Brad Frost, Revisiting the Priority+ pattern](https://bradfrost.com/blog/post/revisiting-the-priority-pattern/); [Brad Frost, Complex navigation patterns](https://bradfrost.com/blog/post/complex-navigation-patterns-for-responsive-design/)
- **[guidance]** Singapore government design system: "Surface the most-used row action directly, hiding it behind the menu adds an extra step." — [SGDS, Overflow menu](https://designsystem.tech.gov.sg/components/overflow-menu)

### Inferences
- Click arithmetic for the proposal (my calculation, not from a source). Today, "Add row" costs one click on a visible target. With an action selector it costs at least: open the select, pick the action, then confirm with a Go button, so three clicks; more if a dynamic option selector appears. If the select fires on change with no Go button, it drops to two clicks but then a mis-pick executes immediately, which is dangerous for Delete row and Discard edits.
- A select also shows only one action name at a time. The other seven are invisible until opened, which is the "out of sight" condition the NN/g study measured. The app's actions are few (about eight) and several are frequent (Add row, Move up, Move down, Undo), which is the case all the guidance says should stay visible.
- Repeated actions suffer most. Moving a row up five places is five clicks today. With a select, the action must stay selected and a Go button pressed five times, or the select reopened each time.
- The app already has a hidden-but-complete route to every action: the terminal with tab completion. A second hidden route (a select) duplicates the terminal's weakness without the terminal's speed. The button bar is the only place where the actions are visible at a glance.
- The real problems reported (wrapping in narrow windows, long travel in wide windows) are layout problems that the Priority+ / overflow pattern and grouping address directly, without hiding the frequent actions.

**Design implication (testable).** Keep the three to five most frequent actions as visible buttons at every width; collapse only the lowest-priority ones into a "More" menu as the bar narrows, so the bar never wraps. Test: at the narrowest supported width, the bar occupies exactly one line and Add row, Undo and Check and apply are still one click. Compare time for "add a row, move it up three places" against a prototype of the selector design; the prediction from the evidence is that the selector is slower and produces more wrong-action errors.

### Gaps
- No controlled study was found that compares a short button row with a single action select for commands. The verdict is extrapolated from navigation studies and from the menu/toolbar/shortcut efficiency paper.
- The Lane et al. (2005) paper was not read; sample size and effect sizes are not in these notes.
- The exact NN/g discoverability percentages (desktop vs mobile) could not be retrieved; only "nearly halves" is confirmed, with a conflicting "20%" in a secondary source.
- Not verified this session: WCAG success criterion 3.2.2 (On Input), which from general knowledge discourages a select that triggers a change of context as soon as a value is chosen. The report writer should check it before citing; it bears on whether an action select may fire without a Go button.

---

## 2. Toolbar design: grouping, ordering, destructive actions, overflow, ribbon research, contextual toolbars

### Takeaway
Platform guidance converges on the same recipe: one-line toolbar, items ordered and retained by frequency, automatic overflow into a "More" menu from the least important end, a few must-keep items pinned, and a single Tab stop with arrow-key movement inside. Microsoft's Office telemetry shows command use is extremely skewed, which is the factual basis for prioritising; its Mini Toolbar shows the complementary fix for long pointer travel, which is to put the few most-used commands next to the selection.

### Cited Findings
- **[telemetry]** Jensen Harris (Microsoft Office): in Word 2003, Paste alone was more than 11% of all command use and more than twice the second entry (Save); the top five commands together were about 32% of all command use. Data scale: 1.2 billion Office 2003 sessions; 352 million command-bar clicks in Word over 90 days. Many people click the toolbar Paste button even though the shortcut is faster. — [Harris, No Distaste for Paste (Why the UI, Part 7)](https://learn.microsoft.com/es-es/archive/blogs/jensenh/no-distaste-for-paste-why-the-ui-part-7); [Harris, Beyond Menus and Toolbars slides, Dec 2005](https://www.slideshare.net/slideshow/jensen-harris-beyond-menus-and-toolbars-in-microsoft-office/3554)
- **[telemetry]** Command use follows a curve: a few commands take most clicks and the tail is long and flat (the spread between commands ranked 100 and 400 is about the same as between ranks 1 and 11). — [Harris, Grading on the Curve (Why the UI, Part 8)](https://learn.microsoft.com/en-us/archive/blogs/jensenh/grading-on-the-curve-why-the-ui-part-8); [Harris, No Distaste for Paste](https://learn.microsoft.com/es-es/archive/blogs/jensenh/no-distaste-for-paste-why-the-ui-part-7)
- **[design rationale, vendor]** Harris on Fitts' law: "the Ribbon is designed to increase W [target width]; the Mini Toolbar is designed to reduce A [distance]". The Mini Toolbar appears next to the cursor on selection and carries only "the absolute most frequently-used commands"; the full set stays in the Ribbon. Larger, higher-resolution screens made pointer trips to the top of the window longer. — [Harris, Giving You Fitts](https://learn.microsoft.com/ja-jp/archive/blogs/jensenh/giving-you-fitts); [Harris, Lingering Around](https://learn.microsoft.com/en-nz/archive/blogs/jensenh/lingering-around)
- **[guidance]** Apple HIG, toolbars: "define which items move to the overflow menu as the toolbar becomes narrower"; the system adds the overflow menu automatically; "don't add an overflow menu manually, and avoid layouts that cause toolbar items to overflow by default"; put less important actions in a More menu. On macOS, centre items collapse into overflow as the window shrinks while trailing-end items "remain visible at all window sizes". Related items can be grouped; all items should share one visual style. (Wording taken from mirrors of the HIG; check the live page.) — [Apple HIG, Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars.md)
- **[guidance]** Material Design, top app bar: actions move into the overflow menu from right to left "making the most-used action the last to be moved"; static menus put the most frequently used items at the top. Older Android guidance used the FIT test (Frequent, Important, Typical) to decide what stays in the bar. — [Material, App bars: top](https://material.io/components/app-bars-top); [Android, Add and handle actions](https://developer.android.com/training/appbar/actions); [archived Android action bar pattern](https://webarchive.library.unt.edu/web/20160706060903mp_/http://developer.android.com/design/patterns/actionbar.html)
- **[guidance]** Microsoft Fluent CommandBar: keep the far (right) side to 2 or 3 items; commands go into overflow where text labels can be shown. Fluent's overflow component removes items from the end by default and lets items be marked as pinned (never overflow) or given a priority. — [Fluent UI React CommandBar overview](https://cdn.jsdelivr.net/npm/@fluentui/react-examples@8.34.4/src/react/CommandBar/docs/CommandBarOverview.md); [Microsoft CoreAI design system, Overflow](https://microsoft.github.io/coreai-design-system/components/Overflow/); [Windows command bar](https://learn.microsoft.com/en-us/windows/apps/design/controls/command-bar)
- **[guidance]** WAI-ARIA Authoring Practices, toolbar pattern: the toolbar is one Tab stop; arrow keys move focus among its controls (roving tabindex: one item has tabindex 0, the rest -1); in multi-row toolbars Left and Right may wrap between rows; "where discoverability of a function is crucial, making disabled controls focusable may help screen reader users notice them" (use aria-disabled rather than the disabled attribute). MDN adds: avoid controls inside a toolbar that themselves need arrow keys, or put the unavoidable one last. — [W3C APG, Toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/); [MDN, ARIA toolbar role](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles/toolbar_role); [Chrome developers, Build a toolbar](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/toolbar)
- **[guidance]** PatternFly and SAP both publish overflow-menu patterns with the same priority rule (secondary actions overflow first). — [PatternFly, Overflow menu](https://patternfly.org/components/overflow-menu/design-guidelines); [SAP Fiori top app bar](https://www.sap.com/design-system/fiori-design-android/v26-4/components/m3-standard-components/top-app-bar/usage)

### Inferences
- The app's bar mixes three kinds of control: a scope selector (sheet), row actions that need a selected row (Delete, Move up, Move down), and sheet-level commit actions (Undo, Discard edits, Check and apply, the checkbox). Grouping them by kind, with the destructive pair (Delete row, Discard edits) separated from their neighbours, follows the grouping guidance and reduces slips between adjacent Move and Delete buttons.
- Because the WAI-ARIA toolbar is a single Tab stop with arrow-key movement, a proper toolbar costs a keyboard user one Tab to cross, however many buttons it holds. That removes the "eight Tab stops before the form" cost without removing any button. MDN's caution matters here: the sheet `<select>` uses arrow keys itself, so it should sit outside the toolbar (or last in it).
- "Long horizontal distance in wide windows" is a Fitts' distance problem. The Office answer was not to hide commands but to bring the most frequent ones next to the selection (Mini Toolbar). The equivalent here is to cap the bar's width and left-align it, and/or to put Delete / Move up / Move down on or beside the selected row in the sheet pane.
- Harris's skew data suggests the app's eight actions are also unequal in use. The priority order should be measured, not guessed; a click counter per action is cheap.

**Design implication (testable).** Render the bar as `role="toolbar"` with roving tabindex, three visual groups (row actions; history; commit), a maximum width, and Priority+ overflow that removes items from the lowest-priority end, with Check and apply pinned. Tests: (a) Tab from the sheet selector reaches the entry form in at most two presses; (b) at any window width from the minimum to the maximum the bar is one line; (c) in a wide window, the pointer distance from a selected sheet row to Delete / Move is no more than the row's own width if row-adjacent actions are added.

### Gaps
- The APG's own text on how many controls justify a toolbar (I recall "three or more") was not confirmed by the search; treat as unverified.
- No independent evaluation of the Mini Toolbar or the Ribbon was retrieved; the rationale is Microsoft's own account.
- Icon plus label versus label only: no study was retrieved this session. Fluent's remark that overflow is "where text labels can be shown" is the only related point found. For eight actions with a specialist audience, labels (with optional icons) are the safe reading, but this is not sourced here.
- Contextual tabs in the Ribbon (tabs that appear only when a given object is selected) were not covered by the retrieved snippets.

---

## 3. Cascading/dependent selects, progressive disclosure, wizard versus all-at-once

### Takeaway
Progressive disclosure is supported for hiding *rarely used* features, not frequent ones, and it only works when the split between primary and secondary is right. Step-by-step (wizard, "staged disclosure") designs are recommended for novices and infrequent tasks and are described as too limiting for experts. A cascade of selects for everyday row actions is a wizard applied to the most frequent, expert task in the app, which is the opposite of where the guidance places it.

### Cited Findings
- **[guidance]** Nielsen: "Progressive disclosure defers advanced or rarely used features to a secondary screen, making applications easier to learn and less error-prone." Two things must be right: the split between initial and secondary features, and an obvious path from primary to secondary. — [NN/g, Progressive disclosure](https://nngroup.com/articles/progressive-disclosure/); [NN/g video](https://www.nngroup.com/videos/progressive-disclosure/)
- **[guidance]** Nielsen distinguishes progressive disclosure (core first, secondary hidden) from staged disclosure (features shown in task order, one step at a time; the wizard). — [NN/g, Progressive disclosure](https://nngroup.com/articles/progressive-disclosure/); [IxDF encyclopedia entry](https://ixdf.org/encyclopedia/progressive_disclosure.html)
- **[controlled study, reported by NN/g]** "Training wheels" interface research: people performed better on advanced features when first limited to a smaller core set. — [NN/g, Training wheels user interface](https://www.nngroup.com/articles/training-wheels-user-interface/)
- **[guidance]** NN/g on wizards: a step-by-step process where later steps may depend on earlier input; use "for novice users or infrequent processes (e.g., configuration or setup)"; a wizard that suits an amateur "would be too limiting for a professional"; tell users how many steps there are. — [NN/g, Wizards](https://www.nngroup.com/articles/wizards/)
- **[usability testing]** Baymard: long Country and State drop-downs "consistently show usability issues" in its testing; numeric drop-downs (dates, quantities) do not show the same problems. — [Baymard, Custom drop-downs cause issues](https://baymard.com/blog/custom-dropdowns-cause-issues); [Baymard, Drop-down usability](https://baymard.com/blog/drop-down-usability)
- **[guidance]** GOV.UK: ask a question (radios) instead of using a select where possible. — [GOV.UK Design System, Select](https://design-system.service.gov.uk/components/select)

### Inferences
- The proposal's dynamic option selectors are staged disclosure: the second control does not exist until the first is set. Costs that follow from the cited guidance: the layout shifts as controls appear (the bar's height changes and pushes the panes), the user cannot see what arguments an action needs until it is chosen, and state lingers (a half-built "Delete row" left in the selector is a mode).
- Most of the app's actions take no argument beyond "the selected row" (Add, Delete, Move up, Move down, Undo, Discard, Check and apply). A verb + arguments builder is machinery for a case that rarely arises here. Where an argument is needed (for example "Move to position N" or "Add N rows"), a split button or a small popover on that one button supplies it without restructuring the bar.
- Progressive disclosure is a good fit for something else in the app: rarely used actions and settings (the checkbox option, bulk operations) can live in the "More" menu.

**Design implication (testable).** Do not use dependent selects for row actions. If an action needs one argument, attach it to that action's button (split button with a default, or a popover with one field and Enter to confirm). Test: no control in the top bar appears, disappears or moves as a result of choosing another control's value; the bar height is constant.

### Gaps
- No study was found that measures error rates for dependent (cascading) dropdowns specifically. "Dependent dropdowns are error-prone" is widely asserted, but I found no number or primary test protocol; Baymard's detail is behind its paywall.
- GOV.UK's "one thing per page" pattern was not retrieved; in any case it targets infrequent public users, not expert repeat entry.

---

## 4. Command palettes

### Takeaway
A command palette is a well-established practitioner pattern for apps with a keyboard-first audience: one shortcut from anywhere, fuzzy search over every command, and each result showing its direct shortcut so the palette teaches users to stop needing it. The evidence is practitioner write-ups and product documentation, not controlled studies. In this app the terminal with tab completion already is the palette; the gap is that it does not teach shortcuts or accept fuzzy matches.

### Cited Findings
- **[guidance, vendor]** Superhuman: the palette must be reachable from anywhere with the same shortcut; pick a shortcut that is simple, memorable and does not clash with typing; "your command palette must be the one place where users can find every command". — [Superhuman, How to build a remarkable command palette](https://blog.superhuman.com/how-to-build-a-remarkable-command-palette/)
- **[product documentation]** Superhuman shows each command's shortcut letter at the right of the result row and tells users to then "hit the shortcut from anywhere" instead of opening the palette, so the palette is explicitly a shortcut-teaching device. — [Superhuman help, Shortcuts and Cmd+K](https://help.superhuman.com/article/478-superhuman-command)
- **[guidance, vendor]** Retool's write-up of designing its palette treats it as a power-user feature. A vendor article notes that a main challenge is making users aware the palette exists. — [Retool, Designing the command palette](https://retool.com/blog/designing-the-command-palette); [Command AI, Command palette past, present and future](https://command.ai/blog/command-palette-past-present-and-future)
- **[history, secondary]** The pattern is traced to Spotlight, Sublime Text's command palette and Vim's command mode, and was popularised by VS Code, Superhuman and Linear; Linear's Cmd/Ctrl+K groups commands by context. — [Tech Inch, The history of command palettes](https://techinch.com/blog/the-history-of-command-palettes); [Blake Crosley, Linear design guide](https://blakecrosley.com/guides/design/linear)
- **[controlled study, via citing papers]** The underlying efficiency ordering (shortcuts faster than toolbars, toolbars faster than menus) and the finding that users often fail to move from visible controls to shortcuts come from Lane et al. (2005). Later research (for example ShoCons) studies showing shortcuts on toolbar buttons to encourage the transition. — [dblp, Lane et al. 2005](https://dblp.uni-trier.de/rec/journals/ijhci/LaneNPS05.html); [ShoCons, SciTePress 2019](https://www.scitepress.org/Papers/2019/84945/84945.pdf)

### Inferences
- A palette is itself hidden, so it does not replace visible buttons for discoverability; it complements them. The combination with the best support in these notes is: visible buttons for the frequent few, each showing its shortcut and its terminal verb in the tooltip or label; a palette or terminal for everything.
- The owner's wish to "mirror the terminal's verb + arguments" is better met by making the buttons teach the terminal (hover or focus shows the equivalent command; clicking a button echoes the command into the terminal history) than by rebuilding the terminal out of selects.
- A separate Ctrl+K palette may be redundant with the terminal pane. A cheaper step is to give the terminal a global focus shortcut, fuzzy completion, and shortcut hints beside completions.

**Design implication (testable).** Every toolbar button shows its keyboard shortcut and its terminal command; activating a button writes the equivalent command line into the terminal's history. Test: after a fixed number of sessions, measure the share of actions issued by shortcut or terminal versus button clicks; the share should rise if the hints teach.

### Gaps
- No controlled study of command palettes (speed, error rate, learning) was found. Claims about Superhuman's and Linear's speed are vendor statements.
- Linear's own design blog posts and VS Code's UX guidelines for the command palette were not retrieved; the Linear points come from third-party summaries.

---

## 5. Command grammars: noun-verb versus verb-noun

### Takeaway
The theoretical and practitioner consensus favours object-first (select the row, then choose the action) because it avoids a pending-command mode and lets the user see the target before acting. Verb-first is accepted where a tool stays armed for repeated use (painting palettes) and in typed command lines. The app's current buttons are already noun-verb (select row, press Delete); the proposed action selector would switch the GUI to verb-first and introduce a mode.

### Cited Findings
- **[theory/opinion, influential]** Raskin, The Humane Interface (2000): an action can be sequenced verb then noun or noun then verb; noun-verb is "inherently less modal", since the user normally selects content before acting and attention returns to content afterwards. Mode errors follow from the user's single locus of attention; quasimodes (held keys) do not cause them. — [O'Reilly preview, The Humane Interface, section 3-3](https://www.oreilly.com/library/view/humane-interface-the/0201379376/0201379376_ch03lev1sec3.html); [section 3-2, Modes](https://www.oreilly.com/library/view/humane-interface-the/0201379376/0201379376_ch03lev1sec2.html)
- **[counterpoint]** For tool palettes in painting programs, verb-noun is the accepted norm and is described as more effective. — [UBC CS544 course notes](https://www.cs.ubc.ca/~cs544/Fall2002/544_human_abilities_information_processing.pdf)
- **[theory]** Shneiderman's direct manipulation: visible objects of interest; rapid, reversible, incremental actions; direct action on the object instead of command syntax. The object-action ordering (select the object, then the action) is the form associated with it; if the result is unwanted, the user reverses it. — [Shneiderman 1983, Direct manipulation](https://www.cl.cam.ac.uk/~pr10/iui/shneiderman83.pdf); [UMD course page on the object-action interface model](https://www.cs.umd.edu/class/fall2002/cmsc838s/tichi/oai.html)
- **[product documentation]** Bloomberg Terminal is noun-first: ticker, market sector key, function mnemonic, then GO (for example `BUD <EQUITY> DES <GO>`; mnemonics are two or three letters). — [NYPL Bloomberg guide](https://libguides.nypl.org/BloombergTerminal/basics); [Yale Bloomberg basics](https://guides.library.yale.edu/Bloomberg_Basics)
- **[design rationale, practitioner]** Vim is verb-first (operator then motion: `dw`, `ci"`). Kakoune reverses this to selection-first; the stated benefit is that the selection is visible before the change, whereas in Vim the command is typed "blind". Kakoune's own FAQ says its paradigm is "based on selections first". These are design arguments, partly promotional, not measurements. — [Kakoune design document](https://www.github.com/mawww/kakoune/blob/master/doc/design.asciidoc); [Why Kakoune](https://kakoune.org/why-kakoune/why-kakoune.html); [Hacker News discussion](https://news.ycombinator.com/item?id=37525310)

### Inferences
- In the proposal, choosing "Delete row" in the action selector and then picking the row or pressing Go is verb-noun with a persistent mode: the selector continues to say "Delete row" after use. A user who looks away and returns may fire the armed action. Raskin's analysis predicts mode errors here; with destructive verbs the cost is high.
- A typed command line is a special case: the whole sentence is visible and editable before Enter, so verb-first (`delete 5`) is safe there. A GUI built from selects does not inherit that safety unless it also shows the whole sentence and requires an explicit confirm, at which point it is slower than both the button and the terminal.
- Keeping the GUI noun-verb (selected row, then button) and the terminal verb-noun is not an inconsistency to fix; each grammar suits its medium. What should be consistent is vocabulary: the same verbs on buttons, in the terminal and in shortcuts.

**Design implication (testable).** Keep row actions object-first: the selected row is always visibly marked in the sheet, and action buttons act on it at once with Undo available. No control in the bar should hold a pending action. Test: there is no state in which the same key or click has a different effect depending on a previously chosen action.

### Gaps
- I found no controlled experiment that measures error rates for noun-verb versus verb-noun in GUIs. The preference rests on Raskin's and Shneiderman's arguments and on practice.
- Emacs conventions and general CLI argument-order conventions were not covered by the retrieved sources.
- Whether Shneiderman himself named the "object-action interface model" was not confirmed from a primary source.

---

## 6. Form design evidence

### Takeaway
The best-supported form findings are: follow the Bargas-Avila guideline set (a controlled study showed 78% versus 42% first-try submissions), use one column, keep visible labels outside the fields, and validate inline after the user leaves a field. Label alignment is less settled than is usually claimed: Penzo's often-quoted eye-tracking numbers favour top labels, but a later study found right-aligned labels fastest and the original test was informal.

### Cited Findings
**Label placement**
- **[eye-tracking, informal]** Penzo (2006, UXmatters): top-aligned labels let users take in label and field in one eye movement; label-to-field saccade about 50 ms for top labels, 170 to 240 ms for right-aligned, about 500 ms for left-aligned. The 50 ms and 170 to 240 ms figures reached me through secondary summaries; the 500 ms figure appears in the UXmatters excerpt. — [Penzo, Label placement in forms, UXmatters](https://www.uxmatters.com/mt/archives/2006/07/label-placement-in-forms.php); [Wufoo summary](https://wufoo.com/blog/label-placement-above-is-faster-than-side)
- **[critique]** Caroline Jarrett notes Penzo himself said "our ad-hoc test setup didn't resemble real-world conditions" and that the test used only simple, familiar labels. — [Jarrett, Label placement in forms: what's best?](https://www.effortmark.co.uk/label-placement-forms-whats-best/)
- **[controlled study, small sample]** Das, McEwan and Douglas (2008, NordiCHI), "Using eye-tracking to evaluate label alignment in online forms": only alignment varied; right-aligned labels had the shortest mean completion times, then top-aligned, then left-aligned; the authors say this "unexpectedly contradict[s] Wroblewski" and recommend right alignment, at least for forms with multiple columns. Left-aligned needed more fixations. — [Edinburgh Napier repository record](https://www.napier.ac.uk/research-and-innovation/research-search/outputs/using-eye-tracking-to-evaluate-label-alignment-in-online-forms); [paper PDF](https://napier-repository.worktribe.com/OutputFile/232504)

**Guideline sets**
- **[literature-derived guidelines]** Bargas-Avila, Brenzikofer, Roth, Tuch, Orsini and Opwis (2010): 20 guidelines for usable web forms covering form content, layout, input types, error handling and submission. — [Google Research PDF](https://research.google.com/pubs/archive/41438.pdf)
- **[controlled study]** Seckler, Heinz, Bargas-Avila, Opwis and Tuch (CHI 2014): original versus guideline-improved versions of real registration forms, eye tracking, N = 65. Improved forms gave faster completion, fewer submission attempts, fewer eye movements and higher satisfaction. NN/g reports the figures as 78% one-try submissions on compliant forms versus 42% on violating forms. Guidelines users found most valuable: state format requirements before submission; do not clear fields after an error; put error messages next to the field; labels above fields improved scanning. — [Google Research publication page](https://research.google/pubs/designing-usable-web-forms-empirical-evaluation-of-web-form-improvement-guidelines/); [Google Research blog](https://research.google/blog/simple-is-better-making-your-web-forms-easy-to-use-pays-off/); [NN/g, Web form design](https://nngroup.com/articles/web-form-design/)
- Sample-size note: the CHI abstract says N = 65; an earlier version describes n = 23. — [Seckler et al. PDF](https://research.google.com/pubs/archive/42513.pdf); [earlier version](https://core.ac.uk/download/33298401.pdf)

**Columns**
- **[controlled study, practitioner-run]** CXL Institute (2016): 702 participants, desktop only, same questions in two layouts; the single-column form was completed about 15.4 seconds faster on average (significant at 95%; a second write-up says 15.5 s, with the single-column mean at 102.3 s). One form only. — [CXL, Form field usability study](https://conversionxl.com/research-study/form-field-usability/); [CXL, Form design principles](https://cxl.com/blog/form-design/); [Speero write-up](https://speero.com/post/form-field-usability-should-you-use-single-or-multi-column-forms-original-research)
- **[usability testing, qualitative]** Baymard: multi-column forms led a subgroup of participants to skip required fields or fill in irrelevant ones; single-column produced fewer skipped fields, misread fields and errors. 16% of benchmarked e-commerce sites use extensive multi-column forms. Two or three closely related inputs on one line (for example card expiry and security code) caused no problems. — [Baymard, Avoid multi-column forms](https://baymard.com/blog/avoid-multi-column-forms)

**Inline validation**
- **[controlled study, small]** Wroblewski with Etre (2009): 22 participants, six versions of a registration form. The best inline-validation version versus validate-on-submit: 22% more successful completions, 22% fewer errors, 42% shorter completion time, 31% higher satisfaction. Not independently replicated as far as I found. — [A List Apart, Inline validation in web forms](https://alistapart.com/article/inline-validation-in-web-forms/); [Baymard, Inline form validation](https://baymard.com/blog/inline-form-validation)
- **[opinion]** A counter-view argues that validating while the user is still typing causes more errors and that messages after leaving the field or on submit work better. — [UX Movement](https://uxmovement.medium.com/why-users-make-more-errors-with-instant-inline-validation-945aaf4c370a)

**Placeholders, selects, autocomplete**
- **[usability testing]** NN/g: "placeholders in form fields often hurt usability more than help it"; the hint vanishes when typing starts, straining short-term memory; eye tracking showed users are more likely to skip fields that contain placeholder text; keep labels and essential hints visible outside the field. The strain is smaller on one- or two-field forms. — [NN/g, Placeholders in form fields are harmful](https://www.nngroup.com/articles/form-design-placeholders/); [Deque, The problem with placeholders](https://www.deque.com/blog/accessible-forms-the-problem-with-placeholders/)
- **[guidance]** NN/g: a well-configured text input is "faster, less error-prone, and more accessible than a dropdown" for values the user already knows. — [NN/g, Dropdown list](https://nngroup.com/articles/dropdown-list)
- **[usability testing]** Baymard on autocomplete: let arrow keys cycle (loop) through suggestions and copy the highlighted suggestion into the field so it can be edited; too many suggestions cause choice paralysis. 80% of e-commerce sites offer autocomplete, 19% do it well; 58% fail the copy-to-field guideline. (Findings are from search boxes, not data-entry comboboxes.) — [Baymard, Autocomplete design](https://baymard.com/blog/autocomplete-design); [Baymard, Copy search suggestion to search field](https://baymard.com/blog/copy-search-suggestion-to-search-field)

**High-volume keyboard data entry**
- **[guidelines compilation]** Smith and Mosier (1986), Guidelines for Designing User Interface Software (MITRE, ESD-TR-86-278): data-entry section calls for consistent label wording, consistent label placement relative to fields and consistent field demarcation; entry may be deferred "pending an explicit ENTER action". — [Smith and Mosier, section 1, Data entry](https://hcibib.org/sam/1.html); [full PDF](https://www.comp.nus.edu.sg/~cs3283/ftp/guidelines.pdf)
- **[guidelines compilation]** US Research-Based Web Design and Usability Guidelines, chapter 13 (citing Smith and Mosier): require as few entries as possible; place the cursor in the first entry field automatically; minimise use of the Shift key. — [usability.gov guidelines, chapter 13 (archived)](https://webarchive.library.unt.edu/eot2008/20080916111221/http:/usability.gov/pdfs/chapter13.pdf)
- **[product practice]** Dedicated data-entry tools let Enter as well as Tab advance to the next field: CDC Epi Info ("use the Tab or Enter key to move to the next field"); FileMaker lets the designer choose Tab, Return or Enter per field; accounting packages offer an "Enter moves between fields" setting. — [CDC Epi Info user guide](https://cdc.gov/epiinfo/user-guide/enter-data/how-to-enter-data-in-a-form.html); [Claris FileMaker, Exiting a field](https://help.claris.com/archive/help/16/fmp/en/FMP_Help/exiting-a-field.html); [Thomson Reuters, Use Enter to move between fields](https://www.thomsonreuters.com/en-us/help/planner-cs/program-basics/use-enter-to-move-between-fields)

### Inferences
- For label position, the defensible claim is "top or right-aligned, not left-aligned with a ragged gap": both eye-tracking studies agree left-aligned is slowest; they disagree on top versus right. In a narrow fixed pane, top labels also save horizontal space and never truncate.
- The Seckler result (78% versus 42%) is for the guideline set as a whole on registration forms filled once by the public. It supports adopting the set but does not isolate any one guideline, and the app's users are repeat experts.
- For repeat entry, the practice of dedicated data-entry tools points to Enter-to-advance, automatic focus on the first field, defaults carried from the previous row, and no Shift-heavy input. None of this is backed by a number in these notes.
- The entry form's comboboxes should follow the autocomplete findings: arrow keys loop, the highlighted option is copied into the field, typing filters, and the list is short.

**Design implication (testable).** Single-column entry form; visible labels above (or right-aligned beside) each field; no placeholder-only hints; format examples shown as persistent help text; validate on leaving a field and show the message next to it without clearing the value; Enter moves to the next field and Enter on the last field commits the row and returns focus to the first field. Tests: a full row can be entered and committed without the mouse and without Shift; a field left with an invalid value shows its message beside the field and keeps the value; keystrokes per row are counted and tracked across releases.

### Gaps
- Luke Wroblewski's book and site (lukew.com) could not be reached; his points on field length as an affordance and on help-text placement are not sourced here. From general knowledge the field-length point is in "Web Form Design" (2008), but it is unverified in this session.
- The full list of the 20 Bargas-Avila guidelines was not retrieved; Table 1 of the Seckler PDF reproduces it.
- Smith and Mosier's exact wording on Tab versus Enter and on automatic tabbing between fields was not retrieved; the hcibib.org copy of section 1 holds it.
- GOV.UK Design System research is aimed at infrequent public users; I found nothing from it on heads-down expert entry.
- No study was found on `<datalist>` or combobox usability for data entry specifically.

---

## 7. Spreadsheet-style grid entry versus form entry for bulk tabular data

### Takeaway
Evidence is thin. I found no controlled comparison of form view against grid view for speed or error rate. The solid findings concern verification method, not layout: double entry cuts errors far more than visual checking, which is barely better than single entry.

### Cited Findings
- **[controlled study]** Barchard and Pace (UNLV; published in Computers in Human Behavior, 2011): 145 participants entering data in Excel. Visual checking produced 2958% more errors than double entry (roughly 28 to 30 times as many) and was not significantly better than single entry. Double entry was more accurate overall and for four of six data types. A 197-person follow-up reached similar conclusions. — [Barchard and Pace abstract](https://online210.psych.wisc.edu/wp-content/uploads/PSY-210_Unit_Materials/PSY-210_Unit05_Materials/Barchard_abstract_CHB_2011.pdf); [UNLV conference poster](https://img.faculty.unlv.edu/lab/conference-presentations/Conference%20Posters%205/Better%20Data%20Entry%20APA%202008.pdf)
- **[study, medical records]** One comparison found double entry reduced errors only from 22 to 19 per 10,000 fields against single entry, so the benefit varies by setting. — [PMC article PMC2409998](https://pmc.ncbi.nlm.nih.gov/articles/PMC2409998)
- **[setup detail]** In the Barchard studies the spreadsheet compared two entry columns for mismatches and flagged out-of-range values automatically, which is automated checking at entry time. — [UNLV poster](https://img.faculty.unlv.edu/lab/wp-content/uploads/2019/11/WPA-Data-Entry-Poster-21-april-13-2009-secured.pdf)

### Inferences
- Since visual checking is weak, the app's preview pane should not be relied on as the error check. Automated range and format checks at entry, and the existing "Check and apply" step, are where errors will be caught.
- Lacking layout evidence, keeping both form and sheet panes (as the app does) is reasonable: the form gives per-field labels, validation and help; the sheet gives overview, row selection and reordering. Which is faster for bulk entry in this app is an empirical question the owner can answer with a timing test.

**Design implication (testable).** Run range and format checks on every field at entry and mark failing cells in the sheet; do not depend on the user spotting errors in the preview. Test: seed known bad values and confirm each is flagged before "Check and apply"; time entry of the same 20 rows through the form and through direct sheet editing and compare speed and error counts.

### Gaps
- No controlled study comparing spreadsheet-grid entry with form entry was found. EpiData-versus-Excel comparisons exist in the epidemiology literature from general knowledge, but none surfaced in this search and I cannot cite one.
- Timing data for double entry was only asserted in a blog, not in the studies retrieved.

---

## 8. Verdict: the "action selector + dynamic option selectors" proposal versus the alternatives

### Takeaway
The evidence does not support the proposal. It fixes the wrapping problem by hiding all eight actions, adds at least one or two clicks to every action, introduces a pending-action mode that includes destructive verbs, and applies a wizard to the app's most frequent expert task. A grouped, prioritised one-line toolbar with overflow fixes the same layout problems while keeping frequent actions visible; row-adjacent actions fix the wide-window distance; the terminal (improved as a palette) already provides the verb + arguments model.

### Cited Findings
- Hidden controls roughly halve discovery and are used less and later (179 participants). — [NN/g, Hamburger menus](https://www.nngroup.com/articles/hamburger-menus/)
- Key actions buried in menus frustrate frequent users; overflow is for secondary actions. — [NN/g, Contextual menus guidelines](https://www.nngroup.com/articles/contextual-menus-guidelines/)
- Menus are slower than toolbars, which are slower than shortcuts, once learned. — [Lane et al. 2005, dblp](https://dblp.uni-trier.de/rec/journals/ijhci/LaneNPS05.html); [ShoCons summary](https://www.scitepress.org/Papers/2019/84945/84945.pdf)
- Some users find selects very difficult; treat as a last resort. — [GOV.UK Design System, Select](https://design-system.service.gov.uk/components/select)
- Wizards suit novices and infrequent processes and are too limiting for experts. — [NN/g, Wizards](https://www.nngroup.com/articles/wizards/)
- Noun-verb is less modal than verb-noun. — [Raskin, The Humane Interface, 3-3](https://www.oreilly.com/library/view/humane-interface-the/0201379376/0201379376_ch03lev1sec3.html)
- Apple, Material and Fluent all specify the same narrow-width behaviour: keep the most-used items, move the rest into a system "More" menu in priority order, never wrap. — [Apple HIG, Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars.md); [Material, App bars: top](https://material.io/components/app-bars-top); [Fluent overflow](https://microsoft.github.io/coreai-design-system/components/Overflow/)
- Bringing the few most-used commands next to the selection cuts pointer distance (Office Mini Toolbar rationale). — [Harris, Giving You Fitts](https://learn.microsoft.com/ja-jp/archive/blogs/jensenh/giving-you-fitts)
- A palette that shows shortcuts beside commands teaches the faster route. — [Superhuman help](https://help.superhuman.com/article/478-superhuman-command)

### Inferences
Ranking of the options against the two stated problems (wrap in narrow windows; long travel in wide windows) and against the evidence:

| Option | Narrow windows | Wide windows | Clicks for a frequent action | Visibility of actions | Mode / error risk | Evidence |
|---|---|---|---|---|---|---|
| A. Action selector + dynamic option selectors (proposal) | Solved | Solved | 2 to 3 or more | None until opened | Pending verb persists; destructive verbs one mis-pick away | Against (sections 1, 3, 5) |
| B. Grouped, prioritised one-line toolbar with "More" overflow | Solved (no wrap) | Solved if width is capped and left-aligned | 1 for frequent, 2 for overflowed | Frequent ones always visible | None added | For (sections 1, 2); this is the platform-standard answer |
| C. Row actions beside the selected row (Delete, Move up, Move down) | Takes them out of the bar | Shortest travel | 1 | Visible on the selected row | Low; object-first | For, by rationale (section 2); no independent study |
| D. Command palette / improved terminal | Not affected | Not affected | 0 clicks; a few keys | Hidden; needs hints | Low (whole command visible before Enter) | Practitioner evidence only (section 4); complements, does not replace, B |

Recommended combination: B as the base, C for the three row-scoped actions if the sheet pane has room, and D by upgrading the terminal (global focus key, fuzzy completion, shortcut hints) and by having each button display and echo its terminal command. The sheet selector stays a select, because choosing a sheet is choosing a value, which is what a select is for.

If the owner still wants to try the selector idea, the least harmful form is an *additional* compact mode for very narrow widths only, with a visible Go button, the action reset to a harmless default after each run, and Delete row and Discard edits requiring confirmation or being instantly undoable. It should be judged by the test below, not adopted on appearance.

**Design implication (testable).** Build B and a prototype of A and time five representative tasks with keyboard and with mouse: add three rows; move a row up four places; delete two non-adjacent rows; undo twice; check and apply. Record time, clicks or keystrokes, and wrong-action errors. Predicted result from the evidence: B (and C) are faster and produce fewer wrong actions; A wins only on vertical space used at narrow widths.

### Gaps
- No direct experiment on this exact trade-off exists in what I found; the verdict is a synthesis. The owner's own timing test is cheap and would be the first direct evidence.
- How often each of the eight actions is actually used in this app is unknown; the priority order for overflow should come from a usage count.
- All findings in these notes were taken from search summaries because full-page fetches were blocked; before publication, key numbers (NN/g hidden-navigation percentages, Penzo's saccade times, Seckler's 78% and 42%, Lane et al.'s ordering) should be checked against the primary pages.
