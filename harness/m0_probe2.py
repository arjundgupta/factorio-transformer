"""M0 part 2: full wire width, full-width dot product, latency, selector, display panel."""
import json, time
from rcon import Rcon, start_server
from luakit import PRELUDE, lua_json

SETUP = r"""
local eei = put("electric-energy-interface", -4, 0)
eei.power_production = 1e9; eei.electric_buffer_size = 1e9
for x = 0, 40, 18 do for y = 0, 36, 18 do put("substation", x, y) end end
local special = {["signal-each"]=true, ["signal-anything"]=true, ["signal-everything"]=true}
-- every usable signal ID, in a fixed order
local all = {}
local function addall(t, protos) local names = {} for n,_ in pairs(protos) do if not special[n] then names[#names+1]=n end end table.sort(names) for _,n in ipairs(names) do all[#all+1]={type=t,name=n} end end
addall("virtual", prototypes.virtual_signal); addall("item", prototypes.item); addall("fluid", prototypes.fluid)
addall("recipe", prototypes.recipe); addall("entity", prototypes.entity); addall("space-location", prototypes.space_location)
addall("quality", prototypes.quality); addall("asteroid-chunk", prototypes.asteroid_chunk)
local function fill(e, f)  -- f(i) -> value; uses as many sections as needed
  local cb = e.get_or_create_control_behavior()
  local errs = 0
  for i, s in ipairs(all) do
    local si = math.floor((i-1)/1000) + 1
    local sec = cb.get_section(si) or cb.add_section()
    local ok = pcall(function() sec.set_slot((i-1)%1000 + 1, {value={type=s.type, name=s.name, quality="normal"}, min=f(i)}) end)
    if not ok then errs = errs + 1 end
  end
  return errs
end
-- X = (1,1,1,...) on red, Wt = (1,2,3,...) on green -> dot = n(n+1)/2 over signals that survive
local X = put("constant-combinator", 2, 2); local ex = fill(X, function(i) return 1 end)
local Wt = put("constant-combinator", 2, 4); local ew = fill(Wt, function(i) return i end)
local A = put("arithmetic-combinator", 4.5, 3, {direction=defines.direction.east})
wire(X, W.circuit_red, A, W.combinator_input_red); wire(Wt, W.circuit_green, A, W.combinator_input_green)
A.get_or_create_control_behavior().parameters = {first_signal=V("signal-each"), second_signal=V("signal-each"), operation="*", output_signal=V("signal-dot"),
  first_signal_networks={red=true, green=false}, second_signal_networks={red=false, green=true}}
local po = put("medium-electric-pole", 6.5, 2.5); wire(A, W.combinator_output_red, po, W.circuit_red)
local pin = put("medium-electric-pole", 0.5, 6.5); wire(X, W.circuit_red, pin, W.circuit_red)

-- Selector combinator: max of x=(5,9,-2) and its modes
local xs = const(12, 2, {{V("signal-A"),5},{V("signal-B"),9},{V("signal-C"),-2}})
local sel = put("selector-combinator", 14.5, 2, {direction=defines.direction.east})
wire(xs, W.circuit_red, sel, W.combinator_input_red)
local scb = sel.get_or_create_control_behavior()
local selinfo = {}
pcall(function() scb.parameters = {operation="select", select_max=true, index_constant=0} end)
local okp, params = pcall(function() return scb.parameters end)
selinfo.params = okp and params or tostring(params)
local ps = put("medium-electric-pole", 16.5, 1.5); wire(sel, W.combinator_output_red, ps, W.circuit_red)

-- Display panel: how many messages fit
local dp = put("display-panel", 20, 2)
local dcb = dp.get_or_create_control_behavior()
local msgs = {}
for i = 1, 300 do msgs[i] = {condition={first_signal=V("signal-A"), comparator="=", constant=i}, text=tostring(i)} end
local okd, errd = pcall(function() dcb.messages = msgs end)
local nmsg = -1
pcall(function() nmsg = #dcb.messages end)
return {signals_total=#all, fill_errs_x=ex, fill_errs_w=ew, sel=selinfo, display_set=okd and "ok" or tostring(errd), display_messages=nmsg}
"""

READ = r"""
local function net(x, y)
  local p = S.find_entity("medium-electric-pole", {x, y})
  local r, n = {}, 0
  local cn = p and p.get_circuit_network(W.circuit_red)
  if cn and cn.signals then for _, s in ipairs(cn.signals) do r[s.signal.name] = s.count; n = n + 1 end end
  return r, n
end
local dotr = net(6.5, 2.5)
local _, nin = net(0.5, 6.5)
local selr = net(16.5, 1.5)
return {dot=dotr["signal-dot"], signals_on_input_wire=nin, selector_out=selr}
"""

LATENCY = r"""
-- Chain: constant -> arith(+0) -> arith(+0) -> arith(+0); flip the constant and record ticks until each stage sees it.
local c = const(30, 10, {{V("signal-A"), 0}})
local prev, prevc = c, W.circuit_red
local stages = {}
for k = 1, 3 do
  local a = put("arithmetic-combinator", 30.5 + 2*k, 10, {direction=defines.direction.east})
  wire(prev, prevc, a, W.combinator_input_red)
  a.get_or_create_control_behavior().parameters = {first_signal=V("signal-A"), second_constant=0, operation="+", output_signal=V("signal-A")}
  stages[k] = a; prev, prevc = a, W.combinator_output_red
end
local p = put("medium-electric-pole", 38.5, 9.5); wire(prev, prevc, p, W.circuit_red)
storage.lat = {start=game.tick + 5, c=c, p=p, seen={}}
script.on_nth_tick(1, function(e)
  local L = storage.lat
  if not L then return end
  if e.tick == L.start then L.c.get_control_behavior().get_section(1).set_slot(1, {value={type="virtual", name="signal-A", quality="normal"}, min=7}) end
  local n = L.p.get_circuit_network(defines.wire_connector_id.circuit_red)
  local v = n and n.get_signal({type="virtual", name="signal-A"}) or 0
  if v == 7 and not L.seen.out then L.seen.out = e.tick - L.start end
end)
return "armed"
"""

LATENCY_READ = r"""return storage.lat and storage.lat.seen or "none" """

proc = start_server()
try:
    r = Rcon()
    out = {"setup": lua_json(r, SETUP), "latency_setup": lua_json(r, LATENCY)}
    time.sleep(2.0)
    out["read"] = lua_json(r, READ)
    out["latency"] = lua_json(r, LATENCY_READ)
    print(json.dumps(out, indent=1, default=str))
finally:
    proc.terminate(); proc.wait(timeout=30)
