# Game facts (M0), measured on Factorio 2.1.24, base game, 2026-11-10

Measured on the automated test server (`harness/m0_probe*.py`). Raw output is in `notes/m0_raw*.json`.

| Fact | Result | Design impact |
|---|---|---|
| `each[red] * each[green] → single signal` | ✅ x=(3,−1,2)·w=(2,4,1) = **4** | **Plan A matvec: 1 arithmetic combinator per output neuron.** |
| `each[red] * each[green] → each` | ✅ (6,−4,2) | Elementwise multiply in 1 combinator. |
| `each[red] * R[green] → each` (per-operand wire select) | ✅ (30,−10,20) | Scalar × vector in 1 combinator (RMSNorm, attention·V). |
| `each ^ 2 → single` | ✅ 14 | Sum of squares in 1 combinator. |
| Usable distinct signals per wire (`W_max`) | **1,210** (all 1,215 IDs minus 5 parameter/unknown signals) | Vectors up to 1,210 wide fit on one wire. **No chunking up to d=1024 / MLP 1024, without Space Age.** |
| Full-width dot product | ✅ 1,210-wide dot product in one combinator, exact | Confirms the above. |
| Constant combinator | 1,000 slots per section; multiple sections allowed | One weight row per constant combinator (needs 2 sections above 1,000). |
| Overflow | Wraps mod 2³² (`2147483647+1 = −2147483648`, `70000² = 605032704`) | Modular math, so the squares trick and intermediate wraps are exact. |
| `/` | Truncates toward zero (`−7/2 = −3`); `x/0 = 0` | The simulator must copy this exactly. |
| `%` | Sign of the dividend (`−7 % 2 = −1`) | Same as C. |
| `>>` | Arithmetic shift (`−8>>1 = −4`) | Floor division by 2^k for rescaling. Note it differs from `/` on negatives. |
| Shift amount | Taken mod 32 (`1<<32 = 1`, `1024>>33 = 512`) | Never shift by 32 or more. |
| `^` | Wraps on overflow; negative exponent gives 0 | — |
| Latency | **1 tick per combinator** (3 chained gave output at +4 ticks, including the constant change) | Matches the tick budget model. |
| Selector `select max, index 0` | ✅ outputs the top signal with its value | Max for softmax, argmax for decoding. 2.1 also has an "N highest" index comparator, useful for top-k. |
| Power | Arithmetic, decider and selector draw **1 kW** each; constant combinators and display panels draw 0; lamps draw 5 kW | v1 (~19K entities) needs about 15–19 MW: roughly 21 steam engines, or ~450 solar panels plus accumulators. |
| Display panel message API | ❓ The Lua property name differs in 2.1, so this is not yet probed | Find it when building the screen (M5). |
| UPS, busy matvec neurons (each = 1 constant + 1 arithmetic doing a D-wide `each×each` every tick; input changes every tick) | **D=128:** 2.5K→1,439 UPS · 5K→763 · 12.5K→437 · **25K neurons (50K entities)→214 UPS**. **D=512:** 2.5K→606 · 5K→290 · 12.5K→103 | Cost ≈ **1.5 ns per signal-multiply per tick**, i.e. roughly proportional to **parameter count**. Budget at 60 UPS ≈ 11M multiplies per tick, so **up to ~10M params can hold 60 UPS on this M5**. v1 (~0.8M) ≈ 1.2 ms/tick. (`harness/bench_ups.py`) |

## Server command speed (measured 2026-11-11)

| Situation | 2 MB `/sc` command |
|---|---|
| No player connected | **0.09 s** |
| One player connected (same machine) | **~250 s** (~8 KB/s), paused or not |

Every console/RCON command is an input action that the server sends on to connected clients, and big
actions are throttled. So upload large blueprints and build big circuits **with nobody connected**,
in big pieces (the harness uses 4 MB). Small commands are unaffected (~0.3 s either way).
