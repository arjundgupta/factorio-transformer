"""M0 discovery: measure the combinator facts that shape the whole design.

Starts the test server, builds small probe circuits with Lua (test save only),
lets the circuits run, then reads the results back as JSON.
"""
from __future__ import annotations

import json
import sys
import time

from rcon import Rcon, start_server
from luakit import PRELUDE, lua_json  # noqa: F401

SETUP = r"""
-- Power for everything: an editor energy interface plus substations.
local eei = put("electric-energy-interface", -4, 0)
eei.power_production = 1e9; eei.electric_buffer_size = 1e9
for x = 0, 40, 18 do for y = 0, 36, 18 do put("substation", x, y) end end

local A = V("signal-A"); local B = V("signal-B"); local C = V("signal-C")
local Z = V("signal-Z"); local R = V("signal-R")
local EACH = V("signal-each")
local results = {}

-- P1: each[red] * each[green] -> Z  (dot product).  x=(3,-1,2) red, w=(2,4,1) green -> 4
local x1 = const(2, 2, {{A,3},{B,-1},{C,2}})
local w1 = const(2, 4, {{A,2},{B,4},{C,1}})
local a1 = put("arithmetic-combinator", 4.5, 3, {direction=defines.direction.east})
wire(x1, W.circuit_red, a1, W.combinator_input_red)
wire(w1, W.circuit_green, a1, W.combinator_input_green)
local okp1, errp1 = pcall(function()
  a1.get_or_create_control_behavior().parameters = {
    first_signal=EACH, second_signal=EACH, operation="*", output_signal=Z,
    first_signal_networks={red=true, green=false}, second_signal_networks={red=false, green=true}}
end)
results.P1_set = okp1 and "ok" or tostring(errp1)
local p1o = put("medium-electric-pole", 6.5, 2.5)
wire(a1, W.combinator_output_red, p1o, W.circuit_red)

-- P2: same, but output EACH (elementwise product) -> A=6,B=-4,C=2
local x2 = const(2, 7, {{A,3},{B,-1},{C,2}})
local w2 = const(2, 9, {{A,2},{B,4},{C,1}})
local a2 = put("arithmetic-combinator", 4.5, 8, {direction=defines.direction.east})
wire(x2, W.circuit_red, a2, W.combinator_input_red)
wire(w2, W.circuit_green, a2, W.combinator_input_green)
local okp2, errp2 = pcall(function()
  a2.get_or_create_control_behavior().parameters = {
    first_signal=EACH, second_signal=EACH, operation="*", output_signal=EACH,
    first_signal_networks={red=true, green=false}, second_signal_networks={red=false, green=true}}
end)
results.P2_set = okp2 and "ok" or tostring(errp2)
local p2o = put("medium-electric-pole", 6.5, 7.5)
wire(a2, W.combinator_output_red, p2o, W.circuit_red)

-- P3: each[red] * R[green] -> each  (scalar x vector). x=(3,-1,2), R=10 -> 30,-10,20
local x3 = const(2, 12, {{A,3},{B,-1},{C,2}})
local w3 = const(2, 14, {{R,10}})
local a3 = put("arithmetic-combinator", 4.5, 13, {direction=defines.direction.east})
wire(x3, W.circuit_red, a3, W.combinator_input_red)
wire(w3, W.circuit_green, a3, W.combinator_input_green)
local okp3, errp3 = pcall(function()
  a3.get_or_create_control_behavior().parameters = {
    first_signal=EACH, second_signal=R, operation="*", output_signal=EACH,
    first_signal_networks={red=true, green=false}, second_signal_networks={red=false, green=true}}
end)
results.P3_set = okp3 and "ok" or tostring(errp3)
local p3o = put("medium-electric-pole", 6.5, 12.5)
wire(a3, W.combinator_output_red, p3o, W.circuit_red)

-- P4: integer-semantics probes: one arithmetic combinator per op, on signal A of a constant
local ops = {
  {"add_overflow", 2147483647, "+", 1},
  {"mul_overflow", 70000, "*", 70000},
  {"div_neg", -7, "/", 2},
  {"mod_neg", -7, "%", 2},
  {"shr_neg", -8, ">>", 1},
  {"shl_32", 1, "<<", 32},
  {"shl_31", 1, "<<", 31},
  {"shr_33", 1024, ">>", 33},
  {"div_zero", 7, "/", 0},
  {"pow_sq_big", 50000, "^", 2},
  {"pow_neg", 2, "^", -1},
}
for i, op in ipairs(ops) do
  local y = 18 + i * 2
  local c = const(2, y, {{A, op[2]}})
  local a = put("arithmetic-combinator", 4.5, y, {direction=defines.direction.east})
  wire(c, W.circuit_red, a, W.combinator_input_red)
  a.get_or_create_control_behavior().parameters = {first_signal=A, second_constant=op[4], operation=op[3], output_signal=Z}
  local p = put("medium-electric-pole", 6.5, y - 0.5)
  wire(a, W.combinator_output_red, p, W.circuit_red)
end

-- P5: each^2 -> Z with x=(3,-1,2) => 14 (squares-trick fallback)
local x5 = const(12, 2, {{A,3},{B,-1},{C,2}})
local a5 = put("arithmetic-combinator", 14.5, 2, {direction=defines.direction.east})
wire(x5, W.circuit_red, a5, W.combinator_input_red)
a5.get_or_create_control_behavior().parameters = {first_signal=EACH, second_constant=2, operation="^", output_signal=Z}
local p5o = put("medium-electric-pole", 16.5, 1.5)
wire(a5, W.combinator_output_red, p5o, W.circuit_red)

return results
"""

READ = r"""
local W = defines.wire_connector_id
local function net(x, y)
  local p = S.find_entity("medium-electric-pole", {x, y})
  local r = {}
  local n = p and p.get_circuit_network(W.circuit_red)
  if n and n.signals then for _, s in ipairs(n.signals) do r[s.signal.name] = s.count end end
  return r
end
local res = {P1=net(6.5,2.5), P2=net(6.5,7.5), P3=net(6.5,12.5), P5=net(16.5,1.5), P4={}}
local names = {"add_overflow","mul_overflow","div_neg","mod_neg","shr_neg","shl_32","shl_31","shr_33","div_zero","pow_sq_big","pow_neg"}
for i, n in ipairs(names) do res.P4[n] = net(6.5, 18 + i*2 - 0.5)["signal-Z"] or 0 end
return res
"""

SIGNALS = r"""
-- Count every signal ID the base game offers, by type.
local counts = {}
local hidden = {}
local function add(t, protos)
  local n, h = 0, 0
  for name, p in pairs(protos) do
    n = n + 1
    if p.hidden or (p.hidden_in_factoriopedia) then h = h + 1 end
  end
  counts[t] = n; hidden[t] = h
end
add("item", prototypes.item)
add("fluid", prototypes.fluid)
add("virtual", prototypes.virtual_signal)
add("recipe", prototypes.recipe)
add("entity", prototypes.entity)
add("space-location", prototypes.space_location)
add("quality", prototypes.quality)
add("asteroid-chunk", prototypes.asteroid_chunk)
local q = {}
for name, _ in pairs(prototypes.quality) do q[#q+1] = name end
local energy = {}
for _, n in ipairs({"arithmetic-combinator","decider-combinator","selector-combinator","constant-combinator","small-lamp","display-panel"}) do
  local p = prototypes.entity[n]
  if p then energy[n] = p.get_max_energy_usage and p.get_max_energy_usage() * 60 or -1 end
end
return {counts=counts, hidden=hidden, qualities=q, energy_W=energy, version=script.active_mods["base"]}
"""

# Load a big constant combinator with every non-special signal and count how many reach the wire.
CAPACITY = r"""
local cc = put("constant-combinator", 30, 30)
local cb = cc.get_or_create_control_behavior()
local sec = cb.get_section(1) or cb.add_section()
local special = {["signal-each"]=true, ["signal-anything"]=true, ["signal-everything"]=true}
local i, failed, fails = 0, 0, {}
local function try(t, name)
  if special[name] then return end
  local ok, err = pcall(function() sec.set_slot(i + 1, {value={type=t, name=name, quality="normal"}, min=i + 1}) end)
  if ok then i = i + 1 else failed = failed + 1; if #fails < 5 then fails[#fails+1] = t..":"..name.." "..tostring(err) end end
end
for n, _ in pairs(prototypes.item) do try("item", n) end
for n, _ in pairs(prototypes.fluid) do try("fluid", n) end
for n, _ in pairs(prototypes.virtual_signal) do try("virtual", n) end
for n, _ in pairs(prototypes.recipe) do try("recipe", n) end
for n, _ in pairs(prototypes.entity) do try("entity", n) end
for n, _ in pairs(prototypes.space_location) do try("space-location", n) end
for n, _ in pairs(prototypes.quality) do try("quality", n) end
local p = put("medium-electric-pole", 32, 30)
wire(cc, W.circuit_red, p, W.circuit_red)
return {slots_set=i, failed=failed, fails=fails}
"""

CAPACITY_READ = r"""
local p = S.find_entity("medium-electric-pole", {32, 30})
local n = p.get_circuit_network(defines.wire_connector_id.circuit_red)
local by = {}
local total = 0
for _, s in ipairs(n.signals or {}) do
  total = total + 1
  local t = s.signal.type or "item"
  by[t] = (by[t] or 0) + 1
end
return {on_wire=total, by_type=by}
"""


def main():
    proc = start_server()
    try:
        r = Rcon()
        out = {}
        out["signals"] = lua_json(r, SIGNALS)
        out["setup"] = lua_json(r, SETUP)
        out["capacity_setup"] = lua_json(r, CAPACITY)
        time.sleep(2.0)  # about 120 ticks of the circuits running
        out["probes"] = lua_json(r, READ)
        out["capacity"] = lua_json(r, CAPACITY_READ)
        r.close()
        print(json.dumps(out, indent=1))
    finally:
        proc.terminate()
        proc.wait(timeout=30)


if __name__ == "__main__":
    sys.exit(main())
