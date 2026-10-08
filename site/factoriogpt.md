---
title: "I built an 8.5-million-parameter GPT out of Factorio combinators"
description: "No mods. A real transformer with attention, a KV cache and a 768-token BPE vocabulary, built from 100,093 vanilla Factorio entities, checked bit-for-bit against a reference. A smaller sibling trains itself inside the game."
---

# I built an 8.5-million-parameter GPT out of Factorio combinators

**No mods. No Space Age. No scripts doing the math.** 100,093 vanilla entities: arithmetic combinators, decider combinators, selector combinators, constant combinators, display panels and the poles that power them. They form a real GPT-style transformer with token embeddings, 8 layers of multi-head attention, a KV cache, MLPs, RMSNorm, a BPE detokenizer and a screen.

You type a question into a row of constant combinators. A little over a minute later, the answer starts to appear on the display panels, a few letters at a time:

<video src="assets/white/video/chat_v3_joke.mp4" poster="assets/white/video/chat_v3_joke.jpg" autoplay muted loop playsinline width="100%"></video>

*The full conversation on the screen. Time-lapse: 138 seconds of game time in 15 seconds. The prompt is fed in one letter per step; the reply comes out one token (about 3 letters) per step.*

| | |
|---|---|
| **8,483,616** parameters | 8 layers, width 288, 8 attention heads |
| **100,093** entities, **205,349** wires | 1,418 × 394 tiles of combinators |
| **768-token BPE vocabulary** | replies take ~3× fewer steps than letter by letter |
| **287 ticks per token** | about 4.8 seconds at normal game speed |
| **0** mods | base game only (Factorio 2.1) |
| **100%** | of tested replies match a bit-exact integer reference, letter for letter |

---

## Contents

1. [Factorio](#1-factorio)
2. [Walkthrough](#2-walkthrough)
3. [Factorio is a computer made of numbered wires](#3-factorio-is-a-computer-made-of-numbered-wires)
4. [Step 1: turning text into tokens](#4-step-1-turning-text-into-tokens)
5. [Step 2: embeddings](#5-step-2-embeddings)
6. [Step 3: attention](#6-step-3-attention)
7. [Step 4: the MLP, residuals and RMSNorm](#7-step-4-the-mlp-residuals-and-rmsnorm)
8. [Step 5: choosing the next token](#8-step-5-choosing-the-next-token)
9. [Step 6: tokens back into letters](#9-step-6-tokens-back-into-letters)
10. [The clock: one token every 287 ticks](#10-the-clock-one-token-every-287-ticks)
11. [Training the model](#11-training-the-model)
12. [Verification](#12-verification)
13. [Building 100,000 entities](#13-building-100000-entities)
14. [It can learn inside the game, for a while](#14-it-can-learn-inside-the-game-for-a-while)

---

## 1. Factorio

### Factorio
<!-- scene: world toy:factory -->

Factorio is a game about building a factory on an alien planet. You mine ore, smelt it into plates and turn the plates into ever more complex parts, until the factory can launch a rocket. Machines are linked by conveyor belts and robotic arms called inserters, and the goal is a factory that runs itself, at a huge scale.

### The circuit network
<!-- scene: world toy:types -->

To control a factory, the game has a **circuit network**: red and green wires that carry numbers between machines, and **combinators**, small blocks that compute with those numbers. There are four kinds: **constant** (holds numbers), **arithmetic** (+, −, ×, ÷ and more), **decider** (if this, then that) and **selector** (the largest, a sorted list, or the game clock).

### Building blocks for a GPT
<!-- scene: world view:v3 -->

Those four combinators, the wires, display panels for a screen and poles for power are the only parts this build uses. 100,093 of them make an **8.5M-parameter GPT** that reads a question and writes its answer on the screen.

![The world: the GPT, the in-game trainer and two smaller test builds](assets/white/shots/sm/world_context.webp)

---

## 2. Walkthrough

### Walkthrough
<!-- scene: world view:v3 shot:v3_keyboard shot:v3_controller shot:v3_embedding shot:v3_layer0 shot:v3_head shot:v3_detok view:screen; video flyover_v3; notext -->

![The GPT from above: 1,418 × 394 tiles](assets/white/shots/sm/v3_full.webp)

<video src="assets/white/video/flyover_v3.mp4" poster="assets/white/video/flyover_v3.jpg" autoplay muted loop playsinline width="100%"></video>

*Fly-over: from the keyboard, across all 8 layers to the output head, then out to the whole build.*

---

## 3. Factorio is a computer made of numbered wires

### A wire is a vector
<!-- scene: dot 0-1 -->

A red or green wire carries **signals**: a name, like iron plate or the letter A, plus a whole number. One wire carries many signals at once, each its own number. So a wire is a vector, one dimension per signal name, up to 1,210 of them. That limit sets the model's shape: it is 288 wide, with a 1,152-wide MLP.

![One neuron: two wires into one combinator](assets/drawings/neuron-n1.svg)

### One combinator is one neuron
<!-- scene: dot 2-4 -->

Set an arithmetic combinator to `each × each` with one output signal. It multiplies every pair of matching signals from its two input wires and adds the products into one number, one tick (one game update; 60 per second) later. That is a **dot product**, the core of a neuron, in one entity; its weights sit in a constant combinator next to it.

### The same circuit, in the game
<!-- scene: dot 5 -->

One constant combinator holds x on the red wire, another holds w on the green, and the arithmetic combinator reads both. The display panel shows the result, 4, the way the model's screen shows letters: one record per value, "if N is 4, show 4".

### A layer is many neurons on one wire
<!-- scene: dot 6-7 -->

A layer is many of these side by side, all reading the same input wire. Each writes its result on its own signal, and a wire adds up everything connected to it, so the results land next to each other as a new vector: y = W x.

![A layer: neurons side by side on one wire](assets/drawings/neuron-n2.svg)

### In the build
<!-- scene: dot 8-9 -->

Each neuron is that pair: a constant combinator holding one row of weights, and the arithmetic combinator beside it. One layer's query, key and value products take 864 of them.

![One neuron: a constant combinator holds the weight row (red), an arithmetic combinator computes each × each (blue)](assets/white/shots/sm/v3_neuron.webp)

![A block of neurons in the first layer](assets/white/shots/sm/v3_neurons_block.webp)

### Deep dive: the measured rules
<!-- scene: rules 0-9 -->

Before writing any model code, I measured every rule the model depends on in a test world (Factorio 2.1.24). There are no floats: every number is an integer with an implied binary point.

<details data-md>
<summary><b>Deep dive: the measured rules of combinator arithmetic</b></summary>

I measured every behavior the model depends on in a test world before writing any model code (Factorio 2.1.24):

| Behavior | Measured | Used for |
|---|---|---|
| `each[red] × each[green] → single signal` | (3, −1, 2)·(2, 4, 1) = 4 | one combinator per neuron |
| `each[red] × R[green] → each` | scalar × vector in one entity | normalization, attention·V |
| `each ^ 2 → single` | sum of squares | RMSNorm |
| Distinct signals per wire | **1,210** | the widest vector a wire can hold |
| Number type | **int32**, wraps on overflow | everything is fixed point |
| Division | truncates toward zero; `x / 0 = 0` | softmax normalization |
| `>>` | arithmetic shift, amount taken mod 32 | rescaling after a matmul |
| Latency | 1 tick per combinator | the clock design |
| Wire reach | ~9 tiles, measured edge to edge between bounding boxes | layout and routing |
| Cost | ≈ **1.5 ns per signal-multiply per tick** (M5 MacBook) | time per tick grows with parameter count |

There are no floats. Every number in the model is an integer with an implied binary point (fixed point).
</details>

---

## 4. Step 1: turning text into tokens

### Tokens
<!-- scene: tokens 0-2 -->

A language model reads **tokens**: chunks of text from a fixed vocabulary. GPTs build theirs with **byte-pair encoding**: start from single characters, merge the most common adjacent pair into a new token, and repeat. The model has **768 tokens**: 42 characters (40 for text, plus the turn markers `<` and `>`) and 726 merges learned on the bot's replies, like `␣THE`, `␣BELT` and `ING`. No token crosses a word boundary or is longer than 8 letters. `␣BELT` takes four merges to become token 190.

![BPE merging " BELT" into one token](assets/drawings/tokens-t1.svg)

### Why 768
<!-- scene: chart tokenizer_compression -->

The token and the 256 position signals share the embedding's input wire, and a wire holds at most 1,210 signals, so the vocabulary can't pass 954. More tokens means more letters per step, with diminishing returns. At 768, a reply averages **3.02 letters per token**, so a reply takes about a third of the steps it would letter by letter.

![More tokens means more letters per step, with diminishing returns](assets/charts/tokenizer_compression.svg)

### 36 characters, 11 tokens
<!-- scene: tokens 3 -->

"WHY DID THE BELT STOP? IT WAS TIRED!" is 36 characters but **11 tokens**. Your prompt stays as letters: every character is also a token, so the keyboard needs no tokenizer and feeds one letter per step. Only the bot's replies use merged tokens, and the model was trained on exactly that mix.

### Every token is a signal
<!-- scene: tokens 4; widget tokenizer -->

The characters travel on the game's letter, digit and symbol signals, so they can be typed straight into the keyboard. The 726 merged tokens borrow whatever signals are free: `␣THE` is the rail chain signal, `␣BELT` the coal liquefaction recipe, `␣LAMP` steel plate.

| Token | travels on the wire as |
|---|---|
| `" THE"` | the **rail chain signal** item |
| `" BELT"` | the **coal liquefaction** recipe |
| `" LAMP"` | **steel plate** |
| `" IRON"` | the **burner mining drill** recipe |
| `"WHY"` | the **flying robot damaged explosion** entity |

<!-- widget:tokenizer -->

### Deep dive: the tokenizer
<!-- scene: tokdd 0-3 -->

Text is first split into chunks, so spaces stick to the next word, as in GPT-2. Merges are learned on those chunks over all the bot's replies, and never make a token longer than 8 letters. A conversation is `<`, the prompt one letter at a time, `>`, the reply in tokens, then `<`. Tokens use signals from 256 on, so they never collide with the 256 position signals on the same wire.

<details data-md>
<summary><b>Deep dive: tokenizer details</b></summary>

- Pre-tokenization uses the regex ` ?[A-Z0-9]+| ?[.?!]+| +`, so spaces stick to the following word, as in GPT-2.
- Merges are learned on chunk frequencies over all bot replies, skipping any pair whose merge would exceed 8 characters.
- The model's sequence is `<` + prompt letters + `>` + BPE reply + `<`, repeated per turn. The median dialogue is 90 characters but 51 tokens; the prompt half doesn't compress, by design.
- Merged tokens use signals 256 onward of the free signal list. Signals 0–255 carry attention positions, so a token can never collide with a position one-hot on the same wire.
</details>

---

## 5. Step 2: embeddings

### Embeddings
<!-- scene: embed 0-1 -->

Each token picks a row from a learned table, the **token embedding**: 288 numbers. A second table adds a vector for the token's **position**, since attention alone doesn't know order. Their sum is the model's working vector, the **residual stream**. In the build, the token and its position each arrive as a **one-hot**: one signal set to 1, every other signal absent.

### A lookup is a dot product
<!-- scene: embed 2-4; world shot:v3_embedding -->

Neuron *i*'s constant combinator holds column *i* of both tables, 1,024 numbers. Dotted with the two one-hots, only two products aren't zero: one number from each table, added. So 288 neurons give this token's embedding at this position.

![An embedding lookup as one dot product](assets/drawings/embed-e1.svg)

![The embedding block: 288 neurons, each holding one column of the token and position tables](assets/white/shots/sm/v3_embedding.webp)

### Deep dive: fixed point
<!-- scene: fixed 0-3 -->

Activations are **Q.8**: the integer 256 means 1.0. Weights are **int8** (−127 to 127) with one power-of-two scale per matrix, so a matrix product is `(each × each) >> s`: one combinator per neuron, then one shift for the whole output. RMSNorm gains and attention's 1/√d<sub>head</sub> are folded into the next weights at export, so they cost nothing in the game.

<details data-md>
<summary><b>Deep dive: fixed point</b></summary>

Activations are **Q.8** fixed point: the integer 256 means 1.0. Embedding tables are stored directly in Q.8. All other weights are **int8** (−127…127) with one power-of-two scale per matrix, so a matrix-vector product is `(each × each) >> s`: one neuron combinator, then one shift combinator for the whole output vector. RMSNorm gains and the attention 1/√d<sub>head</sub> are folded into the following weights at export, so they cost nothing in-game.
</details>

---

## 6. Step 3: attention

### Query, key and value
<!-- scene: attn 0-2 -->

For the token being read, each layer computes three vectors from the residual stream (after RMSNorm, section 7): a **query** (what am I looking for?), a **key** (what do I contain?) and a **value** (what do I pass on?). Each is a 288-neuron matrix product. The 288 numbers split into **8 heads** of 36. These are the model's own numbers: layer 3, head 3, as it reads ">", its cue to answer "TELL ME A JOKE".

### The KV cache is memory
<!-- scene: attn 3-5; world shot:v3_attention_kv -->

Keys and values of earlier tokens never change, so the model keeps them. Every layer has a key cell and a value cell for each of the 256 positions. A cell is two deciders: one lets a value in while a write pulse is on, the other feeds its own output back to hold it. When this token's k and v have settled, a pulse writes them into its row, where they stay for the rest of the conversation.

![Attention scores against the KV cache](assets/drawings/attention-a1.svg)

### All scores in one tick
<!-- scene: attn 6-9 -->

Each head's query runs down its own wire past every cached key. Beside each key sits one `each × each` combinator per head, so each head's scores land on one wire in the same tick. A decider drops the positions that haven't been written, and a selector combinator finds the largest score.

### Softmax from a staircase
<!-- scene: attn 10-13; world shot:v3_softmax -->

Factorio has no exp. Each score is shifted so the largest sits at 2,048, then passes a bank of 47 decider combinators. Each adds one step to the output once its threshold is passed, so together they draw e<sup>x</sup> as a staircase. The results add up to Z, and e / Z are the attention weights.

![Softmax built from a staircase of deciders](assets/drawings/attention-a2.svg)

### Weighted values
<!-- scene: attn 14-16 -->

Beside every cached value sit 8 combinators, one per head, that multiply it by that row's e. The products land on one wire, and one division by Z finishes the average. The heads' 288 numbers then pass through one more 288-neuron matrix, the output projection, and the result is added back into the residual stream.

### In the build
<!-- scene: attn 17-19 -->

Layer 3 in the build, lit with the same numbers. Each row of the grid is one position: its key cells, a score combinator per head, its value cells and the weighted values, with the softmax deciders at the end. All 256 rows are built; only the first 16 hold anything yet. Across the 8 layers, the KV cache and score grid take 45,056 entities, 45% of the build.

![Layer 1's attention grid: one row per context position, KV-cache memory cells and score combinators](assets/white/shots/sm/v3_attention_kv.webp)

![Layer 1's softmax: a selector for the max, then a staircase of deciders that approximates exp](assets/white/shots/sm/v3_softmax.webp)

### What it looks at
<!-- scene: widget attention -->

Over the whole conversation, the same head looks back at the question when the model reaches ">", at "TELL" and "JOKE", then mostly at the start of its reply and its last few words.

<!-- widget:attention -->

### Deep dive: integer attention, exactly
<!-- scene: iattn 0-5 -->

Every step of attention is an integer operation with a combinator behind it. The 2<sup>28</sup> offset keeps every real score non-zero, because a zero signal can't be told apart from no signal, and it makes masking one decider per head. The exp table has 64 levels, but only 47 change the value, so only 47 need a decider.

<details data-md>
<summary><b>Deep dive: integer attention, exactly</b></summary>

For head *h* at position *p*, with integer q, k from `>>`-shifted int8 matmuls:

```
raw[j]   = q · k_j                      (one each×each combinator per (position, head))
s[j]     = (raw[j] + 2^28) >> 8         (2^28 keeps every valid score non-zero:
                                         a zero signal is indistinguishable from "absent")
m        = max_j s[j]                   (selector combinator, select max)
e[j]     = EXP[(m − s[j]) >> 5]         (64-level LUT, step 32 in Q.8 = 0.125,
                                         e = round(1024 · exp(−k/8)), 0 beyond 8.0;
                                         only the 47 levels that change e need a decider)
Z        = Σ e[j]
out      = (Σ_j e[j] · v_j) / Z          (one division, truncating toward zero)
```

Causal masking costs one decider per head. The 2<sup>28</sup> offset is added to every position, written or not, so a decider passes only the scores of positions on a mask wire (`position ≤ current`). Training uses the same staircase as a straight-through estimator: the forward pass uses the exact LUT value, the backward pass the gradient of the true exp.
</details>

---

## 7. Step 4: the MLP, residuals and RMSNorm

### The MLP
<!-- scene: mlp 0-2 -->

After attention, each layer runs an **MLP**: 1,152 neurons widen the 288 numbers, a ReLU keeps only the positive ones, and 288 neurons bring them back down. The ReLU is one decider combinator, `each > 0 → each`. That's 23,072 entities across the 8 layers. The model has no biases (like Llama), so there are no bias constants to wire in.

### The residual add is a wire
<!-- scene: mlp 3; world toy:sum -->

Attention and the MLP add their output to the residual stream instead of replacing it, which is what makes deep networks trainable. In Factorio the add is almost free: a wire sums everything on it. One combinator copies x onto a fresh wire, the block writes f(x) onto the same wire, and the game adds them.

![The residual add happens on the wire](assets/drawings/mlp-r1.svg)

### RMSNorm without a square root
<!-- scene: mlp 4-7; world shot:v3_norm -->

Before each block, **RMSNorm** rescales the vector to a standard size. `each ^ 2` gives the sum of squares in one combinator, and one division gives the mean. There's no square root, so a bank of deciders looks up 1/√mean in buckets 2<sup>¼</sup> apart. A final `each × INV` and a shift scale every number.

![RMSNorm without a square root: a bank of deciders](assets/drawings/mlp-r2.svg)

![RMSNorm: a sum-of-squares combinator, a divider, and a bank of deciders that approximates 1/√x](assets/white/shots/sm/v3_norm.webp)

---

## 8. Step 5: choosing the next token

### 768 scores
<!-- scene: head 0-1 -->

A final norm, then the **output head**: 768 neurons, one per token, each writing its score onto that token's own signal. All 768 scores land on one wire.

### One selector picks it
<!-- scene: head 2-4; world toy:max shot:v3_head -->

Every score is first made unique, so ties go to the lower token id, as in `numpy.argmax`. A **selector combinator** set to select max then picks the winner (greedy decoding) in one tick, and a decider turns it into a one-hot: the next input token.

![The output head: 768 neurons, then a selector combinator that picks the top token](assets/white/shots/sm/v3_head.webp)

### Deep dive: making argmax deterministic
<!-- scene: tieproof 0-2 -->

Which of two exactly tied scores does a selector return? With 768 tokens spread over items, recipes and entities, that order is impractical to pin down. So ties are made impossible: each score moves up 10 bits, and the token's reversed id fills the gap. The largest value is then the lowest-id token among the true maxima, exactly what `numpy.argmax` returns.

<details data-md>
<summary><b>Deep dive: making argmax deterministic</b></summary>

When two logits tie exactly, which one does the selector return? With 42 letter signals that's easy to check. With 768 tokens spread over items, recipes and entities, the tie-break order is impractical to pin down. So ties are made impossible:

```
u[t] = (logit[t] << 10) + 2^29 + (767 − t)
```

Every value is now unique, and the max is the lowest-id token among the true maxima, exactly what `numpy.argmax` does. The 2<sup>29</sup> offset keeps every value positive and non-zero (a zero signal would vanish from the wire).

![The tie-proof argmax value of a token](assets/drawings/argmax-h1.svg)

*Both tokens have logit 12; only the low 10 bits differ, and the lower id wins.*
</details>

---

## 9. Step 6: tokens back into letters

### The detokenizer
<!-- scene: detok 0-2 -->

A display panel shows one icon, and a token can be up to 8 letters. So the build has a **detokenizer**: eight constant-combinator tables hold, for every token, the code of its first, second … eighth letter, and a ninth holds its length. Dotting the token's one-hot with each table reads off its letters.

![The detokenizer: token to letter codes to screen cells](assets/drawings/detok-k1.svg)

### Onto the screen
<!-- scene: detok 3-6; world shot:v3_detok -->

A memory cell, CUR, counts the letters on screen. Letter *j* goes to cell CUR + *j*: one bus carries up to 8 (cell, letter) pairs at once, then CUR grows by the token's length. Each of the 768 screen cells is a memory cell and a display panel with 42 records: "if my value is 5, show E".

![The detokenizer: eight letter tables, the length table, and the bus that addresses the screen](assets/white/shots/sm/v3_detok.webp)

### At real speed
<!-- scene: video chat_v3_realtime -->

Not sped up: the model answering "DO YOU LIKE IRON?", from the moment the prompt is in. A token lands about every 4.8 seconds, often a whole word.

<video src="assets/white/video/chat_v3_realtime.mp4" poster="assets/white/video/chat_v3_realtime.jpg" autoplay muted loop playsinline width="100%"></video>

---

## 10. The clock: one token every 287 ticks

### One token every 287 ticks
<!-- scene: clock scrub 6 -->

Every combinator updates every tick, and a signal moves one combinator per tick. So the clock waits until the longest path, from the input token through 8 layers to the argmax, has settled. Each layer writes its key and value on the tick they're ready. At tick 286 the next token is committed and written to the screen.

![One 287-tick step of the clock](assets/drawings/clock-c1.svg)

### The controller and the keyboard
<!-- scene: world shot:v3_keyboard shot:v3_controller -->

To ask, you switch RESET on, put one letter signal in each of the 31 keys (each a constant combinator and two deciders), and switch it off. A selector combinator in clock mode reads the game tick; releasing RESET latches the start tick, and PHASE = (tick − start) mod 287 counts through each step. The controller is 34 combinators: the clock, PHASE, a position register, and a flag that stops when the model writes `<`.

![The controller: clock, phase counter, position and token registers](assets/white/shots/sm/v3_controller.webp)

![The keyboard row: 31 keys, one character each](assets/white/shots/sm/v3_keyboard.webp)

---

## 11. Training the model

### The data
<!-- scene: chart dataset_turns -->

The game runs the model; the 8.5M weights were learned in PyTorch, then baked into the constant combinators. There's no Factorio chat dataset, so an LLM playing **FACTO**, a cheerful robot made of wires, wrote **172,316 short dialogues**, most of one or two turns (14.2M characters), using 40 characters: A–Z, 0–9, space and `.` `?` `!`. It cost **$174.76** in API calls.

![The dataset: 172,316 dialogues, most with one or two turns](assets/charts/dataset_turns.svg)

### Training through rounding
<!-- scene: qat 0-3 -->

Rounding the float model's weights to int8 costs little (validation loss 0.797 → 0.803 per token), but the circuit also truncates, shifts and looks up exp and 1/√x in tables. So training ends with a forward pass that does exactly the circuit's integer math. round() and floor() have no gradient, so gradients pass through them as if they weren't there. That's 3,000 steps of **quantization-aware training** after **12,000 steps in float**, ending at 0.782; on one rented H100 it took 6.3 minutes.

![Quantization-aware training: integer forward pass, straight-through backward pass](assets/drawings/qat-q1.svg)

### Tokens made it better
<!-- scene: chart loss_v3; chart final_loss -->

The tokenizer also lowered the loss. Against the same model trained on single letters, loss per letter on the same validation chats dropped **12%**, from 0.516 to 0.455.

![Validation loss per letter: characters vs BPE tokens](assets/charts/loss_v3.svg)

![Final loss per letter, characters vs BPE tokens](assets/charts/final_loss.svg)

### Deep dive: how training mirrors the circuit
<!-- scene: qatdd 0-3 -->

The quantization-aware forward pass is the circuit, written in PyTorch: the same rounding, clamping and flooring in every matrix product, the same `>> 4` and 1/√ table in RMSNorm, the same `>> 8`, exp staircase and truncating division in attention. After export, the integer reference replays the first 40 validation chats and matches all 1,962 next-token predictions.

<details data-md>
<summary><b>Deep dive: how the QAT forward mirrors the circuit</b></summary>

- **Matmul:** `floor((x @ round(W·2^s).clamp(−127, 127)ᵀ) / 2^s)` with straight-through gradients for both round and floor. Shifts `s` are frozen per matrix after the float phase, as `floor(log2(127 / max|W|))`.
- **RMSNorm:** `x >> 4`, then `Σ x² / d`. The 1/√ value comes from the *same* decider-bank table the circuit uses (forward), with the gradient of the true 1/√.
- **Attention:** the scores use the same `>> 8`; softmax uses the exp staircase; the division truncates (`trunc_ste`).
- **Export:** int8 matrices plus shift amounts, Q.8 embeddings. Python's integer reference then replays the first 40 validation chats: **1,962 of 1,962** next-token predictions match the QAT model exactly.
</details>

---

## 12. Verification

### Four checks
<!-- scene: proof 0-3 -->

The model is checked at four levels, and each must match **letter for letter**: the QAT model against the integer reference on every position of 40 validation chats, the in-game screen in a fresh test world, the exported 85 MB blueprint (the game's copy-paste format) pasted into an empty world, and the model in the main save.

| Level | What's compared | Result |
|---|---|---|
| Training | QAT model vs the integer reference, every position of 40 validation chats | 1,962 / 1,962 tokens |
| Bench world | in-game screen vs reference, fresh test world | 10 / 10 prompts (some on a smaller 1M-parameter copy), plus the "screen full" stop |
| Blueprint | the exported 85 MB blueprint pasted into an empty world | matches |
| Main save | the model deployed in the normal save | matches |

### The reference
<!-- scene: proof 4-5 -->

Asked "DO YOU LIKE IRON?", the game's screen reads "YES! IRON PLATES ARE MY FAVORITE THING.", the reference's answer letter for letter. The integer reference (`intsim.py`) is 167 lines of NumPy, and each operation mirrors one combinator: int32 wraparound, truncating division and arithmetic shifts, in the circuit's order.

---

## 13. Building 100,000 entities

### Generated, then pasted
<!-- scene: world shot:v3_layer0 -->

The circuit is generated by a Python program, placed in a test world by a Lua script that only places entities and never computes, and exported as an ordinary blueprint.

![One full transformer layer](assets/white/shots/sm/v3_layer0.webp)

### Power and wires
<!-- scene: world shot:v3_power_lanes -->

Each module is a column of blocks, 4 slots wide and 16 rows tall; a slot holds a combinator and its constant combinator. The blocks are separated by 2-tile lanes, with **1,807 substations** at the crossings powering the 74,037 combinators that need it, 1 kW each: about **74 MW** (in the save, one editor-only power source). Combinator wires reach about 9 tiles, so each net is wired as a minimum spanning tree; the 352 nets that span too far are bridged by **1,436 big electric poles** in the lanes. That's **205,349 wires**.

![Power and relays: substations at the lane crossings, big poles carrying long wires](assets/white/shots/sm/v3_power_lanes.webp)

### Where it all goes
<!-- scene: chart v3_entities_by_part; chart v3_params_by_part -->

The KV cache and score grid are 45% of the entities but hold no weights: they are memory and scoring, built once per position. The MLP is the reverse: 23% of the entities, 63% of the weights.

![Where the 100,093 entities go](assets/charts/v3_entities_by_part.svg)

![Where the 8,483,616 parameters go](assets/charts/v3_params_by_part.svg)

### Speed
<!-- scene: chart ups_bench -->

In the worst case, every input changing every tick, the game costs about **1.5 ns per signal-multiply per tick** on an M5 MacBook, so the game slows as the model grows. 60 updates per second is real time.

![Game speed vs model size](assets/charts/ups_bench.svg)

---

## 14. It can learn inside the game, for a while

### A model that trains itself
<!-- scene: world shot:trainer_full -->

A second, much smaller build also does its own training: forward pass, loss, backpropagation and gradient descent, all in combinators. A ROM holds 40 Factorio words ("IRON", "COPPER", "STEEL", "PIPE"…). A one-layer transformer with attention, **3,040 parameters**, sees one word per step and learns to predict each next letter. It's 9,366 entities.

![The trainer: weight memory, forward and backward passes, and a display row](assets/white/shots/sm/trainer_full.webp)

### One step of gradient descent
<!-- scene: trainer 0-4 -->

The weights live in memory cells so they can change. The forward pass runs over all 8 positions at once. The error is the probabilities minus the one-hot of the right letter; backprop carries it through the output layer, the MLP and attention, and each matrix gets its gradient as an outer product, one combinator per row. Every 63 ticks, an update pulse adds −gradient / 2<sup>k</sup> to every weight. After 100 steps, all 3,040 weights equal the integer reference exactly.

![One SGD step in the in-game trainer](assets/drawings/trainer-g1.svg)

### Learning
<!-- scene: video trainer_learning; chart trainer_accuracy -->

From its starting weights it learns fast: **74% of letters correct by step 4,000**. That's the ceiling: a word's first letter can't be predicted, and words like STEEL, STONE and STEAM share their start.

<video src="assets/white/video/trainer_learning.mp4" poster="assets/white/video/trainer_learning.jpg" autoplay muted loop playsinline width="100%"></video>

*The trainer learning from scratch, to step 4,500. The top row is the word being trained, the second the model's prediction for each next letter, and the lamps fill as it puts more probability on the right letters. It starts by guessing "IXZZGZKD" for "SULFUR."; by the end it predicts "SARRET." for "TURRET.".*

![Trainer accuracy over 60,000 steps](assets/charts/trainer_accuracy.svg)

### Then it breaks
<!-- scene: chart trainer_weights; world shot:trainer_display -->

Between steps 9,000 and 9,250 the weights blow up from about 36,000 to 38 million, and it collapses to guessing. The integer reference does exactly the same, so it isn't a wiring bug; it's the recipe: plain SGD in integers, with a fixed learning rate and no clipping. Left running, it predicted "XLPNUYFZ" for "STONE". Gradient clipping or a decaying learning rate would likely fix it.

![Largest weight over 60,000 steps](assets/charts/trainer_weights.svg)

![The diverged trainer: target STONE, prediction XLPNUYFZ](assets/white/shots/sm/trainer_display.webp)

---

<details>
<summary><b>Appendix: at a glance</b></summary>

| | |
|---|---|
| Parameters | 8,483,616 |
| Layers / width / heads / MLP | 8 / 288 / 8 × 36 / 1,152 |
| Context | 256 tokens |
| Vocabulary | 768 BPE tokens (42 characters + 726 merges, ≤ 8 letters) |
| Number formats | int8 weights with per-matrix power-of-two scales; Q.8 activations; int32 accumulators |
| Entities | 100,093 (55,186 arithmetic, 22,045 constant, 18,785 decider, 1,807 substations, 1,436 big poles, 768 display panels, 66 selector) |
| Wires | 205,349 |
| Footprint | 1,418 × 394 tiles |
| Step | 287 ticks per token (4.8 s at 60 UPS) |
| Power | ~74 MW |
| Training | 12,000 float + 3,000 QAT steps, one H100, 6.3 min |
| Data | 172,316 synthetic dialogues, 14.2M characters |
| Loss per letter (QAT, validation) | 0.455 (same model on single letters: 0.516) |
| Verification | bit-exact against the integer reference on bench, blueprint paste and live world |
</details>
