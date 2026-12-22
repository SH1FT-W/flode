"""FLODE - Visual automation editor for Home Assistant."""

from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.debounce import Debouncer
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .layouts import (
    DATA_LAYOUTS,
    KINDS,
    LayoutError,
    LayoutStore,
    async_remove_layouts,
)
from .panel import async_register_panel, async_unregister_panel
from .websocket import async_register_commands

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

# Deleting several automations at once is one tidy-up of the layouts.
PRUNE_DELAY = 5


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the websocket commands."""
    async_register_commands(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up FLODE from a config entry."""
    layouts = LayoutStore(hass)
    await layouts.async_load()
    # Last of what can fail: a panel left behind would block the next attempt.
    await async_register_panel(hass, entry)
    hass.data[DATA_LAYOUTS] = layouts
    _async_prune_when_flows_go(hass, entry, layouts)
    _LOGGER.info("FLODE integration set up successfully")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    async_unregister_panel(hass)
    if layouts := hass.data.pop(DATA_LAYOUTS, None):
        await layouts.async_close()
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Delete FLODE's own file. Automations and scripts are not touched."""
    await async_remove_layouts(hass)


@callback
def _async_prune_when_flows_go(
    hass: HomeAssistant, entry: ConfigEntry, layouts: LayoutStore
) -> None:
    """Drop the layouts of deleted flows: once HA has started and after each deletion."""

    async def prune() -> None:
        try:
            if removed := await layouts.async_prune():
                _LOGGER.debug("Removed the layouts of %s deleted flows", removed)
        except LayoutError as err:
            _LOGGER.warning("Layouts of deleted flows were not removed: %s", err)

    debouncer = Debouncer(
        hass, _LOGGER, cooldown=PRUNE_DELAY, immediate=False, function=prune
    )

    @callback
    def on_registry_updated(event: Event[er.EventEntityRegistryUpdatedData]) -> None:
        if (
            event.data["action"] == "remove"
            and event.data["entity_id"].partition(".")[0] in KINDS
        ):
            debouncer.async_schedule_call()

    @callback
    def on_started(_hass: HomeAssistant) -> None:
        debouncer.async_schedule_call()

    entry.async_on_unload(debouncer.async_shutdown)
    entry.async_on_unload(async_at_started(hass, on_started))
    entry.async_on_unload(
        hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, on_registry_updated)
    )
