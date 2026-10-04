"""M0 part 3: export the ordered list of wire-usable signals; inspect display panel API."""
import json, time
from rcon import Rcon, start_server
from luakit import lua_json

SETUP = r"""
put("electric-energy-interface", -4, 0).power_production = 1e9
put("substation", 0, 0)
local special = {["signal-each"]=true, ["signal-anything"]=true, ["signal-everything"]=true}
local all = {}
local function addall(t, protos) local names = {} for n,_ in pairs(protos) do if not special[n] then names[#names+1]=n end end table.sort(names) for _,n in ipairs(names) do all[#all+1]={type=t,name=n} end end
addall("virtual", prototypes.virtual_signal); addall("item", prototypes.item); addall("fluid", prototypes.fluid)
addall("recipe", prototypes.recipe); addall("entity", prototypes.entity); addall("space-location", prototypes.space_location)
addall("quality", prototypes.quality); addall("asteroid-chunk", prototypes.asteroid_chunk)
storage.all = all
local X = put("constant-combinator", 2, 2)
local cb = X.get_or_create_control_behavior()
for i, s in ipairs(all) do
  local si = math.floor((i-1)/1000) + 1
  local sec = cb.get_section(si) or cb.add_section()
  sec.set_slot((i-1)%1000 + 1, {value={type=s.type, name=s.name, quality="normal"}, min=i})
end
local p = put("medium-electric-pole", 4.5, 2.5); wire(X, W.circuit_red, p, W.circuit_red)
local dp = put("display-panel", 8, 2)
local keys = {}
local dcb = dp.get_or_create_control_behavior()
pcall(function() for k, _ in pairs(getmetatable(dcb) or {}) do keys[#keys+1] = tostring(k) end end)
local okh, help = pcall(function() return dcb.help() end)
local ehelp = ""
pcall(function() ehelp = dp.help() end)
local m = {}
for w in string.gmatch(ehelp, "[%w_]+") do if string.find(w, "message") or string.find(w, "display") or string.find(w, "text") then m[w] = true end end
local ent_keys = {} for k,_ in pairs(m) do ent_keys[#ent_keys+1]=k end
return {cb_help = okh and help or tostring(help), entity_display_keys = ent_keys}
"""
READ = r"""
local p = S.find_entity("medium-electric-pole", {4.5, 2.5})
local seen = {}
for _, s in ipairs(p.get_circuit_network(W.circuit_red).signals) do seen[(s.signal.type or "item") .. ":" .. s.signal.name] = s.count end
local usable, dropped = {}, {}
for i, s in ipairs(storage.all) do
  if seen[s.type .. ":" .. s.name] == i then usable[#usable+1] = {s.type, s.name} else dropped[#dropped+1] = s.type .. ":" .. s.name end
end
return {usable=usable, dropped=dropped}
"""
proc = start_server()
try:
    r = Rcon()
    setup = lua_json(r, SETUP)
    time.sleep(1.0)
    rd = lua_json(r, READ)
    print(json.dumps(setup, indent=1)[:3000])
    print("dropped:", rd["res"]["dropped"] if rd.get("ok") else rd)
    if rd.get("ok"):
        json.dump(rd["res"]["usable"], open("../fgpt/signals.json", "w"))
        print("usable:", len(rd["res"]["usable"]))
finally:
    proc.terminate(); proc.wait(timeout=30)
