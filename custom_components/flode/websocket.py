"""Websocket commands of the panel: read and store the layout of a flow."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN
from .layouts import (
    DATA_LAYOUTS,
    FORBIDDEN_KEYS,
    KINDS,
    LayoutError,
    LayoutStore,
    async_find_blocks,
)

ERR_LAYOUT = "layout_error"


def _config_id(value: Any) -> str:
    """Validate a config id: what stands as `id:` in automations.yaml or as key in scripts.yaml."""
    if not isinstance(value, str) or not 0 < len(value) <= 255:
        raise vol.Invalid("expected an id of 1 to 255 characters")
    if value in FORBIDDEN_KEYS:
        raise vol.Invalid("id is not allowed")
    return value


FLOW = {vol.Required("kind"): vol.In(KINDS), vol.Required("config_id"): _config_id}


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    """Register the commands (once per HA run, they can't be removed)."""
    websocket_api.async_register_command(hass, ws_get_layout)
    websocket_api.async_register_command(hass, ws_set_layout)
    websocket_api.async_register_command(hass, ws_find_blocks)


def _layouts(hass: HomeAssistant) -> LayoutStore:
    if (layouts := hass.data.get(DATA_LAYOUTS)) is None:
        raise LayoutError("FLODE is not loaded")
    return layouts


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/layout/get", **FLOW})
@websocket_api.require_admin
@callback
def ws_get_layout(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the stored layout of a flow, null when there is none."""
    try:
        layout = _layouts(hass).get(msg["kind"], msg["config_id"])
    except LayoutError as err:
        connection.send_error(msg["id"], ERR_LAYOUT, str(err))
        return
    connection.send_result(msg["id"], {"layout": layout})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/layout/set",
        **FLOW,
        vol.Required("layout"): dict,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_set_layout(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Store the layout of a flow; succeeds only once it is in the file."""
    try:
        await _layouts(hass).async_set(msg["kind"], msg["config_id"], msg["layout"])
    except LayoutError as err:
        connection.send_error(msg["id"], ERR_LAYOUT, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/layout/blocks"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_find_blocks(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the automations and scripts with a layout block in their YAML."""
    connection.send_result(msg["id"], await async_find_blocks(hass))
