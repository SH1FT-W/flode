"""Where FLODE keeps the drawing of a flow: its own file, never the user's YAML.

One entry per automation or script (by its config id) in `.storage/flode.layouts`:
card positions, notes, frames, colours. Nothing in it changes what an automation
does, so losing an entry only means that the cards are arranged anew.
"""

from __future__ import annotations

import asyncio
import logging
from collections import Counter
from pathlib import Path
from typing import Any

from homeassistant.config import AUTOMATION_CONFIG_PATH, SCRIPT_CONFIG_PATH
from homeassistant.core import CoreState, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.json import json_bytes
from homeassistant.helpers.storage import Store
from homeassistant.util.hass_dict import HassKey
from homeassistant.util.json import load_json
from homeassistant.util.yaml import load_yaml

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORAGE_KEY = f"{DOMAIN}.layouts"
STORAGE_VERSION = 1

KINDS = ("automation", "script")
CONFIG_FILES = {"automation": AUTOMATION_CONFIG_PATH, "script": SCRIPT_CONFIG_PATH}

# What FLODE up to 26.12.7 and C.A.F.E. wrote into `variables:` of the automation itself.
BLOCK_NAMES = frozenset({"_flode_metadata", "_cafe_metadata"})

# A flow with 500 cards takes about 40 KB.
MAX_LAYOUT_BYTES = 512 * 1024
MAX_DEPTH = 10
# The panel reads the layout into JavaScript objects, where these keys are special.
FORBIDDEN_KEYS = frozenset({"__proto__", "constructor", "prototype"})

type Layouts = dict[str, dict[str, dict[str, Any]]]


class LayoutError(HomeAssistantError):
    """A layout that could not be read, checked or stored."""


def check_layout(layout: dict[str, Any]) -> None:
    """Raise LayoutError for a layout that is too big, too deep or has unsafe keys."""
    level: list[Any] = [layout]
    for _ in range(MAX_DEPTH):
        following: list[Any] = []
        for value in level:
            if isinstance(value, dict):
                if not FORBIDDEN_KEYS.isdisjoint(value):
                    raise LayoutError("The layout has a key that is not allowed")
                following.extend(value.values())
            elif isinstance(value, list):
                following.extend(value)
        level = following
        if not level:
            break
    else:
        raise LayoutError("The layout is nested too deeply")
    try:
        size = len(json_bytes(layout))
    except (TypeError, ValueError) as err:
        raise LayoutError(f"The layout cannot be stored: {err}") from err
    if size > MAX_LAYOUT_BYTES:
        raise LayoutError(
            f"The layout is too big ({size // 1024} KB, at most {MAX_LAYOUT_BYTES // 1024} KB)"
        )


def _sound(data: Any) -> Layouts:
    """Return what is usable in a loaded file (it may have been edited by hand)."""
    sound: Layouts = {}
    for kind in KINDS:
        entries = data.get(kind) if isinstance(data, dict) else None
        sound[kind] = {
            config_id: layout
            for config_id, layout in (
                entries.items() if isinstance(entries, dict) else ()
            )
            if isinstance(layout, dict)
        }
    return sound


def _flows_in_file(path: str, kind: str) -> list[tuple[Any, dict[str, Any]]] | None:
    """Return the flows in automations.yaml / scripts.yaml with the id each one has there.

    None when the file does not tell (missing, empty, broken, something else in it).
    """
    try:
        content = load_yaml(path)
    except (HomeAssistantError, OSError):
        return None
    if kind == "script":
        items = list(content.items()) if isinstance(content, dict) else None
    elif isinstance(content, list):
        items = [(item.get("id"), item) for item in content if isinstance(item, dict)]
    else:
        items = None
    if items is None:
        return None
    return [
        (config_id, config if isinstance(config, dict) else {})
        for config_id, config in items
    ]


async def async_flows_in_file(
    hass: HomeAssistant, kind: str
) -> list[tuple[Any, dict[str, Any]]] | None:
    """Return the flows in the file Home Assistant's own editor writes (_flows_in_file)."""
    return await hass.async_add_executor_job(
        _flows_in_file, hass.config.path(CONFIG_FILES[kind]), kind
    )


async def async_find_blocks(hass: HomeAssistant) -> dict[str, Any]:
    """Return the automations and scripts whose YAML still has a layout block in it.

    `editable`: Home Assistant finds exactly this one by its id. It finds none without
    an id or with a number as id, and saving a duplicated id overwrites all of them.
    """
    found: dict[str, Any] = {"flows": [], "unreadable": []}
    for kind in KINDS:
        flows = await async_flows_in_file(hass, kind)
        if flows is None:
            path = Path(hass.config.path(CONFIG_FILES[kind]))
            if await hass.async_add_executor_job(_has_content, path):
                found["unreadable"].append(path.name)
            continue
        ids = Counter(str(config_id) for config_id, _ in flows)
        for config_id, config in flows:
            variables = config.get("variables")
            if not isinstance(variables, dict) or BLOCK_NAMES.isdisjoint(variables):
                continue
            text_id = "" if config_id is None else str(config_id)
            alias = config.get("alias")
            found["flows"].append(
                {
                    "kind": kind,
                    "config_id": text_id,
                    "name": alias if isinstance(alias, str) and alias else text_id,
                    "blueprint": "use_blueprint" in config,
                    "editable": isinstance(config_id, str)
                    and text_id != ""
                    and ids[text_id] == 1,
                }
            )
    return found


def _has_content(path: Path) -> bool:
    try:
        return path.stat().st_size > 0
    except FileNotFoundError:
        return False
    except OSError:
        return True


class LayoutStore:
    """The layouts, in memory and on disk. What is in memory is always on disk too."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize; call async_load before anything else."""
        self._hass = hass
        self._store: Store[Layouts] = Store(
            hass, STORAGE_VERSION, STORAGE_KEY, atomic_writes=True
        )
        self._layouts: Layouts = {kind: {} for kind in KINDS}
        self._lock = asyncio.Lock()
        # Why the store can't be used; None while it can.
        self._unusable: str | None = "not loaded"

    async def async_load(self) -> None:
        """Read the file. A file that can't be read makes the store unusable, not FLODE."""
        try:
            self._layouts = _sound(await self._store.async_load())
        except (HomeAssistantError, NotImplementedError, OSError) as err:
            # Written by a newer FLODE, no access …: leave the file as it is.
            self._unusable = f"{STORAGE_KEY} cannot be read: {err}"
            _LOGGER.error("%s", self._unusable)
            return
        self._unusable = None

    async def async_close(self) -> None:
        """Let a running write finish and refuse any later one."""
        async with self._lock:
            self._unusable = "FLODE is not loaded"

    @callback
    def counts(self) -> dict[str, int]:
        """Return how many layouts are stored per kind."""
        return {kind: len(self._layouts[kind]) for kind in KINDS}

    @callback
    def get(self, kind: str, config_id: str) -> dict[str, Any] | None:
        """Return the layout stored for a flow."""
        self._check_usable()
        return self._layouts[kind].get(config_id)

    async def async_set(
        self, kind: str, config_id: str, layout: dict[str, Any]
    ) -> None:
        """Store a layout. Returns only once it is in the file, else raises LayoutError."""
        check_layout(layout)
        async with self._lock:
            self._check_usable()
            await self._async_write(
                {**self._layouts, kind: {**self._layouts[kind], config_id: layout}}
            )

    async def async_prune(self) -> int:
        """Drop the layouts of flows that are certainly gone; returns how many."""
        if self._unusable or self._hass.state is not CoreState.running:
            return 0
        known = self._layouts
        gone: list[tuple[str, str]] = []
        registry = er.async_get(self._hass)
        for kind in KINDS:
            candidates = [
                config_id
                for config_id in known[kind]
                if registry.async_get_entity_id(kind, kind, config_id) is None
            ]
            if not candidates:
                continue
            in_file = await async_flows_in_file(self._hass, kind)
            if in_file is None:
                continue
            ids = {str(config_id) for config_id, _ in in_file}
            gone += [(kind, key) for key in candidates if key not in ids]
        if not gone:
            return 0
        async with self._lock:
            if self._unusable:
                return 0
            layouts = {kind: dict(self._layouts[kind]) for kind in KINDS}
            removed = 0
            for kind, key in gone:
                # Saved again while the file was read: that one stays.
                if layouts[kind].get(key) is known[kind][key]:
                    del layouts[kind][key]
                    removed += 1
            if removed:
                await self._async_write(layouts)
            return removed

    def _check_usable(self) -> None:
        if self._unusable:
            raise LayoutError(self._unusable)

    async def _async_write(self, layouts: Layouts) -> None:
        """Write the file and read it back: Store only logs a failed write."""
        await self._store.async_save(layouts)
        try:
            on_disk = await self._hass.async_add_executor_job(
                load_json, self._store.path
            )
        except HomeAssistantError as err:
            raise LayoutError(f"{STORAGE_KEY} could not be written") from err
        if not isinstance(on_disk, dict) or on_disk.get("data") != layouts:
            raise LayoutError(f"{STORAGE_KEY} could not be written")
        self._layouts = layouts


DATA_LAYOUTS: HassKey[LayoutStore] = HassKey(f"{DOMAIN}_layouts")


async def async_remove_layouts(hass: HomeAssistant) -> None:
    """Delete FLODE's file, and copies Home Assistant set aside because they were damaged."""
    store: Store[Layouts] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
    await store.async_remove()

    def remove_damaged_copies() -> None:
        path = Path(store.path)
        for copy in path.parent.glob(f"{path.name}.corrupt.*"):
            copy.unlink(missing_ok=True)

    await hass.async_add_executor_job(remove_damaged_copies)
