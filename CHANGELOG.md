# Changelog

All notable changes to FLODE are documented here. Every release since 3.0.0 builds on the one before, so each entry only lists what changed in it.

After 3.4.1, releases use calendar versions `YY.M.N` (year, month, number of the release in that month), e.g. `26.10.11`. They count as newer than every 3.x version, so updates through HACS work as before.

---

## [26.12.8] — 2026-12-22 — Watch it run, clean YAML

### Added
- **See the result of a run at its cards.** Under "Runs", every card the run reached now says how it went and how long it took, and the lines it came along are green. Point at a card, tap it or reach it by keyboard to see more: the value a condition compared, the error, the answer of an action, the settings with templates filled in. Long values are shortened, passwords and tokens hidden.
- **Run an automation and watch it.** "Runs" has a play button that runs the saved automation or script like Home Assistant's own "Run" (an automation's conditions at the top are skipped). A line under "Runs" says so where it applies, and also when you have unsaved changes, which it doesn't run. The cards light up as it goes, and the one it is waiting at pulses.
- **See where a connection can go.** While you drag a line, cards that take it show their input and the others step back. Over a card that doesn't, FLODE says why, for example that triggers have no input.
- **Remove FLODE leftovers from YAML.** The ⋮ menu on the start page (and ⌘K) finds automations and scripts that still carry a layout block of an earlier FLODE version or of C.A.F.E., moves the layout into FLODE's own file and removes only that block. Anything that saving would change beyond that is left alone, with the reason. Make a backup first: Home Assistant drops comments in the YAML when it saves.

### Changed
- **"Runs" says why a run didn't start.** When Home Assistant refuses one because the automation or script is still running, the list says so instead of just "Stopped".
- **A step's own name is the card's title.** A step you named in Home Assistant shows that name first, what it does stands below. Cards keep their size, steps without a name look as before, and "Card text like Home Assistant" is unchanged. Refs #46
- **The flow's name gets its own line in the toolbar.** In windows up to 1450 pixels, "Unsaved" and the last run now stand below the name instead of squeezing it to a few letters, and the buttons beside a card's name in the sidebar no longer cover it.
- **The layout is no longer in your automations.** Card positions, notes and colors now go into a file of FLODE's own instead of a `_flode_metadata` variable. Existing automations change with their next save, or all at once with the entry above. Until you restart Home Assistant after the update, FLODE saves as before.
- **Removing the integration deletes that file.** The README has a new section "Uninstall".

### Fixed
- **A change made in Home Assistant while FLODE is saving is noticed.** FLODE compares once more right before writing and asks again.
- **A new automation or a copy without an area stayed "Unsaved".** It was in Home Assistant, but FLODE showed "Area '' not found" and did not set its category and labels.
- **A flow with a loop could fail to open with an outdated layout.** Cards are now arranged anew instead of the error "Duplicate node IDs detected".

## [26.12.7] — 2026-12-22 — Find cards, lose nothing

### Added
- **Find a card in the open flow.** ⌘K / Ctrl+K now also searches the cards of the open automation or script, including those inside "Choose" and "If" blocks: by what they say, by the name you gave the step in Home Assistant, or by an entity in them. Picking one selects it and moves it into view. "Search and commands" in the ⋮ menu opens the same search on phones.
- **Arrow keys move between cards.** With a card focused, the arrow keys go to the nearest card in that direction. Enter opens the card and moves on into the editor, Esc at the top of the editor goes back to the card, Space only picks it.
- **A step's own name is read out.** The name given to a step in Home Assistant now shows in the card's tooltip and is read by screen readers.

### Changed
- **The flow's name stays visible on smaller screens.** In a window between about 1100 and 1450 pixels wide the toolbar buttons move closer together, so the name and "Unsaved" no longer disappear. Narrower windows show both in the tab, as before.

### Fixed
- **Saving kept too little of some steps.** These are now written back exactly as Home Assistant has them: notes and "continue on error" on "Define variables", notes on a conversation response, a conversation response that is cleared (`null`), and "wait for trigger" with a trigger FLODE can't show (it was dropped from the list).
- **Empty text was removed on saving.** `state: ""` in a condition, `to: ""` in a trigger or an empty MQTT payload changed what the automation reacts to, or Home Assistant refused to save it.
- **Editing or duplicating a step lost templates.** Action data given as one template, and an `enabled` given as a template, are kept.
- **The marked entry in ⌘K could leave the visible list.** The list now scrolls along with the arrow keys, and screen readers read the marked entry.
- **The right-click menu ignored the keyboard.** Its first entry is now focused, the arrow keys move through it, and Esc closes it.
- **Error messages are announced.** Screen readers now read a failed save or load as soon as it shows.

## [26.12.6] — 2026-12-20 — Cards by keyboard

### Added
- **Cards by keyboard.** Tab now moves from card to card on the canvas, Enter or Space opens the card in the editor, and a card outside the visible part moves into view. Screen readers read out what a card says and which one is picked. Delete on a card that isn't picked does nothing, so it can't remove a card out of sight. The shortcut overview (?) lists it.

### Changed
- **The setup dialog says where FLODE appears.** Adding FLODE now tells you that it handles automations and scripts and shows up in the sidebar for administrators, in every FLODE language.

## [26.12.5] — 2026-12-20 — Switches read aloud

### Fixed
- **Screen readers didn't hear whether a toolbar switch is on.** The minimap, Home Assistant card text, runs and AI switches, and the YAML switch in the sidebar, now say "pressed" or "not pressed"; before, only their colour showed it.

## [26.12.4] — 2026-12-20 — Direct links to a flow, colours for screen readers

### Added
- **Direct links to a flow.** `/flode?entity_id=automation.kitchen_lights` or `/flode?entity_id=script.good_morning` opens that diagram straight away and selects the Automations or Scripts list on its own, from a dashboard button, a table, a notification or a bookmark. An entity FLODE can't open (unknown, or a YAML-only automation) gets a short note on the start page. Links with `search` keep working as before. Refs #47

### Fixed
- **Screen readers read the colour swatches in English.** The colours of notes, frames and tinted cards now have names in every FLODE language, the current one is announced as selected, and hovering a swatch shows its name.
- **Adding FLODE in Simplified Chinese showed English**, and trying to add it a second time gave no text. The setup dialog now speaks Simplified Chinese and says that FLODE only needs to be added once.

## [26.12.3] — 2026-12-11 — Every node id works

### Fixed
- **A flow with a node id like `__proto__` lost that node when it was turned into YAML.** Such ids are now handled like any other.

### Changed
- Updated build and test dependencies (`tar`, `ws`, `minimatch`) to versions without known security advisories. None of them is part of the released panel.

## [26.12.2] — 2026-12-04 — Areas and labels saved reliably

### Fixed
- **An area, category or label changed while FLODE was saving got lost.** It now stays unsaved and is written with the next save.

## [26.12.1] — 2026-12-04 — Save as blueprint

### Added
- **Save as blueprint** (⋮ menu). FLODE lists the values of a flow (entities, areas, durations, numbers …); you tick what should be adjustable, give it a label, and Home Assistant gets a blueprint. An entity used in several places becomes one input, and FLODE says so when it is also named in a template, where it stays fixed. Works for automations and scripts.
- **Change the inputs of blueprint automations and scripts.** They used to open read-only; now their inputs stand in the sidebar with Home Assistant's own fields, the cards follow, and saving writes only the inputs, name and description. The steps still belong to the blueprint.

## [26.11.5] — 2026-11-30 — Triggers in order, safer saving

### Fixed
- **Triggers were stacked bottom to top in the left to right layout.** With several triggers feeding a Choose, the first trigger ended up at the bottom, while the Choose options read 1, 2, 3 from top to bottom, so the two columns ran against each other. When FLODE lays out a flow (opening an automation without saved positions, or "Tidy up"), cards next to each other now keep the order of the automation in both directions: the triggers read top to bottom as in the triggers list and the native editor. Flows with saved positions keep them until you tidy them up. Refs #45
- **Saving no longer goes ahead when FLODE can't read what Home Assistant has stored.** Before writing, FLODE checks that it doesn't overwrite a blueprint automation or a script in `scripts.yaml`; if that check failed because of a server error or a lost connection, it saved anyway. Now it stops and says so, and only a flow Home Assistant really doesn't have counts as new.

### Changed
- **Updated zod to 4.6** (security advisory GHSA-mrhx-c7xc-m3w5), plus the build and test tools.

## [26.11.4] — 2026-11-14 — Lossless saving, readable flows, faster

### Fixed
- **Conditions written as `and:` / `or:` / `not:` were lost on save.** Top-level conditions in Home Assistant's short form (`- or: [...]`, also with an `alias`) were dropped when FLODE opened the automation, so after saving it ran without them. They now stay exactly as written.
- **Text that looks like a number became a number.** Values such as `"1_000"` or `"2026_11_14"` were turned into numbers when a flow was opened or a script saved. They now stay strings.
- **A nested trigger list** (`- triggers: [...]` inside `triggers:`) no longer gets a `trigger: state` added.
- **Conditions of an automation without actions** stay under `conditions:` instead of moving into `actions:`.
- **`delay: 5`** is saved as written instead of being rewritten to `delay: {seconds: 5}`.
- **Top-level keys FLODE doesn't know** (for example ones a newer Home Assistant adds) are kept on save.
- **Choose options with a template as their condition** (`conditions: "{{ … }}"`) are read correctly.
- **Pasting YAML with `!secret`, `!input` or `!include`** now says why it can't be imported instead of a bare YAML error.
- **A blueprint automation became editable after reloading the page**, and the "parts not recognised" notice disappeared after a reload. Both are remembered with the tab now.
- **A new script could overwrite one in `scripts.yaml`** that had no entity in Home Assistant (a broken or removed one). New script ids now skip those.
- **⌘S / Ctrl+S during a save or with a dialog open** no longer opens the browser's "Save page as".
- **A step added from the toolbar** no longer lands on top of a card inside an expanded block.
- **If Home Assistant refused to look up renamed scripts**, FLODE asked again on every state change; it now waits a minute.
- **`hide_entity` was lost on save** for automations that still carry it.
- **Flows remembered in open tabs from an older FLODE** are read from Home Assistant again after an update, so they no longer keep a state that an older version read wrongly.
- **The YAML view** puts quotes around text Home Assistant would read as a date or number (`2026-11-14`, `0o17`, `1e3`), so copying it into Home Assistant keeps it text.

### Changed
- **FLODE loads faster.** Its files are minified and shipped pre-compressed (gzip and Brotli), so opening the panel transfers about a quarter of the data it did.
- **Faster with large flows.** The layout engine loads only when a flow needs arranging, a flow without stored positions is arranged once instead of twice, and dragging cards or state changes in Home Assistant no longer recompute every card.
- **Flows open readable on the desktop.** A larger automation used to open zoomed out so far that only icons showed; it now opens at a readable size starting at its trigger. "Fit view" still shows the whole flow.

---

## [26.11.3] — 2026-11-13 — Loops in a frame, if conditions expanded

Reported by jlpnea ([#43](https://github.com/SH1FT-W/flode/issues/43), [#44](https://github.com/SH1FT-W/flode/issues/44)).

### Added
- **The steps of a loop stand in a frame** ([#44](https://github.com/SH1FT-W/flode/issues/44)). A dashed frame around the steps of a `repeat` sets them apart from the steps after the loop, which used to look like one chain. The frame is named after the loop with FLODE's text, for example "For each item · {{ all_devices }}", so the list of a `for_each` shows also with "Card text like Home Assistant". A loop inside a loop gets its own frame.

### Changed
- **The sidebar opens the conditions of an `if` block** ([#43](https://github.com/SH1FT-W/flode/issues/43)). Home Assistant shows them collapsed, with only a generic line such as "If a template renders true"; FLODE now expands them when the block is selected, so the template itself is visible.
- **Top to bottom, an action's detail gets two lines** ([#43](https://github.com/SH1FT-W/flode/issues/43)). In a vertical flow a card has room for three lines of text. An action's title mostly repeats the kind of step shown above it, so it now takes one line and the detail (for example a notification's title and message) two. If blocks, conditions and triggers keep two lines for their title, since that is where they say what they check.

---

## [26.11.2] — 2026-11-12 — Steps of a repeat drawn, templates on if cards

Reported by jlpnea ([#42](https://github.com/SH1FT-W/flode/issues/42), [#43](https://github.com/SH1FT-W/flode/issues/43)).

### Added
- **Steps inside a repeat are drawn** ([#42](https://github.com/SH1FT-W/flode/issues/42)). Every kind of `repeat` (`for_each`, `count`, `while`, `until`) now shows its steps as cards after the block, also when it is nested in another block. They can be edited and added to like the steps of an `if`. What follows the block stays connected, since a loop may run zero times.
- **The list of a `for_each` is named on the card** with FLODE's card text.

### Changed
- **`if` cards show their template** ([#43](https://github.com/SH1FT-W/flode/issues/43)). With FLODE's card text, a template condition shows the template itself instead of "Template is true". "Card text like Home Assistant" stays as it is: it shows Home Assistant's own wording, which does not include the condition.

---

## [26.11.1] — 2026-11-05 — Simplified Chinese

Contributed by wzr-china ([#41](https://github.com/SH1FT-W/flode/pull/41)).

### Added
- **Simplified Chinese.** FLODE's interface, card texts and the dependency map now also come in Simplified Chinese, translated by wzr-china. FLODE picks it when your Home Assistant profile is set to Simplified Chinese (`zh-Hans`, also `zh`, `zh-CN`, `zh-SG`). Traditional Chinese (`zh-Hant`, Taiwan, Hong Kong) keeps showing English; every other language works as before.

---

## [26.10.18] — 2026-10-31 — Conditions as in Home Assistant

Reported by jlpnea ([#40](https://github.com/SH1FT-W/flode/issues/40)).

### Changed
- **No "No" output where Home Assistant has no else** ([#40](https://github.com/SH1FT-W/flode/issues/40)). A condition right after the triggers (the automation's `conditions:`, also several in a row through Yes) and a condition step among the actions now have one output only. Home Assistant stops the run there when the condition is false; there is no else to connect. Connecting No used to move the condition silently out of `conditions:` into an `if` among the actions, so the automation counted as triggered every time. Flows that already have something on No keep both outputs. For an else, use the If-then block.
- **Theme backgrounds behind the panel.** FLODE's panel no longer paints its own background, so the theme background Home Assistant draws behind all panels from 2026.11 on shows through, like on HA's own pages. The canvas keeps its own background. Older Home Assistant versions look as before.

### Tested with Home Assistant 2026.11 beta
- The full release gate ran against 2026.11.0b2: all green. Card texts in Home Assistant's own words are shorter there ("Turn on light" instead of "The action 'Turn on light' …"); that comes from Home Assistant.
- New in 2026.11: `exclude:` in a target and "Is not" in the state trigger (`not_from` / `not_to`) are kept unchanged when FLODE saves.

---

## [26.10.17] — 2026-10-23 — Parallel branches, notes, colours and lines

Contributions and reports by Bram ([#37](https://github.com/SH1FT-W/flode/issues/37)), JoHeyr ([#39](https://github.com/SH1FT-W/flode/issues/39)), jlpnea ([#38](https://github.com/SH1FT-W/flode/issues/38)), Bart ([#26](https://github.com/SH1FT-W/flode/issues/26)) and Daniel-wendan ([#28](https://github.com/SH1FT-W/flode/issues/28)).

### Added
- **Parallel actions as cards of their own** ([#39](https://github.com/SH1FT-W/flode/issues/39)). A `parallel` block gets one output per action ("Parallel 1", "Parallel 2" …), each action is drawn as its own card in its own lane, and the lanes meet again at the next step, like the branches of Choose and If-then. A `sequence` inside the block becomes a chain of cards. Adding a step after a single action turns it into a `sequence`; removing the last step of a lane removes that lane. Runs mark the cards that ran. The saved YAML is still a plain `parallel`.
- **Notes, frames and multi-select** ([#37](https://github.com/SH1FT-W/flode/issues/37), built by Bram). Right-click the empty canvas to add a note or a titled frame; a frame takes the cards inside along when it is moved. Shift + drag selects several cards and notes, Shift-click adds, ⌘/Ctrl-click takes out; the selection moves, copies, switches on/off or deletes together. Saved in `_flode_metadata` only.
- **Colour cards** ([#28](https://github.com/SH1FT-W/flode/issues/28)). Right-click a card → "Colour card" (or "Colour cards" for a selection): the card is tinted in one of the six note colours or any colour from the wheel, "No colour" takes it off. Works for cards inside branches too. Saved in `_flode_metadata.card_colors`.
- **Lay lines yourself** ([#28](https://github.com/SH1FT-W/flode/issues/28)). Click a connection and drag the faint point in its middle: the line gets a bend and runs at right angles through it (along the flow out of the card, across to the bend, along into the next card). Every run gets its own point for the next bend; double-click removes a bend, right-click → "Remove bends" removes all of them, "Tidy up" lays every line itself again. Bends of a line between two selected cards move with the selection. Saved in `_flode_metadata.line_bends`.
- **Side panel only for a selection** ([#28](https://github.com/SH1FT-W/flode/issues/28)): a setting (right-click the empty canvas or ⌘K) that hides the side panel while nothing is picked, so the canvas gets the full width.
- **Seven languages.** Dutch, French, Spanish, Italian and Portuguese join German and English; FLODE follows the language of the Home Assistant profile.

### Changed
- **Building blocks in indigo** ([#28](https://github.com/SH1FT-W/flode/issues/28)). If-then, Choose, Parallel, Repeat and Sequence cards are indigo instead of the actions' green, so they stand out.
- **A single target by name** ([#26](https://github.com/SH1FT-W/flode/issues/26)). A step aimed at exactly one device or area shows its name ("Smartphone Bart") instead of "1 device".
- **Home Assistant wording without the eyebrow** ([#26](https://github.com/SH1FT-W/flode/issues/26)). With the card text in HA's own words, the small type line above it is left out; HA's sentence already says it.
- **A stop ends its branch** ([#38](https://github.com/SH1FT-W/flode/issues/38)). A stop card nothing follows has no line leading on and no "+" after it; it says "Ends here", or "Ends with an error" with `error: true`. Inside a branch it is labelled like on the main line.
- Dutch wording: "Actie" instead of "Dienst", "Selectie omkaderen". "Kiezen" and "Tracering" stay, as Home Assistant uses them.

### Fixed
- **Lines after nested blocks.** Blocks nested in each other at the end of a branch (an If-then holding a Choose, say) each put their "+" half a gap further out, until the line to the next card had to run back around it. The "+" now stay clear of the next card at any depth.
- Shift/Ctrl-click on a card inside a branch keeps the current selection.

---

## [26.10.16] — 2026-10-17 — Or branches, loops, verbatim triggers

### Fixed
- **Or conditions with a shared No path.** Several conditions whose Yes outputs meet still become one `if` with `condition: or`. When their No outputs meet on a card too, that card is now the `else` of the block instead of being dropped; when only the No outputs meet, the steps go into `else` (they used to land in `then`, right after the trigger). After `then` and `else` the flow continues once, at the meeting point. The start and the middle of a flow follow the same rule; the middle no longer writes a `parallel` with one `if` per condition plus another `if`, which ran the opposite branch twice. A No output on only one of the conditions is not an `or`; the state machine writes that flow.
- **Drawn loops.** A loop back from a condition's No output (`until`) keeps the condition's alias, as `while` did. A loop back from the Yes output of a condition without a counter (`< N` in its template) is written as `until` with the negated condition, instead of a `repeat` with `count:` and no value, which Home Assistant rejects. The counter cards stay ordinary steps before and inside the loop.
- **Triggers FLODE cannot model stay verbatim.** A trigger outside FLODE's schema (an `offset` written as a mapping of strings, an MQTT `payload: true`, `from`/`to` as mappings with `attribute`) no longer stops the automation from opening. It is kept as it is, with its type and alias on the card, handed to HA's editor as the original and written back unchanged, like a condition FLODE does not know.
- **The name on open is the alias of the configuration**, not the entity's friendly name. After a rename in the entity registry the two differ, and the first save from FLODE overwrote the alias. Automations and scripts alike.
- **Card ids stay unique** when several cards are added or copied within one millisecond. Before, two cards could share an id and the flow could not be saved ("duplicate node IDs"). Edge ids are unique the same way, and the structure check now rejects a duplicate edge id.
- **A trigger card cannot be pasted into a script** any more (⌘V or the context menu), and a hint says why. Before, the card landed in the script tab and the save dropped the triggers without a word. The add menu never offered triggers in scripts.
- **YAML is read with Home Assistant's rules** (YAML 1.1 like PyYAML, without timestamps) when an automation or script is opened: a date with time stays text instead of becoming `2026-10-01T10:00:00.000Z`, `yes` and `no` become booleans. Pasting and the AI assistant already read this way.
- **Errors while a save is prepared** (HA's name dialog) are shown like any other save error instead of staying unhandled.
- The default branch of the state machine writes `action:` instead of the old `service:` key.

### Website
- The project page uses the shared SH1FT-W design (`theme/v1`): glass navigation, light and dark mode, language switch. Content, colours and pictures are FLODE's own, the look is unchanged.

---

## [26.10.15] — 2026-10-17 — Run this card

Suggested by Bart ([#35](https://github.com/SH1FT-W/flode/issues/35)).

### Added
- **"Run this card"** next to "Run from here" in the card menu, in ⌘K and in the editor: runs one step for real in Home Assistant (through HA's `execute_script`, like "Run from here"), without everything after it. A condition card runs as a single condition step. Works for steps inside an If-then or Choose branch too, where "Run from here" is not possible because a branch step has no connections of its own. Triggers have no step to run and get no entry. The run is listed under "Runs" like a "Run from here" run, with only that card marked.

---

## [26.10.14] — 2026-10-17 — Cards keep their place

### Fixed
- **Cards after a drawn condition kept their place.** A condition card with a Yes and a No path is saved as an `if` block, and its Yes/No steps become branch cards. On the next open, FLODE handed out card ids in the order they were saved, so the cards after the new block took a neighbour's old position. The saved layout now records which card each step came from (`_flode_metadata.steps`): the block takes the condition's id and place, the cards after it stay where they were. Layouts saved by older versions open as before.

---

## [26.10.13] — 2026-10-16 — Lines and shortcut hints

Reports by Bart ([#31](https://github.com/SH1FT-W/flode/issues/31), [#32](https://github.com/SH1FT-W/flode/issues/32)).

### Fixed
- **Lines to a moved branch step** ([#31](https://github.com/SH1FT-W/flode/issues/31)): the line from a branch output to the first step of that branch kept a bend on the row where the step was laid out. With the step dragged up or down, the line climbed to the old row first and dropped back to the card. The bend now follows the step to its row, in left-to-right and top-to-bottom flows.
- **Shortcut hints in menus** ([#32](https://github.com/SH1FT-W/flode/issues/32)): "Backspace" next to "Delete connection" read like a second menu entry on Windows and Android, where the key has no symbol. Menus on touch screens show no keyboard shortcuts any more, and on the desktop the hints are smaller and greyer than the entry.

---

## [26.10.12] — 2026-10-16 — Dragging into a branch

Report by Bart ([#36](https://github.com/SH1FT-W/flode/issues/36)).

### Fixed
- **A connection dragged from a branch** ([#36](https://github.com/SH1FT-W/flode/issues/36)): dragging from a branch output of a choose or if block, or from one of the branch's cards, onto a free card now pulls that card into the branch, at the place where the "+" adds a step (a plain chain of cards after it comes along). Before, FLODE read the drag as "after the whole block" and drew a line from every branch to the card. Dropping on the empty canvas adds the new step into the branch too. A card something else leads to, or a chain that forks, stays where it is.

---

## [26.10.11] — 2026-10-16 — Phones, connections, branch steps

The first calendar version (see above). Reports by Bart ([#31](https://github.com/SH1FT-W/flode/issues/31), [#32](https://github.com/SH1FT-W/flode/issues/32), [#33](https://github.com/SH1FT-W/flode/issues/33), [#34](https://github.com/SH1FT-W/flode/issues/34), [#35](https://github.com/SH1FT-W/flode/issues/35)).

### Added
- **Press and hold on a card or a connection** ([#32](https://github.com/SH1FT-W/flode/issues/32)) opens just its menu on touch screens; the properties sheet stays closed and the card is not picked. FLODE measures the hold itself, so it works on the iPhone too, which reports no long press.
- **Menu on a connection** ([#34](https://github.com/SH1FT-W/flode/issues/34)): right-click or hold on a connection offers "Delete connection" (the Delete key worked before, but nothing showed it).
- **"Disconnect" on a step inside a branch** ([#35](https://github.com/SH1FT-W/flode/issues/35)): the step leaves its if or choose branch and stays as a card of its own where it was, to be connected again.

### Fixed
- **Lines to a step left of or above its block** ([#31](https://github.com/SH1FT-W/flode/issues/31)) no longer hook back through the cards: they run out past the "+", across the gap beside the cards and back into the input, with rounded corners. Top to bottom alike.
- **Picking a connection** ([#34](https://github.com/SH1FT-W/flode/issues/34)) works when the hand moves a pixel between press and release. Lines into and between a branch's steps are not connections of their own and no longer show a pointer.
- **"Last run" in the toolbar** ([#33](https://github.com/SH1FT-W/flode/issues/33)) keeps its icon whole when the header gets tight; only the text gives way.

---

## [3.4.1] — 2026-10-15 — Branch steps, dragging, block ends

Fixes reported by Bart ([#30](https://github.com/SH1FT-W/flode/issues/30), [#31](https://github.com/SH1FT-W/flode/issues/31)).

### Fixed
- **Right-click on a step inside a branch** ([#30](https://github.com/SH1FT-W/flode/issues/30)) opens its card menu (copy, duplicate, enable/disable, delete) instead of the canvas menu. The disable shortcut works on these steps too.
- **Dragging a card** ([#31](https://github.com/SH1FT-W/flode/issues/31)) no longer makes it jump back for a moment when Home Assistant sends an update, for example while the automation runs.
- **Lines into a moved branch step** ([#31](https://github.com/SH1FT-W/flode/issues/31)) curve straight into it: no hook down to the input, no detour to its old place, and the arrow points into the card.

### Changed
- **The end of a block** that nothing follows ([#31](https://github.com/SH1FT-W/flode/issues/31)) no longer shows dashed lines and an extra "+". A step after the whole block is connected from a branch's last card, as before 3.4.0.

---

## [3.4.0] — 2026-10-15 — Top to bottom flows, insert in between

Flows can now run top to bottom ([#29](https://github.com/SH1FT-W/flode/issues/29)), the "+" asks where a new step goes, and blocks at the end of a flow can be continued. Tested in four review rounds on desktop, phone and tablet.

### Added
- **Top to bottom flows** ([#29](https://github.com/SH1FT-W/flode/issues/29)): every flow runs left to right or top to bottom. The arrow next to "Tidy up" turns it (on a phone in the ⋮ menu), the direction is saved with the flow, and the setting "Open flows top to bottom by default" opens every flow that way. Branches, outputs, lines and the "+" buttons follow the direction.
- **In between or in parallel**: a "+" on an output that already leads on asks whether the new step goes in between or in parallel. On a trigger it offers a condition or an action in between; with several triggers the step comes after all triggers leading there.
- **"+" after a block**: an if or choose block at the end of the flow (or of a branch) gets a "+" for the next step after all its branches.
- **Many triggers** stand in rows of four when the flow runs top to bottom, their lines meet above the first step.

### Changed
- **Tidy up** keeps room for expanded blocks, so branches no longer land on cards beside them. Top to bottom, Yes always stays left of No.
- **Phone and tablet**: "+" buttons are easier to hit and never take the neighbouring output, a tablet opens flows at a readable zoom, a tall flow starts at its triggers, tidying up shows an "Undo" button, and the toolbar fades at its edge when it scrolls.
- **Menus at a card or "+"** close with Esc, when zooming or panning, and when the flow changes.
- **Output names** top to bottom show an option's alias, or its number when there are many.

### Fixed
- **Editing a card as YAML in the side panel** is no longer lost.
- **Delete** removes the picked card even after a toolbar button was clicked.
- **A delay given as a plain number** (`delay: 3`) is shown as "3 seconds" in branches too.
- **An assistant change** made while the flow changed is applied to the current flow instead of being dropped.

---

## [3.3.0] — 2026-10-15 — Clearer errors, faster building, blueprints

After a full check-up and three rounds of user testing: many fixes, clearer save errors, smoother editing and better touch support.

### Added
- **Save errors point to the card**: when Home Assistant refuses to save, FLODE explains in plain words what is missing (in German or English), marks the card red and takes you there. Home Assistant's own message stays available below.
- **Blueprint automations open read-only** (C.A.F.E. [#19](https://github.com/FezVrasta/cafe-hass/issues/19)): the flow is shown with the automation's inputs filled in, with a note and an "Open in HA" button. FLODE never changes or saves them.
- **Automations without a trigger open** (C.A.F.E. [#248](https://github.com/FezVrasta/cafe-hass/issues/248)) and are saved back unchanged.
- **"Run from here" takes the last trigger along**: steps that use `trigger.…` get the trigger data of the automation's last run. "Run from here" is also in the command palette (⌘K).
- **Changed in Home Assistant meanwhile?** Before saving over a version that was changed in Home Assistant, FLODE asks whether to load that version or overwrite it. A saved tab picks up such changes when the window gets focus again.

### Changed
- **Duplicate (⌘D) connects the copy**: the copy goes right behind the card, and what followed now follows the copy. Blocks with branches are no longer covered by their copy.
- **Copy, paste and duplicate work inside branches.**
- **"+" on a trigger** offers condition or action, and the new card is connected to the trigger. Cards added from the toolbar land next to the selected card and are brought into view.
- **Keyboard**: the block menu (⌘B), the template workshop (⌘J) and "Paste YAML" get the focus right away, ⌘↩ confirms, Esc closes the runs view. Typing in the template workshop no longer triggers Home Assistant shortcuts.
- **Phone and tablet**: bigger touch targets for "+" and connectors, the flow stays visible above the bottom sheet (runs, assistant), long flows start at the trigger, the add menu is no longer cut off on an iPad.
- **Accessibility**: condition outputs are labelled "Yes"/"No" (not only green/red), the toolbar focus ring uses the primary colour.
- **No internal ids** in the inspector header and in messages, the card's name is shown instead.
- **Typing in a card's form** is one undo step, not one per key.

### Fixed
- **New Home Assistant triggers and conditions** (like `motion.detected` or `sun.is_night`) show Home Assistant's form instead of only YAML.
- **A new "Delay"** is saved as 0:00:00 instead of an empty value Home Assistant refuses.
- **"Unsaved" goes away** when every change is undone.
- **The error bar belongs to its tab** and no longer stays when switching tabs.
- **Saving**: templated `data:`/`target:` are kept, flows with several triggers and their own conditions only run the fired trigger's steps, fan-out with a merge runs the merge step once, the state-machine way no longer loses steps, a new script is not saved twice, categories of scripts are set in the right place, a new webhook trigger gets its id.
- **Merging automations**: same trigger ids and renamed variables no longer mix up the two flows, the banner heading fits the kind of warnings.
- **Assistant**: taking over a draft keeps its name and mode.
- **Runs**: the path through a condition's "No" output is shown correctly.
- **Drafts** survive a crash with a second FLODE window open.
- **Safari**: shortcuts no longer act behind Home Assistant's add dialog.
- The release zip no longer contains source maps.

---

## [3.2.3] — 2026-10-14 — Fixes for the card text

A bug-fix release.

### Fixed
- **Card text like Home Assistant without console errors**: with the toggle on, the browser console no longer fills with errors. The hidden Home Assistant rows FLODE reads the text from now get Home Assistant's data like its own editor does. The card texts themselves don't change.
- **The flow's name stays readable in the editor header**: on narrower windows, "Last run" next to the name gives way first instead of squeezing the name down to its first letter.

---

## [3.2.2] — 2026-10-14 — Card text like Home Assistant

### Added
- **Card text like Home Assistant** ([#26](https://github.com/SH1FT-W/flode/issues/26)): a new toggle in the toolbar (and in the command palette) shows each card in the wording of Home Assistant's own automation editor, with the step's targets below. The text is read from Home Assistant itself, so it always matches the installed version. FLODE's own sentences stay the default; the choice is kept per browser.

### Changed
- **Calmer line breaks on cards**: titles split into two even lines instead of leaving a single word on the second one, a number stays together with its unit in the detail line, and zoomed out, words are no longer hyphenated.

---

## [3.2.1] — 2026-10-13 — Nested branches

### Added
- **Nested branches on the canvas** ([#27](https://github.com/SH1FT-W/flode/issues/27)): a "Choose" or "If-then" inside a branch of another block now gets its own named outputs and cards too, across any number of levels. "+", delete and the runs view work inside nested branches as well.
- **Move branch cards**: cards inside a branch can now be dragged one by one; a nested block takes its own branches along. The position is kept in FLODE's layout metadata, the saved actions stay a plain Home Assistant block. "Tidy up" puts all branch cards back in place.

### Changed
- **Cleaner lines for branches**: each branch now runs straight in its own lane up to the end of the block and only then turns to the next step. An empty "Default" or "Else" gets its own lane too, so lines no longer run behind the cards of other branches.

---

## [3.2.0] — 2026-10-13 — Branches on the canvas

### Added
- **Branches of "Choose" and "If-then" on the canvas** ([#27](https://github.com/SH1FT-W/flode/issues/27)): the block card now has one named output per option (plus "Default"), or "Then" and "Else". The steps of each branch are drawn as their own cards, and all branches meet again at the step after the block. Nothing changes in the YAML: the block is still saved as a plain Home Assistant `choose` / `if`.
- **Edit branch steps in place**: clicking a card in a branch opens Home Assistant's editor for that step; the sidebar shows where it sits ("Choose › Option 1 · step 2"). Delete removes it from its branch. The "+" on a branch adds a step there; on an empty "Default" or "Else" it creates that branch.
- **Runs show the branch taken**: in the runs view the steps of the branch that ran are marked, the other branches stay faded.

---

## [3.1.2] — 2026-10-12 — Templates inside blocks

A bug-fix release.

### Fixed
- **A template inside "Choose" no longer turns the whole block into YAML** ([#27](https://github.com/SH1FT-W/flode/issues/27)): an action with a template in its `action:` line, inside a branch or the default actions of a `choose` (or another block), switched the complete block in the sidebar to YAML. Now only that one action shows YAML with Home Assistant's hint, and the rest of the block stays a form, as in Home Assistant's own editor.

### Changed
- **"Flode" in the sidebar**: the panel's entry in the Home Assistant sidebar is now written "Flode" instead of "FLODE".

---

## [3.1.1] — 2026-10-07 — Ready for Home Assistant 2026.10

A bug-fix release for Home Assistant 2026.10.

### Fixed
- **"Triggered by" condition without an ID**: a condition written by hand in YAML as just `condition: trigger` (no `id` line) could not be edited in FLODE. Picking a trigger did nothing. Home Assistant 2026.10 accepts such a condition in its own editor, and FLODE now does the same: the pick is stored on the condition, the trigger gets its ID, and unticking removes both again.

### Changed
- **Checked against the final Home Assistant 2026.10**: the step details in the runs view now show the referenced triggers as chips, as in Home Assistant's own trace view. No change was needed for that; it comes with Home Assistant's own component.

---

## [3.1.0] — 2026-10-01 — Clearer cards

### Added
- **Home Assistant's icons on the cards** — the entity's own icon with its live state when a step is about one entity, otherwise HA's icon for the trigger, condition or action (as in Settings → Automations). Also in the inspector header.
- **Mistakes show up in red** — a step that calls an action Home Assistant doesn't have, or uses an entity that doesn't exist, gets a red border, and the line into it turns red. The card's tooltip says what's wrong. Templates are not checked, since what they read is only known at run time.
- **Readable when zoomed out** — below 60 % the cards show only icon, title and one line of what happens, in large type (for HA's newer triggers/conditions like "Light turned on" also that name); below 35 % just a large icon.

### Changed
- **Shorter card header** — only the kind ("Light", "State change"); the card's colour already says trigger, condition or action. The full "Action · Light" is in the tooltip.
- **The important part stays visible** — long entity names inside a sentence are shortened in the middle, so "Blok noord (w…(vermogen) above 10 W" keeps its comparison. Thresholds show the sensor's unit.
- **Field names as in Home Assistant** — "Brightness: 40 % · Transition: 2 seconds" instead of `brightness_pct: 40`. The detail line can use two lines.
- **Numbers and times follow your HA profile** — number format (e.g. "0,3") and 12/24-hour time as set under Profile.

### Fixed
- **"Triggered by" condition** — Home Assistant's form gets the automation's triggers from its editor, so in FLODE it only said there were no triggers. FLODE now hands it the flow's triggers. On HA 2026.10: pick the ones you want, and a trigger without an ID gets one (`generated-…`) — removed again when nothing uses it. *Fix* for triggers sharing an ID gives each its own and updates every condition that used it. Each pick is one undo step, also inside if/choose blocks.
- **Closing a tab on HA 2026.10** — "Don't save" in the unsaved-changes dialog left the tab open and the dialog hanging.

---

## [3.0.8] — 2026-09-30 — Nothing gets lost when saving

A bug-fix release. From this release on, tags and releases are just the number (`3.0.8`, no "v").

### Fixed
- **Conditions FLODE doesn't model are kept as written** — e.g. `weekday: mon`, a sun offset like `{minutes: -30}` or a numeric state were saved as an always-false template, so the automation stopped running. They're now saved exactly as written.
- **Template shorthand conditions** (`- "{{ … }}"`) were dropped when saving; with only a shorthand condition the automation didn't open at all.
- **Waits** — a single `wait_for_trigger` (not a list) disappeared, and a numeric `timeout` (also `0`) was dropped, so the wait never ended.
- **Mode and limits** — `max_exceeded` with a log level like `info` reset the mode to *single* and dropped `max`.
- **Flows with separate paths** lost `variables`, `max`, `initial_state`, `trace` and `trigger_variables`.
- **More kept fields** — `for: {days: …}` on triggers, `response_variable` on stop, `continue_on_error` / `event_data_template` on events.
- **Automations that didn't open** — triggers with number values (`to: 5`, MQTT `payload: 1`), a condition as the last step and a non-standard flow id now open and save.
- **Pasted or AI YAML** — unquoted dates stay text instead of shifting to UTC.
- **Edits made while saving** are no longer marked as saved; switching tabs mid-save reports the result on the right tab.
- **Assistant answers** stay with the flow that asked, even after switching tabs.
- **Double click** opens an automation only once.
- **Touch** — a cancelled drag no longer leaves the card out of place.
- The runs view no longer hangs on "Loading …" after renaming; "Copied" only shows when the clipboard took the text; the AI buttons stay through short connection drops; errors in *Run from here*, *Tidy up* and file import are reported instead of spinning.
- **Blueprint automations** show a clear "edit in Home Assistant" message.
- **A missing panel file** now shows as a setup error instead of a silently missing sidebar entry; reloading the integration no longer registers its files again.

### Changed
- **Only one FLODE entry** can be added (it never supported more).
- **Manual install** instructions now say to unzip `flode.zip`.

---

## [3.0.7] — 2026-09-28 — Clean scrolling and a progress dialog

### Fixed
- **Two scroll bars on the start page** — Home Assistant sized its table to the whole window, but FLODE's own header sits above it, so the page scrolled as well as the list and the two got in each other's way. Now only the list scrolls, with or without the filter pane.

### Added
- **Progress dialog when opening** — if opening an automation or script takes longer (large flows, a slow connection), a dialog shows the progress and the current step instead of a small "Loading …" line. Merging automations uses the same dialog. Quick loads don't show it at all.

### Changed
- **Screenshots in light and dark** — the README and website show every screenshot in both themes.

---

## [3.0.6] — 2026-09-27 — Sidebar rows stay open

A bug-fix release.

### Fixed
- **Expanded rows collapsed by themselves** — in the sidebar editor, a condition or action opened inside an if-then or choose block closed again after a moment, whenever Home Assistant reported a state change. It now stays open until you close it (#24).
- **Save dialog showed "New automation"** — a new automation or script that already had a name (from *Create with AI*, an import or the title bar) opened the save dialog with Home Assistant's default name. The dialog now shows the flow's name (#25).

---

## [3.0.5] — 2026-09-26 — Home Assistant's table on the start page

### Changed
- **Start page list is Home Assistant's own table** — the automation and script lists now use the same table as *Settings → Automations & Scenes*: filters (areas, devices, entities, labels, categories, blueprints), grouping, sorting, search, labels, the on/off switch, multi-select with bulk actions and the ⋮ menu per row. Filters and sorting are shared with Home Assistant's page. Clicking a row still opens the flow in FLODE. If a Home Assistant version can't provide the table, FLODE falls back to its own cards.
- **Merging automations** now picks via the table's select mode.
- **Start page uses the full width** and has a Home Assistant-style app bar at the top.

### Added
- **Welcome and "What's new" sheet** — on the first visit FLODE introduces itself; after every update it shows once what's new in that version, with a link to all changes.

### Fixed
- *Zusammenhänge* / *Dependencies* no longer shows its search field twice.

---

## [3.0.2] — 2026-09-26 — Works over plain http and without sidebar

A bug-fix release.

### Fixed
- **Home Assistant opened via `http://<ip>:8123`** — the browser only offers the ID generator FLODE used over HTTPS or on `localhost`. Over plain http, *Create with AI* closed its dialog after the AI had finished and showed the overview instead of the draft; *New*, *Duplicate*, *Save as copy* and merging automations failed the same way. FLODE now falls back to an ID generator that works everywhere.
- **Hidden sidebar** — with Home Assistant's sidebar hidden there was no way out of FLODE on a computer. The start page now shows Home Assistant's menu button (☰) then, just like Home Assistant's own pages.

---

## [3.0.1] — 2026-09-26 — Security updates

A maintenance release with no new features — it only updates dependencies with known security issues.

### Security
All 15 open security alerts are fixed:

| Package | Before → now | Used for |
|---|---|---|
| js-yaml | 4.3.0 → 4.3.2 | Editor (reading/writing YAML) |
| postcss | 8.5.16 → 8.5.28 | Build |
| tar | 7.5.19 → 7.5.22 | Build |
| brace-expansion | 5.0.6 → 5.0.12 | Build |
| ip-address | 10.2.0 → 10.7.2 | Build |
| vitest, @vitest/mocker | 4.1.9 → 4.1.11 | Tests |

- **Two text patterns hardened** — creating a card name while merging and reading the YAML out of an AI reply could become very slow on specially crafted input. Both are now fast whatever the input.

---

## [3.0.0] — 2026-09-26 — FLODE 3: built from Home Assistant's own parts

FLODE 3 is a new editor built entirely from Home Assistant's own elements — the same forms, dialogs, pickers and menus you know from *Settings → Automations & scenes*. The engine that reads and writes your automations is the same as in 2.x, so flows from 2.x open and save as before (and three old data-loss bugs are fixed, see below).

**Requires Home Assistant 2026.3 or newer.**

### Added
- **Home Assistant's own editors** — every trigger, condition and action is edited with Home Assistant's own editor, including *Add trigger / condition / action*, renaming (with area, category and labels), the mode dialog, the save dialog, *unsaved changes* and the script fields editor.
- **HA blocks stay blocks** — *If-then*, *Choose*, *Repeat*, *Parallel* and *Sequence* stay single cards edited with Home Assistant's nested editor instead of being taken apart into many cards.
- **Runs** — Home Assistant's own trace timeline, step details and logbook next to the canvas, with the path of a run drawn on the cards. *Run from here* shows its steps in the logbook too.
- **AI assistant in the editor** — ask about the open flow, let it find mistakes or suggest a better version; a proposed change is shown first and applied as one undoable step. *Create with AI* and *Explain a run* are still there.
- **Relations** — a third view next to automations and scripts: which automations react to what and switch what, chains between them, opposite control, self-triggering, missing entities, and *Where is … used?*.
- **Template workshop** (⌘J) — Jinja in Home Assistant's code editor, rendered live by Home Assistant with the result type, what it reacts to and optionally the variables of a real run.
- **Canvas** — right-click menus, a minimap, *Show YAML*, copy/paste/duplicate and enable/disable cards, dragging a connection into empty space adds a connected card there, and a keyboard-shortcut overview (`?`).
- **Import and export** — paste YAML, import/export FLODE files (JSON), *Save as copy*.
- **Phones** — two-row header with a swipeable tool strip, the side panels open as a bottom sheet and the selected card moves above it.
- **Warning when something isn't recognised** — if parts of an automation can't be read when it is opened, Home Assistant's warning box lists them, so nobody saves over something FLODE didn't understand.
- **New icon** and sidebar icon.

### Changed
- FLODE follows Home Assistant's language and theme — the separate language option and design switch are gone.
- *Merge* keeps each merged automation reacting only to its own triggers (trigger ids + a *triggered by* condition) and lays the result out right away.
- Loads faster: the editor engine is only downloaded when a flow is opened.

### Removed
- The React editor of FLODE 2.x, including the *simulation* (use real runs and *Run from here*), the problem list (Home Assistant's editors check each step; the rest is reported when saving) and multi-select/align.
- The `flode.report_import_issue` service (replaced by the warning in the editor).

### Fixed
- **`to: null` was lost on save** — a state trigger with `to: null` (only real state changes, not attribute changes) lost that line when saved with FLODE, so the automation also fired on attribute changes.
- **`initial_state: true` was lost on save**, which changed how the automation behaves after a restart.
- **A delay written as a plain number** (`delay: 5`, seconds) came back empty.
- **Merge** ran every merged automation on every trigger.

---

## [2.2.0] — 2026-09-23 — Scripts, tabs, run from here

### Added
- **Scripts** — open, edit, create and save Home Assistant scripts, not just automations. The start screen has an *Automations | Scripts* switch; script cards show whether a script is running and have a *Run* button. A script starts at a **script start** node that holds its **input fields** (variable, label, description, required, input type via Home Assistant's own selector picker, default value). *Run* asks for the fields with Home Assistant's own inputs, prefilled with the defaults. The YAML tab shows the script config HA stores. Scripts offer no trigger block; a deleted script start can be added back from the block library or the empty canvas. Upstream C.A.F.E. #100.
- **Tabs** — several automations and scripts open at once. Opening one that's already open switches to its tab; each tab keeps its own undo history and view; unsaved changes show as a dot and are asked about when closing. Open tabs (including unsaved drafts) are restored after a reload, and FLODE comes back where you left it — in the editor with the last tab, or on the start screen. Upstream C.A.F.E. #61. The *Open automation* dialog opens in tabs too; *Merge* (formerly *Open several*) combines several automations into one new flow in its own tab, and its checkboxes are visible again.
- **Create scripts with AI** — *Create with AI* now builds scripts too: pick *Automation* or *Script* in the dialog (preselected by where you are). For scripts the AI declares input fields for values you'd choose at start (e.g. brightness, minutes) and uses them in the steps; the draft goes through the same checks and correction round as automations.
- **Run from here** — right-click a card (or ⌘K / Ctrl+K) → *Run from here* runs that step and everything after it for real in Home Assistant, after a confirmation that names the step, counts the steps and warns when they rely on trigger data. Upstream C.A.F.E. #25.

### Fixed
- **Conditions with a duration ran immediately** — in flows written as a state machine (several triggers leading to different steps), a condition like *"switch on for 10 minutes"* dropped the 10 minutes and passed the moment the switch turned on, so the automation always took the same branch. Home Assistant now checks it natively, duration included. Upstream C.A.F.E. #247.
- **Time conditions broke on reopening** — in the same state-machine format a time condition (`now().strftime('%H:%M:%S') >= '21:00'`) lost its connection to the next step when the automation was opened again ("has no outgoing edges"), and came back as a template condition. It now stays connected and opens as a time condition again. Upstream C.A.F.E. #256.
- Native `if/then/else` conditions inside state-machine flows (used for templates with `{% %}` blocks) weren't read back when reopening.
- **Redo** was greyed out right after undo — re-measuring the cards after an undo counted as a new edit and cleared the redo history.

## [2.1.0] — 2026-09-23 — AI assist

FLODE can now use the AI you set up in Home Assistant. Nothing changes if you don't have one — the AI entry points only appear when an AI Task entity is chosen as default under Settings → System → AI → AI suggestions → Data generation tasks, exactly like Home Assistant's own AI features.

### Added
- **Create with AI** — describe an automation in plain words ("When the front door opens after sunset, hallway light for 5 minutes") and get a draft flow on the canvas. FLODE picks the matching entities from your Home Assistant, checks the result like it would before saving (YAML, flow structure, entity ids) and lets the AI correct it once if something is off. Entities that still don't exist are listed in a warning. The draft is never saved until you save it. On the start screen, the empty canvas, the command palette and ⌘I / Ctrl+I.
- **Explain a run** — the "Last run" chip has an *Explain* button: the AI reads that run's trace and explains in plain words what happened and why — which condition failed with which value, which step raised an error — in your home's local time.
- **AI setup hint** — admins without a default AI Task see a short guide on the start screen: add Anthropic, OpenAI, Google Gemini or Ollama (local), add an AI Task to an existing AI assistant, or pick an existing one as default. Can be hidden for good. A changed default is picked up when you return to the FLODE window.
- Runs on Home Assistant's own `ai_task.generate_data` with the provider and account you chose there — FLODE needs no API key and talks to no AI service itself. Your description plus names and ids of matching entities (and, for *Explain*, the run's trace) are sent to that provider.

### Changed
- **"Auto" design follows light/dark only** — in *Auto*, FLODE now picks its own light or dark palette depending on whether Home Assistant is dark, instead of taking over the colors of a custom HA theme. FLODE looks the same under every theme.
- **Resizable block library** — drag the library's right edge to make it wider or narrower (200–480 px); the width is remembered per browser.
- **Keyboard shortcuts on Windows/Linux** are shown with the key names printed on your keyboard, e.g. "Strg+Umschalt+S" on a German layout instead of "Ctrl+Shift+S".
- Error messages from Home Assistant (e.g. a provider's "credit balance too low") are shown readably instead of "[object Object]".

---

## [2.0.0] — 2026-09-23 — FLODE 2.0: Redesign

A ground-up redesign of the editor UI. Automations built with 1.x open and save as before — the engine changes below only close gaps where steps used to be lost or rejected.

### Added
- **Start screen** — all automations grouped by area, with search, filters (on / off / triggered today), sorting (A–Z / recently triggered), an on/off switch per card and a plain-language preview of each automation's trigger. Automations Home Assistant has no config for (deleted, orphaned entities) are shown as "unavailable" instead of "off".
- **Readable node cards** — every node states what it does ("Bed light changes to On", "Between 06:00 and 22:00", "Wait 5 seconds") using Home Assistant's own names and translations, shows the live state of its entity, and has a `+` button to append the next step.
- **⌘K command palette** — insert blocks, run commands and canvas actions, open automations. Right-click menus on nodes and the canvas, a keyboard-shortcut overview (`?`), and new shortcuts (⌘S save, ⌘⇧S save with details, ⌘⇧F tidy up, ⌘B block library, ⇧F show everything).
- **Last run on the canvas** — a chip shows the automation's most recent real run (when, result); one click overlays its path with step numbers, skipped steps and errors on the failing card. Follows new runs live; opening an automation from its "last triggered" time on the start screen shows that run right away.
- **Tidy up** — lays out the whole flow automatically (undoable).
- **Problem list** — everything that blocks saving, as a clickable list in the inspector and the save dialog (each entry jumps to its step), plus a problem count in the header.
- **Quick save** — ⌘S / Save stores an existing automation directly; the dialog is only needed for new automations or "save with details".
- **YAML steps** — action steps FLODE has no block for (e.g. the `scene:` shorthand, or steps from newer HA versions) are kept verbatim and written back unchanged, editable as YAML, instead of being turned into `unknown.unknown`.
- **Target-based triggers and conditions** (Home Assistant 2026.x: e.g. *Light turned on*, *Vibration detected*) with Home Assistant's own target and option editors — including targets that are only areas, devices, floors or labels (previously failed to save). Based on PR #22.
- **Jinja2-templated action names** (`action: "{{ svc }}"`) — previously rejected on save. Based on PR #21.
- **Overview map** can be switched on from the dock or ⌘K (off by default).

### Changed
- New look throughout: calmer cards, floating inspector and glass dock, redesigned block library with search, dimmed backdrop behind dialogs.
- Much faster canvas on large Home Assistant installations: cards no longer re-render on unrelated state changes (measured 104 → 0 re-renders for 20 unrelated changes).
- Phones: readable zoom, the inspector opens as a bottom sheet and the selected step stays visible above it.
- Home Assistant's single-key shortcuts (`e`, `c`, `a` …) and its own ⌘K search no longer fire while you work in FLODE.

### Fixed
- **Trace overlay mapped steps to the wrong cards** — Home Assistant numbers delay, wait and action steps together; FLODE only counted action nodes, so e.g. a delay's trace landed on the following light action. The overlay now follows the flow the way the YAML is laid out, including if/else branches.
- Dark mode: Home Assistant's entity picker list and the labels picker showed a white background.
- Native Home Assistant pickers briefly rendered without a connection and threw errors (`reading 'locale'`).

---

## [1.5.3-beta.1] — 2026-09-03 — Mid-Flow Parallel Fan-Out Dropped Branches

### Fixed
- **Linking one action node (e.g. `scene.create`) to multiple next nodes without an explicit Parallel block silently dropped every branch but the first** — reported as `scene.create` losing all but one of several `light.turn_on` follow-ups after saving and reloading. The state-machine strategy's node-block generators (action, delay, wait, set-variables, and unknown/passthrough nodes) all took only the first outgoing edge as "the" next state and ignored the rest. Multiple outgoing edges from a node are now rendered as a `parallel:` action executing every target, matching the same simplified handling already used for a trigger with multiple targets — each parallel branch is a single action call; continuing further from a fanned-out branch isn't supported yet (deeper multi-step continuation per branch is a bigger follow-up).

Addresses #16 — closing that issue once this has had time to soak.

---

## [1.5.2] — 2026-09-03 — Dark Mode & Custom Theme Fixes

### Fixed
- **Dropdown/list text could become unreadable in dark mode with some custom Home Assistant themes** — FLODE copied a theme's raw color value for `ha-select`'s dropdown items, but custom themes can alias one variable to another via `var(--other-var)` instead of a literal color. Copied verbatim into FLODE's own isolated shadow tree, that reference had nothing to resolve against and rendered as unreadable dark-on-dark text (only the selected item, which gets its color set explicitly, stayed legible). FLODE now reads the browser's already-resolved value for the corresponding HA variable instead of the raw theme entry, which is never an unresolved reference regardless of how deep a custom theme's alias chain goes.
- **Dropdown option text was unreadable (near-black on a dark background) whenever FLODE's own light/dark override (the header toggle) was set explicitly to "Dark" or "Light", instead of "Auto"** — several internal color tokens intentionally share the same underlying Home Assistant variable name (e.g. the generic text color and the always-dark text color used on colored warning/trigger badges both target `primary-text-color`), and only the first one is meant to win. The bookkeeping map that mirrors this value for `ha-select`'s dropdown text was being overwritten by each later entry instead of keeping the first, so whichever entry happened to be declared last silently decided the dropdown's text color. In "Auto" mode this was masked because every entry ends up reading the same real page value regardless; forcing the override exposed the mismatch. Root-caused and reproduced live against a real Home Assistant instance before fixing.
- **Some native picker fields (e.g. "Platform", "Entity") and duration inputs could render with a washed-out light background and barely-visible text** — FLODE previously guessed this field's background as a hardcoded light/dark literal without ever checking what the real page actually renders it as. It now prefers the browser-computed value from the real page first, falling back to the previous literal only when nothing is computed.
- **Backspace/Delete inside any text field deleted the selected node instead of editing the text** — the global shortcut handler read `event.target` to check whether the user was typing in an input, but FLODE's entire app runs inside a Shadow DOM, and `event.target` is retargeted to the shadow host for a `window`-level listener outside that tree — so the check never actually matched a real `<input>`/`<textarea>`, for any field. Now reads `event.composedPath()[0]`, the true focused element, unaffected by shadow-DOM retargeting.

### Changed
- **Hovering an option in a native dropdown (e.g. the trigger "Platform" list) was barely visible in dark mode** — the hover highlight reads `--wa-color-neutral-fill-normal`, which real Home Assistant itself maps to a dark-mode value only ~4 shades lighter than the panel it sits on (technically correct, but a subtle enough step that it's hard to see). FLODE didn't mirror this variable at all before, so it fell through to an unthemed default. Now explicitly set to a more visible shade in dark mode (matching the contrast step already used for input-field hover elsewhere in FLODE) so hovering an option is clearly noticeable; light mode is unchanged.

Dark mode continues to get attention — further contrast/legibility passes are planned for upcoming releases.

---

## [1.4.0] — 2026-07-10 — Quick-Add on Connection Drop

### Added
- **Quick-add menu on empty-canvas connection drop** — drag a connection from a node's handle and release it on empty canvas to get a searchable node picker at the drop point instead of losing the connection. Picking a type creates that node there and auto-wires the dragged connection to it. Direction-aware: dragging from a source handle excludes Trigger (it has no target handle to satisfy the drag); dragging from a target handle offers Trigger but not compound blocks (no single well-defined exit point to wire).

### Fixed
- **Compound-block entry point was assumed to be the first node, which was wrong for `repeat_while`** — its first node is the loop body, not the while-condition that actually runs first (found while wiring quick-add's auto-connect for compound blocks). `parallel` also has two independent branches with no single entry at all. `block-factories.ts` now returns an explicit `entryNodeIds` per block instead of callers guessing `nodes[0]`.

---

## [1.3.2] — 2026-07-10 — Undo/Redo

### Added
- **Undo/Redo on the canvas** — Cmd+Z / Cmd+Shift+Z (also Ctrl+Y), plus buttons in the canvas toolbar. Tracks graph content (nodes, edges, name, description, metadata) only — selection, simulation, and clipboard state never create or get reverted by a history entry. Rapid bursts of changes (dragging a node, a run of keystrokes) coalesce into a single undo step instead of one per pointer-move frame. Opening a different automation, or clearing the canvas, resets history so you can't undo into a previous automation.

### Fixed
- **Externally-controlled value in a log format string** (CodeQL `js/tainted-format-string`) — the deep-link automation ID and a batch-fetch automation ID were interpolated directly into `console.warn` messages; a crafted ID containing `%s`/`%d` could garble the logged output. Passed as a separate `%s` argument instead.

---

## [1.3.1] — 2026-07-10 — Light/Dark Theme Override

### Added
- **Theme toggle in the header** — force FLODE into Home Assistant's own light or dark palette independently of your HA profile's theme, or leave it on "Automatic" to keep following your real HA setting as before. Persisted per browser via `localStorage`.

### Fixed
- **Native HA components (pickers, selectors, ...) ignored FLODE's theme entirely**, always showing the real HA theme regardless of what FLODE's own chrome displayed — they read Home Assistant's CSS variables directly, which the light/dark override now also overrides in addition to FLODE's own aliased tokens.
- **Text color leaked in from the real Home Assistant page instead of FLODE's own theme** in panel mode, because FLODE's base color rule targeted `body`, which doesn't exist inside FLODE's Shadow DOM there — invisible on any override that diverged from the actual HA theme (e.g. forcing light while signed into a dark HA profile). Fixed by declaring the color/background explicitly on FLODE's own root element instead of relying on inheritance.
- **Fallback light/dark colors didn't match Home Assistant's real palette** — several were approximated by hand and had drifted (`primary-color`, `primary-text-color`, `secondary-text-color`), and the status colors (error/warning/success/info) were incorrectly varied between light and dark when real HA keeps them constant. Values are now read directly from `home-assistant/frontend`'s theme source.

---

## [1.3.0] — 2026-07-04 — Registry Metadata, Full Targeting, Trace Overlay & Deep Links

### Added
- **Save-dialog metadata** — set icon, category, labels, and area directly when saving an automation, matching HA's own automation editor. Prefills from the entity registry when editing an existing automation, without clobbering fields you're already editing.
- **Full action targeting** — Action nodes can now target by label and floor, in addition to the existing entity/device/area support.
- **Native more-info dialogs** — clicking an entity name on a node (trigger, condition, or action target) opens HA's own more-info dialog with history and controls, without leaving FLODE.
- **Trace overlay on the canvas** — load the last automation run and see it highlighted directly in the diagram: executed nodes in green, errors in red, unreached nodes grayed out, plus trigger/timestamp details in the Debug tab.
- **Deep links** — `/flode?automation=<entity_id>` opens FLODE with that automation loaded, `/flode?new=1` starts a blank one, making "Edit in FLODE" dashboard buttons possible. FLODE also fires a `flode_automation_saved` event with the entity_id after every save.
- **Diagnostics download** — standard HA diagnostics (FLODE version, HA version, config options, panel status) via Settings → Devices & Services → FLODE.
- **Repair issues for lossy imports** — if importing a YAML automation doesn't round-trip losslessly, FLODE now files a persistent Repair issue (Settings → System → Repairs) instead of only a one-time toast.
- **Language override** — FLODE's integration options (Settings → Devices & Services → FLODE → Configure) now let you pin FLODE's own UI language independent of Home Assistant's active language.
- **Exit confirmation** — leaving FLODE back to Home Assistant now asks for confirmation first.

### Changed
- **Toasts use HA's native notification system** when FLODE is running as a real panel, falling back to FLODE's own toasts only in standalone dev mode.
- **Mobile sidebar toggle now reacts to HA's real `narrow` state** instead of only the browser window's width.
- **"Exit" moved into FLODE's own sidebar**, above the node palette, styled to match the palette buttons — previously a header button.
- Removed the "by SH1FT-W" credit line from the sidebar footer.

### Fixed
- **Integration options were unreachable** — a leftover `config_panel_domain` setting made the integration's gear icon always jump into the FLODE panel instead of opening the options dialog, so the new language override had no way to be configured. Removed.

### Internal
- Removed the unused `vite-plugin-css-injected-by-js` dependency — the Shadow DOM CSS injection has used Vite's native `?inline` import for a while, this package hadn't been wired into the build in months.
- Bumped Yarn from 4.12.0 to 4.17.0.
- Evaluated js-yaml 5 — rejected: it removes the `quotingType`/`forceQuotes` dumper options FLODE relies on for exact YAML formatting, in favor of a new presenter/tag API. Staying on 4.x until that's worth a dedicated migration.
- Fixed the automation-trace-to-node mapping, which previously guessed node order from canvas Y-position and broke on any manual repositioning — now walks the graph's actual topology.

---

## [1.2.1] — 2026-07-04 — Dependency Security Patch

### Internal
- **Pinned transitive dependencies to patched versions** via `resolutions` — `tar`, `lodash`, `minimatch`, `@isaacs/brace-expansion`, `uuid`, `ip-address`, `picomatch`, and `diff` were all resolving to versions flagged by Dependabot advisories through indirect dependencies (build tooling only — `node-gyp`, `graphlib`, `glob`, `socks-proxy-agent`, `ts-node`, `tinyglobby`); none were reachable from the shipped frontend bundle, but all are now forced to the fixed releases.

---

## [1.2.0] — 2026-07-03 — Native Home Assistant UI

### Added
- **Native Home Assistant theming** — FLODE now mirrors HA's active theme (light/dark, custom themes, corner-radius scale) into its own UI at runtime instead of using fixed Tailwind colors.
- **Native Home Assistant components everywhere** — entity/device/area/service pickers, dropdowns, toggles, and text/number/date/time/duration/template/object fields now use HA's own web components (the same ones you see in HA's built-in automation editor) instead of hand-built equivalents. Falls back automatically to FLODE's previous components when a native one isn't available.
- **Shadow DOM panel mount** — the panel now shares HA's document via Shadow DOM instead of an iframe, which is what makes loading native components possible in the first place.
- **One-time compatibility notice** — if a native HA component fails to load or breaks at runtime, FLODE shows a single toast instead of silently degrading field by field, and logs the running HA version once per session to help diagnose future incompatibilities.

### Changed
- **Duration fields always use the native object picker** — the string/object toggle for Delay/Wait duration values was removed now that the object form has full native UI support; existing string-form durations are still read correctly.
- **Minimum Home Assistant version raised to 2025.8.0** (previously 2024.6.0) — required for the multi-entity state/attribute selector support the new UI depends on.

### Fixed
- **Native time picker no longer loses in-progress input** — a re-render bug was overwriting object/array field values on every render even when their content hadn't changed, which reset HA's time selector mid-keystroke.
- **Delay/Wait/Set-Variables palette entries no longer render white-on-white** — a `:root` CSS selector that never matches inside Shadow DOM silently dropped several color tokens; fixed by targeting `:root, :host`.
- **`numeric_state` condition's attribute field now autocompletes correctly** against the selected entity's actual attributes.

### Internal
- Dependency refresh: patch/minor updates across Radix UI, Tailwind, Vite, Turbo, i18next, Biome, and `@types/node`. `js-yaml` and `vite-plugin-css-injected-by-js` were deliberately left on their current major versions pending a dedicated compatibility review.
- Trimmed the README (removed the redundant Project Structure and Node Types sections) and refreshed its screenshots and badges for the current UI.

---

## [1.1.0] — 2026-06-25 — Flow-Control Blocks, Performance & Hardening

### Added
- **Flow-control blocks in the node palette** — the Home Assistant control structures that previously couldn't be added from the palette are now first-class draggable blocks: **Choose** (Fallunterscheidung), **If / Else** (Wenn / Sonst), **Repeat While** (Wiederholen solange), **Repeat N×** (N× Wiederholen) and **Parallel**. They are created as ready-to-wire compound blocks (correct nodes, edges and handles) and round-trip to the matching HA YAML (`choose:` / `if`-`then`-`else` / `repeat.while` / `repeat.count` / `parallel:`)
- **Grouped palette section** — the new blocks live under an "Ablauf-Steuerung / Flow Control" heading, sub-grouped logically into *Branching*, *Loops* and *Concurrency*
- **Dedicated "repeat count" field** — the N× Repeat block now has a proper number input in the properties panel instead of requiring raw JSON editing
- **Labelled exit button** — the bare back-arrow in the header is now an explicit "Exit / Beenden" button

### Changed
- **Much faster initial load via code-splitting** — the main bundle shrank from ~3.3 MB to ~408 KB. The transpiler + ELK layout engine and the YAML code editor are now lazy-loaded on demand, and React / React Flow / Radix / i18next are split into long-term cacheable vendor chunks
- **Cleaner loop rendering** — the Repeat-While block now lays out as *action → condition* with the loop-back edge routed cleanly *around* the nodes (a detour over the top) instead of cutting diagonally through them, even when the loop body contains multiple nodes
- The "Beta" status markers were removed from the README and landing page now that the project is stable and well-covered by tests

### Fixed
- **Type-safety hardening in the Home Assistant bridge** — `contexts/HassContext.tsx` no longer relies on any `as` / `as unknown as` casts (13 → 0). Frontend-only fields the editor never reads are now optional on the `HomeAssistant` type, registry fetches use the generic `sendMessagePromise<T>` boundary, and the duplicated registry-loading logic was consolidated

### Internal
- Added round-trip tests for the palette block factories (structural + transpile checks for all five blocks); the suite now stands at **292 tests** across all packages
- Migrated the Biome configuration to 2.5.0 and applied a repo-wide safe autofix (formatting / import & class sorting only)

---

## [1.0.0] — 2026-06-20 — Major Dependency Overhaul & Choose Block Fixes

### Changed
- **Major dependency upgrade across the whole monorepo**: React 18 → 19, Tailwind CSS 3 → 4, Vite 5 → 8, Vitest 2 → 4, TypeScript 5.7 → 6.0, `@vitejs/plugin-react` 4 → 6, i18next 25 → 26, react-i18next 16 → 17, `custom-card-helpers` 1.9 → 2.0, `lucide-react` 0.577 → 1.21, `uuid` 13 → 14, `commander` 12 → 15
- **Building from source now requires Node.js ≥20.19** (Vite 7+ requirement) — only affects contributors building the frontend, not end users
- Migrated `vitest.workspace.ts` to the `test.projects` field in a root `vitest.config.ts` (the standalone workspace file was removed in Vitest 4)
- Migrated Tailwind config from `tailwind.config.ts` to CSS-native `@theme` in `index.css`, switched from the PostCSS plugin to `@tailwindcss/vite`

### Fixed
- **Choose block: first case had no visible connection to its trigger** — every other case showed a fan-out hint edge back to the trigger, but the first case's structural edge was invisible by design with no visible substitute. All cases now consistently show the connection (gap noticed while verifying cafe-hass #201)
- **Choose block: a choice with `conditions: []` was silently dropped on import** — Home Assistant treats an empty conditions array as vacuously true, but FLODE filtered such choices out before processing, discarding their actions with no warning. They're now folded into the default branch; a genuinely ambiguous case (multiple empty-condition choices, or a clash with an explicit `default:`) produces a warning instead of silent data loss (fixes cafe-hass #181)
- **Tailwind v4 dark mode was broken** — the canvas stayed on the light background/grid colors instead of switching to dark. Root cause: `@theme { --color-background: hsl(var(--background)) }` gets resolved against `:root` at build time in Tailwind v4 instead of being re-evaluated per element; switched to `@theme inline`
- Two latent bugs surfaced by the Vitest 4 upgrade: an ineffective `tsconfig.json` exclude pattern (`__tests__` only matched the project root, not nested folders, so compiled test files leaked into `dist/`), and missing `node` ambient types in the transpiler's `tsconfig.json`

### Tests
- 282 tests, all green across the full dependency upgrade

---

## [0.9.7] — 2026-06-16 — Sun Trigger Offset Fix & Choose Block Layout

### Fixed
- **#9 — Sun trigger `offset` as a number**: Numeric offsets like `offset: -1800` (seconds as integer) were rejected by Zod with `expected string, received number`, preventing import of any sun-trigger automation with a numeric offset. The schema now accepts `string | number | Record<string, number>` — mirrors the fix applied to delay/wait fields in #221
- Minor bug fixes
- **Choose block: misleading direct lines when a root condition gates the block**: When a top-level condition (e.g. a template gate) precedes a choose block, FLODE previously drew visible hint edges directly from the triggers to each case condition node — visually bypassing the gate and implying an independent execution path. Hint edges are now only created when triggers are direct predecessors of the choose block (no intermediate condition node)

### Added
- **Choose default "Otherwise" edge**: The default branch of a choose block is now connected via a visible dashed edge labelled "Otherwise" (DE: "Sonst") — previously the default node appeared disconnected with no visible incoming edge
- **Choose fan-out visualization**: From the second case onward, FLODE draws a direct edge from the entry node (gate condition / trigger) to each case — all cases appear as equal branches from a common entry point instead of an invisible chain
- **ELK port constraints for condition nodes**: Condition nodes now carry explicit ELK ports (`true` top, `false` bottom) with `FIXED_ORDER` constraint — eliminates edge crossings between yes/no paths in the automatic layout

### Tests
- New fixture `35-sun-trigger-numeric-offset.yaml` covering numeric offsets `0`, `-1800`, `3600` and string offset `"-00:30:00"`
- 282 tests total (278 + 4 new)

---

## [0.9.6] — 2026-06-15 — Templated Delay & Top-Level Keys Round-Trip

### Fixed
- **#221 — Templated delay / wait timeout (object form)**: Delay and wait fields (`hours`, `minutes`, `seconds`, `milliseconds`) now accept `string | number` — template strings like `{{ states('input_number.delay_minutes') | int(5) }}` were previously rejected by Zod and prevented importing the automation
- **#220 — Top-level automation keys lost on save**: `trigger_variables`, `initial_state: false` and `trace` were not written back on export. The root cause was a hardcoded 7-field object in `createAutomation`/`updateAutomation` (ha-api.ts) that silently discarded all other keys. Fixed by fully spreading the config object

### Tests
- `issue-221-templated-delay.test.ts` (5 tests)
- `issue-220-toplevel-keys-roundtrip.test.ts` (6 tests)

---

## [0.9.5] — 2026-06-14 — Choose Block Visualization, State Dropdown & Dependency Updates

### Added
- **Choose block case labels**: The first condition node of each choose case now shows an indigo pill badge ("Case 1/3", "Case 2/3", "Case 3/3") — makes it easier to visually distinguish multiple branches in the same choose block
- **State dropdown in condition fields**: The state field in state conditions now shows a dropdown list with matching states for the selected entity (analogous to triggers)
- **Translated state values**: State values are displayed in the UI language (on→On, off→Off, home→Home, etc.) with an optional English suffix when values differ
- **GitHub Actions Node.js 24**: All workflows now use `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24` to avoid the Node.js 20 deprecation warning

### Fixed
- **react-error-boundary 6.1.x**: Fixed breaking change (`error: Error` → `error: unknown`) in `FallbackComponent`

### Changed
- Dependency updates (minor/patch): `@xyflow/react`, `zustand`, `react-hook-form`, `react-error-boundary`, `fuse.js`, all `@radix-ui/*`, `zod`, `elkjs`, `@biomejs/biome`, `turbo`, `tsx`, `glob`

---

## [0.9.4] — 2026-06-14 — Stop Action & Variables Bugfixes

### Fixed
- **Stop action node**: Stop nodes (`stop: "Message"`) are now rendered in orange with an OctagonX icon instead of green like regular actions
- **Stop action properties panel**: Stop nodes now show the correct type "Stop execution" in the panel with a dedicated stop message input and "Mark as error" toggle
- **Stop/Error in "Additional properties"**: `stop` and `error` were incorrectly shown in the additional properties panel — now correctly configured as handled properties
- **Top-level `variables:` round-trip** (C.A.F.E. #210): `variables:` section at the automation level was preserved during YAML export — previously these were removed on export
- **Version number in UI**: `manifest.json` version was never updated — all builds incorrectly showed "v0.9.2"

### Added
- i18n: `nodes:types.stop`, `nodes:actions.stopExecution`, `nodes:actions.stopError`, `nodes:actions.stopMessageLabel`, `nodes:actions.markAsError`, `nodes:actions.actionTypes.stop` (DE + EN)
- Test fixture `34-toplevel-variables.yaml` for variables round-trip
- Tests: `toplevel-variables-roundtrip.test.ts` (3 tests)

---

## [0.9.3] — 2026-06-13 — CI & Manifest Fixes

### Fixed
- `homeassistant` key removed from `manifest.json` (not a valid manifest field, belongs in `hacs.json` only)
- Manifest keys sorted per hassfest requirements (domain, name, then alphabetical)
- HACS validation workflow: removed `ignore` flags to comply with HACS submission requirements
- Added hassfest validation workflow for integration compliance

---

All notable changes to FLODE are documented here.

---

## [0.9.2] — 2026-06-12 — Lint & Code Quality

### Fixed
- Fixed all Biome lint errors and formatting issues (19 files auto-formatted)
- Added `type="button"` to collapse/expand buttons in `ConditionNode` (a11y)
- JSX literals correctly escaped in `App.tsx` and `ConditionNode.tsx`
- Fixed `noEmptyBlockStatements` in `App.tsx`
- Added `aria-hidden="true"` to decorative SVG in `LoopBackEdge` (a11y)
- Added `biome-ignore` comment for unavoidably complex graph traversal function in `native.ts`

---

## [0.9.1] — 2026-06-12 — Code Quality & HA Integration Cleanup

### Fixed
- `ConfigFlowResult` instead of deprecated `FlowResult` from `homeassistant.data_entry_flow` (deprecated since HA 2024.4)
- Minimum HA version in `manifest.json` and `hacs.json` corrected to `2024.6.0` (`StaticPathConfig` requires 2024.6)
- Removed unused `import os` and dead `PANEL_URL` constant from `panel.py`
- Removed empty `async_setup` function from `__init__.py` (not needed for config flow integrations)
- Replaced hacky preemptive panel removal via `hass.data` with clean lifecycle logic

---

## [0.9.0] — 2026-06-12 — OR/AND Condition Visualization & i18n

### Added
- **OR/AND/NOT container nodes**: Group conditions now show their nested sub-conditions directly as mini cards in the node — no click required to understand the logic
- **OR/AND separator**: Between sub-condition cards, the group type (OR/AND/NOT) is displayed as a visual separator
- **Collapse for many conditions**: With 4+ sub-conditions, a "+X more" button appears to toggle expansion

### Improved
- **Full i18n for all node cards**: All type labels in trigger, condition, action, delay, wait and setVariables nodes are now displayed dynamically according to the selected language (previously hardcoded English)
- Condition types: `State`, `Numeric state`, `OR (Any)`, `AND (All)` etc.
- Trigger platforms: `State change`, `Time`, `Event` etc.
- Fallback node titles: `Delay`, `Wait for`, `Set variables`, `Action`
- All node components now use the `useTranslation` hook instead of the i18next singleton

---

## [0.8.0] — 2026-06-11 — Screenshots & Documentation

### Added
- Light and dark mode screenshots added to README and `docs/images/`
- README: Side-by-side preview of both modes directly in the header

---

## [0.7.9] — 2026-06-11 — Choose Block Trigger Routing Fix

### Bug Fixes
- **Crossed lines in trigger-based choose blocks** — Automations with multiple triggers and trigger-ID conditions (e.g. iPad battery automation) showed crossed blue lines because all triggers were connected to the first case. Now each trigger is only connected to its matching case (via hint edge). Internal flow edges are invisible (`choose-entry` type).
- **Backward detection too sensitive** — Minor x-differences in saved metadata (e.g. 15 px) triggered unnecessary ELK recalculations; threshold increased to 100 px.

### Technical
- New edge type `choose-entry`: semantic, invisible connection Trigger→Case1 (required for topology/serializer)
- ELK layout now includes `hint` edges (for correct layer assignment in trigger-based choose blocks)
- `fixChooseChainLayout` restored as fallback for fresh layouts without metadata

---

## [0.7.8] — 2026-06-11 — Choose Block Visualization

### Bug Fixes
- **Choose block: cases not connected** — After the entry condition, all options of a `choose:` block appeared as separate trees; FLODE now shows a separate line from the common entry point for each option (like the HA editor)
- **Choose block: red dot on condition nodes** — Condition nodes of cases incorrectly showed the FALSE handle (red dot) because the internal `choose-chain` edge ran through the FALSE handle; now correctly hidden
- **Choose block: default option alone** — The default actions (`default:`) of a choose block appeared as a standalone, unconnected block; now directly connected to the entry point
- **Stale `_flode_metadata` positions** — Outdated saved positions that placed a choose case to the left of the previous one triggered a new ELK layout (backwards-choose-chain detection)
- **Bezier curves** — All connection lines between nodes are now rendered as smooth Bezier curves instead of with corners

### Technical
- New edge types: `choose-hint` (visible connection Entry→Case2+/Default), `choose-default` (semantic, invisible edge Last-Case→Default)
- ELK layout accounts for `choose-hint` for correct layer assignment of all cases
- Zod schema and graph validator extended for new edge types

---

## [0.7.7] — 2026-06-11 — Bugfixes & Repo Cleanup

### Bug Fixes
- **Import crash with `conditions: []`** — Choose cases with an empty conditions array (valid HA syntax for empty default branches) caused an `undefined is not an object` crash; filter now explicitly checks for non-empty arrays
- **Red dot on while condition** — FALSE handle on the condition node is now only shown when an edge is actually attached to it; the misleading red dot disappears for `repeat:while:`
- **Loop arrow visual improvement** — Back edges for `repeat:while/until/count` are now rendered as a dashed arrow (`loop-back` type) so the loop character is recognizable at a glance

### Repo Cleanup (no functional changes)
- All remaining `cafe_debug`, `cafe_hass_config`, `cafeLogger`, `CAFE_TOGGLE_SIDEBAR` references updated to FLODE branding
- Unguarded `console.log` calls removed from production code
- `manifest.json`: removed invalid `documentation_url` field, `iot_class` → `calculated`
- `hacs.json`: added `"domain": "flode"`
- Issue template, CONTRIBUTING.md, CLAUDE.md, DEBUG.md updated to FLODE
- Fake test file with hardcoded automation ID deleted
- HACS validation now runs automatically on push/PR
- `LICENSE`: copyright line added

---

## [0.7.6] — 2026-06-11 — Trigger Routing & Layout

### Added
- **Visual trigger routing lines for `choose:` blocks** — Each trigger is now visually connected to its corresponding condition, making the assignment recognizable at a glance
- **New edge type `hint`** — Purely visual connection (not deletable, ignored by the transpiler)
- **New edge type `choose-chain`** (invisible) — Technical edge for choose detection, not rendered

### Bug Fixes
- **`id:` field empty in properties panel** — HA API returns condition IDs as an array (`['battery_above_80']`); parser now normalizes directly on import to string (affects `choose:` and `if/then/else` blocks)
- **Edge `type` was discarded on import/export** — `flow-store` was not passing through the `type` field; fixed in `loadFlow` and `toFlowGraph`
- **Grey arrow overlap on nodes** — Custom SVG marker in HintEdge replaced with React Flow's built-in marker system
- **Topology analyzer ignores visual edges** — `hint` edges are now filtered from topology analysis and `findBackEdges`

### Improvements
- **Automatic layout (ELK)** — Hint edges are used for layer assignment, choose-chain edges excluded → clean 3-column layout (Triggers | Conditions | Actions)
- **`fitView` after import** — Delay increased from 50ms to 150ms, `maxZoom: 0.75` set for consistent centering after loading

---

## [0.7.5] — 2026-06-10 — FLODE Rename

### Breaking Changes
- **Project renamed from C.A.F.E. to FLODE** (Flow + Node Editor)
- HA domain changed: `cafe` → `flode` — existing users must remove the old integration and reinstall
- IndexedDB storage renamed: `cafe-flow-storage` → `flode-flow-storage`

### Added
- New brand icon (`custom_components/flode/brand/icon.png`) — F-shaped node graph on dark background
- New SVG favicon for browser tab (`flode.svg`)
- German translation for HA setup dialog (`translations/de.json`)
- Sidebar icon changed to `mdi:graph-outline`

---

## [0.7.4] — 2026-06-10

### Bug Fixes
- **#154** — Save dialog now scrollable on small screens (`max-h-[90vh] overflow-y-auto`)
- **#161** — Text cursor now visible in input fields in light mode (`caret-foreground`)
- **#204** — Fixed React error #31: legacy `{label, value}` option objects are now safely coerced to strings in `DynamicFieldRenderer`
- **#215** — Time trigger with `at: {entity_id, offset}` now displays as `entity_id (offset)` instead of `[object Object]`

---

## [0.7.3] — 2026-06-10

### Bug Fixes
- **#218** — Added Apache 2.0 `LICENSE` file
- **#209** — OR/AND/NOT condition nodes now show a validation error when no sub-conditions are defined
- Fixed TypeScript type: `conditions?: ConditionNodeData[]` explicitly declared in `ConditionNodeData` interface
- Added i18n keys: `validation.condition.groupConditionsRequired` (de + en)

### Tests
- New fixtures: `31-or-condition-node.yaml`, `32-or-at-root-conditions.yaml`
- Fixed 5 pre-existing test failures: assertions updated from hardcoded strings to i18n keys

---

## [0.7.1] — 2026-06-10

### Bug Fixes
- Fixed device trigger label showing UUID instead of device name
- `HassContext.tsx`: new `getDeviceNameById()` function for direct device registry lookup
- `DeviceTriggerFields.tsx`: device name used as fallback when entity lookup returns UUID

---

## [0.7.0] — 2026-06-10

### Improvements
- Full UI translation — German and English (FR, IT, ZH-Hans removed)
- `DynamicFieldRenderer`: field descriptions and placeholders now translated via `nodes:fieldDescriptions.*` and `nodes:fieldPlaceholders.*`
- `EntitySelector`: domain labels now translated via `nodes:serviceDomains.*`
- `WaitFields`, `DeviceConditionFields`: fully localized

---

## [0.6.9] — 2026-06-10

### Bug Fixes
- **#216** — Fixed crash when selecting `after`/`before` in Time Condition node
  - `ConditionNode.tsx`: object values safely coerced via `String()`
  - `ConditionFields.tsx`: old field values are cleared on condition type change
  - `TriggerFields.tsx`: same fix applied for trigger type changes

---

## [0.6.8] — 2026-06-10

### Improvements
- Action service dropdown shows friendly names (`Turn on` instead of `light.turn_on`)
- Search works for both friendly name and service ID

---

## [0.6.7] — 2026-06-10

### Improvements
- All validation error messages translated (~27 error strings → i18n keys)
- `useNodeErrors.ts`: errors resolved via `useTranslation`
- `flow-store.ts`: save validation messages via `i18next.t()`

---

## [0.6.6] — 2026-06-10

### Bug Fixes
- **#219** — Fixed "Graph must have at least one trigger node" error on every import
  - Non-standard trigger formats (dict-keyed, missing `platform:`) are now parsed correctly
  - `createFallbackTriggerNode()` added as safe fallback
  - `HATriggerSchema` made more robust for edge-case formats

---

## [0.6.5] — 2026-06-10

### Improvements
- All remaining English-only UI strings translated to German
- `fieldOptions` section added to `de/nodes.json`: weekdays, sunrise/sunset, enter/leave
- `DynamicFieldRenderer`: option labels looked up via `nodes:fieldOptions.{field}.{value}`

---

## [0.6.4] — 2026-06-10

### Improvements
- German translations for all action node fields (`de/nodes.json`)
- `DynamicFieldRenderer`: field labels looked up via `nodes:fieldLabels.{fieldName}` with English fallback

---

## [0.6.3] — 2026-06-10

### Bug Fixes
- **#210** — Fixed: `variables:` section was overwritten on save/import cycle
  - `userVariables` now correctly persisted in `FlowState` and round-tripped via `fromFlowGraph()` / `toFlowGraph()`

---

## [0.6.2] — 2026-06-10

### Bug Fixes
- **#205** — Added "Back to Home Assistant" button in panel mode (`ArrowLeft` icon)
  - Only visible in embedded panel mode
  - Calls `window.parent.history.back()`

---

## [0.6.1] — 2026-06-10

### Bug Fixes
- **#214** — Fixed: `stop:` actions shown as "Unknown node"
  - New `isStopAction()` type guard in `YamlParser.ts`
  - Stop actions correctly parsed and exported with `stop`, `error`, `alias` fields

---

## [0.6.0] — Baseline

Initial fork state — base version before FLODE development began.
