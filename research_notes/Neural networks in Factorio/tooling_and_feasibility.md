# Tooling and Feasibility: PyTorch -> quantize -> vanilla Factorio 2.x blueprint (tiny GPT)

Scope notes from coordinator (applied throughout):
- The final build must be **vanilla** Factorio: no mods, and probably no in-game Lua (console `/c` commands or scenario scripts). An external Python/Rust script that only *emits* a vanilla blueprint string is probably acceptable; the user is unsure. Each tool and test method below is tagged **[VANILLA-OK]**, **[NEEDS LUA]** or **[NEEDS MOD]**.
- The target model is a **GPT-style decoder-only transformer**, not an MLP. The feasibility section focuses on that.
- The "Lua mod runs the model" path is out of scope and is mentioned only for contrast.

Important version note: by November 2026 **Factorio 2.1 exists**, not just 2.0. factorio-draftsman 4.0.0 (Sept 2026) targets Factorio data 2.1.17. Third-party coverage says 2.1 went stable around Oct 23, 2026 and is Wube's last major content update (details below). Any "2.0" toolchain should be checked against 2.1.

---

## 1. Blueprint string format (version, base64 + zlib JSON) and 2.0 changes

### Takeaway
A blueprint string is one version byte (`0`), then base64 of zlib-deflated JSON. In 2.0 the JSON changed in three ways that matter here: wires moved from per-entity `connections` objects to a top-level `wires` array of 4-tuples; decider combinators gained multiple conditions and outputs; and constant combinators now use logistic-style "sections". 2.0 also imports raw uncompressed JSON. The community wiki page is outdated for 2.0, so the official Lua API docs are the authoritative reference.

### Cited Findings
- Format: a version byte is prepended to base64-encoded, zlib-compressed JSON. The version byte is `0` for all versions through 2.0. Decode by skipping the first byte, base64-decoding, then zlib-inflating. Since 2.0 the game can also import uncompressed JSON directly. — [Factorio wiki: Blueprint string format](https://wiki.factorio.com/Blueprint_string_format)
- Top-level key is `blueprint` or `blueprint_book`. A blueprint has `entities`, `tiles`, `icons`, `schedules`, `version` (a 64-bit integer map version), and optional `label`, `description`, `snap-to-grid`. Entities have `entity_number`, `name`, `position`, optional `direction`, `control_behavior` and so on. — [Factorio wiki](https://wiki.factorio.com/Blueprint_string_format)
- The wiki page is flagged as needing a 2.0 clean-up. It still documents the **1.x** `connections` format (keys "1"/"2", each with `red`/`green` arrays of `{entity_id, circuit_id}`). Its 2.x notes: direction values appear doubled (16-direction system), and SignalID `type` is optional and defaults to "item". For constant combinators it says filters are "now a kind of LogisticSections". — [Factorio wiki](https://wiki.factorio.com/Blueprint_string_format)
- **2.0 wire format**: the official docs define `BlueprintWire` as a 4-tuple `[source_entity_number, source_wire_connector_id, target_entity_number, target_wire_connector_id]`, with connector IDs from `defines.wire_connector_id`. — [Factorio Runtime Docs: BlueprintWire](https://lua-api.factorio.com/latest/concepts/BlueprintWire.html)
- The wiki talk page agrees: the old `circuit_connector_id` was removed, and each wire sub-array is four numbers that follow `wire_connector_id`. — [Talk:Blueprint string format](https://wiki.factorio.com/Talk:Blueprint_string_format)
- One forum poster reported that the `defines.wire_connector_id` values in the running game did not match the documented numbers. Verify empirically: export a hand-wired blueprint and inspect it. — [Forum: Problems with defines.wire_connector_id](https://forums.factorio.com/viewtopic.php?p=667132)
- **2.0 decider combinator**: supports multiple conditions joined by AND/OR (AND binds tighter), per-condition red/green/both wire selection, and multiple outputs (constant or input count, per-output wire selection). It also has "else" outputs and Each/Anything/Everything semantics. Latency is 1 tick. — [Factorio wiki: Decider combinator](https://wiki.factorio.com/Decider_combinator)
- **Arithmetic combinator**: supports exponentiation, modulo, bit shifts and bitwise AND/OR/XOR. Division truncates toward zero (21/10=2, −21/10=−2). At most one operand can be the Each signal. With Each in and Each out, the operation applies per signal. With Each in and a single output signal, the results are summed. If both wires are selected, their inputs are summed. — [Factorio wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- draftsman 3.0.0 can import/export entities as 1.0 or 2.0 blueprint strings (`version=(1,0)` or `(2,0)`). 4.0.0 added a `(2,1)` import/export target. — [draftsman changelog](https://raw.githubusercontent.com/redruin1/factorio-draftsman/main/changelog.md)

### Inferences
- Because 2.0 accepts raw JSON, the generator can emit plain JSON. That makes golden-file diffs and debugging easy. Compress only for sharing.
- Do not hand-roll the 2.x JSON (wire connector IDs, sections, 16-direction values, quality fields). Use draftsman's 2.0/2.1 targets, or calibrate against blueprints exported from the game.

### Gaps
- I did not retrieve exact JSON schemas for `DeciderCombinatorParameters`, `ArithmeticCombinatorParameters` or constant-combinator `sections` (the Lua API page fetch returned 404). Source them from lua-api.factorio.com concepts pages or draftsman's JSON schemas.
- I found no authoritative per-constant-combinator signal limit (sections × slots) for 2.0/2.1. This sets how many weights fit in one entity.
- I found no documented size limit on blueprint strings.

---

## 2. Python libraries and alternatives (draftsman, compilers, HDL-to-combinator)

### Takeaway
**factorio-draftsman** is the clear choice for a Python "weights -> blueprint" generator. It is actively maintained (4.0.1 on Oct 4, 2026), supports the 2.0 and now 2.1 formats, decider multi-condition/outputs, constant-combinator sections, selector combinators and wiring. **verilog2factorio (ben-j-c, Rust)** is the most capable compiler. It takes Verilog through Yosys, outputs 2.0 blueprints, and has a built-in simulator and placement. It is the alternative if the model is expressed as RTL. Every tool here runs outside the game and emits plain blueprints. **[VANILLA-OK]**

### Cited Findings
- **factorio-draftsman** (redruin1). Recent releases: 4.0.1 (2026-10-04), 4.0.0 (2026-09-07), 3.3.1 (2026-06-13), 3.3.0 (2026-02-26), 3.2.0 (2025-10-20). Repo last pushed 2026-10-04, ~185 stars, 11 open issues. — GitHub API via `gh api repos/redruin1/factorio-draftsman/releases` ([repo](https://github.com/redruin1/factorio-draftsman))
- The README shows `blueprint.version = (2, 0)` and `to_string(version=(2, 0))`. It claims compatibility with Factorio >= 1.0.0, but tests are "only guaranteed to pass with a vanilla environment". Wiring uses `blueprint.add_circuit_connection(color, entity1, entity2, side1, side2)`. The README shows `ConstantCombinator.add_section()` / `set_signal(...)` and `DeciderCombinator.conditions` / `outputs` built from `DeciderCombinator.Condition` / `Output`. — [draftsman README](https://github.com/redruin1/factorio-draftsman)
- Changelog highlights:
  - 4.0.0: Factorio data updated to **2.1.17**; added a `(2,1)` version target; entities with split input/output wires now have `input_networks` / `output_networks`; mixin renamed to `CircuitSplitIOMixin`.
  - 3.3.0: added `ConstantCombinator.add_signal` / `get_signal`; renamed the selector combinator's `count_inputs_signal` to `count_signal`.
  - 3.0.0: Factorio data 2.0.63; blueprint entities became one-dimensional with a `groups` attribute.
  - Known limitation: 1.0 -> 2.0 migration is incomplete.
  - Space Age appears only in fix #229 (`draftsman update` with mod sets lacking Space Age).
  
  — [draftsman changelog](https://raw.githubusercontent.com/redruin1/factorio-draftsman/main/changelog.md)
- **verilog2factorio (ben-j-c)**: mostly Rust, AGPL-3.0, ~161 stars, created 2024-12-02, last push 2026-04-01.
  - Uses Yosys for RTL synthesis and word-level mapping. Outputs JSON blueprint strings importable into Factorio 2.0.
  - Exposes Rust and Lua APIs for building designs in code. "Lua" here is an offline scripting API, not in-game Lua.
  - Simulates designs in code (DFF/DFFE traces in tests) and renders placements as SVG, optionally with simulation state.
  - Examples: 64×32-bit two-port ROM, 32-bit ALU, an RV32IM RISC-V CPU running hello-world in game.
  - Browser demo covers only the backend flow, since Yosys is hard to run in the browser.
  
  — [GitHub: ben-j-c/verilog2factorio](https://github.com/ben-j-c/verilog2factorio); [Hackster coverage](https://www.hackster.io/news/ben-c-s-clever-compiler-imports-verilog-designs-including-a-working-risc-v-cpu-into-factorio-87ba54aa2c51); repo dates via GitHub API
- **Redcrafter/verilog2factorio**: an earlier, separate project with the same name (~833 stars, last push 2025-02-03). It compiles Verilog to blueprints, has a 6502 CPU test case and a "chunkAnnealing" layout method. — [GitHub: Redcrafter/verilog2factorio](https://github.com/redcrafter/verilog2factorio/); push date via GitHub API
- **CombinatorC** (osimon8): a C-like language compiled to combinator blueprints, introduced on Reddit in March 2022. Repo last pushed 2026-09-24. — [GitHub: osimon8/CombinatorC](https://github.com/osimon8/CombinatorC); [Reddit announcement mirror](https://redlib.hbubli.cc/r/factorio/comments/tedm36/introducing_combinatorc_a_factorio_circuit)
- A forum commenter contrasted FactorioScript ("just packs together the specific combinators you want") with factoriogen and verilog2factorio, which support more powerful programming constructs. — [Factorio forum thread](https://forums.factorio.com/viewtopic.php?p=549067) (via search summary)
- An r/technicalfactorio thread titled "Up to date circuit compiler" (2025) exists, but I could not read it (HTTP 403). — [Reddit mirror](https://reddit.birdcat.cafe/r/technicalfactorio/comments/1lv9tgc/up_to_date_circuit_compiler)
- Precedent for the exact pipeline: deep_remi's gomoku AI in Factorio is a small conv net trained offline (AlphaZero-style). A script converted the trained network file into a blueprint. It runs at a bit over 50 FPS on the author's machine. — [Factorio forum: Five-in-a-row game, with deep-learning AI](https://forums.factorio.com/viewtopic.php?p=564774)

### Inferences
- **Recommended toolchain:**
  1. PyTorch training with quantization-aware training (int8 weights, fixed-point activations).
  2. Export integer weights and scales to JSON/NumPy.
  3. A custom Python generator emits vector-wide "layer macros" using draftsman 4.x with the `(2,0)` or `(2,1)` target, matching the user's game version.
  4. A custom bit-exact Python simulator of combinator semantics (int32 wraparound, truncating division, 1-tick latency) validates the design against the quantized PyTorch model.
  5. Paste into the vanilla game for final validation.
- Verilog/v2f is a poor fit for the matmul core. Yosys lowers to word-level scalar logic, so it would not use the Factorio-specific trick that one wire carries a whole vector of signals and one Each-combinator processes it in a tick. v2f is still useful for the control FSM or as a reference for placement and simulation.
- Draftsman changes its API between majors (3.0 groups, 4.0 split I/O). Pin the version.

### Gaps
- Not verified: whether draftsman has any circuit *simulation*. I found no evidence of one, so assume it does not.
- I found no JS or Rust blueprint libraries beyond v2f with confirmed 2.x support. I did not search for them in depth.
- Combinator counts for the v2f RISC-V CPU were not reported.

---

## 3. Testing circuits outside the game (and the vanilla-only test loop)

### Takeaway
A **pure vanilla, no-Lua** test loop works, but it is partly manual:
- (a) Simulate offline with your own bit-exact simulator or v2f's simulator.
- (b) Paste the JSON or string into a vanilla sandbox or map-editor save and inspect it by hand.
- (c) Save that map and run the vanilla headless binary with `--benchmark` to measure UPS, with no Lua.

Automatic import and readout (placing the blueprint, injecting inputs, reading outputs) needs Lua via console, RCON or a scenario, or a mod. That conflicts with the "probably no Lua" constraint, unless Lua is allowed only in the *test harness* and not in the deliverable.

### Cited Findings
- Command line options: `--benchmark FILE` loads a save and runs it for a set number of ticks (`--benchmark-ticks N`, default 1000, plus `--benchmark-runs`). Headless servers can expose RCON via `--rcon-bind`, `--rcon-password` and `--server-settings`. — [Factorio wiki: Command line parameters](https://wiki.factorio.com/command_line_parameters)
- Community benchmarking recommends the Linux headless build for automation and gives `--benchmark "foo.zip" --benchmark-ticks 1000`. Benchmarkers stress that UPS results are relative to hardware and config, and advise testing vanilla. — [Factorio Benchmark Website: general info](https://mulark.github.io/general-information.html); [Forum: UPS optimization benchmarking](https://forums.factorio.com/viewtopic.php?p=564296)
- People run the headless server in Docker for automated mod testing, and Docker images expose RCON on port 27015. I found no source on importing blueprints or testing circuits over RCON specifically. — [factorio-docker](https://github.com/PeterFour/factorio-docker); [Forum post on automated testing](https://forums.factorio.com/viewtopic.php?p=670452) (via search summary)
- v2f simulates designs in code and can render SVGs annotated with simulation state. — [GitHub: ben-j-c/verilog2factorio](https://github.com/ben-j-c/verilog2factorio)
- 2.0 imports uncompressed JSON blueprints directly, which suits generated test fixtures. — [Factorio wiki](https://wiki.factorio.com/Blueprint_string_format)

### Inferences (vanilla classification)
- **[VANILLA-OK]**: offline simulators (custom Python, v2f); pasting into a sandbox or map editor; reading values from combinator GUIs, alt-mode, or lamps and display panels built into the blueprint; `--benchmark` on a saved map; a headless server *without* commands.
- **[NEEDS LUA]**: RCON is a channel for console commands, so automated placement or readout over RCON needs `/c` or `/silent-command` Lua (which disables achievements). The same applies to scenario scripts that build blueprints and log signals.
- **[NEEDS MOD]**: in-game unit-test frameworks or circuit-probe mods.
- **Practical hybrid**:
  - Bake the test harness into the blueprint itself, in vanilla: constant-combinator "test vectors", a clocked sequencer, and display panels or lamps showing the output token.
  - For regression testing, optionally allow throwaway Lua only in a separate CI save. The shipped blueprint stays vanilla. The user must decide whether that is acceptable.
- Simulator fidelity is the key risk. Model 1-tick latency per combinator, signal summing on shared wires, int32 overflow wraparound, truncating division, and the Each semantics exactly, then cross-check against a few in-game captures.

### Gaps
- No source confirmed whether the 2.0/2.1 headless server can load a blueprint into a map without Lua (I believe it cannot).
- I found no standalone, maintained Factorio 2.x circuit simulator other than v2f's internal one.

---

## 4. Feasibility: tiny GPT in vanilla combinators (combinator counts, ticks/token, UPS, bottleneck)

### Takeaway
Each wire carries a whole vector of signals, and Each-combinators process every signal in one tick. So matrix-vector products cost roughly **O(d_in) combinators, not O(d_in × d_out)**, with a few ticks of latency. This holds as long as d_out fits in the number of distinct signals available. A ~5K-param GPT is clearly feasible (hundreds of combinators). ~100K params looks feasible (thousands of combinators). ~1M params is plausible in combinator count (~10-30K) but limited by signal-namespace width, int32 fixed-point precision and per-tick UPS cost. **The bottleneck is not the matmuls.** It is the nonlinear and normalization pieces (softmax exp, LayerNorm sqrt or inverse sqrt, GELU), the KV-cache write/addressing control logic, and the per-tick UPS cost of Each operations over hundreds of signals. Everything below is my own first-principles estimate. No published transformer-in-Factorio build was found.

### Cited Findings (only facts with sources)
- Existing vanilla NN precedent: u/Reikling's MNIST MLP (April 2025). It has ~950 parameters in three fully connected layers, inputs downsampled to 25 pixels, and >92% test accuracy. Matmuls were hand-built from MAC units, with argmax at the output. Code and blueprints were promised but I did not find them. — [Reddit (mirror)](https://redlib.hbubli.cc/r/factorio/comments/1jzlin2/neural_network_in_factorio_handwritten_digit/mn75652) (via search summary; page fetch blocked)
- deep_remi's gomoku conv-net AI was generated from a trained model by a script and runs at a bit over 50 FPS on the author's machine. — [Factorio forum](https://forums.factorio.com/viewtopic.php?p=564774)
- At most one arithmetic operand can be Each. Each-to-Each applies per signal; Each-to-single-signal sums the results (a free reduction). Division truncates. Exponentiation, modulo and shifts are available. — [Arithmetic combinator wiki](https://wiki.factorio.com/Arithmetic_combinator)
- Deciders do multi-condition AND/OR with per-condition red/green selection and multiple outputs, including "else" outputs, with 1-tick latency. — [Decider combinator wiki](https://wiki.factorio.com/Decider_combinator)
- Large vanilla circuit benchmarks exist: a 2.0.65 r/technicalfactorio benchmark used 48,000 clones of each clock design across 20 chunks, 3600 ticks × 10 runs. No per-combinator UPS cost was published in what I found. — [search summary of r/technicalfactorio post; Factorio Benchmark Website](https://mulark.github.io/tests/test-000011/test-000011.html)

### Inferences: building blocks (vanilla only; all estimates are mine)
Notation: d = d_model, h = heads, d_h = d/h, T = context length, V = vocab, S = number of distinct usable signal IDs per wire. S is unverified: likely several hundred vanilla item/fluid/virtual/recipe signals, possibly more with quality variants in Space Age. S caps the "vector width".
- **Int8 / fixed-point quantization**: signals are int32 (implied by overflow behavior; exact width not in the sources fetched).
  - Use int8 weights × int8-ish activations with int32 accumulation. Rescale after each matmul by an arithmetic `Each >> k` or `Each / scale` (1 combinator, 1 tick).
  - Divisions truncate toward zero. Simulate this exactly in PyTorch (fake-quant with trunc) so the Factorio output is bit-identical.
  - Overflow wraps silently, so bound accumulator ranges at training time.
- **Matrix-vector (the core)**: per input dimension i, a constant combinator holds column W[:, i] (d_out signals). One arithmetic combinator computes `Each(green: column) × X_i(red: activation vector)` → `Each`. All outputs share one wire, so the wire's signal summation gives W·x for free.
  - Cost ≈ **2 entities per input dim** (1 constant + 1 arithmetic) plus 1 rescale, at ~1-2 ticks.
  - Caveat: this needs per-operand red/green selection on the arithmetic combinator, which 2.0 is believed to support. **Verify in game**: the wiki says only "one operand can be Each".
  - Fallback: elementwise vector multiply via quarter-squares, `a·b = ((a+b)² − (a−b)²)/4`, using `Each ^ 2`. Cost is ~4-6 combinators per vector product, independent of length up to S.
  - If d_out > S, tile into ceil(d_out/S) output wires.
  - Bias: one constant combinator on the output wire.
- **Embeddings**: token ID → one-hot vector (1 decider: `Each = token` style, or a selector or decider per token), then a matvec with E (≈2V entities). Or use V deciders, each gating one constant-combinator row (`if TOKEN = k output Everything from green`): ≈2V entities, 1-2 ticks. Positional embedding is the same with T rows. Total ~2(V+T) entities.
- **Residuals**: free. Wire both vectors into the same network and they sum. Watch tick alignment: delay lines (1 combinator per tick of delay, `Each + 0`) match pipeline depths.
- **ReLU**: 1 decider `Each > 0 → Each (input count)` for the whole vector, 1 tick. **GELU**: approximate with ReLU (retrain), a piecewise-linear multi-condition decider bank (~3-8 combinators per vector), or a polynomial via `Each ^ 2`, `Each ^ 3` plus rescales. Train the model with the chosen approximation.
- **LayerNorm**:
  - mean = Σx/d: Each→single-signal sum (1), then /d (1).
  - variance: `Each ^ 2` → sum (2), then /d.
  - **inverse sqrt** is the hard part. There is no fractional exponent. Options: unrolled Newton iterations on a scalar (each ≈ 3-5 combinators and ~3-5 ticks, 3-4 iterations), or a scalar lookup table (bank of range-checking deciders, ~tens of combinators).
  - Then `Each × inv_std(scalar on other wire)` and a rescale.
  - Estimate ~20-40 combinators and ~15-30 ticks per LayerNorm.
  - **Recommendation**: use RMSNorm (no mean subtraction), or train a norm-free / fixed-scale variant to shrink this.
- **Attention (per head)**:
  - q, k, v = matvecs (above).
  - Store the K cache **transposed**: d_h memory cells, each holding a vector over positions (signal_j = k_j[i]). Then scores = Σ_i q_i · Kcol_i is again the column trick: ≈2·d_h entities, ~2 ticks, giving a score vector over T position-signals.
  - Scaling by 1/sqrt(d_h): fold into Wq at training time (free).
  - Causal mask: positions not yet written are zero. Mask explicitly with a decider using a "valid positions" vector so zeros do not get softmax weight.
  - **Softmax**: subtract the max (selector combinator "max" mode or a decider tree; ~2-4 combinators), then exp.
    - **Vanilla exp idea**: base-2 softmax with integer exponent, `constant ^ Each` (e.g. 2^(x>>k)). This is coarse and needs verification that a constant base with an Each exponent is allowed.
    - Or polynomial/piecewise approximations, or a per-position LUT (expensive: T × LUT size).
    - Then Σ (free reduction) and `Each / sum` (1 combinator; truncation needs a pre-scale such as `Each × 2^k` first).
    - Estimate ~8-20 combinators and ~6-12 ticks per head.
  - Weighted sum of V: store the V cache **per position** (T memory cells, each a vector over d_h dims). Output = Σ_j p_j · V_j: one arithmetic `Each(V_j) × P_j(scalar)` per position, summed on one wire. ≈T arithmetic + T memory cells.
  - Concatenating heads is free if heads use disjoint signal IDs. Then apply the W_o matvec.
- **KV cache as memory cells**:
  - A vanilla memory cell is a decider self-loop (`hold when write=0`, plus a reset/write path); ~2-3 combinators per vector cell.
  - Writing token t's k into the transposed K cache means injecting k_i onto signal "pos_t" for each i. Use a decider masked by a one-hot position vector, or `Each(posmask) × K_i`.
  - Per layer per head: ~(d_h + T) cells.
  - The **write-address/clock control logic** is a significant design effort, even if it is not a large combinator count.
- **Output / argmax / sampling**: logits = unembedding matvec (2·d entities, V output signals). Argmax via the 2.0 selector combinator (sort by value, take the top), 1 entity, or a decider-tree max. Sampling: add per-signal noise (the selector has a "random input" mode, unverified for weighted sampling) or use Gumbel-max with a pseudo-random generator built from combinators (LCG: ~3 combinators). Greedy argmax is simplest.
- **Feedback loop**: the argmax token feeds back to the embedding lookup, with a position counter (1-2 combinators). Autoregressive generation is just clocking this loop.

### Inferences: size estimates (rough, ±2×; my own arithmetic)
Parameter formula: ≈ 12·L·d² + V·d (+T·d), using the standard 4d MLP.

| Config | Params (approx) | Combinators (approx) | Ticks/token (approx) | Notes |
|---|---|---|---|---|
| **Tiny**: V=32-64, d=16-32, L=1-2, h=1-2, T=8-32, MLP 4d, ReLU | ~1K-10K (e.g. V=32, d=16, L=1, T=16 → ~4-5K) | **~300-1,500** | **~40-80 per layer → ~1 token/s at 60 UPS** | Comfortably feasible. Vector widths ≤128 fit within S. UPS cost negligible. |
| **Small**: V=64, d=64, L=2, h=4, T=64, MLP 256 | ~100K | **~3,000-8,000** | ~80-150 per layer → ~2-4 s/token | Needs ~256-wide vectors (MLP hidden), so S must be ≥256 or tile. Plausible. |
| **~1M**: V=64-128, d=128, L=5, h=4-8, T=128, MLP 512 | ~1M | **~15,000-40,000** | ~100-200 per layer → ~10-15 s/token | MLP hidden 512 probably exceeds S, so tile into 2+ wires. Int32 headroom tight. UPS is the open question. |

How the counts were derived:
- Each matvec costs ≈2·d_in entities.
- Per layer: attention projections ≈ 4·2d; MLP ≈ 2d + 2·4d; heads ≈ h·(2·d_h + T + ~15); KV cells ≈ h·(d_h + T)·~2; 2 norms ≈ 60; delay lines and control ≈ +20-50%.
- Embeddings and unembedding ≈ 2(V+T) + 2d.

Latency is the sum of pipeline depths: ~2 ticks per matvec, 15-30 per norm, ~10 per softmax, plus delay matching. Pipelining across tokens is not possible because generation is autoregressive. Prompt prefill could be pipelined.

### Inferences: UPS and scale limits
- Combinator *count* is not the main UPS driver here. **Signal-operations per tick** are. I assume combinators re-evaluate every tick (not verified for 2.x), so an Each-combinator over n signals does ~n ops every tick even when idle.
  - Total per-tick work is then roughly the number of stored weights touched per tick, i.e. ~params, plus wire network merging.
  - Tiny (~5K) and small (~100K): likely trivial.
  - ~1M: ~1M signal-ops per tick, ~60M/s at 60 UPS. This is plausible on a modern CPU but must be **benchmarked with vanilla `--benchmark`**.
  - Mitigation: gate idle layers (deciders that pass nothing when not active, so downstream networks are empty).
- Placement and wiring: thousands of entities need automatic place-and-route within circuit-wire reach (medium/big poles relay networks). draftsman handles wiring but not layout optimization. v2f has placement but at the scalar-logic level. A regular grid layout is natural because each matvec is a column of (constant, arithmetic) pairs on a shared bus.
- Blueprint size: 40K entities with sections of up to hundreds of signals each means a JSON of tens of MB. Paste and import performance in the game UI is an unknown. Splitting into a blueprint book of per-layer prints is a fallback.

### Inferences: the bottleneck
1. **Nonlinear and normalization ops** (softmax exp, LayerNorm inverse sqrt, GELU). They need LUTs, Newton iterations or retraining with integer-friendly substitutes (ReLU, RMSNorm/no-norm, base-2 softmax). They dominate latency and design effort.
2. **Precision**: int32 with truncating division and silent wraparound. A 1M model with deep residual streams needs careful QAT and per-layer shifts.
3. **Signal-namespace width S**: it caps vocab, MLP hidden size and context per wire. Beyond that, tiling multiplies entities and plumbing.
4. **KV-cache addressing and clocking control** for T positions × layers × heads.
5. **UPS at ~1M scale**: unmeasured.

Matmuls themselves are cheap and fast in this vector-per-wire model.

### Gaps
- The exact value of S (distinct signal IDs usable on one wire in vanilla 2.x/2.1, with or without quality variants) was not found. It is the most important number for sizing. Count it from the game's prototype data, e.g. draftsman's extracted data.
- Unconfirmed, needs an in-game check for 2.x/2.1:
  - whether the arithmetic combinator allows per-operand red/green selection (needed for the column trick);
  - whether `constant ^ Each` is allowed;
  - whether combinators sleep when inputs are unchanged.
- No published per-combinator or per-signal UPS cost was found, nor any report of builds with 10^4-10^5 *computing* combinators. The 48K-clone clock benchmark is the closest data point.
- Per-constant-combinator signal capacity and blueprint string size limits are undocumented in the sources I reached.
- No transformer-in-Factorio precedent was found. The largest found vanilla NN precedent is ~950 params (MNIST MLP) plus the gomoku conv net (parameter count not retrieved).
- Possible 2.1 circuit changes: draftsman 4.0 added split `input_networks`/`output_networks`, and a third-party blog claims a 2.1 input/output split in the circuit network. These could affect combinator wiring semantics. Not verified against Wube's notes.

---

## 5. The "cheat" path (Lua mod runs the model) vs pure circuits

### Takeaway
Out of scope per the user's vanilla constraint. For contrast only: a mod or in-game Lua script could run inference directly in Lua and simply write output signals. That is trivially easier but defeats the "built from combinators" premise. Published community precedents (the MNIST MLP, the gomoku AI, v2f's RISC-V CPU) are all valued as pure circuit builds.

### Cited Findings
- The cited precedents are combinator builds generated or hand-built offline and imported as blueprints:
  - MNIST MLP with hand-built MACs — [Reddit mirror](https://redlib.hbubli.cc/r/factorio/comments/1jzlin2/neural_network_in_factorio_handwritten_digit/mn75652)
  - gomoku net converted to a blueprint by an offline script — [Factorio forum](https://forums.factorio.com/viewtopic.php?p=564774)
  - v2f RISC-V — [GitHub](https://github.com/ben-j-c/verilog2factorio)
- Console Lua commands are vanilla features but disable achievements. Commonly known; the sources fetched do not state this explicitly. Treat it as unsourced.

### Inferences
- An offline Python generator that emits a vanilla blueprint is in the same category as the gomoku precedent, which the community accepted as a genuine circuit build. It should satisfy the vanilla constraint.

### Gaps
- I did not collect direct community opinions comparing Lua-mod inference with pure-circuit builds (Reddit pages were blocked with 403). There is also an unverified claim that Factorio 2.1 (stable ~Oct 23, 2026, per a third-party blog) is Wube's final major update. — [AccountShark blog](https://accountshark.net/blog/factorio-2-1-stable-final-major-update-mixed-rockets-quality-toggle-biters-guide); [GamingOnLinux](https://www.gamingonlinux.com/2026/06/factorio-2-1-will-be-the-last-major-update-as-wube-software-are-moving-on/comment_id=295444); [Neowin](https://www.neowin.net/news/factorios-final-content-update-is-almost-here-as-studio-plans-new-projects/)
