"""Config flow texts: every language FLODE speaks, with the same keys as English."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.helpers.translation import async_get_translations

from custom_components.flode.const import DOMAIN

TRANSLATIONS = (
    Path(__file__).parent.parent / "custom_components" / DOMAIN / "translations"
)

# The UI languages of the panel (packages/frontend/src/strings.ts), as HA names them.
PANEL_LANGUAGES = {"en", "de", "nl", "fr", "es", "it", "pt", "pt-BR", "zh-Hans"}


def _keys(tree: dict, prefix: str = "") -> set[str]:
    keys: set[str] = set()
    for key, value in tree.items():
        path = f"{prefix}.{key}" if prefix else key
        keys |= _keys(value, path) if isinstance(value, dict) else {path}
    return keys


def test_every_panel_language_has_config_flow_texts() -> None:
    """Simplified Chinese was missing, so its users got English while adding FLODE."""
    present = {path.stem for path in TRANSLATIONS.glob("*.json")}
    assert PANEL_LANGUAGES <= present


def test_all_languages_have_the_english_keys() -> None:
    english = _keys(json.loads((TRANSLATIONS / "en.json").read_text(encoding="utf-8")))
    for path in [*TRANSLATIONS.glob("*.json"), TRANSLATIONS.parent / "strings.json"]:
        assert _keys(json.loads(path.read_text(encoding="utf-8"))) == english, path.name


async def test_second_setup_abort_has_a_text(hass: HomeAssistant) -> None:
    """The reason HA aborts a second FLODE entry with (single_config_entry) is translated."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    await hass.config_entries.flow.async_configure(result["flow_id"], {})
    await hass.async_block_till_done()
    again = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert again["reason"] == "single_instance_allowed"
    texts = await async_get_translations(hass, "de", "config", {DOMAIN})
    assert texts[f"component.{DOMAIN}.config.abort.{again['reason']}"]
