"""Where FLODE keeps the drawing of a flow: its own file, never the user's YAML.

One entry per automation or script (by its config id) in `.storage/flode.layouts`:
card positions, notes, frames, colours. Nothing in it changes what an automation
does, so losing an entry only means that the cards are arranged anew.
"""

from __future__ import annotations

import asyncio
import logging
import math
from collections import Counter
from pathlib import Path
from typing import Any

import yaml
from homeassistant.config import AUTOMATION_CONFIG_PATH, SCRIPT_CONFIG_PATH
from homeassistant.core import CoreState, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.json import json_bytes
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util.hass_dict import HassKey
from homeassistant.util.json import json_loads, load_json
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

# Up to here JavaScript (the panel) knows every whole number exactly.
MAX_SAFE_INTEGER = 2**53 - 1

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


def _is_layout_file(content: Any) -> bool:
    """Tell whether loaded JSON has the form of the file, or is one of a newer FLODE."""
    if (
        not isinstance(content, dict)
        or type(version := content.get("version")) is not int
        or type(content.get("minor_version", 1)) is not int
        or version < 1
        or "data" not in content
    ):
        return False
    if version > STORAGE_VERSION:
        return True
    data = content["data"]
    return isinstance(data, dict) and all(
        isinstance(data.get(kind, {}), dict) for kind in KINDS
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


def _has_replaced_tags(path: str) -> bool:
    """Tell whether Home Assistant puts something else into the file with any save.

    It loads the whole file and writes it back, with the content of an `!include…`
    and the value of an `!env_var` in the place of the tag. In doubt True.
    """
    try:
        text = Path(path).read_text(encoding="utf-8")
        if "!" not in text:
            return False
        level = [
            yaml.compose(text, Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader))
        ]
    except (OSError, ValueError, RecursionError, yaml.YAMLError):
        return True
    seen: set[int] = set()
    while level:
        node = level.pop()
        if node is None or id(node) in seen:
            continue
        seen.add(id(node))
        if node.tag.startswith(("!include", "!env_var")):
            return True
        if isinstance(node, yaml.MappingNode):
            level.extend(part for pair in node.value for part in pair)
        elif isinstance(node, yaml.SequenceNode):
            level.extend(node.value)
    return False


def _survives_the_panel(value: Any) -> bool:
    """Tell whether a value comes back the same after a trip to the panel, as JSON.

    Not so: whole numbers JavaScript rounds, `.inf` and `.nan`, dates, keys that
    are no text.
    """
    if value is None or isinstance(value, (str, bool)):
        return True
    if isinstance(value, int):
        return abs(value) <= MAX_SAFE_INTEGER
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, list):
        return all(_survives_the_panel(item) for item in value)
    return isinstance(value, dict) and all(
        isinstance(key, str) and _survives_the_panel(item)
        for key, item in value.items()
    )


def _without_block(config: dict[str, Any]) -> dict[str, Any]:
    variables = {
        name: value
        for name, value in config["variables"].items()
        if name not in BLOCK_NAMES
    }
    return {**config, "variables": variables}


def _blocks_in_file(path: str, kind: str) -> list[dict[str, Any]] | None:
    """Return the flows of a file with a layout block in them (see async_find_blocks)."""
    flows = _flows_in_file(path, kind)
    if flows is None:
        return None
    found: list[dict[str, Any]] = []
    ids = Counter(str(config_id) for config_id, _ in flows)
    replaced_tags: bool | None = None
    for config_id, config in flows:
        variables = config.get("variables")
        if not isinstance(variables, dict) or BLOCK_NAMES.isdisjoint(variables):
            continue
        if replaced_tags is None:
            replaced_tags = _has_replaced_tags(path)
        text_id = "" if config_id is None else str(config_id)
        reason = None
        if "use_blueprint" in config:
            reason = "blueprint"
        elif replaced_tags:
            reason = "include"
        elif not isinstance(config_id, str) or not text_id or ids[text_id] > 1:
            reason = "id"
        else:
            try:
                if not _survives_the_panel(_without_block(config)):
                    reason = "value"
            except RecursionError:
                reason = "value"
        alias = config.get("alias")
        found.append(
            {
                "kind": kind,
                "config_id": text_id,
                "name": alias if isinstance(alias, str) and alias else text_id,
                "reason": reason,
            }
        )
        if "initial_state" in config:
            initial = config["initial_state"]
            found[-1]["initial_state"] = (
                initial if isinstance(initial, (str, bool, int, float)) else None
            )
    return found


async def async_find_blocks(hass: HomeAssistant) -> dict[str, Any]:
    """Return the automations and scripts whose YAML still has a layout block in it.

    `reason` says why saving one through Home Assistant would do more than remove
    the block, so that FLODE leaves it alone:
    - `blueprint`: the block may be in the blueprint.
    - `include`: the file has `!include…` or `!env_var` in it.
    - `id`: Home Assistant finds none without an id or with a number as id, and
      saving a duplicated id overwrites one with the other.
    - `value`: it has a value the panel can't give back unchanged.
    """
    found: dict[str, Any] = {"flows": [], "unreadable": []}
    for kind in KINDS:
        path = Path(hass.config.path(CONFIG_FILES[kind]))
        flows = await hass.async_add_executor_job(_blocks_in_file, str(path), kind)
        if flows is not None:
            found["flows"] += flows
        elif await hass.async_add_executor_job(_has_content, path):
            found["unreadable"].append(path.name)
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
        """Read the file. A file that can't be read makes the store unusable, not FLODE.

        Home Assistant's Store sets a file aside that is no JSON, but fails on JSON
        that isn't a file of its own: that is set aside here.
        """
        try:
            await self._hass.async_add_executor_job(self._set_aside_wrong_file)
            data = await self._store.async_load()
            self._layouts = _sound(data)
        except Exception as err:  # noqa: BLE001 - whatever is in the file, FLODE must start
            # Written by a newer FLODE, no access …: leave the file as it is.
            self._unusable = f"{STORAGE_KEY} cannot be read: {err}"
            _LOGGER.error("%s", self._unusable)
            return
        self._unusable = None

    def _set_aside_wrong_file(self) -> None:
        """Rename a file that is JSON but no layout file, as Store does with a broken one."""
        path = Path(self._store.path)
        if not path.exists():
            return
        try:
            content = json_loads(path.read_bytes())
        except ValueError:
            return  # No JSON: Store sets it aside and reports it under Repairs.
        if _is_layout_file(content):
            return
        copy = path.with_name(f"{path.name}.corrupt.{dt_util.utcnow().isoformat()}")
        path.rename(copy)
        _LOGGER.error(
            "%s is no layout file; it was kept as %s, FLODE starts without layouts",
            path.name,
            copy.name,
        )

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
