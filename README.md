<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/readme-title-dark.webp" />
  <img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/readme-title-light.webp" alt="FLODE: your automations and scripts as a flow. Plain Home Assistant YAML. Real runs on the canvas. No lock-in." />
</picture>

[![Version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FSH1FT-W%2Fflode%2Fmain%2Fcustom_components%2Fflode%2Fmanifest.json&query=%24.version&label=version&style=flat-square&color=4CC9FB&labelColor=0B1220)](https://github.com/SH1FT-W/flode/releases/latest)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.3%2B-4CC9FB?style=flat-square&labelColor=0B1220&logo=homeassistant&logoColor=white)](https://www.home-assistant.io)
[![Marketplace](https://img.shields.io/badge/Marketplace-default-4CC9FB?style=flat-square&labelColor=0B1220)](https://hacs.xyz)

<a href="https://sh1ft-w.github.io/flode"><b>Website</b></a>&emsp;<a href="#get-started">Get started</a>&emsp;<a href="#using-it">Using it</a>&emsp;<a href="#ai-help">AI help</a>&emsp;<a href="CHANGELOG.md">Changelog</a>

</div>

<br/>

FLODE shows your Home Assistant automations and scripts as a **flow you can read, test and understand**. Every step opens in Home Assistant's own editor, with the same forms, pickers and dialogs as in Settings. FLODE adds the canvas, so you see how it all connects.

It saves plain Home Assistant YAML through the same interface as Home Assistant's own editor: no server, no lock-in. Card positions, notes and colors are kept in a separate file. Only when you draw a path Home Assistant has no building block for does FLODE write it as a loop with a few names of its own, which runs without FLODE too. [Uninstall](#uninstall) FLODE and every automation keeps working.

## What you get

| In Home Assistant | In FLODE |
|:--|:--|
| Triggers, conditions, actions | One card each, with the entity's own icon and live state |
| `choose`, `if` / `then` / `else` | Branches as cards, nested as deep as you like |
| `parallel` | One lane per action, meeting again at the next step |
| `repeat` | One building block; a line drawn back to an earlier card is saved as `repeat` with `until` or `while` |
| A condition right after the triggers | One output only, because Home Assistant stops the run there |
| Steps or fields FLODE cannot model | Kept as written, handed to Home Assistant's editor and saved back unchanged |
| Scripts | The same canvas, with fields and a run button that asks for them |
| Blueprint automations | The steps are shown, the inputs can be changed |
| Save as blueprint | Turns any flow into a blueprint; you pick what is adjustable |

A step that calls an action or entity Home Assistant does not have turns red on the canvas.

<details>
<summary>What a flow looks like in YAML</summary>

```yaml
alias: Evening light
triggers:
  - trigger: sun
    event: sunset
    offset: "-00:15:00"
conditions:
  - condition: state
    entity_id: input_boolean.evening_mode
    state: "on"
actions:
  - action: light.turn_on
    target:
      entity_id: light.bedroom
    data:
      brightness_pct: 40
  - if:
      - condition: state
        entity_id: switch.string_lights
        state: "off"
    then:
      - action: switch.turn_on
        target:
          entity_id: switch.string_lights
mode: restart
```

</details>

**New in 26.12:** save any flow as a blueprint, change the inputs of blueprint automations and scripts, and link straight to a diagram. **New in 26.11:** Simplified Chinese, so FLODE now speaks eight languages. Every change in the [changelog](CHANGELOG.md).

<a id="get-started"></a><a id="install"></a><a id="set-up"></a>
## Get started

[![Open in the Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=SH1FT-W&repository=flode&category=integration)

1. **Install it.** Search for **FLODE** under **Settings > Marketplace** (called HACS before Home Assistant 2026.11), download it and restart Home Assistant.
2. **Add it.** Choose **Settings > Devices & services > Add integration > FLODE**.

It appears in the sidebar, for admins only.

<details>
<summary>Install by hand</summary>

1. Download `flode.zip` from the [latest release](https://github.com/SH1FT-W/flode/releases/latest).
2. Unzip it into `config/custom_components/flode/` and restart Home Assistant.

</details>

<a id="using-it"></a>
## Using it

The start page is the same table as under Settings, with filters, grouping, labels and bulk actions. Open an automation or script, change it on the canvas and save it back.

| You want | In FLODE |
|:--|:--|
| See what happened | **Runs**: Home Assistant's trace timeline next to the canvas, the path drawn on the cards, the branch that ran marked |
| Try a part | **Run from here** with the data of the last trigger, or **Run this card** for one step, inside branches too |
| Find side effects | **Relations**: conflicting and self-triggering automations, chains, missing entities, and where an entity is used |
| Test a template | **Template workshop** (⌘J): Jinja rendered live by Home Assistant, with the variables of a real run |
| Find any command | **Command palette** (⌘K), right-click menus, and all shortcuts on ? |
| Work on several flows | **Tabs**, each with its own undo, a minimap for big ones, tidy up in one click |
| Bring things in or out | Paste YAML, save as copy, FLODE files, merge several automations into one |

Flows run left to right or top to bottom; the direction is saved with the flow. On touch screens press and hold opens a card's menu, and on a phone the editor slides up as a sheet.

<p align="center">
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-runs-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-runs-light.png" width="49%" alt="A real run: Home Assistant's trace timeline and the steps that ran highlighted on the canvas." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-relations-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-relations-light.png" width="49%" alt="Conflicts, self-triggering automations, chains and what controls a light." /></picture>
</p>

<details>
<summary>More screenshots</summary>
<br/>

<p align="center">
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-home-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-home-light.png" width="49%" alt="Start screen with Home Assistant's own table of automations and scripts." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-explain-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-explain-light.png" width="49%" alt="The AI explains a failed run in plain words." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-draft-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-draft-light.png" width="49%" alt="A draft automation built by the AI, not yet saved." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-assistant-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-assistant-light.png" width="49%" alt="The AI assistant lists problems in the open flow." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-create-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-ai-create-light.png" width="49%" alt="Describe an automation in a sentence and get a draft." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-templates-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-templates-light.png" width="49%" alt="The template workshop renders Jinja live." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-palette-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-palette-light.png" width="49%" alt="The command palette." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-context-menu-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-context-menu-light.png" width="49%" alt="The right-click menu on a card." /></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-phone-dark.png" /><img src="https://raw.githubusercontent.com/SH1FT-W/flode/main/docs/images/flode-phone-light.png" width="32%" alt="FLODE on a phone: the editor as a sheet." /></picture>
</p>

</details>

<a id="ai-help"></a>
## AI help

Optional. If you have set up an AI in Home Assistant (Anthropic, OpenAI, Google Gemini, Ollama and others) and chosen it as the default for *AI tasks*, FLODE uses it through Home Assistant's own `ai_task`. No extra key, no extra service. Without it these buttons do not appear.

- **Explain a run:** why an automation did or did not do its job, in plain words.
- **Assistant:** ask about the open flow, find mistakes, get a better version, shown first and one step to undo.
- **Create with AI:** describe what should happen and get a draft built from your real entities.

## Good to know

- FLODE never overwrites anything it was not asked to save. Back up your automations before big edits anyway.
- It warns when it cannot read part of an automation.
- Keyboard: Tab moves from card to card, Enter opens one in the editor; ? lists every shortcut.
- Link straight to a diagram with `/flode?entity_id=automation.kitchen_lights` (or `script.…`), for example from a dashboard button, a table or a notification.
- FLODE follows the language and theme of your Home Assistant profile: English, German, Dutch, French, Spanish, Italian, Portuguese and Simplified Chinese. Any other language, Traditional Chinese included, shows English.
- Versions are `YY.M.N`: year, month and the number of the release in that month, without a leading "v". They count as newer than every 3.x version.

<a id="uninstall"></a>
## Uninstall

Your automations and scripts keep working without FLODE, whatever you do here. Two steps remove what FLODE left behind:

1. **Clean up** (only if you used FLODE 26.12.7 or older, or C.A.F.E.). Those versions wrote card positions into the YAML, as a variable named `_flode_metadata` or `_cafe_metadata`. On FLODE's start page choose **⋮ > Remove FLODE leftovers from YAML**. FLODE lists what it found, moves the positions into its own file and removes only that block, one automation after another. Make a backup first: Home Assistant rewrites `automations.yaml` and `scripts.yaml` as on every save, so comments in them are lost, and an automation without an `id:` gets one. A trigger that is just waiting for its `for:` time starts waiting anew.
2. **Remove it.** Under **Settings > Devices & services > FLODE** choose **Delete**; this also deletes FLODE's file with card positions, notes, frames and colors (`.storage/flode.layouts`). Then remove FLODE in the Marketplace and restart Home Assistant.

When in doubt, the clean-up leaves an automation as it is and tells you why:

- It is running (saving would stop it), or saving would switch it on or off because of its `initial_state`.
- It is in a package or made from a blueprint, or its file has `!include`, `!env_var` or `!secret` in it.
- It has no `id:` as text, or a value that would not survive saving, such as a very long number.

Where it cannot be changed, delete the `_flode_metadata` entry under `variables:` by hand.

One thing stays on purpose: a path saved as a loop (named `State Machine Loop`, with `current_node` and `parallel_branch:…` in it) is how that automation works. It needs no FLODE. Runs that Home Assistant recorded before still show the old variable until newer runs replace them.

<details>
<summary>How it works</summary>

How FLODE reads, draws, edits, writes and runs automations is described in [docs/architecture.md](docs/architecture.md).

</details>

<details>
<summary>Thanks</summary>

FLODE gets better with every bug report and every idea. A big thank you to:

- [**@bartbutenaers**](https://github.com/bartbutenaers): the most reports of all, from wires and branch dragging to touch and context menus, always with precise steps.
- [**@Hedda**](https://github.com/Hedda): the push to English as the main language, the Lit rebuild and the labels like Home Assistant.
- [**@srsly88**](https://github.com/srsly88): nested AND/OR conditions, the save dialog and the sidebar editor.
- [**@jlpnea**](https://github.com/jlpnea): `choose` blocks that render all the way down and `script.stop`.
- [**@wzr-china**](https://github.com/wzr-china): the Simplified Chinese translation.
- [**@NullScope**](https://github.com/NullScope), [**@pkejval**](https://github.com/pkejval): parallel steps after `scene.create` and the vertical flow.
- [**@Home-Wizz**](https://github.com/Home-Wizz), [**@JoHeyr**](https://github.com/JoHeyr), [**@oscarallo**](https://github.com/oscarallo), [**@HL-Apprentice**](https://github.com/HL-Apprentice), [**@DeKaN**](https://github.com/DeKaN), [**@Daniel-wendan**](https://github.com/Daniel-wendan), [**@bramcardon-alt**](https://github.com/bramcardon-alt), [**@dgarrison63**](https://github.com/dgarrison63), [**@genem2**](https://github.com/genem2): reports and ideas that made it into FLODE.

Found something or missing a feature? [Open an issue](https://github.com/SH1FT-W/flode/issues/new/choose).

</details>

## License

[Apache 2.0](LICENSE). FLODE is a fork of [C.A.F.E.](https://github.com/FezVrasta/cafe-hass) by [Federico Zivolo](https://github.com/FezVrasta).

<sub>FLODE is an independent project and is not affiliated with Home Assistant or Nabu Casa.</sub>

<br/>

<div align="center">
<a href="https://sh1ft-w.github.io"><img src="https://sh1ft-w.github.io/readme/footer.png" width="640" alt="All SH1FT-W projects"></a>
<br/>
<sub>More open source for Home Assistant and the Mac at <a href="https://sh1ft-w.github.io">sh1ft-w.github.io</a></sub>
<br/>
<sub>Like this project? <a href="https://buymeacoffee.com/sh1ft_w">Buy me a coffee</a></sub>
</div>
