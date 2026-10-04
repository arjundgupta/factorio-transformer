"""Factorio MCP server: gives Claude full control of the FactorioGPT *test world*.

It runs the Mac Factorio binary as a headless server with RCON, and you can join
the same world from your normal game (Multiplayer → Connect to address →
127.0.0.1:34297).

Targets: an entity is "x,y" (nearest entity to that point) or "#<unit_number>".
Connectors: red | green for constant combinators, poles, lamps and panels;
input_red | input_green | output_red | output_green for arithmetic, decider and
selector combinators. If the connector is omitted, combinators read output_red
and other entities read red.

Lua is used only in this test world, to build and inspect circuits. It never
does model math.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mcp.server.mcpserver import Image, MCPServer  # noqa: E402

from fio import Factorio, bp_decode, bp_encode  # noqa: E402

mcp = MCPServer(
    name="factorio",
    instructions=__doc__,
)
F = Factorio()


def _t(target: str):
    return target


def _out(r: Any) -> str:
    if isinstance(r, str):
        return r
    return json.dumps(r, indent=1, default=str)


# ------------------------------------------------------------------ lifecycle
@mcp.tool()
def factorio_status() -> str:
    """Show whether the test server is running, plus its tick, pause state, speed, connected players and entity count."""
    if not F.running():
        return _out({"running": False, "worlds": F.list_worlds(), **F.join_info()})
    return _out({"running": True, "world": F.world, **F.status(), **F.join_info()})


@mcp.tool()
def factorio_start(world: str = "main", fresh: bool = False, lab: bool = False) -> str:
    """Start the headless test server on a named world (harness/server/data/saves/<world>.zip).

    A new world is an exactly-default freeplay map, like single player.
    lab=True instead makes a flat checkerboard lab. fresh=True wipes and recreates the world.
    """
    return _out(F.start(world, fresh, lab))


@mcp.tool()
def factorio_stop(save: bool = True) -> str:
    """Stop the test server, saving first by default. This disconnects any joined players."""
    return _out(F.stop(save))


@mcp.tool()
def factorio_save(name: str = "") -> str:
    """Save the world. Without a name it saves the current world; with a name it saves a copy as <name>.zip."""
    return _out(F.save(name or None))


@mcp.tool()
def factorio_list_worlds() -> str:
    """List the saved test worlds."""
    return _out(F.list_worlds())


@mcp.tool()
def factorio_join_info() -> str:
    """Show how the user joins the test world from their own Factorio game."""
    return _out(F.join_info())


@mcp.tool()
def factorio_server_log(lines: int = 40) -> str:
    """Show the last lines of the server log."""
    return F.log_tail(lines)


# ------------------------------------------------------------------ world
@mcp.tool()
def factorio_prepare_lab(radius_chunks: int = 8) -> str:
    """Wipe the surface and make it a flat lab: no enemies, always day, research done, charted."""
    return _out(F.prepare_lab(radius_chunks))


@mcp.tool()
def factorio_clear_area(x1: float, y1: float, x2: float, y2: float, keep_power: bool = False) -> str:
    """Delete all entities, except characters, in the area. keep_power keeps poles and energy interfaces."""
    return _out(F.clear_area(x1, y1, x2, y2, keep_power))


@mcp.tool()
def factorio_add_power(x1: float, y1: float, x2: float, y2: float) -> str:
    """Power an area for free: an editor energy interface plus a grid of substations every 18 tiles."""
    return _out(F.add_power(x1, y1, x2, y2))


# ------------------------------------------------------------------ time
@mcp.tool()
def factorio_run_ticks(ticks: int = 1) -> str:
    """Pause the game, then advance exactly `ticks` game ticks (60 ticks = 1 s) and stay paused."""
    return _out(F.run_ticks(ticks))


@mcp.tool()
def factorio_pause(paused: bool = True) -> str:
    """Pause (True) or unpause (False) the game."""
    return _out(F.pause(paused))


@mcp.tool()
def factorio_set_speed(speed: float = 1.0) -> str:
    """Set the game speed multiplier (1 = normal 60 UPS)."""
    return _out(F.set_speed(speed))


@mcp.tool()
def factorio_benchmark(ticks: int = 600) -> str:
    """Measure the maximum UPS of the current world by running unpaused at game.speed=1000. Speed is reset to 1 afterwards."""
    return _out(F.benchmark(ticks))


# ------------------------------------------------------------------ entities
@mcp.tool()
def factorio_place(name: str, x: float, y: float, direction: str = "") -> str:
    """Place an entity, e.g. constant-combinator, arithmetic-combinator, decider-combinator, selector-combinator,
    small-lamp, display-panel, medium-electric-pole, substation, power-switch.

    direction is one of north, east, south or west; combinators take input on the back and give output on the front.
    """
    return _out(F.place(name, x, y, direction or None))


@mcp.tool()
def factorio_remove(target: str) -> str:
    """Remove one entity, given as "x,y" or "#unit"."""
    return _out(F.remove(_t(target)))


@mcp.tool()
def factorio_find(x1: float, y1: float, x2: float, y2: float, name: str = "", type: str = "",
                  deep: bool = False) -> str:
    """List the entities in an area. deep=True adds parameters, wires and live signals for each one."""
    return _out(F.find(x1, y1, x2, y2, name or None, type or None, deep))


@mcp.tool()
def factorio_inspect(target: str) -> str:
    """Show everything about one entity: control parameters or constants, wire connections, live signals on every connector, and status."""
    return _out(F.inspect(_t(target)))


@mcp.tool()
def factorio_set_constant(target: str, signals: dict[str, int], section: int = 1, replace: bool = True,
                          enabled: bool = True) -> str:
    """Set a constant combinator's signals, e.g. {"signal-A": 5, "iron-plate": -3, "fluid:water": 1}.

    Uses logistic section `section`; each section holds at most 1000 slots.
    """
    return _out(F.set_constant(_t(target), signals, section, replace, enabled))


@mcp.tool()
def factorio_set_combinator(target: str, parameters: dict[str, Any]) -> str:
    """Set the parameters of an arithmetic, decider or selector combinator, using the Factorio 2.x Lua API shape.

    Signals can be given as plain strings.
    Arithmetic: {"first_signal":"signal-each","second_signal":"signal-each","operation":"*",
                 "output_signal":"signal-Z","first_signal_networks":{"red":true,"green":false},
                 "second_signal_networks":{"red":false,"green":true}}  (use second_constant for a number)
    Decider: {"conditions":[{"first_signal":"signal-each","comparator":">","constant":0}],
              "outputs":[{"signal":"signal-each","copy_count_from_input":true}]}
    Selector: {"operation":"select","select_max":true,"index_constant":0}
    """
    return _out(F.set_combinator(_t(target), parameters))


@mcp.tool()
def factorio_connect(a: str, a_connector: str, b: str, b_connector: str) -> str:
    """Connect a circuit wire between two entities.

    Connectors: red, green, input_red, input_green, output_red, output_green.
    """
    return _out(F.connect(_t(a), a_connector, _t(b), b_connector))


@mcp.tool()
def factorio_disconnect(a: str, a_connector: str, b: str, b_connector: str) -> str:
    """Remove a circuit wire between two entities."""
    return _out(F.disconnect(_t(a), a_connector, _t(b), b_connector))


# ------------------------------------------------------------------ signals
@mcp.tool()
def factorio_read(target: str, connector: str = "") -> str:
    """Read live circuit signals: one connector, or every connector of the entity if connector is empty."""
    return _out(F.read(_t(target), connector or None))


@mcp.tool()
def factorio_watch(targets: list[str], ticks: int, connector: str = "", signals: list[str] | None = None) -> str:
    """Step the game tick by tick and record each target's signals every tick, to debug timing and latency.

    `signals` optionally limits the output to those signal names.
    """
    return _out(F.watch([_t(t) for t in targets], ticks, connector or None, signals))


# ------------------------------------------------------------------ blueprints
@mcp.tool()
def factorio_paste_blueprint(blueprint: str, x: float = 0, y: float = 0) -> str:
    """Build a blueprint string, or a path to a file containing one, at (x, y). Entities are built instantly."""
    return _out(F.paste_blueprint(blueprint, x, y))


@mcp.tool()
def factorio_export_blueprint(x1: float, y1: float, x2: float, y2: float, label: str = "fgpt",
                              out_file: str = "") -> str:
    """Export an area as a blueprint string the user can paste into any game, optionally also writing it to a file."""
    r = F.export_blueprint(x1, y1, x2, y2, label, out_file or None)
    return _out(r)


@mcp.tool()
def factorio_decode_blueprint(blueprint: str) -> str:
    """Decode a blueprint string (or a file path) into JSON. Works offline."""
    p = Path(blueprint)
    s = p.read_text() if len(blueprint) < 4096 and p.exists() else blueprint
    return _out(bp_decode(s))


@mcp.tool()
def factorio_encode_blueprint(blueprint_json: dict[str, Any]) -> str:
    """Encode blueprint JSON (e.g. {"blueprint": {...}}) into a pasteable string. Works offline."""
    return bp_encode(blueprint_json)


# ------------------------------------------------------------------ players & visuals
@mcp.tool()
def factorio_players() -> str:
    """List players with their connection state, position and controller (character or editor)."""
    return _out(F.players())


@mcp.tool()
def factorio_chat(message: str) -> str:
    """Post a chat message in the game that the user sees."""
    return _out(F.chat(message))


@mcp.tool()
def factorio_teleport_player(x: float, y: float, player: str = "") -> str:
    """Move a connected player (by default the first one) to (x, y), e.g. to show the user something."""
    return _out(F.teleport_player(x, y, player or None))


@mcp.tool()
def factorio_promote(player: str) -> str:
    """Make a player an admin so they can use /editor and console commands in the test world."""
    return F.promote(player)


@mcp.tool()
def factorio_screenshot(x: float, y: float, zoom: float = 1.0, width: int = 1600, height: int = 1000,
                        alt_mode: bool = True) -> Image | str:
    """Take a real rendered screenshot of the world centred on (x, y). The user must be connected,
    because their game client does the rendering. zoom 1 is about 32 px per tile.
    alt_mode shows signal and recipe overlays.
    """
    r = F.screenshot(x, y, zoom, width, height, alt_mode)
    if r.get("ok"):
        return Image(path=r["res"]["path"])
    return _out(r)


@mcp.tool()
def factorio_ascii_map(x1: float, y1: float, x2: float, y2: float) -> str:
    """Text top-down map of an area, one character per tile. Works without a connected player."""
    return F.ascii_map(x1, y1, x2, y2)


# ------------------------------------------------------------------ FactorioGPT
@mcp.tool()
def factoriogpt_chat(prompt: str, build: str = "v1") -> str:
    """Ask a deployed FactorioGPT build (v0, v1 or v3) a question. Types the prompt on its in-game keyboard,
    runs it at normal game speed, and returns the conversation as shown on its display panels."""
    from chat import chat
    return chat(build, prompt, f=F)


# ------------------------------------------------------------------ escape hatches
@mcp.tool()
def factorio_lua(body: str) -> str:
    """Run a Lua function body in the test world and return its result as JSON.

    Prelude helpers are available: S (surface), F (force), W (wire ids), target(t), describe(e, deep),
    net_signals(e, id), all_signals(e), sigid(name), conn(e, name), CONN.
    Example: 'return #S.find_entities_filtered{type="lamp"}'
    """
    return _out(F.lua(body))


@mcp.tool()
def factorio_lua_raw(code: str) -> str:
    """Run raw Lua exactly as given (no prelude). Use rcon.print(...) to return text."""
    return F.lua_raw(code)


@mcp.tool()
def factorio_command(command: str) -> str:
    """Run a raw server console command, e.g. '/players', '/server-save', '/time'."""
    return F.command(command)


if __name__ == "__main__":
    mcp.run("stdio")
