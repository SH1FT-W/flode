"""The layouts in FLODE's own file: storing, limits, deleted flows, removal."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from homeassistant.util.json import SerializationError
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    MockUser,
    async_fire_time_changed,
)

from custom_components.flode import PRUNE_DELAY, layouts
from custom_components.flode.layouts import DATA_LAYOUTS, LayoutError, LayoutStore

# The test hass mocks HA's storage; here the real one is wanted (taken before the mock is on).
REAL_STORE = {
    name: getattr(Store, name)
    for name in ("_async_load", "_async_write_data", "async_remove")
}

LAYOUT = {"version": 1, "nodes": {"t": {"x": 0, "y": 1.5}}, "graph_id": "g"}


@pytest.fixture(autouse=True)
def config_dir(hass: HomeAssistant, tmp_path: Path) -> Generator[Path]:
    """A config folder of its own: these tests are about real files."""
    (tmp_path / ".storage").mkdir()
    (tmp_path / "automations.yaml").write_text("[]\n")
    (tmp_path / "scripts.yaml").write_text("{}\n")
    before = hass.config.config_dir
    hass.config.config_dir = str(tmp_path)
    with patch.multiple(Store, **REAL_STORE):
        yield tmp_path
    hass.config.config_dir = before


def stored(config_dir: Path) -> dict[str, Any] | None:
    """What is in the file, None without one."""
    path = config_dir / ".storage" / layouts.STORAGE_KEY
    return json.loads(path.read_text())["data"] if path.exists() else None


@pytest.fixture
async def store(hass: HomeAssistant) -> LayoutStore:
    """A loaded store without the integration around it."""
    store = LayoutStore(hass)
    await store.async_load()
    return store


@pytest.fixture
async def client(hass: HomeAssistant, entry: MockConfigEntry, hass_ws_client):
    """A websocket client of an admin, FLODE set up."""
    # conftest only pretends that http is there; the commands need the real one.
    hass.config.components.add("http")
    hass.config.components.remove("http")
    assert await async_setup_component(hass, "websocket_api", {})
    hass.http.async_register_static_paths = AsyncMock()
    assert await hass.config_entries.async_setup(entry.entry_id)
    return await hass_ws_client(hass)


async def call(client, command: str, **data: Any) -> dict[str, Any]:
    """Send one of FLODE's commands."""
    await client.send_json_auto_id({"type": f"flode/layout/{command}", **data})
    return await client.receive_json()


# ---- websocket -----------------------------------------------------------------


async def test_set_and_get_per_kind(client, config_dir: Path) -> None:
    """An automation and a script with the same id keep their own layouts."""
    flow = {"kind": "automation", "config_id": "x"}
    assert (await call(client, "get", **flow))["result"] == {"layout": None}
    assert (await call(client, "set", **flow, layout=LAYOUT))["success"]
    assert (await call(client, "get", **flow))["result"] == {"layout": LAYOUT}
    script = await call(client, "get", kind="script", config_id="x")
    assert script["result"] == {"layout": None}
    assert stored(config_dir) == {"automation": {"x": LAYOUT}, "script": {}}


async def test_only_admins(
    hass: HomeAssistant, client, hass_ws_client, hass_read_only_access_token: str
) -> None:
    """Whoever can't edit automations can't read or write their layouts."""
    reader = await hass_ws_client(hass, hass_read_only_access_token)
    flow = {"kind": "automation", "config_id": "x"}
    for command, extra in (("get", {}), ("set", {"layout": LAYOUT})):
        answer = await call(reader, command, **flow, **extra)
        assert answer["error"]["code"] == "unauthorized"
    await reader.send_json_auto_id({"type": "flode/layout/blocks"})
    assert (await reader.receive_json())["error"]["code"] == "unauthorized"
    assert (await call(client, "get", **flow))["result"] == {"layout": None}


@pytest.mark.parametrize(
    "data",
    [
        {"kind": "scene", "config_id": "x", "layout": LAYOUT},
        {"kind": "automation", "config_id": "", "layout": LAYOUT},
        {"kind": "automation", "config_id": "x" * 256, "layout": LAYOUT},
        {"kind": "automation", "config_id": 5, "layout": LAYOUT},
        {"kind": "automation", "config_id": "__proto__", "layout": LAYOUT},
        {"kind": "automation", "config_id": "x", "layout": [1]},
        {"kind": "automation", "config_id": "x", "layout": None},
        {"kind": "automation", "config_id": "x"},
        {
            "kind": "automation",
            "config_id": "x",
            "layout": {"nodes": {"__proto__": {}}},
        },
        {
            "kind": "automation",
            "config_id": "x",
            "layout": {"notes": [{"constructor": 1}]},
        },
        {"kind": "automation", "config_id": "x", "layout": {"a": "x" * 600_000}},
    ],
)
async def test_bad_input_is_refused(client, config_dir: Path, data: dict) -> None:
    """Wrong kinds, ids, shapes, special keys and oversized layouts store nothing."""
    answer = await call(client, "set", **data)
    assert not answer["success"]
    assert stored(config_dir) is None


def test_depth_limit() -> None:
    """A layout nested deeper than FLODE ever writes is refused."""
    nested: dict[str, Any] = {}
    for _ in range(layouts.MAX_DEPTH - 1):
        nested = {"a": nested}
    layouts.check_layout(nested)
    with pytest.raises(LayoutError, match="deeply"):
        layouts.check_layout({"a": nested})


async def test_commands_answer_while_flode_is_not_loaded(
    hass: HomeAssistant, client, entry: MockConfigEntry
) -> None:
    """The commands outlive an unloaded entry: they fail cleanly, not as unknown."""
    assert await hass.config_entries.async_unload(entry.entry_id)
    answer = await call(client, "get", kind="automation", config_id="x")
    assert answer["error"]["code"] == "layout_error"


# ---- the file --------------------------------------------------------------------


async def test_survives_a_reload(
    hass: HomeAssistant, client, entry: MockConfigEntry
) -> None:
    """The layouts are there again after the entry is reloaded."""
    flow = {"kind": "script", "config_id": "s"}
    assert (await call(client, "set", **flow, layout=LAYOUT))["success"]
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert (await call(client, "get", **flow))["result"] == {"layout": LAYOUT}


async def test_failed_write_is_an_error_and_keeps_the_old_layout(
    store: LayoutStore, config_dir: Path
) -> None:
    """Store only logs a failed write; FLODE must not report the layout as stored."""
    await store.async_set("automation", "x", LAYOUT)
    with (
        patch.object(
            Store, "_async_write_data", side_effect=SerializationError("disk full")
        ),
        pytest.raises(LayoutError, match="written"),
    ):
        await store.async_set("automation", "x", {"version": 2})
    assert store.get("automation", "x") == LAYOUT
    assert stored(config_dir)["automation"] == {"x": LAYOUT}


async def test_not_reported_as_stored_while_home_assistant_stops(
    hass: HomeAssistant, store: LayoutStore
) -> None:
    """While stopping, Store only writes at the very end: nothing is in the file yet."""
    hass.set_state(CoreState.stopping)
    with pytest.raises(LayoutError):
        await store.async_set("automation", "x", LAYOUT)
    hass.set_state(CoreState.running)


async def test_many_writes_at_once(store: LayoutStore, config_dir: Path) -> None:
    """Two windows saving different flows at the same time lose nothing."""
    await asyncio.gather(
        *(store.async_set("automation", str(n), {"n": n}) for n in range(30))
    )
    assert stored(config_dir)["automation"] == {str(n): {"n": n} for n in range(30)}


async def test_newer_file_is_left_alone(hass: HomeAssistant, config_dir: Path) -> None:
    """A file of a newer FLODE makes layouts unavailable, but is not written over."""
    path = config_dir / ".storage" / layouts.STORAGE_KEY
    text = json.dumps({"version": 99, "key": layouts.STORAGE_KEY, "data": {"a": 1}})
    path.write_text(text)
    store = LayoutStore(hass)
    await store.async_load()
    with pytest.raises(LayoutError, match="cannot be read"):
        store.get("automation", "x")
    with pytest.raises(LayoutError, match="cannot be read"):
        await store.async_set("automation", "x", LAYOUT)
    assert await store.async_prune() == 0
    assert path.read_text() == text


def wrong(**changes: Any) -> bytes:
    """Return a layout file with something else than it should have in it."""
    content = {"version": 1, "key": layouts.STORAGE_KEY, "data": {}} | changes
    return json.dumps({k: v for k, v in content.items() if v != "missing"}).encode()


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"{",
        b"\xff\xfe\x00",
        b"null",
        b"5",
        b"[]",
        b"{}",
        b'{"a":' * 5000 + b"1" + b"}" * 5000,
        wrong(version="missing"),
        wrong(version="1"),
        wrong(version=None),
        wrong(version=0),
        wrong(minor_version="x"),
        wrong(data="missing"),
        wrong(data=None),
        wrong(data=[]),
        wrong(data={"automation": [], "script": {}}),
    ],
)
async def test_damaged_file_is_set_aside(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    config_dir: Path,
    content: bytes,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Whatever is in the file: FLODE starts, keeps a copy and says so once."""
    path = config_dir / ".storage" / layouts.STORAGE_KEY
    path.write_bytes(content)
    hass.config.components.add("http")
    hass.http = Mock(async_register_static_paths=AsyncMock())
    assert await hass.config_entries.async_setup(entry.entry_id)
    copies = list(path.parent.glob(f"{path.name}.corrupt.*"))
    assert [copy.read_bytes() for copy in copies] == [content]
    errors = [
        record
        for record in caplog.records
        if record.levelname == "ERROR" and "corrupt" in record.getMessage()
    ]
    assert len(errors) == 1
    assert copies[0].name in errors[0].getMessage()
    await hass.data[DATA_LAYOUTS].async_set("automation", "x", LAYOUT)
    assert stored(config_dir) == {"automation": {"x": LAYOUT}, "script": {}}
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert len(list(path.parent.glob("*.corrupt.*"))) == 1


async def test_one_odd_entry_does_not_cost_the_others(
    hass: HomeAssistant, config_dir: Path
) -> None:
    """A single entry edited by hand is ignored, the rest of the file counts."""
    path = config_dir / ".storage" / layouts.STORAGE_KEY
    path.write_bytes(wrong(data={"automation": {"a": LAYOUT, "b": 1}}))
    store = LayoutStore(hass)
    await store.async_load()
    assert store.counts() == {"automation": 1, "script": 0}


async def test_setup_works_after_a_failed_one(
    hass: HomeAssistant, entry: MockConfigEntry, config_dir: Path
) -> None:
    """No panel is left behind that would block the next attempt."""
    hass.config.components.add("http")
    hass.http = Mock(async_register_static_paths=AsyncMock())
    with patch.object(LayoutStore, "async_load", side_effect=RuntimeError):
        assert not await hass.config_entries.async_setup(entry.entry_id)
    assert await hass.config_entries.async_reload(entry.entry_id)


# ---- deleted flows ------------------------------------------------------------------


async def test_prune_only_what_is_certainly_gone(
    hass: HomeAssistant, store: LayoutStore, config_dir: Path
) -> None:
    """Known to the registry or still in the file: stays. Neither: goes."""
    registry = er.async_get(hass)
    registry.async_get_or_create("automation", "automation", "in_registry")
    (config_dir / "automations.yaml").write_text(
        "- id: in_file\n- id: 17\n- alias: no id\n"
    )
    (config_dir / "scripts.yaml").write_text("s_in_file:\n  sequence: []\n")
    for key in ("in_registry", "in_file", "17", "gone"):
        await store.async_set("automation", key, LAYOUT)
    for key in ("s_in_file", "s_gone"):
        await store.async_set("script", key, LAYOUT)
    assert await store.async_prune() == 2
    data = stored(config_dir)
    assert set(data["automation"]) == {"in_registry", "in_file", "17"}
    assert set(data["script"]) == {"s_in_file"}


@pytest.mark.parametrize(
    "content", [None, "", "- id: [\n", "a: 1\n", "- !secret nope\n"]
)
async def test_no_prune_when_the_file_tells_nothing(
    store: LayoutStore, config_dir: Path, content: str | None
) -> None:
    """Missing, empty, broken or unexpected automations.yaml: every layout stays."""
    path = config_dir / "automations.yaml"
    path.unlink()
    if content is not None:
        path.write_text(content)
    await store.async_set("automation", "x", LAYOUT)
    assert await store.async_prune() == 0
    assert store.get("automation", "x") == LAYOUT


@pytest.mark.parametrize(
    "state", [CoreState.not_running, CoreState.starting, CoreState.stopping]
)
async def test_no_prune_while_starting_or_stopping(
    hass: HomeAssistant, store: LayoutStore, state: CoreState
) -> None:
    """Automations that are not loaded yet are not deleted ones."""
    await store.async_set("automation", "x", LAYOUT)
    hass.set_state(state)
    removed = await store.async_prune()
    hass.set_state(CoreState.running)
    assert removed == 0
    assert store.get("automation", "x") == LAYOUT


async def test_prune_spares_a_flow_saved_meanwhile(store: LayoutStore) -> None:
    """Deleted, and saved again while the YAML file is being read: the new layout stays."""
    await store.async_set("automation", "x", LAYOUT)
    fresh = {"version": 1, "nodes": {}}
    real = layouts._flows_in_file

    def slow(path: str, kind: str) -> dict[str, Any] | None:
        ids = real(path, kind)
        asyncio.run_coroutine_threadsafe(
            store.async_set("automation", "x", fresh), store._hass.loop
        ).result(5)
        return ids

    with patch.object(layouts, "_flows_in_file", slow):
        assert await store.async_prune() == 0
    assert store.get("automation", "x") == fresh


async def test_deleting_an_automation_drops_its_layout(
    hass: HomeAssistant, client, config_dir: Path
) -> None:
    """HA removes the registry entry of a deleted automation: a moment later its layout goes."""
    registry = er.async_get(hass)
    for key in ("a", "b"):
        registry.async_get_or_create("automation", "automation", key)
        await call(client, "set", kind="automation", config_id=key, layout=LAYOUT)
    registry.async_remove(registry.async_get_entity_id("automation", "automation", "a"))
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=PRUNE_DELAY + 1))
    await hass.async_block_till_done(wait_background_tasks=True)
    assert set(stored(config_dir)["automation"]) == {"b"}


async def test_nothing_is_pruned_before_home_assistant_has_started(
    hass: HomeAssistant, entry: MockConfigEntry, config_dir: Path
) -> None:
    """Set up during start: the check waits for the end of the start."""
    path = config_dir / ".storage" / layouts.STORAGE_KEY
    data = {"automation": {"gone": LAYOUT}, "script": {}}
    path.write_text(
        json.dumps({"version": 1, "key": layouts.STORAGE_KEY, "data": data})
    )
    hass.set_state(CoreState.not_running)
    assert await hass.config_entries.async_setup(entry.entry_id)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=PRUNE_DELAY + 1))
    await hass.async_block_till_done(wait_background_tasks=True)
    assert stored(config_dir) == data
    await hass.async_start()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=PRUNE_DELAY * 2))
    await hass.async_block_till_done(wait_background_tasks=True)
    assert stored(config_dir)["automation"] == {}


# ---- blocks left in the YAML -------------------------------------------------------


async def test_finds_the_blocks_in_the_yaml(client, config_dir: Path) -> None:
    """Old and new name of the block, with and without variables of one's own."""
    (config_dir / "automations.yaml").write_text(
        "- id: one\n  alias: One\n  variables: {_flode_metadata: {version: 1}}\n"
        "- id: 2\n  variables: {_cafe_metadata: null, mine: 1}\n"
        "- id: bp\n  use_blueprint: {path: a.yaml}\n  variables: {_flode_metadata: 1}\n"
        "- id: clean\n  variables: {mine: 1}\n"
        "- id: odd\n  variables: [_flode_metadata]\n"
        "- alias: no id\n  variables: {_flode_metadata: 1}\n"
        "- id: twice\n  variables: {_flode_metadata: 1}\n"
        "- id: twice\n  variables: {_flode_metadata: 2}\n"
    )
    (config_dir / "scripts.yaml").write_text(
        "s:\n  alias: S\n  variables: {_flode_metadata: {}}\nbroken:\n"
    )
    await client.send_json_auto_id({"type": "flode/layout/blocks"})
    assert (await client.receive_json())["result"] == {
        "flows": [
            {"kind": kind, "config_id": config_id, "name": name, "reason": reason}
            for kind, config_id, name, reason in (
                ("automation", "one", "One", None),
                ("automation", "2", "2", "id"),
                ("automation", "bp", "bp", "blueprint"),
                ("automation", "", "no id", "id"),
                ("automation", "twice", "twice", "id"),
                ("automation", "twice", "twice", "id"),
                ("script", "s", "S", None),
            )
        ],
        "unreadable": [],
    }


async def blocks(client) -> dict[str, Any]:
    """Return why each flow found can't be edited, by its config id."""
    await client.send_json_auto_id({"type": "flode/layout/blocks"})
    result = (await client.receive_json())["result"]
    assert result["unreadable"] == []
    return {flow["config_id"]: flow["reason"] for flow in result["flows"]}


BLOCK = "  variables: {_flode_metadata: {version: 1}}\n"


@pytest.mark.parametrize(
    ("other", "reason"),
    [
        ("  actions: !include other.yaml\n", "include"),
        ("  actions: !include_dir_list some\n", "include"),
        ("  actions: [{delay: !env_var FLODE_TEST 5}]\n", "include"),
        ("  !env_var FLODE_TEST a: 5\n", "include"),
        ("  # !include other.yaml\n", None),
        ("  description: Use !include or !env_var here!\n", None),
        ("  description: '!include other.yaml'\n", None),
        ("  description: |\n    !include other.yaml\n", None),
        ("  description: !!str 5\n", None),
    ],
)
async def test_a_file_with_includes_is_left_alone(
    client, config_dir: Path, other: str, reason: str | None
) -> None:
    """Any save would replace the tags in the whole file, so no flow in it is cleaned."""
    (config_dir / "other.yaml").write_text("[]\n")
    (config_dir / "some").mkdir()
    (config_dir / "automations.yaml").write_text(f"- id: a\n{BLOCK}- id: b\n{other}")
    (config_dir / "scripts.yaml").write_text(f"s:\n{BLOCK}")
    assert await blocks(client) == {"a": reason, "s": None}


@pytest.mark.parametrize(
    ("value", "reason"),
    [
        ("9007199254740991", None),
        ("9007199254740992", "value"),
        ("-9007199254740993", "value"),
        ("[{a: [12345678901234567890]}]", "value"),
        ("'12345678901234567890'", None),
        ("1.5", None),
        (".inf", "value"),
        (".nan", "value"),
        ("2026-12-22", "value"),
        ("{1: a}", "value"),
        ("{on: a}", "value"),
        ("!input x", "value"),
    ],
)
async def test_values_the_panel_would_change(
    client, config_dir: Path, value: str, reason: str | None
) -> None:
    """The panel is JavaScript: what it can't give back exactly is not cleaned."""
    (config_dir / "automations.yaml").write_text(
        f"- id: a\n{BLOCK}  actions: {value}\n- id: b\n{BLOCK}"
    )
    assert await blocks(client) == {"a": reason, "b": None}


async def test_a_value_in_the_block_itself_does_not_matter(
    client, config_dir: Path
) -> None:
    """The block goes anyway."""
    (config_dir / "automations.yaml").write_text(
        "- id: a\n  variables: {_flode_metadata: {1: 12345678901234567890}}\n"
    )
    assert await blocks(client) == {"a": None}


async def test_tells_the_initial_state(client, config_dir: Path) -> None:
    """The panel compares it with the state the automation is in."""
    (config_dir / "automations.yaml").write_text(
        "".join(
            f"- id: '{n}'\n  initial_state: {value}\n{BLOCK}"
            for n, value in enumerate(("true", "'on'", "{a: b}", "null"))
        )
    )
    await client.send_json_auto_id({"type": "flode/layout/blocks"})
    flows = (await client.receive_json())["result"]["flows"]
    assert [flow["initial_state"] for flow in flows] == [True, "on", None, None]


async def test_says_which_file_it_could_not_read(client, config_dir: Path) -> None:
    """A broken file is named; one that is missing or empty has no blocks."""
    (config_dir / "automations.yaml").write_text("- id: [\n")
    (config_dir / "scripts.yaml").unlink()
    await client.send_json_auto_id({"type": "flode/layout/blocks"})
    assert (await client.receive_json())["result"] == {
        "flows": [],
        "unreadable": ["automations.yaml"],
    }


# ---- removal -------------------------------------------------------------------------


async def test_removing_the_integration_deletes_the_file(
    hass: HomeAssistant, client, entry: MockConfigEntry, config_dir: Path
) -> None:
    """Nothing of FLODE is left in .storage, and the automations are not touched."""
    automations = "- id: x\n  variables:\n    _flode_metadata: {version: 1}\n"
    (config_dir / "automations.yaml").write_text(automations)
    await call(client, "set", kind="automation", config_id="x", layout=LAYOUT)
    storage = config_dir / ".storage"
    (storage / f"{layouts.STORAGE_KEY}.corrupt.2026-12-22T10:00:00").write_text("{")
    running = hass.data[DATA_LAYOUTS]
    late = asyncio.gather(
        *(running.async_set("automation", str(n), LAYOUT) for n in range(5)),
        return_exceptions=True,
    )
    await hass.config_entries.async_remove(entry.entry_id)
    await late
    await hass.async_block_till_done()
    assert [path.name for path in storage.iterdir() if "flode" in path.name] == []
    assert (config_dir / "automations.yaml").read_text() == automations


async def test_removing_works_without_a_file(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """Never saved anything: removing is fine too."""
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.config_entries.async_remove(entry.entry_id)
    assert hass.config_entries.async_entries("flode") == []


async def test_admin_user_fixture_is_admin(hass_admin_user: MockUser) -> None:
    """The other tests rely on the default client being an admin."""
    assert hass_admin_user.is_admin
