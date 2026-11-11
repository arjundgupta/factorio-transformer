# Factorio 2.0 / Space Age Circuit Network Mechanics for Neural Networks (incl. GPT-style transformers), vanilla only

Scope notes for the report writer:
- Constraint from the user: vanilla only, no mods, preferably no in-game Lua. Anything that needs mods or Lua is flagged **[MOD/LUA]**.
- Target is a decoder-only GPT-style transformer. Each key question below includes transformer-specific tricks.
- The most important primary source found is a working vanilla 2.0 transformer: RomOSTiny/factorio-transformer on GitHub, v1.0 released 2026-10-04. Its `model/model.py` is described as a "Standalone integer model matching the Factorio circuit". I read the source directly. It encodes the exact integer tricks used in-game (fixed-point scales, exp lookup table, Newton integer square root, KV cache). Several findings below come from it.
- The Factorio forums (forums.factorio.com) returned HTTP 403 to automated fetching. Forum claims below come from search-result snippets only and are marked as such.

## 1. Arithmetic combinator semantics: Each, red/green wire selection, element-wise products, overflow, division, shifts

### Takeaway
In 2.0 every operand of an arithmetic combinator has its own red/green/both wire selection. An `Each` operand with a single-signal output sums all per-signal results, so one combinator gives a full dot product if `each[red] * each[green]` is allowed. A forum post and the working 2.0 transformer project say it is. The official wiki still says "up to one operand can be Each". Verify this in-game first, because the whole matmul design depends on it. Arithmetic is signed 32-bit with wraparound. Division truncates toward zero. Shifts are arithmetic.

### Cited Findings
- Operations available: +, −, *, /, % (modulo), ^ (exponentiation), << and >> (bit shifts), and AND, OR, XOR — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- 2.0 per-operand wire selection, quoted: "The operands can be any single signal or a constant value. Up to one of the operands can be the each virtual signal. For each signal operand, the input wires can be selected. If both wires are selected, the inputs are summed." — [Wiki: Arithmetic combinator (raw source)](https://wiki.factorio.com/index.php?title=Arithmetic_combinator&action=raw)
- Each semantics, quoted: "If the output is the each signal, then the operation is performed individually on the value of each input signal along with the value of the other operand, and each result is sent to the output on the same signal. If the output is a single signal, the operation is done on each of the input signals, the individual results are all added together, and that result is sent to the output on the specified signal." — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- **Conflict on Each-on-both-sides.** A Factorio Forums post (search snippet only) says "both combinators have gained the ability to do each(red) op each(green) and thus all basic operations take one combinator and one tick". The post is in the suggestion thread "[1.x] Pairwise Arithmetic / each op each", which implies the feature was missing in 1.1 and added in 2.0 — [Forums t=103567 / p=605070](https://forums.factorio.com/viewtopic.php?p=605070). This contradicts the wiki's "Up to one of the operands can be the each virtual signal" — [Wiki](https://wiki.factorio.com/Arithmetic_combinator).
- Supporting evidence for each*each in 2.0: a search-result summary of an earlier factorio-transformer README says the author packs weights into arithmetic combinators "which can multiply each signal across two networks and sum the products, so a full dot product fits in one combinator". The current repo no longer contains that README, so I could not re-read the text myself — [GitHub: RomOSTiny/factorio-transformer](https://github.com/RomOSTiny/factorio-transformer)
- 1.1 workaround (useful fallback): element-wise product of red×green from squares, (a+b)² − a² − b², then ÷2. Each term uses `each ^ 2 → each`. Add a pass-through combinator to equalize tick delays — [Forums t=61490 (search snippet)](https://forums.factorio.com/viewtopic.php?t=61490)
- With Each, values pair up by signal identity: iron with iron, gear with gear. Different signals never pair — [Steam discussion (search snippet)](https://steamcommunity.com/app/427520/discussions/0/3060744478180673315)
- Overflow, quoted: "The numbers wrap around on overflow, so e.g. 2147483647 + 10 becomes -2147483639." Values are signed 32-bit — [Wiki: Circuit network](https://wiki.factorio.com/Circuit_network)
- Division truncates toward zero. The wiki's examples: 21/10=2, −19/10=−1, 21/−10=−2, −21/−10=2 — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- Modulo takes the sign of the left operand: 13%−3=1, −13%3=−1 — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- Shifts are arithmetic. Left shift inserts 0 at the least significant bit and drops the most significant bit. Right shift preserves the sign bit, inserting 1 for negative numbers — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- The 2.0.7 UI overhaul shows input signals and lets you filter to red, green, or both — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- The working transformer reproduces Factorio division in Python as `tdiv` ("Factorio division: truncation toward zero"). It rescales after every matmul by truncating division (`tdiv(acc, 1000)`) — [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)

### Inferences
- If each*each works, a matrix-vector product y = Wx with M outputs takes M arithmetic combinators. Each one computes `each[red] * each[green] → y_i`, with x on one wire and row i of W, from a constant combinator, on the other. All M run in parallel, so the whole matvec costs 1 tick plus a rescale tick. For the transformer's per-layer linears (qkv 768 + proj 256 + fc1 1024 + fc2 256 = 2304 outputs per layer × 8 layers ≈ 18.4K, plus 37 logits), that is about 18.5K dot-product combinators. This matches the reported ~18.9K constant combinators (one weight row each, presumably), and fits within the reported ~53.6K arithmetic combinators.
- Rescaling: products of fixed-point values grow in scale. Divide by the scale factor afterwards and design for truncation toward zero, which is not floor. The reference model does this everywhere.
- Watch int32 overflow in accumulators. In the reference model, activations are in units of 0.01 and weights in units of 0.001, so each product carries a 1e-5 scale. Over a 1024-wide fc2 dot product, the sum must stay below 2^31. A larger scale or a wider layer can wrap around silently.
- If each*each turns out to be unavailable, element-wise products need the squares trick: about 4–5 combinators and 2–3 ticks per vector op. Precision also suffers, because the squares overflow sooner.

### Gaps
- Division-by-zero behavior is not stated on the wiki pages I fetched. Commonly believed to output 0, but unverified.
- Behavior of `^` with negative exponents or overflow, and whether shift amounts are masked to 5 bits (shift ≥ 32), were not found.
- The exact output set of each[red] op each[green] (union or intersection of the signals on both wires; are signals missing from one wire treated as 0?) is not documented in any source I could read. Test in-game, for example in the map editor.
- The wiki and the forum contradict each other on whether each-on-both-sides is allowed. I could not reach an authoritative 2.0 changelog line.

## 2. Summing all signals into one; decider combinators with multiple conditions in 2.0

### Takeaway
To sum a whole vector into one value, use an arithmetic combinator `each + 0 → X` (or `each * 1 → X`). With a single-signal output the per-signal results are added together. The 2.0 decider supports several conditions joined by AND/OR, with AND binding tighter than OR. Each condition input has its own red/green selection, and there are multiple outputs plus separate "else" outputs. This makes deciders strong building blocks for lookup tables, ReLU, masks and comparisons.

### Cited Findings
- Each with a single output sums the per-signal results (see the quote in Q1) — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)
- Wires of the same colour sum their signals, and devices also sum their red and green inputs: "Receiving devices sum all signals from each wire connected to them, even red and green wires." — [Wiki: Circuit network](https://wiki.factorio.com/Circuit_network). This means addition of vectors is free: just join the wires.
- Decider 2.0: multiple conditions with a toggleable AND/OR between adjacent pairs, "AND having higher order of precedence". Per-input wire selection, summed if both wires are checked. A list of normal outputs plus a list of else outputs that fire when the conditions fail. Each output uses either a constant or the input count from selected wires. The output constant has been editable since 2.0.36 — [Wiki: Decider combinator](https://wiki.factorio.com/Decider_combinator)
- Each/Everything/Anything rules: if Each appears in any condition, the conditions are evaluated for every input signal, and each signal activates either the normal or the else outputs. With an Each output, each signal that activated it is output. With a specific-signal output, the activating signals' results go out on that one signal — [Wiki: Decider combinator](https://wiki.factorio.com/Decider_combinator)
- FFF #384 (Nov 10 2023) announced these features: "Multiple conditions with and/or combinations... Selection of input between red and green wires. Multiple outputs." It also gave the arithmetic combinator a side-by-side input/output layout — [FFF #384 Combinators 2.0](https://factorio.com/blog/post/fff-384)
- Each arithmetic and decider combinator adds 1 tick of latency — [Wiki: Decider combinator](https://wiki.factorio.com/Decider_combinator)
- The reference transformer uses a "decider bank" to evaluate exp as a step function, quoted from its comment: "Decider bank form: e(delta) = sum_t [delta <= T_t] * d_t". Each decider tests one threshold and outputs a constant increment, and the outputs sum on the wire — [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)

### Inferences
- ReLU on a whole vector in one decider: condition `Each > 0`, output `Each` (input count). Latency is 1 tick.
- Piecewise-constant lookup table for any monotone (or general) function, vectorized: for each threshold T_t, one decider with `Each <= T_t → Each` outputs a constant d_t. All deciders share the input wire and sum onto the output wire, so the whole table costs 1 tick and N_thresholds combinators, applied element-wise to every signal at once. This relies on the 2.0.36 editable output constant combined with an Each output; confirm that combination in-game. The reference model's exp table has about 200 steps.
- Using else outputs and per-wire conditions, a single decider can gate or mask a vector (for example a causal mask, or selecting the current position) controlled by a flag on the other wire.

### Gaps
- No source gave a hard limit on the number of conditions or outputs per decider.
- I found no definitive statement on whether a constant-valued output with `Each` emits the constant per passing signal. The wiki's footnote implies it does, but the wording is ambiguous.

## 3. Selector combinator: features and usefulness (max/argmax, sort, count, random)

### Takeaway
The 2.0 selector gives vanilla max, min, argmax and k-th order statistics in one combinator. "Select input, sort descending, index 0" outputs the single highest signal at its value, which is exactly greedy argmax over logits, or the row max for a stable softmax. It also offers count of signals, random pick, stack size, rocket capacity, Space Age quality operations, and (per the current wiki) a time mode.

### Cited Findings
- Modes per the wiki:
  - Select input, sort descending (default): outputs the highest-valued signal with its value.
  - Select input, sort ascending: outputs the lowest non-zero signal.
  - Select by index: outputs the signal at a 0-based sorted index. If several signals are present and the index is out of bounds, nothing is output. A ">"/"<" comparator outputs a range of signals around the index.
  - Count inputs: outputs the number of unique input signals; values are ignored.
  - Random input: picks a random signal every N ticks (default 1).
  - Stack size and rocket capacity.
  - Space Age: quality filter, quality transfer, quality select (highest or lowest quality version).
  - Time: outputs game tick, day tick and day length. This mode is not in FFF-384 and may be a later addition.
  - Source: [Wiki: Selector combinator](https://wiki.factorio.com/Selector_combinator)
- FFF #384 states the purpose: "Its main job is to index signals to process them one by one in some additional logic". The modes listed there are index (sorted either way), count, random with custom interval, stack size, rocket capacity, and quality transfer — [FFF #384](https://factorio.com/blog/post/fff-384)
- Selector performance hint, from a 1.1 Lua mod that imitated it: fewer input signals are faster, and index 0 can be found with a min/max scan instead of a full sort — [Mod portal: selector-combinator](https://mods.factorio.com/mod/selector-combinator) **[MOD/LUA]**. That mod's benchmarks (100 selectors × 10 signals ≈ 2 ms) measure Lua overhead and do not apply to the native 2.0 selector.
- The reference transformer needs a max for softmax: `M = raw.max(...)`, `delta = M - raw`. It adds `ATT_OFF = 10**8` to raw attention scores. Greedy decoding uses argmax with ties going to the smaller index ("first max = smaller index") — [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)

### Inferences
- Stable softmax pipeline: selector (sort descending, index 0) → max value. Cast it to a single signal and broadcast it, compute `delta = M − score` for each signal, apply the exp lookup-table decider bank, sum with `each + 0 → S`, then normalize with `each * 10000 / S`. Normalizing takes two arithmetic combinators, or one if the division can read S from the other wire.
- The ATT_OFF offset of 1e8 likely keeps all scores positive. Ascending sort ignores zero and non-positive values may misbehave in selection, so shifting everything positive avoids edge cases. The dev's reason is not stated.
- Selection by index, combined with a clock driving the index, lets you serialize a vector one signal per tick. Useful for display or for sequential KV-cache writes.
- Count inputs can verify vector width at runtime, as a debugging aid.

### Gaps
- Tie-breaking order in the selector's sort is undocumented, so argmax ties are unspecified. The reference Python uses smaller index wins, which may mirror in-game signal order, but this is unconfirmed.
- I found no measured cost (ns or µs) for a native selector with hundreds of signals.

## 4. How many distinct signals exist (max vector width per wire); is quality a separate dimension?

### Takeaway
The circuit-network wiki page reports 177 virtual signals (241 with Space Age), plus every item and fluid. In Space Age, quality multiplies the space, because quality variants act as distinct signals. The working transformer uses 256-wide vectors and 1024-wide FFN vectors on single wires, so widths of at least 1024 are practical. Recipe and entity signals in 2.0 push the total higher still, but I found no sourced exact total.

### Cited Findings
- "177 virtual signals available (or 241 in Space Age)", plus "every item and fluid". The same page's intro mentions "48 extra virtual signals", an internal inconsistency (it is probably a stale 1.1-era figure) — [Wiki: Circuit network](https://wiki.factorio.com/Circuit_network). The combinator tutorial page cites yet another number: "102 virtual signals exist (172 with Space Age)" — [Wiki: Combinator tutorial](https://wiki.factorio.com/Tutorial:Combinator_tutorial). The sources conflict, so treat these counts as approximate.
- Quality levels: Normal, Uncommon, Rare, Epic, Legendary (5 tiers) — [Wiki: Quality](https://wiki.factorio.com/Quality)
- The selector's "Quality select" passes the highest or lowest quality version of a signal present in several qualities. It "can also apply to fluids and virtual signals created by a constant combinator", which implies virtual signals and fluids can carry quality. Quality filter and quality transfer exist too — [Wiki: Selector combinator](https://wiki.factorio.com/Selector_combinator)
- A Reddit comment (search snippet) says there are "at least 256 different signals (including qualities)" — [r/factorio weekly thread](https://pol1.lr.ggtyler.dev/r/factorio/comments/1igppvd/weekly_question_thread/mbl6tkt/?context=3). This is low quality and vague.
- The reference transformer has dim=256 and FFN=1024 on Factorio 2.0 + Space Age ("6,393,344 parameters; 8 layers; 8 heads; width 256; FFN 1024; 256-character context") — [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py); Space Age is required — [HOW_TO_USE.md](https://github.com/RomOSTiny/factorio-transformer/blob/main/HOW_TO_USE.md)

### Inferences
- Quality variants appear to be distinct signals, given the quality select/filter modes and quality-tagged virtual signals. If so, Space Age multiplies the available signal IDs by about 5. That is probably why the transformer requires Space Age: it needs more than 1024 distinct signal IDs for single-wire FFN vectors (it may also split vectors across wires; unknown).
- Practical rule: vector width ≈ (items + fluids + virtual + recipes/entities, if usable) × 5 qualities in Space Age. Plan for 1024 (proven) and treat much larger widths as needing verification.
- Without Space Age, available width is roughly a few hundred items/fluids plus about 177 virtual signals, so likely less than 1024. A base-game build would need vectors split across multiple wires or combinators.

### Gaps
- No source gave exact counts of item, fluid, recipe and entity signals in 2.0 / Space Age, or confirmed that recipe and entity signals are usable as general circuit channels.
- Not explicitly confirmed by a primary source that each quality variant is an independent channel on wires; this is inferred from selector mode descriptions.

## 5. Latency, clocks, pipelining, memory cells, KV-cache storage

### Takeaway
The game runs at 60 ticks/s. Every arithmetic, decider or selector stage adds 1 tick, and wires add none. Memory is a decider (or arithmetic) feeding its output back into its input. With Each/Everything, one cell stores an entire vector. A KV cache is an array of such vector cells, one per position per layer, written by a position-gated decider. The reference transformer takes about 7 s per character, roughly 420 ticks, for 8 layers at context 256.

### Cited Findings
- "Factorio only updates at 60 times per second". In each tick, combinators compute from their inputs, then networks sum the outputs. Results take effect on the next step — [Wiki: Combinator tutorial](https://wiki.factorio.com/Tutorial:Combinator_tutorial)
- Arithmetic and decider combinators: "one tick (60th of a second) of latency" — [Wiki: Decider combinator](https://wiki.factorio.com/Decider_combinator); a chain adds 1 tick per combinator — [spmatlas circuit guide](https://spmatlas.com/guides/circuit-network/)
- Memory: a decider with input and output on the same network, condition "> 0" or "≠ 0", output input-count or Everything. "As long as all inputs on the network are zero, it will hold the previously set value." Variants include a latch, an SR latch, a positive-only cell (2 ticks to switch), and a positive-and-negative cell with reset R that handles 1-tick bursts and negatives — [Wiki: Combinator tutorial](https://wiki.factorio.com/Tutorial:Combinator_tutorial)
- Clocks: a single decider looped onto itself with a "<" threshold plus a constant input. Lower the threshold by 1 for an exact period (59 for 1 s). Pulse generators use an "=" decider on the clock output. An edge detector uses ×−1 on one wire colour — [Wiki: Combinator tutorial](https://wiki.factorio.com/Tutorial:Combinator_tutorial)
- "Tick once" in the editor is the stepping tool for debugging — [Wiki: Combinator tutorial](https://wiki.factorio.com/Tutorial:Combinator_tutorial)
- Reference transformer KV cache: `keys`/`values` arrays of shape (layers, ctx, dim) = 8 × 256 × 256 each. At each step, K and V for the new position are written, and attention runs over positions 0..position — [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)
- Measured throughput: "the answer appears letter by letter, about 7 seconds each". A progress bar fills while the prompt is read. Memory persists until the conversation exceeds 256 characters — [HOW_TO_USE.md](https://github.com/RomOSTiny/factorio-transformer/blob/main/HOW_TO_USE.md)

### Inferences
- About 7 s ≈ 420 ticks per token over 8 layers is roughly 50 ticks per layer. That suggests a deep sequential pipeline per layer: LN (sum, variance, 4 Newton iterations of divide and shift), matvec, rescale, attention over cached positions, softmax, and so on. It probably also processes cached positions in a time-multiplexed way rather than all 256 at once. Not documented; inferred from timing.
- KV cache size: 2 × 8 × 256 positions = 4096 vector cells of 256 signals each. Each cell is a single self-looped decider holding a whole vector. Write-enable: the gate decider passes the new K/V vector only when the position-counter signal equals that cell's index, and a reset clears all cells.
- Synchronization: any two paths that merge must have equal tick depth. Pad with pass-through combinators (`each + 0 → each`), as the forum squares trick recommends.
- Pipelining: because each stage is 1 tick, several tokens could be in flight in different layers at once. Autoregressive decoding serializes tokens anyway, so pipelining mainly helps prompt prefill.

### Gaps
- The in-game layout of the reference build (cell design, how attention over 256 positions is parallelized or serialized, the clock scheme) is not documented in text. It is only in the save file `AI_In_FACTORIO.zip`, which I did not open.
- The latency of the selector combinator is not given on its wiki page. Assumed to be 1 tick like the others, but unverified.

## 6. Inputs and outputs (vanilla only): constant combinators, toggles, lamps, display panels

### Takeaway
Vanilla input works through constant combinators that you edit by hand or toggle on and off as buttons. In the reference build, one letter per combinator plus a toggled "SEND" combinator. Weights are best injected by generating a blueprint string outside the game and pasting it, which is vanilla and needs no Lua. Output works through lamps (colour mapping, separate RGB components, or packed RGB on the white signal) and display panels (up to 100 conditional icon/text messages). None of this needs mods. The only Lua the reference build mentions is the optional `/c game.player.teleport` console command for navigation.

### Cited Findings
- Constant combinator 2.0: configured through logistic groups (sections), which can be named and shared. It outputs the minimum value. It "can be turned on/off in the GUI manually" and needs no electricity. To switch its output remotely, route it through a decider — [Wiki: Constant combinator](https://wiki.factorio.com/Constant_combinator). Constants on the same channel add up, and per-value red/green selection is not possible — [Wiki: Circuit network](https://wiki.factorio.com/Circuit_network)
- Reference transformer input UX: you type the question into a row of constant combinators, one letter per combinator, using virtual signals A–Z, "Dot" for space, and punctuation signals. You place a ✓ (check) signal right after the last letter. SEND is a constant combinator you switch on then off, and RESET works the same way. Output is a lamp board — [HOW_TO_USE.md](https://github.com/RomOSTiny/factorio-transformer/blob/main/HOW_TO_USE.md)
- Navigation in that guide uses `/c game.player.teleport({262, -431})`. This is a Lua console command **[MOD/LUA]**, but it is optional because you can walk there — [HOW_TO_USE.md](https://github.com/RomOSTiny/factorio-transformer/blob/main/HOW_TO_USE.md)
- Weight injection, MNIST example: "trained the network using PyTorch then exported the weights as constant combinators using the blueprint json format". The 25-pixel input reached over 92% accuracy — [r/factorio MNIST post (search snippet)](https://reddit.birdcat.cafe/r/factorio/comments/1jzlin2/neural_network_in_factorio_handwritten_digit); also announced by [r/Factorio on X](https://x.com/FactorioR/status/1913481954684477570). Weights are quantized as `round(w * 1000)` and LayerNorm params as `round(w * 100)`. A model.py comment refers to "the circuit generator", meaning the build was generated programmatically — [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)
- Lamps: "Use colors" mode with three options. Colour mapping takes one of the colour signals, with precedence when several are present. Colour components use red, green and blue signals (0–255). Packed RGB uses a single hex value on the white signal (0–16777215). Grey and black signals only dim the light — [Wiki: Lamp](https://wiki.factorio.com/Lamp); [Wiki: Circuit network](https://wiki.factorio.com/Circuit_network)
- Display panel: conditional messages evaluated top to bottom, showing the first match. At most 100 messages; a blueprint with more fails with "Too many messages". Only Anything is meaningful as a dynamic icon, and it shows the first passing signal in default sort order, not by value. Can be shown on the map and in remote view, and needs no power — [Wiki: Display panel](https://wiki.factorio.com/Display_panel)
- Programmable speaker: plays alerts, sounds and notes from signals — [Wiki: Circuit network](https://wiki.factorio.com/Circuit_network)
- Displaying numbers on lamps: split digits with `(n / 10^k) % 10` — [Wiki: Arithmetic combinator](https://wiki.factorio.com/Arithmetic_combinator)

### Inferences
- A vanilla "keyboard": a bank of constant combinators, one per token slot, read through position-indexed deciders. Or toggle one constant combinator per character and latch its value into memory on a SEND edge. The reference build uses the first approach.
- Character output: a lamp matrix with one lamp per pixel, driven by a glyph lookup table (constant combinators keyed by token ID through a decider). Or use display panels with one conditional message per vocabulary token (≤100 messages, enough for a 37-character vocab), with `Token = k` showing the corresponding letter icon.
- Weights for transformer-scale models (millions of parameters) must be generated as blueprint strings by an offline script, since entering them by hand is infeasible. Blueprint import is vanilla. It is a JSON payload, zlib-compressed and base64-encoded, with a leading version byte. Format details were not researched here; another researcher may cover it.
- Testing without Lua: use the map editor (`/editor` is also a console command; whether it counts as Lua is ambiguous) or a sandbox/scenario world, plus "Tick once" stepping. An offline integer simulator that mirrors truncating division and int32 wraparound, like the reference model.py, is the best way to validate before building.

### Gaps
- I could not confirm the maximum number of signals per constant combinator or per logistic section in 2.0. The fetched wiki page does not state it. I believe 1.1 had a fixed small slot count of about 20, but that is unverified. The reference build's ~18.9K constant combinators for ~18.5K weight rows suggests one combinator holds at least 256 and possibly 1024 signals. That is an inference, not a cited spec.
- Rich-text display of live signal values in display panels was not covered by the wiki page.
- No source confirmed whether `/editor` or `/c` disable achievements in 2.0. Relevant only if the user cares about achievements.

## 7. Performance: map capacity, UPS, cost scaling with signal count, benchmarks

### Takeaway
The best vanilla data point is the reference GPT build: about 105K entities (about 53.6K arithmetic, 18.7K decider, 18.9K constant combinators, 8.8K lamps), reportedly at 60 UPS on a Ryzen 5 5600. These numbers come from a search summary of an earlier README that I could not re-read. Combinator cost grows with the number of signals processed (O(n) per combinator per tick), so wide vectors cost more than many narrow ones. No rigorous vanilla 2.0 benchmark of combinators or signals per ms was found.

### Cited Findings
- Reference build scale: "roughly 105,000 in-game entities, including about 53.6K arithmetic combinators, 18.7K decider combinators, 18.9K constant combinators, and 8.8K lamps". It runs "at 60 UPS on a Ryzen 5 5600". Source: search-engine summary of the repo README. The current repo has no README (only HOW_TO_USE.md, model/, the save zip), so these numbers could not be re-verified — [GitHub: RomOSTiny/factorio-transformer](https://github.com/RomOSTiny/factorio-transformer)
- 60 UPS means a 16.67 ms per-tick budget. Use the show-time-usage debug overlay to see ms per tick — [Wiki: Diagnosing performance issues](https://wiki.factorio.com/Tutorial:Diagnosing_performance_issues); `--benchmark` / `--benchmark-ticks` command-line flags give exact timings — [Forums t=52931 (search snippet)](https://forums.factorio.com/viewtopic.php?t=52931). Both are vanilla tools with no Lua.
- Scaling: per a mod developer, filter-style combinator cost is "a O(n) operation for each combinator every tick", with n the number of signals — [Mod portal: Filter Combinator discussion](https://mods.factorio.com/mod/Filter_Combinator/discussion/60033ece64866aa871b82724) **[MOD/LUA context]**. The selector mod notes fewer inputs run faster — [Mod portal: selector-combinator](https://mods.factorio.com/mod/selector-combinator) **[MOD/LUA]**. These are mod and Lua measurements, not native-engine costs.
- Mod-era anecdote: a 2.6K-combinator factory went from about 90 to 110 UPS after a mod change — [Mod portal: crafting_combinator](https://mods.factorio.com/mod/crafting_combinator/discussion/600469e2d053dd1a900fd237) **[MOD/LUA]**. Not representative of vanilla.
- Community benchmark site: [mulark Factorio benchmark tests](https://mulark.github.io/tests/test-000106/test-000106.html). I found no combinator-specific 2.0 test there.

### Inferences
- Order-of-magnitude capacity: about 100K combinator-class entities with vectors up to 1024 wide can hold 60 UPS on a mid-range 2021 CPU, if the reference report is accurate. For a GPT this means a few million int parameters (6.4M in the reference build) is feasible. Speed is then limited by tick depth (about 420 ticks per token), not by combinator count.
- Cost likely scales with total signal-operations per tick (combinators × signals on their inputs), so idle portions of the model still cost UPS if their inputs carry signals. Gating inputs to zero when a stage is inactive may save UPS. This is plausible but unmeasured.
- Constant combinators (weights) and display entities are probably cheap compared with active arithmetic combinators. Unmeasured.

### Gaps
- No vanilla 2.0 benchmark measuring µs per combinator as a function of signal count was found.
- The reference build's UPS and entity-count claims could not be verified against a currently available primary text.

## 8. Transformer building blocks with vanilla 2.0 combinators: best-known tricks (summary of the reference implementation)

### Takeaway
A full GPT forward pass with KV cache has been done in vanilla 2.0 combinators using pure integer fixed-point math. The tricks:
- each*each dot products: one combinator per output neuron.
- ReLU instead of GELU.
- Softmax by subtracting the row max, then a 201-entry exp lookup table built as a bank of threshold deciders, then integer normalization by the sum.
- LayerNorm via integer variance and a 4-iteration Newton integer square root, seeded by threshold comparisons.
- Selector-style argmax for greedy decoding.

### Cited Findings (all from [factorio-transformer model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py) unless noted)
- **Architecture:** 6,393,344 parameters; 8 layers; 8 heads (head dim 32); width 256; FFN 1024 with ReLU (`np.maximum(0, linear(...fc1))`); 256-char context; 37-symbol character vocab (a–z, space, `.,!?'"-`, newline, `:`); pre-LN blocks with residuals; tied output embedding (`logits = LN(x) @ tok_emb.T`); deterministic greedy decoding.
- **Fixed-point scales:** weights `round(w*1000)`; LN gain/bias `round(w*100)`; embeddings truncated to 0.01 units. Matmul: `acc = x @ W + b*100`, then `tdiv(acc, 1000)`.
- **LayerNorm without floats:**
  - E = Σx, then D = dim·x − E, which avoids an early division.
  - Variance proxy Q = Σ(4x − round(E/64))² + eps (eps = 410).
  - s = `newton_isqrt(Q)`. The initial guess is 1 + Σ 2^(k−1) over k = 1..15 where Q ≥ 4^k, which a comparison bank implements. Then 4 Newton iterations of `t = v // s; s = t//2 + s//2`.
  - Output = `tdiv(D*250, s) * g + b*1000`, then `tdiv(·, 1000)`.
- **Softmax and attention:**
  - raw = q·k + 1e8, masked causally.
  - M = row max; delta = M − raw.
  - exp lookup: buckets of 0.08 (in units of the scaled score); EXP_SC·exp(−0.08·b) for b = 0..200 with EXP_SC = 200000; cut to 0 beyond delta ≈ 16·√d.
  - In circuit form, the table is a "decider bank": e(delta) = Σ_t [delta ≤ T_t]·d_t.
  - Weights: w = e·10000 // Σe. Output: `tdiv(w @ v, 10000)`.
- **KV cache:** per layer, K and V vectors are stored for each position (ctx 256 × dim 256), and each new token appends its K and V.
- **Argmax:** `np.argmax(logits)`, with ties going to the first (smaller) index.
- **Divisions:** every division mirrors Factorio's truncation toward zero (`tdiv`). The comment in model.py says the integer model "reproduce[s] the model's circuit arithmetic" — [HOW_TO_USE.md](https://github.com/RomOSTiny/factorio-transformer/blob/main/HOW_TO_USE.md)
- **Older approach:** pre-2.0 builders clamped values instead of computing a sigmoid "because using sigmoid would require exponential calculations that combinators can't do directly" — [Forums: Neural Networks in factorio (search snippet)](https://forums.factorio.com/viewtopic.php?t=28641)

### Inferences
- **Division and normalization in circuits:** the arithmetic combinator's `/` works per element with Each against a single scalar, for example `each / S → each`. LayerNorm's per-vector scalars (E, Q, s) are computed with `each op 0 → scalar` sums. They can be broadcast either by putting the scalar on the other wire colour, or by a decider that copies it.
- **sqrt / rsqrt:** a Newton iteration takes about 2–3 ticks (divide, add, shift), so 4 iterations plus seeding is roughly 10–15 ticks per LayerNorm. Alternatives:
  - Use a lookup-table decider bank directly on Q. Coarser, but only about 1 tick.
  - Use RMSNorm, which drops the mean subtraction and saves a pass.
- **Exp:** the threshold-decider bank is the proven method. It is vectorized over all positions in one tick if each decider uses Each, at a cost of about 200 deciders per softmax unit. Finer tables cost more deciders. Coarser tables lose accuracy, and the reference shows a step of 0.08 in score units is acceptable.
- **Max:** use selector "sort descending, index 0", one combinator. Alternatively, if a stabilizing offset is used anyway, a bound on scores could skip the max entirely, but that risks overflow and underflow.
- **GELU:** avoid it. Use ReLU, which is a single `Each > 0` decider. Any other activation can be a threshold-decider lookup table.
- **Weights:** keep the scale × fan-in budget below 2^31 in every accumulator. This is the main design constraint for choosing fixed-point scales.

### Gaps
- The in-game wiring of the reference build (how attention over up to 256 cached positions is laid out, whether heads are parallel, the clock and control logic) is only in the save file, which I did not inspect.
- No other vanilla 2.0 transformer builds were found for comparison. A 25-input MNIST MLP (April 2025) and a speculative forum LLM post ([Forums p=661954](https://forums.factorio.com/viewtopic.php?p=661954), not readable due to 403) exist.
