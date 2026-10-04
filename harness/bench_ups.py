"""UPS benchmark: how many busy matvec neurons can the game run at 60 UPS?

Runs on a separate "bench" server instance with its own lab world, so the user's world is untouched.
Each neuron is 1 constant combinator (weight row, D signals) plus 1 arithmetic combinator
(each[red] * each[green] -> one signal). All neurons share one D-wide input vector that changes
every tick, driven by a clock, and all outputs share one output wire, like a real matvec layer.
"""
from __future__ import annotations

import json
import sys

from fio import Factorio

BUILD = r"""
local D, START, COUNT, ROWS = %(D)d, %(START)d, %(COUNT)d, %(ROWS)d
if not storage.bench then
  local special = {["signal-each"]=true, ["signal-anything"]=true, ["signal-everything"]=true,
    ["signal-fluid-parameter"]=true, ["signal-fuel-parameter"]=true, ["signal-item-parameter"]=true,
    ["signal-signal-parameter"]=true, ["signal-unknown"]=true}
  local all = {}
  local function addall(t, protos) local names = {} for n,_ in pairs(protos) do if not special[n] then names[#names+1]=n end end
    table.sort(names) for _,n in ipairs(names) do all[#all+1]={type=t,name=n,quality="normal"} end end
  addall("virtual", prototypes.virtual_signal); addall("item", prototypes.item); addall("fluid", prototypes.fluid)
  addall("recipe", prototypes.recipe); addall("entity", prototypes.entity); addall("space-location", prototypes.space_location)
  addall("quality", prototypes.quality); addall("asteroid-chunk", prototypes.asteroid_chunk)
  storage.bench = {sig=all, cells={}}
  -- clock: T = T + 1 every tick (output fed back into input)
  local clk = S.create_entity{name="arithmetic-combinator", position={-245.5, -120}, force=F, direction=defines.direction.east}
  clk.get_or_create_control_behavior().parameters = {first_signal={type="virtual",name="signal-T"}, second_constant=1, operation="+", output_signal={type="virtual",name="signal-T"}}
  clk.get_wire_connector(W.combinator_output_green, true).connect_to(clk.get_wire_connector(W.combinator_input_green, true), false)
  -- base vector (1..D) on red, times T on green -> x bus
  local base = S.create_entity{name="constant-combinator", position={-248, -118}, force=F}
  local sec = base.get_or_create_control_behavior().get_section(1)
  for i = 1, D do sec.set_slot(i, {value=all[i], min=i}) end
  local drv = S.create_entity{name="arithmetic-combinator", position={-245.5, -118}, force=F, direction=defines.direction.east}
  drv.get_or_create_control_behavior().parameters = {first_signal={type="virtual",name="signal-each"}, second_signal={type="virtual",name="signal-T"}, operation="*",
    output_signal={type="virtual",name="signal-each"}, first_signal_networks={red=true,green=false}, second_signal_networks={red=false,green=true}}
  base.get_wire_connector(W.circuit_red, true).connect_to(drv.get_wire_connector(W.combinator_input_red, true), false)
  clk.get_wire_connector(W.combinator_output_green, true).connect_to(drv.get_wire_connector(W.combinator_input_green, true), false)
  storage.bench.driver = drv
  -- power everywhere
  local eei = S.create_entity{name="electric-energy-interface", position={-252, -124}, force=F}
  eei.power_production = 1e12; eei.electric_buffer_size = 1e12
  for x = -250, 250, 18 do for y = -126, 126, 18 do S.create_entity{name="substation", position={x, y}, force=F} end end
end
local B = storage.bench
local sig = B.sig
local function free_row(y) local m = (y + 126) %% 18; return m ~= 17 and m ~= 0 end
local placed = 0
for j = START, START + COUNT - 1 do
  local col = math.floor(j / ROWS)
  local r = j %% ROWS
  -- map r to the r-th usable row
  local y, k = -116, -1
  while true do if free_row(y) then k = k + 1; if k == r then break end end y = y + 1 end
  local x = -246 + col * 4
  local cc = S.create_entity{name="constant-combinator", position={x, y}, force=F}
  local ar = S.create_entity{name="arithmetic-combinator", position={x + 1.5, y}, force=F, direction=defines.direction.east}
  if not (cc and ar) then error("blocked at "..x..","..y) end
  local sec = cc.get_or_create_control_behavior().get_section(1)
  for i = 1, D do sec.set_slot(i, {value=sig[i], min=((i * 7 + j) %% 255) - 127}) end
  local out = sig[(j %% #sig) + 1]
  ar.get_or_create_control_behavior().parameters = {first_signal={type="virtual",name="signal-each"}, second_signal={type="virtual",name="signal-each"},
    operation="*", output_signal=out, first_signal_networks={red=true,green=false}, second_signal_networks={red=false,green=true}}
  cc.get_wire_connector(W.circuit_green, true).connect_to(ar.get_wire_connector(W.combinator_input_green, true), false)
  local prev = (r > 0) and B.cells[j - 1] or B.cells[j - ROWS] or nil
  if prev then
    prev.get_wire_connector(W.combinator_input_red, true).connect_to(ar.get_wire_connector(W.combinator_input_red, true), false)
    prev.get_wire_connector(W.combinator_output_red, true).connect_to(ar.get_wire_connector(W.combinator_output_red, true), false)
  else
    B.driver.get_wire_connector(W.combinator_output_red, true).connect_to(ar.get_wire_connector(W.combinator_input_red, true), false)
  end
  B.cells[j] = ar
  placed = placed + 1
end
return {placed=placed, total=START + COUNT, entities=#S.find_entities_filtered{force=F}}
"""


def main(D: int = 128, steps=(2500, 5000, 12500, 25000), rows: int = 220):
    f = Factorio("bench", rcon_port=27116, game_port=34298)
    f.stop(save=False)
    print(f.start("bench", fresh=True, lab=True)["status"])
    f.lua("game.tick_paused = false; return true")
    results = []
    built = 0
    for target in steps:
        while built < target:
            n = min(max(100, 160000 // D), target - built)
            r = f.lua(BUILD % dict(D=D, START=built, COUNT=n, ROWS=rows))
            if not r.get("ok"):
                print(r)
                return
            built += n
        # Check the circuit really computes: read the output wire of the last neuron.
        chk = f.lua("""local c = storage.bench.cells[#storage.bench.cells]
          local n = c.get_circuit_network(W.combinator_output_red); return {out_signals=#(n.signals or {})}""")
        b = f.benchmark(600)
        row = {"neurons": target, "D": D, "arith_combinators": target, "entities_total": 2 * target,
               "max_ups": b["ups"], "check": chk.get("res")}
        print(json.dumps(row))
        results.append(row)
    f.stop(save=False)
    return results


if __name__ == "__main__":
    D = int(sys.argv[1]) if len(sys.argv) > 1 else 128
    main(D)
