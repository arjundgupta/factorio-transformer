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
| Display panel message API | ❓ The Lua property name differs in 2.1, so this is not yet probed | Check by hand in the game, or find the API name. |
| UPS at 10K–50K combinators | ❓ not yet measured | Next M0 task. |
