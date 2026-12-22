# HA-Annahmen

<!-- Vorlage aus repo-vorlagen/vorlagen/ha-annahmen.md. Liegt im Repo als docs/ha-annahmen.md.
     Der HA-Beta-Bericht (repo-vorlagen/ha-beta-bericht.md) gleicht diese Liste jeden Monat mit den
     Neuerungen der HA-Beta ab. Nur festhalten, was bei einer Änderung in HA still kaputtginge. -->

Worauf sich FLODE bei Home Assistant verlässt. Bei jeder Änderung am Code mitpflegen.

**Getestet mit:** HA 2026.10, Gate und pytest gegen 2026.12.0 (03.12.2026; anders nur die „Wie HA“-Bilder, weil HA seit 2026.11 Aktionstexte kürzt) · **Mindestversion:** siehe `hacs.json` (2026.3.0)

## Annahmen

| Annahme | Wo im Code | Abgesichert durch |
|---|---|---|
| HA registriert seine Automations-Editoren (`ha-automation-trigger/-condition/-action`, `…-editor`, `ha-script-editor`, `ha-script-fields`) erst im Config-Panel; FLODE lädt sie über `partial-panel-resolver._getRoutes()` und `ha-panel-config.routerOptions.routes.automation/script.load()` | `packages/frontend/src/ha.ts` `loadAutomationEditors()` | Gate `actions` (Bearbeiten im Inspektor), Gate `visual` |
| Die Hinzufügen-Dialoge sind Methoden des HA-Editors (`ha-automation-editor` / `ha-script-editor` Prototyp), die `this.config` lesen und schreiben | `ha.ts` `runEditorDialog()`, `LEGACY_EDITOR_FIELDS` | Gate `actions` |
| Einzelzeilen-Editoren heißen `ha-automation-<art>-<typ>` (z. B. `ha-automation-trigger-state`); fehlt einer, zeigt FLODE YAML | `packages/frontend/src/ha-step.ts` | Gate `cards`, `actions` |
| HA registriert `ha-selector` erst, wenn ein Karten-Editor geladen wird (`loadCardHelpers()` → `getConfigElement()`) | `ha.ts` `ensureHaSelector()` | Gate `actions` |
| Wenn-dann-Block in der Seitenleiste: `ha-automation-action-editor` rendert `ha-automation-action-if`, darin die Liste `ha-automation-condition` mit `ha-automation-condition-row`s; die Zeilen haben `expand()` (seit mindestens 2026.3). FLODE klappt damit die „Wenn“-Bedingungen auf (#43); fehlt etwas, bleibt es still eingeklappt | `packages/frontend/src/ha.ts` `expandIfConditions()`, `flode-inspector.ts` `updated()` | Gate `actions` (if block, Flow `if-blocks-with-templates`) |
| Direktlink `/flode?entity_id=automation.…` bzw. `script.…` (#47): HA lässt Abfrageparameter in der Panel-URL stehen und meldet eine Navigation innerhalb von HA (Dashboard-Link, `navigate`-Aktion) mit dem Fenster-Ereignis `location-changed`, auch wenn das Panel schon offen ist. Automationen und Skripte stehen in `hass.states` unter ihrer Entity-ID | `packages/frontend/src/flow-link.ts`, `flode-panel.ts` `openLinked()` | Unit-Tests `flow-link.test.ts`, `panel-link.test.ts` (Ereignis nachgestellt); im Test-HA geprüft |
| Startseite nutzt HAs Listen `ha-automation-picker` / `ha-script-picker` | `packages/frontend/src/flode-ha-list.ts` `HA_LIST_TAGS` | Gate `visual` |
| HA-Textmodus der Karten nutzt HAs eigene Beschreibungs-Zeilen (`rowTag(kind)`) | `packages/frontend/src/ha-describe.ts` | Gate `cards` |
| Speichern über REST `POST config/automation/config/<id>` bzw. `config/script/config/<id>`; Konfig-Id = `id:` in automations.yaml | `ha.ts` (Speichern) | Gate `roundtrip` |
| Vor dem Schreiben liest FLODE die gespeicherte Konfig per `GET config/<art>/config/<id>`: fehlt sie, lehnt `hass.callApi` mit `status_code: 404` ab (Serverfehler mit ihrem Status, Netzfehler ohne). Nur 404 heißt „nicht vorhanden“, alles andere bricht das Speichern ab (Blueprint-Schutz, freie Skript-Id) | `ha.ts` `storedConfigBeforeWrite()`, `saveFlowConfig()`, `freeScriptId()` | Unit-Tests `ha.test.ts` (Stub), Gate `roundtrip` (neue Flows) |
| Blueprints: Websocket `blueprint/list` (Eingaben samt `selector`, auch in Abschnitten mit `input`), `blueprint/substitute` (setzt Eingaben ein), `blueprint/save` (`domain`, `path`, `yaml`; vorhandene Datei: Fehlercode `already_exists`). `!input` darf in Listen und als ganzer Wert von `delay`/`for` stehen | `ha.ts` `loadBlueprintInputs()`, `saveBlueprint()`, `packages/ui-core/src/blueprint.ts`, `packages/transpiler/src/yaml.ts` | Unit-Tests `blueprint.test.ts` (Aufbau); Websocket von Hand gegen 2026.10.1 geprüft |
| Läufe: Websocket `trace/list`, `trace/get` (`domain`, `item_id`, `run_id`), Logbuch `logbook/get_events` | `ha.ts`, `flode-debug.ts` | Unit-Tests `trace-mapping`, Gate `actions` |
| KI: `ai_task.generate_data` und `ai_task/preferences/get`; KI-Entitäten beginnen mit `ai_task.` | `packages/ui-core/src/ai-task.ts` | Unit-Tests `ai-task` |
| Panel: `panel_custom.async_register_panel` mit `module_url`, `require_admin=True`; Cache-Bust über `?v=<Startzeit>` | `custom_components/flode/panel.py` | Gate (Panel lädt), pytest `tests/test_panel.py` |
| Neu-Laden des Eintrags: `frontend.async_remove_panel` gibt den Pfad frei (sonst „Overwriting panel“-ValueError beim nächsten Setup); statische Pfade lassen sich aus aiohttp nicht entfernen, darum nur einmal je HA-Lauf (Merker in `hass.data`) | `custom_components/flode/panel.py` | pytest `tests/test_panel.py` |
| `single_config_entry: true` im Manifest: HA bricht einen zweiten Einrichtungsversuch mit `single_instance_allowed` ab; den Text dazu nimmt HA aus `translations/<sprache>.json` unter `config.abort.single_instance_allowed`. Vereinfachtes Chinesisch heißt dort `zh-Hans` | `manifest.json`, `config_flow.py`, `translations/` | pytest `tests/test_config_flow.py`, `tests/test_translations.py` |
| Der Panel-Host malt keinen eigenen Hintergrund: Bis 2026.10 (und noch in 2026.11.0b2) malt HAs `ha-panel-custom` die Grundfarbe dahinter, ab 2026.11 HA den Theme-Hintergrund (`--ha-panel-background`, Entwickler-Blog 28.10.2026). Die Arbeitsfläche (`.pane`) behält ihren eigenen | `flode-panel.ts` `:host`, `flode-canvas.ts` `.pane` | keiner (Sichtprüfung 26.10.18) |
| YAML-Formen, die FLODE verlustfrei durchreicht: zweckgebundene Auslöser/Bedingungen (`trigger: zone.entered`, `condition: alarm_control_panel.is_armed`) mit `target:`/`options:`, `target.exclude` (seit 2026.11), `not_from`/`not_to` (null-Werte bleiben stehen) | `packages/transpiler/src` (`raw-step`, `trigger-model.ts` `MEANINGFUL_NULL_KEYS`) | Transpiler-Rundreise-Tests, Gate `roundtrip` |
| Weitere Formen, die FLODE unverändert zurückschreibt: Kurzform-Logik `- and:/or:/not: […]` in `conditions:` (ohne `condition:`), verschachtelte Auslöserliste `- triggers: […]` (ohne eigenen Typ), `delay: 5` (Zahl = Sekunden), unbekannte Schlüssel oben in der Automation (z. B. aus einer neueren HA-Version) | `YamlParser.ts` `parseConditions()`, `parseTriggers()`, `unknownTopLevelKeys()`; `strategies/base.ts` `buildAutomationSettings()` | Unit-Tests `lossless-review-roundtrip`, Gate-Flows `shorthand-logic-conditions`, `nested-trigger-list`, `number-like-strings` |
| Leerer Text ist in HA ein Wert (`state: ''`, `to: ''`, MQTT `payload: ''`), `set_conversation_response: null` löscht die Antwort, und jeder Schritt darf `note` tragen (`CONF_NOTE`, nur für HAs Oberfläche). FLODE schreibt alles unverändert zurück; Auslöser in `wait_for_trigger`, die FLODE nicht abbildet, bleiben samt Schritt roh | `packages/shared/src/schemas/trigger-model.ts`, `YamlParser.ts`, `strategies/steps.ts`, `ha-step.ts` | Unit-Tests `lossless-fields-roundtrip`, `ha-step`, Gate-Flow `notes-and-empty-values` |
| HA liest YAML nach YAML 1.1 (`1_000`, `0x_1F`, `0_7` sind Zahlen); FLODE schreibt jedes YAML, das wieder eingelesen wird, mit `dumpHaYaml` (solche Texte in Anführungszeichen) | `packages/transpiler/src/yaml.ts`, `script.ts`, `FlowTranspiler.ts`, `flode-panel.ts` (Öffnen), `flow-yaml.ts` | Unit-Tests `lossless-review-roundtrip`, `yaml-parser-ha-yaml` |
| `!secret`, `!input`, `!include…`, `!env_var` löst nur HAs YAML-Lader in seinen Dateien auf; die Config-API (JSON) kann sie nicht speichern. FLODE lehnt eingefügtes YAML damit mit klarer Meldung ab | `packages/transpiler/src/yaml.ts` `loadHaYaml()` | Unit-Tests `lossless-review-roundtrip` |
| Im Block `conditions:` und bei einem Bedingungs-Schritt der Aktionen kennt HA kein „sonst“; FLODE zeigt dort nur einen Ausgang (#40) | `packages/frontend/src/flow-model.ts` `isGateCondition()`, Transpiler `extractLeadingConditions()` | Unit-Tests `flow-model.test.ts` |
| `hass.language` ist ein BCP-47-Tag; Chinesisch kommt als `zh-Hans` (vereinfacht) bzw. `zh-Hant` (traditionell). FLODE zeigt Chinesisch nur für `zh`, `zh-Hans`, `zh-CN`, `zh-SG`, sonst Englisch | `packages/frontend/src/strings.ts` `uiLanguage()` (auch für `ui-core`-Texte über `i18n.ts`) | Unit-Tests `strings.test.ts` |
| Sonnen-/Kalender-Versatz zeigt FLODE roh an, ohne das Vorzeichen zu deuten (seit 2026.11 entscheidet das Vorzeichen vor/nach, Core #184855) | `packages/ui-core/src/node-summary.ts` | keiner |
| Die Panel-Dateien liefert HAs statischer Pfad über aiohttp aus; liegt `<datei>.gz` / `.br` daneben, schickt aiohttp diese, wenn der Browser sie annimmt (geprüft 2026.10, aiohttp 3.14). Fehlt das, kommen die unkomprimierten Dateien, nur größer | `packages/frontend/vite.config.ts` `precompress()`, `panel.py` | curl mit `Accept-Encoding` gegen das Test-HA (Sichtprüfung 14.11.2026) |
| `ha-button size="small"`: 2026.3 kennt nur `small`/`medium`, ab 2026.10 heißt es `s` (`small` gilt als veraltet, Konsolenwarnung, soll „in der nächsten Hauptversion“ wegfallen). FLODE bleibt bei `small`, bis die Mindestversion `s` kennt oder HA `small` streicht | `flode-panel.ts` (Knopf „Zur Karte“) | keiner |
| HA ersetzt `hass` und seine Teile (`localize`, `locale`, `services`, `devices`, `areas`, `entities`, `states`) als neue Objekte, wenn sie sich ändern, und ändert sie nie an Ort und Stelle. FLODEs Kartentext- und Fehler-Caches erkennen Änderungen an der Objekt-Identität; änderte HA sie in place, blieben Karten veraltet | `packages/frontend/src/i18n.ts` (Summary-Kontext), `node-meta.ts` (Issue-Cache) | Unit-Tests `render-caches.test.ts`, Gate `cards` |
| HAs `Store` meldet einen gescheiterten Schreibvorgang nicht (nur Logeintrag); `Store.async_save` schreibt sofort, `async_remove` löscht die Datei. FLODE liest darum nach jedem Schreiben die Datei zurück. Eine kaputte Datei benennt HA in `<name>.corrupt.<zeit>` um | `custom_components/flode/layouts.py` | pytest `tests/test_layouts.py` (echter Store) |
| Unbekannte Websocket-Befehle beantwortet HA mit Fehlercode `unknown_command`; daran erkennt das Panel eine ältere, noch laufende Integration | `packages/frontend/src/layout-store.ts` `isUnknownCommand()` | Unit-Tests `layout-store.test.ts`; von Hand gegen 2026.12.3 mit FLODE 26.12.7 |
| `entity_registry_updated` mit `action: remove` kommt, wenn eine Automation oder ein Skript gelöscht wird; `automations.yaml` und `scripts.yaml` im Konfigordner enthalten alles, was HAs Editor speichern kann, die `unique_id` der Entität ist die Konfig-Id. Erst wenn Datei und Registry die Id nicht kennen, gilt ein Layout als verwaist | `custom_components/flode/__init__.py`, `layouts.py` `async_prune()` | pytest `tests/test_layouts.py` |
| Websocket `automation/config` und `script/config` (`entity_id`) liefern die geladene Konfig (`raw_config`), bei Blueprints die eingesetzte; damit findet das Aufräumen Blöcke in Paketen und Blueprints und wartet, bis HA neu geladen hat | `packages/frontend/src/layout-cleanup.ts` | Unit-Tests `layout-cleanup.test.ts` (nachgestellt); von Hand gegen 2026.12.3 |
| `POST config/<art>/config/<id>` lädt danach neu und bricht dabei laufende Läufe dieser Automation bzw. dieses Skripts ab; unveränderte andere laufen weiter. Laufende erkennt FLODE an `current` > 0, Skripte auch an `on` | `layout-cleanup.ts` `isRunning()` | Unit-Tests `layout-cleanup.test.ts`; von Hand gegen 2026.12.3 |
| Diagnose liest HAs internes `homeassistant.components.frontend.DATA_PANELS` (ob das Panel registriert ist) | `custom_components/flode/diagnostics.py` | pytest `tests/test_diagnostics.py` (gegen HA 2026.3.1 und, wöchentlich, die neueste HA) |
| `ha-icon-button` gibt `aria-pressed` nicht an seinen inneren Knopf weiter; der echte `<button>` liegt in offenen Shadow-Roots (2026.10: `ha-icon-button` → `ha-button` → `button`, früher `mwc-icon-button` → `button`). FLODEs Umschalter suchen ihn dort und setzen `aria-pressed` selbst; findet sich keiner, fehlt nur die Ansage | `packages/frontend/src/flode-toggle-button.ts` `innerButton()` | Unit-Tests `toggle-button-dom.test.ts` (nachgestellte Verschachtelung), Gate `cards` (Schalter „Kartentext wie HA“ mit `pressed` in Chromium und WebKit) |
| `ha-dropdown` meldet seine Tastatursteuerung (Fokus auf den ersten Eintrag, ↑↓, Tab) nur an, wenn es nach dem ersten Zeichnen geöffnet wird; mit `open` beim ersten Zeichnen bleibt sie aus (2026.10). FLODE öffnet das Rechtsklickmenü darum einen Frame später | `flode-panel.ts` `openCanvasMenu()` | Unit-Test `panel-dom.test.ts` (Reihenfolge), Gate `actions` |
| Neue Skript-Id: frei ist nur, was weder eine Skript-Entität hat noch per `GET config/script/config/<id>` eine Konfig liefert (Skripte ohne Entität in scripts.yaml) | `ha.ts` `freeScriptId()` | Unit-Test `ha.test.ts` |

## Fremde Integrationen

Integrationen, deren Entitäten oder Attribute FLODE liest (Domain, was genau, wo):

- `ai_task` (Entitäten, Dienst `generate_data`, Einstellung „bevorzugte Entität“): KI-Assistent, `ui-core/src/ai-task.ts`
- `automation` / `script`: Konfig-API, Traces, `last_triggered`, `ha.ts`
- `logbook`: Läufe ohne Trace, `ha.ts`

## Prüfbefehl

Volles Gate gegen eine andere HA-Version in einem eigenen Ordner (Docker, Port ab 8501):

```sh
FLODE_GATE_DIR=$HOME/Software/flode-beta-test FLODE_GATE_PORT=8501 \
FLODE_GATE_URL=http://localhost:8501 FLODE_GATE_HA_VERSION=beta dev/gate/gate.sh
```
