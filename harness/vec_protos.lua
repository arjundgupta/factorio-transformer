-- harness/vectors.py protos: run the base game's prototype files with permissive stand-ins (only the data we read is real),
-- then print every wire attachment point and combinator display sprite as JSON
local D = '/Applications/factorio.app/Contents/data/'
local stub_mt = {}
local function stub() return setmetatable({}, stub_mt) end
stub_mt.__index = function(t, k) local s = stub(); rawset(t, k, s); return s end
stub_mt.__call = function() return stub() end
for _, m in ipairs({'__add','__sub','__mul','__div','__unm','__mod','__pow','__concat'}) do stub_mt[m] = function() return stub() end end
stub_mt.__len = function() return 0 end
stub_mt.__lt = function() return false end
stub_mt.__le = function() return false end
_G.util = setmetatable({
  by_pixel = function(x, y) return {x / 32, y / 32} end,
  by_pixel_hr = function(x, y) return {x / 64, y / 64} end,
  table = { deepcopy = function(t) return t end },
  copy = function(t) return t end,
  empty_sprite = function() return stub() end,
  draw_as_glow = function(t) return t end,
  multiplystripes = function(c, s) return s end,
  mul_shift = function(a, b) return a end,
  add_shift = function(a, b) return a end,
}, { __index = function(t, k) return stub() end })
table.deepcopy = function(t) return t end
_G.defines = stub()
_G.mods = {}
_G.settings = stub()
_G.feature_flags = {}
_G.data = { raw = {}, is_demo = false }
function data:extend(list) for _, p in pairs(list) do if type(p) == 'table' and p.type and p.name then self.raw[p.type] = self.raw[p.type] or {}; self.raw[p.type][p.name] = p end end end
local real_require = require
package.path = D .. 'base/?.lua;' .. D .. 'core/lualib/?.lua;' .. D .. 'base/prototypes/entity/?.lua;' .. package.path
_G.require = function(name)
  local ok, r = pcall(real_require, name)
  if ok then return r end
  return stub()
end
local function run(f) local fn, err = loadfile(D .. f); if not fn then io.stderr:write(err .. '\n'); return end; local ok, e = pcall(fn); if not ok then io.stderr:write(f .. ': ' .. tostring(e) .. '\n') end end
do local ok, u = pcall(real_require, 'util'); if ok and type(u) == 'table' then for k, v in pairs(u) do rawset(_G.util, k, v) end end end
setmetatable(_G, { __index = function(t, k) if k == 'circuit_connector_definitions' then return nil end return stub() end })
run('core/lualib/circuit-connector-sprites.lua')
run('base/prototypes/entity/entities.lua')
run('base/prototypes/entity/combinator-pictures.lua')
run('base/prototypes/entity/circuit-network.lua')
-- JSON out
local function enc(v, seen)
  local t = type(v)
  if t == 'number' then return string.format('%.6g', v) elseif t == 'string' then return string.format('%q', v) elseif t == 'boolean' then return tostring(v) end
  if t ~= 'table' or getmetatable(v) == stub_mt then return 'null' end
  local n = #v
  if n > 0 then local o = {} for i = 1, n do o[i] = enc(v[i]) end return '[' .. table.concat(o, ',') .. ']' end
  local o = {} for k, x in pairs(v) do if type(k) == 'string' then o[#o + 1] = string.format('%q', k) .. ':' .. enc(x) end end
  return '{' .. table.concat(o, ',') .. '}'
end
local out = {}
for _, ty in ipairs({'arithmetic-combinator','decider-combinator','selector-combinator','constant-combinator','electric-pole','display-panel','lamp'}) do
  for name, p in pairs(data.raw[ty] or {}) do
    out[name] = { input = p.input_connection_points, output = p.output_connection_points, circuit = p.circuit_wire_connection_points,
                  poles = p.connection_points, connector = p.circuit_connector and (p.circuit_connector.points and {p.circuit_connector.points} or (function() local t = {} for i, c in ipairs(p.circuit_connector) do t[i] = c.points end return t end)()), maxw = p.maximum_wire_distance }
  end
end
local syms = {}
for _, ty in ipairs({'arithmetic-combinator','decider-combinator','selector-combinator'}) do
  local p = data.raw[ty][ty]; syms[ty] = {}
  for k, v in pairs(p) do if type(k) == 'string' and k:match('_symbol_sprites$') then syms[ty][k] = v end end
end
out._symbols = syms
print(enc(out))
