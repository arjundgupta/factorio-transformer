"""Shared Lua helpers for the test harness (test save only)."""
from __future__ import annotations

import json

from rcon import Rcon

PRELUDE = r"""
local S = game.surfaces[1]
local F = game.forces.player
local W = defines.wire_connector_id
local function V(n) return {type="virtual", name=n} end
local function I(n) return {type="item", name=n} end
local function put(name, x, y, extra)
  local t = {name=name, position={x,y}, force=F}
  if extra then for k,v in pairs(extra) do t[k]=v end end
  local e = S.create_entity(t)
  if not e then error("could not place "..name.." at "..x..","..y) end
  return e
end
local function const(x, y, sigs)   -- sigs = { {signal, value}, ... }
  local e = put("constant-combinator", x, y)
  local cb = e.get_or_create_control_behavior()
  local sec = cb.get_section(1) or cb.add_section()
  for i, sv in ipairs(sigs) do sec.set_slot(i, {value={type=sv[1].type, name=sv[1].name, quality="normal"}, min=sv[2]}) end
  return e
end
local function wire(a, ca, b, cb_) a.get_wire_connector(ca, true).connect_to(b.get_wire_connector(cb_, true), false) end
local function out_signals(e)
  local n = e.get_circuit_network(W.combinator_output_red) or e.get_circuit_network(W.combinator_output_green)
  local r = {}
  if n and n.signals then for _, s in ipairs(n.signals) do r[s.signal.name] = s.count end end
  return r
end
local function at(name, x, y) return S.find_entity(name, {x,y}) end
"""


def lua_json(r: Rcon, body: str):
    code = PRELUDE + "\nlocal ok, res = pcall(function()\n" + body + "\nend)\n" \
        "if ok then rcon.print(helpers.table_to_json({ok=true, res=res})) " \
        "else rcon.print(helpers.table_to_json({ok=false, err=tostring(res)})) end"
    raw = r.lua(code)
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {"ok": False, "raw": raw}


