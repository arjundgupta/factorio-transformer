# FactorioGPT: Full Plan

> **Progress (2026-11-11)**
> - ✅ M0 discovery: Each×Each works; 1,210 signals per wire; UPS about 1.5 ns per multiply.
> - ✅ M1–M3 toolchain: integer math, simulator, generator, router, builder.
>   **v0** (17K params, 2.2K entities) matches the simulator in-game bit for bit and is deployed in the main world.
> - ✅ M4 data: about 95K synthetic chats (Claude Batches API), a further ~2,400-request batch in progress.
> - ✅ M5 **v1** (815K params, 19.6K entities, 148 ticks per character): bit-exact in-game, deployed, blueprint verified by pasting.
> - ✅ M6 **in-game training**: 9.4K entities, one SGD step per 63 ticks.
>   Bit-exact against the integer trainer over 100 steps, blueprint verified, deployed and learning in the main world.
> - ✅ M7 **v3**: 8.07M params, 96.4K entities, 276 ticks per character, ~200 UPS on an M5.
>   Trained on 14.2M characters (172K dialogues, $175 of API).
>   Bit-exact in-game, deployed on Nauvis at (-892, 776) (moved from a separate surface, rechecked bit-exact), blueprint exported (78.6 MB).
> - ✅ M8 **BPE tokenizer** (768 tokens; prompts stay one letter per token). v1 → 1.0M params, v3 → 8.48M params.
>   Trained on one Lambda H100 (~5 min per model). Loss per character improved: v1 0.617 → 0.535, v3 0.516 → 0.455.
>   An in-game detokenizer (8 letter ROMs, character cursor, letter bus) writes about 3 letters per step; replies are ~3× faster.
>   Both are bit-exact on the bench and in the main world, and the blueprints are verified by pasting. They replace the character-level v1/v3 in the world.

A from-scratch GPT that **chats**, built entirely out of vanilla Factorio combinators.

## 0. Ground rules (locked)

| Decision | Choice |
|---|---|
| Game | Factorio **base game**, no Space Age, no mods. Pin one version (2.0.x or 2.1.x) and never mix. |
| Shipped build | 100% combinators, lamps, display panels, poles and power. It is pasted in as a blueprint. |
| Scripts | Python *generates* the blueprint, which is allowed. Lua is allowed **only in a separate test save**, used over RCON to paste, step and read signals. Lua never does model math. |
| Model | Our own GPT (decoder-only transformer), trained from scratch in PyTorch. |
| Priority | ① a working chat GPT in-game, ② training inside the game, ③ scaling up. |
| Behaviour | Basic conversation: greetings, simple questions, small talk. |

**Success criteria for the headline build (v1):**
1. You type a message into the in-game keyboard, flip SEND, and a sensible short reply appears on the display.
2. Every generated character matches the Python integer simulator **bit-for-bit**.
3. The build runs at 60 UPS on your Mac.

---

## 1. Model ladder

Each stage reuses the previous stage's circuit modules. Character-level tokens are used throughout, because letters A–Z and digits 0–9 already exist as vanilla virtual signals, so input and output need no tokenizer circuit.

| | v0 "proof" | v1-lite chat | **v1 chat (headline)** | v2 in-game training | v3 scale |
|---|---|---|---|---|---|
| Purpose | Prove the whole pipeline | First chat | Good basic chat | Learns inside Factorio | Beat 6.4M |
| Vocab | 42 | 42 | 42 | ~28 | 42 or more |
| Context `T` | 32 | 64 | 128 | 16 | 256 |
| Width `d` | 32 | 64 | 128 | 16 | 256+ |
| Layers `L` | 1 | 2 | 4 | 1 | 8–10 |
| Heads `h` (head dim) | 2 (16) | 4 (16) | 4 (32) | 2 (8) | 8 (32+) |
| MLP width | 128 | 256 | 512 | 64 | 1024 |
| **Params** | **~16K** | **~108K** | **~813K** | **~4K** | **6.4–8M** |
| Est. entities | ~1.4K | ~5.5K | ~19K | ~3K (training adds more) | ~115K+ |
| Est. ticks/char | ~70 | ~120 | ~220 | ~300 per *train step* | ~450 |
| Est. speed | ~1.2 s/char | ~2 s/char | ~3.7 s/char | ~5 s/step | ~7.5 s/char |

The estimates come from the entity model in §4.9. As a sanity check, the same model applied to RomOSTiny's 6.4M build predicts about 115K entities against the reported ~105K, and about 52 ticks per layer, which matches their ~7 s per character.

**Vocab (42):** `A–Z` (26), `0–9` (10), space, `.`, `?`, `!`, plus `USER>` and `BOT>` turn markers. Everything is uppercase.

**What "basic convo" realistically means:** about 813K parameters trained on a *narrow*, simple synthetic chat dataset (§3) gives short, mostly sensible replies, like this:

```
USER> HI HOW ARE YOU?
BOT>  I AM GOOD! I AM A ROBOT MADE OF COMBINATORS.
```

Expect repetition and some nonsense on topics it hasn't seen. The narrow dataset is the main reason it will look good.

---

## 2. Architecture (GPT-2 shape, integer-friendly)

```
tokens → tok_emb + pos_emb → [ RMSNorm → MHA (causal, KV cache) → +residual
                               RMSNorm → MLP (ReLU)             → +residual ] × L
       → RMSNorm → LM head → argmax / top-k sample → next char
```

| GPT-2 piece | Ours | Why |
|---|---|---|
| LayerNorm | **RMSNorm**, with the gain folded into the next matrix | One fewer reduction (no mean). The gains cost no combinators. |
| GELU | **ReLU** | ReLU is a single decider combinator. |
| Softmax exp | **Lookup table (LUT)**, 64 levels, max-subtracted | Built from a bank of deciders. QAT trains the model against this exact table. |
| Scale 1/√d_head | Folded into `W_q` | Free. |
| Biases | **None** | Saves combinators. CraftGPT used none either. |
| Float weights | **int8** with power-of-two scale per tensor | Rescaling becomes a bit shift. |
| BPE tokens | Characters | Native vanilla signals, so the I/O stays simple. |
| Weight tying | Off | They are separate physical combinators anyway. |

---

## 3. Data & training (PyTorch, on your Mac)

### 3.1 Chat dataset
- **Source:** synthetic dialogues generated by an LLM (Claude API; key requested when needed) in a tightly constrained style. TinyChat is a fallback or supplement, since it is the dataset CraftGPT used.
- **Size:** 30–60K short exchanges, about 2–4 MB of text.
- **Constraints:**
  - Uppercase only, the 40 allowed characters only.
  - Each turn 60 characters or fewer.
  - About 1–2 exchanges fit in 128 characters.
- **Persona and topics:** a friendly robot made of combinators. It covers greetings, feelings, its name, simple facts (colors, animals, numbers), Factorio flavour (iron, belts, biters), jokes, goodbyes, and "I don't know" answers.
- **Format:** `USER>HI THERE!BOT>HELLO! HOW ARE YOU?` followed by an end-of-turn marker. The circuit stops generating when it emits `USER>`.
- **Split:** 95/5 train/validation. A deduplication pass removes near-duplicate dialogues so the model can't just memorize.

### 3.2 Training
- **Code:** a nanoGPT-style `train/model.py` with the §2 changes. Optimizer is AdamW with cosine LR. Runs on the Mac's GPU (MPS).
- **Training time:**

| Model | Approx. training time |
|---|---|
| v0 | minutes |
| v1-lite | about 10 min |
| v1 | about 30–90 min |

- **Phase A:** float training.
- **Phase B:** **quantization-aware training (QAT)** fine-tuning, using fake-quant that mirrors the integer simulator exactly:
  - int8 weights with power-of-two scales;
  - int16 activations;
  - the softmax exp LUT;
  - integer rsqrt;
  - the straight-through estimator for gradients.
- **Export:** `export_weights.py` writes an int8 weight bundle plus a scale table as `weights.npz` and `config.json`.

### 3.3 Correctness gates

| Gate | Pass condition |
|---|---|
| Float → QAT | QAT validation loss is within 3% of float |
| QAT → integer sim | Argmax agrees on ≥99.5% of validation tokens |
| Integer sim → game | **100% bit-exact** on every intermediate we probe |

---

## 4. Circuit design (vanilla combinators)

### 4.0 Conventions
- **Vector = one wire.** Dimension `i` is carried on signal `SIG[i]`, a fixed ordered list of vanilla signals (virtual signals first, then items and fluids). The list is generated from the game's real signal list in M0.
- **Width limit `W_max`** is the number of usable distinct signals, measured in M0. Any vector wider than `W_max` is **chunked** across several wires. Chunked matvecs sum their partial results on the output wire, which costs nothing extra.
- **Reserved scalar signals** carry control and scalar values: clock `τ`, position `POS`, token `TOK`, rsqrt `R`, softmax sum `Z`, and so on. These never appear in `SIG[]`.
- **Fixed point:**
  - Activations are Q8.8 int16, so 1.0 = 256.
  - Weights are int8 with a per-tensor shift.
  - Accumulators are int32.
  - Overflow wraps (two's complement). The simulator flags any value that wraps when it shouldn't.
- **Wire colours:** red = data, green = weights and constants, wherever per-operand wire selection is needed.

### 4.1 Matrix × vector (`y = W x`) — the core primitive
- **Plan A, if `each[red] * each[green]` exists (tested in M0).** Per output neuron `j`:
  - a **constant combinator** holding row `W[j,:]` on `SIG[0..in)`, on the green wire;
  - one **arithmetic combinator** computing `EACH(red) * EACH(green) → SIG[j]`, which outputs the sum Σ to a single signal.
  - That is 2 entities and 1 tick per neuron, and every neuron's output joins the same output wire to form `y`.
- **Plan B, the squares trick, if Plan A doesn't exist.** The combinator input wire carries `x + W[j]` naturally, because the wire sums them.
  - Per neuron: `EACH ^ 2 → SIG[j]`, which gives Σ(x+w)².
  - Shared once per layer: Σx².
  - Constant per neuron: Σw².
  - Result: `y_j = (Σ(x+w)² − Σx² − Σw²) / 2`, still about 2 entities per neuron plus 2 shared.
  - Because wraparound is modular arithmetic, the intermediate overflow cancels, so the result is exact as long as the final `y` fits in int32. This must be confirmed in M0.
- **Rescale:** a single `EACH >> s → EACH` for the whole vector, costing 1 combinator and 1 tick.

### 4.2 Residual adds
- These are free: route block outputs onto the residual-stream wire.
- The residual stream lives in a **latched register**, so the add happens at a known tick (§4.8).

### 4.3 RMSNorm (gain folded into the next `W`)
1. `EACH * EACH → S2` (or `EACH ^ 2 → S2`) gives the sum of squares in 1 tick.
2. `S2 / d → MS`.
3. **rsqrt** via a decider-bank LUT on `MS`, about 48 levels log-spaced, giving `R`. QAT uses the same table. The fallback is Newton iteration (RomOSTiny used 4 steps).
4. `EACH(red) * R(green) → EACH`, then `>> s`.

Total cost is about 55 entities and 5 ticks.

### 4.4 Attention (per layer, per head `h`)
- **Q, K, V** come from matvecs (§4.1). Each head's neuron outputs are wired to that head's own bus, so heads are separated by the wiring itself.
- **KV cache:**
  - For each position `p < T`, there is a K latch and a V latch per head. Each latch is 1 decider with feedback that holds its whole vector.
  - When `POS == p` and the write strobe fires, the latch captures the new K or V. RESET clears all latches.
  - The cost is `2·h·T` latches per layer, sharing one address decoder.
- **Scores:**
  - For each `(p, h)`, one arithmetic combinator computes `EACH(q_h) * EACH(k_{p,h}) → SIG[p]`.
  - That puts the score for position `p` on head `h`'s **score bus**, so the score vector is indexed by position.
- **Causal mask:** a decider passes `SIG[p]` only for `p ≤ POS`. A precomputed "valid" constant per `POS` is gated by POS.
- **Softmax:**
  1. A selector combinator (max) gives `M`.
  2. `EACH − M` makes every score ≤ 0.
  3. An exp LUT bank (64 deciders, `EACH > t_k → EACH += c_k`) converts the **whole vector at once** into `e_p`.
  4. `EACH + 0 → Z` gives the sum.
- **Weighted values, without normalizing first:**
  - For each `(p, h)`, `EACH(v_{p,h}) * SIG[p](e-bus) → EACH`. All T outputs share one wire, so the sum Σ_p happens for free.
  - Then `EACH / Z → EACH` normalizes once per output dimension, which is cheaper than normalizing T values.
- **Output projection `W_o`:** a matvec, followed by the residual add.

The cost is about `2·h·T` (scores and weighted sum), plus `2·h·T` (KV latches), plus `64·h` (LUT), plus about 30. That is roughly 2.3K entities per layer for v1.

### 4.5 MLP
- `W_up` matvec (MLP-width neurons), then `>> s`, then ReLU, then `W_down` matvec, then `>> s`, then the residual add.
- ReLU is `EACH > 0 → EACH (input count)`: 1 decider and 1 tick for the whole vector.

### 4.6 Embeddings
- **Token:** one constant combinator per vocab entry holding `E[v,:]`, gated by a decider `TOK == v → EACH`. The cost is 2·V, which is 84 entities.
- **Position:** the same scheme keyed by `POS`, costing 2·T.
- Both feed the residual register, where the wire sums them.

### 4.7 LM head, argmax and sampling
- **Logits:** a matvec with V neurons, putting the logits on `SIG[0..V)`.
- **Greedy decoding:**
  1. A selector combinator (sort descending, index 0) outputs the top signal.
  2. A decider (`EACH ≠ 0 → EACH = 1`) turns it into a one-hot.
  3. A product with the constant table `SIG[v] = v` gives `TOK`.
- **Top-k sampling (optional):**
  - A decider keeps `logit > max − δ`.
  - The selector's *random input* mode then picks one of the survivors uniformly. This is an approximation of real sampling, and it is QAT-simulated for evaluation.

### 4.8 Control: the sequencer
- Combinational logic would produce transient garbage, so **every stage boundary is a latch** clocked at a fixed tick.
- A **global tick counter** `τ` (one arithmetic combinator with feedback) resets at each new token.
- The generator computes each stage's latency and assigns the latch strobes `τ == t_k`. Those strobes are deciders feeding a strobe bus.
- **Per-token loop:**
  1. Embed.
  2. Run L blocks.
  3. Apply the head and pick a token.
  4. Write `TOK` to the screen at `OUT_PTR` and into the context.
  5. `POS++`.
  6. Stop on `USER>` or when `POS == T`.
- **Prompt ingestion:** the prompt is fed one character per token through the same loop, but outputs are ignored until the last prompt character. This fills the KV cache.

### 4.9 Entity budget model (used for the estimates in §1)

```
per layer ≈ 2·(5d + ff)        # matvec neurons (QKV, O, up, down)
          + 4·h·T              # scores + weighted sums + KV latches
          + 64·h + ~120        # softmax LUTs + norms, shifts, latches, strobes
global    ≈ 2V + 2T + 2V + ~400  # embeddings, head, sequencer, I/O
```

Chunking (when vectors are wider than `W_max`) multiplies the matvec term by the number of chunks.

### 4.10 I/O and look
- **Keyboard:** a row of T constant combinators, one per character slot. You set a letter signal in each and leave blanks empty. There is a SEND combinator and a RESET combinator.
  - Optional nicer version: a grid with one constant combinator per letter, plus a "type" switch that appends that letter at `IN_PTR`.
- **Chat screen:** display panels, one per character slot, each holding conditional messages `TOK == v → show v's icon`. The message limit is checked in M0. The alternative is a 5×7 **lamp font**, which looks more retro.
- **Brain view (visual flair):**
  - **Attention:** a lamp grid of T × h per layer, where brightness is the attention weight for the current token.
  - **MLP activity:** a lamp grid of ReLU outputs.
  - **Readout:** the generated character, plus `POS` and the top-3 candidate letters.
- **Power:** combinators draw electricity. The blueprint includes solar panels and accumulators, sized from M0 measurements. In the test save, an editor electric-energy interface is fine.

---

## 5. Toolchain (repo layout)

```
factorio/
  PLAN.md
  pyproject.toml                # uv, Python 3.12, torch, numpy, factorio-draftsman (pinned)
  fgpt/
    signals.py                  # ordered SIG[] list, dumped from the game in M0
    fixed.py                    # fixed-point helpers (wrap32, shifts, LUT builders)
    intsim/model.py             # bit-exact INTEGER reference of the whole GPT (no circuits)
    circuit/
      ir.py                     # netlist IR: Entity, Port, Wire(red/green), Strobe
      tick_sim.py               # tick-accurate combinator simulator (Factorio semantics)
      prims.py                  # matvec, shift, relu, rmsnorm, softmax, latch, mux, decoder
      blocks.py                 # embed, attention(+kv), mlp, head, sequencer, io
      build_gpt.py              # config + weights → full netlist
    layout/
      placer.py                 # grid placement by module, wire-reach aware, pole insertion
    export/
      blueprint.py              # netlist → draftsman → blueprint string (+ JSON)
  train/
    data/make_chat.py           # synthetic dataset generation + filtering
    model.py  train.py  qat.py  export_weights.py  eval.py
  harness/
    docker-compose.yml          # factoriotools/factorio headless, pinned version, RCON on
    rcon.py                     # Python RCON client
    lua/                        # test helpers: paste bp, set inputs, run N ticks, read signals
    tests/                      # pytest: primitives, blocks, full model vs intsim
  blueprints/                   # generated outputs (v0.txt, v1.txt, …)
  saves/                        # sandbox test save, showcase save
```

**Three levels of truth, each checked against the next:**
1. `train/qat.py` (PyTorch fake-quant) agrees with `fgpt/intsim` on ≥99.5% of argmax choices.
2. `fgpt/intsim` agrees with `fgpt/circuit/tick_sim`, **bit-exact**.
3. `tick_sim` agrees with the real game over RCON, **bit-exact and tick-exact** on primitives.

`tick_sim` matters because it lets us debug timing in seconds instead of in the game. Once the primitives match the real game, we trust it for whole models.

---

## 6. Milestones

### M0: Setup & discovery (game facts that shape everything)
> **Status (2026-11-10):**
> - Game pinned at **2.1.24, base game**.
> - The harness uses the native Mac binary as a headless server plus RCON; Docker isn't needed.
> - **Plan A matvec is confirmed.**
> - `W_max` = **1,210** signals per wire.
> - UPS: ~1.5 ns per signal-multiply per tick, so roughly 10M params can hold 60 UPS.
> - See `notes/game_facts.md`. Test-server harness and MCP connector are done.

- [ ] You buy the base game (factorio.com) and we pin the version.
- [ ] Docker headless server at the same version with RCON, plus a sandbox save (map editor, power interface).
- [ ] `rcon.py` and Lua helpers: paste a blueprint, set constants, `game.tick_paused` / `ticks_to_run`, read wire signals.
- [ ] **Measure and record** in `notes/game_facts.md`:

| Fact | Why it matters |
|---|---|
| `each[red] op each[green]` support | Plan A vs B matvec |
| Per-operand wire selection (each/signal × red/green) | Scalar × vector ops |
| Usable distinct signal count `W_max` (base game) | Chunking, max `d` and MLP width |
| Max signals per constant combinator | Weight rows per entity |
| Overflow wrap, `/` rounding, `>>` sign, `^` overflow, div-by-0 | Bit-exactness |
| Selector: max, sort tie-break, random mode | Argmax, softmax max, sampling |
| Display panel message limit and icon display | Screen design |
| Combinator power draw | Power section sizing |
| UPS with 10K / 50K idle and busy combinators | Scale ceiling |

- **Exit:** a facts file, a working harness, and a decision on Plan A or B.

### M1: Primitives, generated and verified
- [ ] IR, `tick_sim`, exporter and placer, enough to build small circuits.
- [ ] Primitives: matvec (8×8, then 64×64, then a chunked 600-wide one), shift, ReLU, latch, decoder, LUT bank, selector max/argmax.
- [ ] pytest: each primitive gives the same result in the game, in `tick_sim` and in numpy, on random vectors including overflow edge cases.
- **Exit:** all primitive tests green in the real game.

### M2: Transformer blocks
- [ ] RMSNorm (rsqrt LUT), attention with KV cache and causal mask, softmax, MLP, embeddings, head and argmax, sequencer.
- [ ] Each block is tested in isolation with random int weights, comparing intsim, tick_sim and the game.
- **Exit:** a full 1-layer block matches intsim exactly for 32 tokens.

### M3: v0 proof GPT (~16K params), end-to-end
- [ ] Train v0 on a tiny greeting dataset, QAT it, and export it.
- [ ] Generate the blueprint (~1.4K entities), paste it in, type `HI`, and get a reply.
- **Exit:** the generated text matches intsim character-for-character, and the game holds 60 UPS.

### M4: Chat data + v1 training (runs in parallel with M1–M3)
- [ ] Generate, filter and deduplicate the dataset.
- [ ] Train v1-lite and v1, float then QAT.
- [ ] Check the correctness gates in §3.3.
- [ ] Human eval: 50 prompts, scoring how many replies are sensible.
- **Exit:** v1 QAT gives sensible replies on ≥70% of in-domain prompts in intsim.

### M5: v1 chat in the game (headline)
- [ ] Build v1-lite first (~5.5K entities), then v1 (~19K).
- [ ] Polish: keyboard, chat display, brain-view lamps, power block, labels.
- [ ] Profile UPS and optimize hot spots (fewer always-active combinators, gate idle modules).
- **Exit:** the success criteria in §0 are met. Save the showcase file and blueprint.

### M6: v2, training inside the game (§7)

### M7: v3 scale and extras
Pick from:
- 1–2M parameters, then 6.4M+ (chunked vectors);
- top-k sampling;
- 5×7 lamp-font screen;
- a port of Karpathy's `stories260K` (RoPE via precomputed sin/cos constants, SwiGLU via LUT);
- open-sourcing the generator.

---

## 7. In-game training design (v2, ~4K params)

| Piece | How |
|---|---|
| Weights | Moved from constant combinators into **memory cells** (latches with feedback), one row vector per cell. Initialized by a "LOAD INIT" constant bank. |
| Precision | Weights Q16.16 (×65536), so small updates don't round to zero. Activations Q8.8. |
| Forward | Same modules as v1, with no norm (tiny models train fine without it) or a frozen norm. |
| Loss gradient | `dlogits = softmax(logits) − onehot(target)`, reusing the softmax LUT bank. |
| Backprop through matvec | `dx = Wᵀ dy = Σ_j dy_j · W[j,:]`, i.e. `EACH(W_j) * DY_j → EACH` on a shared wire, the same pattern as attention's weighted sum. |
| Weight update | `W[j,:] −= (dy_j · x) >> lr_shift`, added into each row's memory cell. |
| ReLU backward | Decider mask `x > 0`. |
| Attention backward | Softmax backward `ds = a ⊙ (da − Σ a·da)` plus the matvec rules above. This is the hardest part, so it is built and tested last. |
| Data | Training text stored in a constant-combinator ROM addressed by a counter: a names or greetings corpus of a few KB. |
| Optimizer | Plain SGD with batch size 1 and a learning-rate shift schedule from a small LUT. |
| Visual | A lamp graph of loss over time, plus a live sample every N steps ("gibberish → names"). |
| Speed | About 300 ticks per step, roughly 5 s, so 3K steps take about 4 hours at 60 UPS. Record and time-lapse it. |
| De-risk first | Run the **exact integer SGD in intsim** until it converges before building anything in the game. |

---

## 8. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| `each × each` across wires is unavailable | Different matvec design | Plan B squares trick at about the same entity count. Decided in M0. |
| `W_max` is small in the base game (a few hundred) | Can't fit 512-wide or 1024-wide vectors on one wire | Chunk across wires. The cost is roughly linear in the number of chunks. |
| Rounding and overflow break quality | Gibberish output | QAT mirrors intsim exactly, and the simulator flags wraps. |
| Timing bugs in a ~20K-entity build | Days of debugging | Latch every stage, tick_sim first, block-level tests. |
| UPS drops at large sizes | Unplayable | Measured in M0. Gate idle modules, shrink LUTs, cap at v1 if needed. |
| Display panel limits | Ugly screen | Fall back to a lamp-font screen. |
| In-game training doesn't converge | No v2 | Prove convergence in intsim first, raise precision, shrink the model. |
| Version drift (2.0 vs 2.1 blueprint format) | Paste failures | Pin game, Docker image and draftsman versions together. |

---

## 9. Still to decide (not blocking)
1. **Screen style:** display panels (clean) or a 5×7 lamp font (retro, more lamps).
2. **Synthetic data source:** generate with the Claude API (needs your API key, costs a few dollars) or use TinyChat only.
3. **Bot persona and name.**

## 10. Immediate next steps
1. You buy the base game from factorio.com and tell me the version.
2. I scaffold the repo (uv project, harness, Docker headless server, RCON client).
3. I generate the **M0 discovery blueprints** (Each×Each test, signal counter, overflow probes, display test) and the Lua probes that read the results automatically.
