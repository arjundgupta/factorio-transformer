---
title: "I built an 8.5-million-parameter GPT out of Factorio combinators"
description: "No mods. A real transformer with attention, a BPE tokenizer and a KV cache, built from 100,093 vanilla Factorio entities, checked bit-for-bit against a reference. A smaller sibling trains itself inside the game."
---

# I built an 8.5-million-parameter GPT out of Factorio combinators

**No mods. No Space Age. No scripts doing the math.** Just 100,093 vanilla entities: arithmetic combinators, decider combinators, selector combinators, constant combinators, display panels and the poles that power them. They form a real GPT-style transformer with token embeddings, 8 layers of multi-head attention, a KV cache, MLPs, RMSNorm, a BPE tokenizer and a screen.

You type a question into a row of constant combinators. A little over a minute later, the answer starts to appear on the display panels, a few letters at a time:

<video src="assets/video/chat_v3_joke.mp4" poster="assets/video/chat_v3_joke.jpg" autoplay muted loop playsinline width="100%"></video>

*The full conversation on v3's screen. Time-lapse: 137 seconds of game time in 13 seconds. The prompt is fed in one letter per step; the reply comes out one token (about 3 letters) per step.*

| | |
|---|---|
| **8,483,616** parameters | bigger than the previous Factorio GPT record (6.4M) |
| **100,093** entities, **205,349** wires | 1,418 × 394 tiles of combinators |
| **768-token BPE tokenizer** | the first in a Factorio GPT; replies take ~3× fewer steps than letter by letter |
| **287 ticks per token** | about 4.8 seconds at normal game speed |
| **0** mods | base game only (Factorio 2.1) |
| **100%** | of tested replies match a bit-exact integer reference, letter for letter |

This post is the whole build, end to end. Each section explains one part of a GPT twice: first how it works in a normal GPT, then how I built it out of combinators. If you train models for a living, open the **Deep dive** boxes; they have the exact integer math.

---

## Contents

1. [What you're looking at](#1-what-youre-looking-at)
2. [The rules](#2-the-rules)
3. [Factorio is a computer made of numbered wires](#3-factorio-is-a-computer-made-of-numbered-wires)
4. [Step 1: turning text into tokens](#4-step-1-turning-text-into-tokens)
5. [Step 2: embeddings](#5-step-2-embeddings)
6. [Step 3: attention](#6-step-3-attention)
7. [Step 4: the MLP, residuals and RMSNorm](#7-step-4-the-mlp-residuals-and-rmsnorm)
8. [Step 5: choosing the next token](#8-step-5-choosing-the-next-token)
9. [Step 6: tokens back into letters](#9-step-6-tokens-back-into-letters)
10. [The heartbeat: one token every 287 ticks](#10-the-heartbeat-one-token-every-287-ticks)
11. [Training the model](#11-training-the-model)
12. [Proving it's real](#12-proving-its-real)
13. [Building 100,000 entities](#13-building-100000-entities)
14. [Scaling up](#14-scaling-up)
15. [It can learn inside the game, for a while](#15-it-can-learn-inside-the-game-for-a-while)
16. [Things that went wrong](#16-things-that-went-wrong)
17. [Limits and what's next](#17-limits-and-whats-next)

---

## 1. What you're looking at

This is a normal Factorio world: default map settings, trees, lakes and biters. Peaceful mode is on so nothing eats the computer. The grey rectangles are the builds. The long one at the bottom is **v3**, the 8.5M-parameter GPT. Above it are the in-game **trainer** (middle), **v1** (a 1M-parameter GPT) and **v0** (top), the 17K-parameter prototype.

![The whole world: v0, v1, the trainer and v3 among normal terrain](assets/shots/world_context.jpg)

v3 reads left to right like a diagram of a transformer. The keyboard and controller are at the top left, then the embeddings, then **8 identical transformer layers**, then the output head and detokenizer at the far right. The screen is the block at the bottom left.

![v3 from above: 1,418 × 394 tiles](assets/shots/v3_full.jpg)

![Closer: the attention grids and softmax banks of layers 1 and 2, with layer 1's MLP between them](assets/shots/v3_section.jpg)

<video src="assets/video/flyover_v3.mp4" poster="assets/video/flyover_v3.jpg" autoplay muted loop playsinline width="100%"></video>

*Fly-over: from the keyboard, across all 8 layers to the output head, then out to the whole build.*

---

## 2. The rules

The point is that the game does the thinking. So:

- **Base game only.** Factorio 2.1, no mods, no Space Age. Everything here can be built by hand by a (very patient) player, and the builds are exported as normal blueprints.
- **No scripts doing math.** I used Lua over the server console in a *test* world for two things only: to place the entities (100K by hand is not happening) and to read wire values for testing. Every multiply, every softmax and every argmax happens in combinators.
- **It has to be exactly right.** "The output looks plausible" is not a test for a neural network; a broken attention layer still produces plausible-looking text. So I wrote a Python simulator that does *exactly* the integer arithmetic the combinators do, and every build has to match it **bit for bit**.

---

## 3. Factorio is a computer made of numbered wires

**The plain version.** In Factorio, a red or green wire carries **signals**. A signal is a name (an item like "iron plate", a letter like "A", a color) plus a whole number. One wire can carry many different signals at once, and every signal on it is a separate number. **Combinators** read wires and write wires:

- A **constant combinator** outputs fixed numbers.
- An **arithmetic combinator** does one operation: +, −, ×, /, %, ^, shifts and bitwise operations.
- A **decider combinator** outputs something when a condition is true.
- A **selector combinator** can sort, pick the biggest, or read the game clock.

Each combinator takes **one tick** (1/60 of a second) to respond.

**The trick that makes neural networks possible.** A wire is a vector: every distinct signal is one dimension. Put a vector **x** on a red wire and a weight vector **w** on a green wire, and set one arithmetic combinator to:

> `each (red) × each (green) → output signal`

Factorio multiplies every pair of matching signals and **adds the products into one output**. That is a **dot product** in one entity, which is a whole artificial neuron. A row of weights goes into a constant combinator next to it.

![One neuron: two wires into one combinator](assets/drawings/neuron-n1.svg)

*On the drawing: the two wires meet in one combinator; matching signals multiply, and the products add up to one number, N = 4.*

![One neuron: a constant combinator holds the weight row (red), an arithmetic combinator computes each × each (blue)](assets/shots/v3_neuron.jpg)

A layer is just many of these side by side, all reading the same input wire and writing different output signals onto one shared output wire. Because wires add up everything connected to them, the outputs simply land next to each other as a new vector.

![A layer: neurons side by side on one wire](assets/drawings/neuron-n2.svg)

*On the drawing: every neuron reads the same red wire; their outputs land side by side on the black one.*

![A block of neurons in v3's first layer](assets/shots/v3_neurons_block.jpg)

<details>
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

The 1,210-signal limit sets the shape of everything. A vector can't be wider than 1,210, so v3's model width is 288 and its MLP is 1,152 wide, both under the limit.

---

## 4. Step 1: turning text into tokens

**How a GPT does it.** A language model doesn't read letters; it reads **tokens**, chunks of text from a fixed vocabulary. GPT-style models use **byte-pair encoding (BPE)**. Start with single characters, find the most common adjacent pair in the training text, merge it into a new token, and repeat until the vocabulary is the size you want. Common words become single tokens; rare words are spelled from pieces.

**How I built it.** The vocabulary has to fit in the game. Every token must be a signal, and the output layer needs one neuron per token, so 50,000 tokens is impossible: a wire tops out at 1,210 signals. I trained a BPE tokenizer with **768 tokens** on the bot's replies:

- Tokens 0–41 are single characters: A–Z, 0–9, space, `.`, `?`, `!`, and two turn markers (`<` for you, `>` for the bot).
- Tokens 42–767 are **726 learned merges**, like `" THE"`, `" BELT"`, `"ING"` and `" FACTO"`.
- Merges never cross a word boundary, and no token is longer than **8 letters**. That cap matters later, when tokens get turned back into letters.

![BPE merging " BELT" into one token](assets/drawings/tokens-t1.svg)

*On the drawing: each row applies one learned merge (yellow) until " BELT" is a single token, number 190, which travels on the coal liquefaction signal.*

![More tokens means more letters per step, with diminishing returns](assets/charts/tokenizer_compression.svg)

At 768 tokens, a reply averages **3.02 letters per token**, so the model takes about a third as many steps to answer. "WHY DID THE BELT STOP? IT WAS TIRED!" is 36 characters but only **11 tokens**: `WHY` · ` DID` · ` THE` · ` BELT` · ` STOP` · `?` · ` IT` · ` WAS` · ` TI` · `RED` · `!`, plus the end-of-turn marker `<`.

**Your prompt stays as letters.** Since every single character is also a token, the keyboard doesn't need a tokenizer at all: each key is one character token, fed in one per step. Only the bot's replies use multi-letter tokens. The model is trained on exactly that mix.

**Every token is a Factorio signal.** The 42 characters use the letter signals, so you can read them on the screen. The 726 merged tokens borrow other signals, whatever is free. So, inside v3:

| Token | travels on the wire as |
|---|---|
| `" THE"` | the **rail chain signal** item |
| `" BELT"` | the **coal liquefaction** recipe |
| `" LAMP"` | **steel plate** |
| `" IRON"` | the **burner mining drill** recipe |
| `"WHY"` | the **flying robot damaged explosion** entity |

<!-- widget:tokenizer -->

<details>
<summary><b>Deep dive: tokenizer details</b></summary>

- Pre-tokenization uses the regex ` ?[A-Z0-9]+| ?[.?!]+| +`, so spaces stick to the following word, as in GPT-2.
- Merges are learned on chunk frequencies over all bot replies, skipping any pair whose merge would exceed 8 characters.
- The model's sequence is `<` + prompt letters + `>` + BPE reply + `<`, repeated per turn. The median dialogue is 90 characters but 51 tokens; the prompt half doesn't compress, by design.
- Merged tokens use signals 256 onward of the free signal list. Signals 0–255 carry attention positions, so a token can never collide with a position one-hot on the same wire.
</details>

---

## 5. Step 2: embeddings

**How a GPT does it.** Each token id picks a row from a learned table, the **token embedding**: a vector of 288 numbers that the model learns to fill with meaning. A second table, the **position embedding**, adds a vector for *where* the token is (position 0, 1, 2…), since attention by itself doesn't know order. The two are added, and that sum is the model's working vector, the **residual stream**.

**How I built it.** The current token arrives as a **one-hot**: its signal set to 1 on the input wire. The position arrives the same way, as a one-hot on a position signal. The embedding is 288 neurons. Neuron *i*'s constant combinator holds column *i* of both tables (768 token values plus 256 position values, 1,024 signals). Dotting a one-hot with a column just *selects* the right value, so 288 neurons output the 288-dimensional embedding of this token at this position.

![An embedding lookup as one dot product](assets/drawings/embed-e1.svg)

*On the drawing: the red boxes are the only products that aren't zero: the two 1s and the weights under them.*

![The embedding block: 288 neurons, each holding one column of the token and position tables](assets/shots/v3_embedding.jpg)

<details>
<summary><b>Deep dive: fixed point</b></summary>

Activations are **Q.8** fixed point: the integer 256 means 1.0. Embedding tables are stored directly in Q.8. All other weights are **int8** (−127…127) with one power-of-two scale per matrix, so a matrix-vector product is `(each × each) >> s`: one neuron combinator, then one shift combinator for the whole output vector. RMSNorm gains and the attention 1/√d<sub>head</sub> are folded into the following weights at export, so they cost nothing in-game.
</details>

---

## 6. Step 3: attention

This is the heart of a transformer, and the biggest part of v3: **45,056 entities**, almost half the build.

**How a GPT does it.** For the current token, each layer computes three vectors from the residual stream: a **query** (what am I looking for?), a **key** (what do I contain?) and a **value** (what do I pass on?). It compares the query with the keys of *every previous token* (dot products), turns those scores into weights that add up to 1 (**softmax**), and takes the weighted average of the previous tokens' values. This is how "IT" can find "BELT" a few tokens back. v3 does this 8 times in parallel per layer (**8 heads** of 36 dimensions each), in all 8 layers.

Keys and values of past tokens never change, so a GPT keeps them in a **KV cache** instead of recomputing them for every new token.

**How I built it.**

1. **Q, K, V** are three 288-neuron matrix-vector products (864 neurons per layer).
2. **The KV cache is memory.** For every layer and every one of the 256 context positions, there's a key cell and a value cell. Each is a classic Factorio memory cell: two deciders, one that writes and one that holds. When the current token's K and V have settled, a pulse writes them into the cells for its position, where they stay for the rest of the conversation.
3. **Scores.** Next to every cached key sits one `each × each` combinator per head, dotting the current query with that position's key. The result lands on a shared wire as one signal per position: the attention scores, in one tick, for all 256 positions at once.

![Attention scores against the KV cache](assets/drawings/attention-a1.svg)

*On the drawing: the red wire carries the same query to every cached key; positions that haven't been written yet (dashed) are masked out before the softmax.*

![The attention grid: one row per context position, KV-cache memory cells and score combinators](assets/shots/v3_attention_kv.jpg)

4. **Softmax without floats or exp.** A selector combinator finds the **max** score. Each score is shifted so the max sits at a fixed point, then passed through a **bank of 47 decider combinators** that build e<sup>x</sup> as a staircase: each decider adds one step when its threshold is passed. Summing the result gives the normalizer Z.
5. **Weighted values.** Next to every cached value sits a combinator that multiplies it by that position's weight. The sum lands on one wire, and a single division by Z finishes the softmax average.

![Softmax built from a staircase of deciders](assets/drawings/attention-a2.svg)

*On the drawing: the blue staircase is the real lookup table; every step is one decider combinator.*

![The softmax: a selector for the max, then a staircase of deciders that approximates exp](assets/shots/v3_softmax.jpg)

Here is real attention from v3 while it answers "TELL ME A JOKE", computed by the bit-exact reference (so it's exactly what the combinators compute). Each row is one step, labelled with the token v3 is reading; brighter cells are the earlier tokens it attends to.

<!-- widget:attention -->

The widget opens on the sharpest head, layer 3 head 3. When the model reaches `>` (its turn to speak), this head looks back over the letters of the question ("TELL", "JOKE"). Once the reply starts, it attends mostly to the start of the reply and to the last few words.

<details>
<summary><b>Deep dive: integer attention, exactly</b></summary>

For head *h* at position *p*, with integer q, k from `>>`-shifted int8 matmuls:

```
raw[j]   = q · k_j                      (one each×each combinator per (position, head))
s[j]     = (raw[j] + 2^28) >> 8         (2^28 keeps every valid score non-zero:
                                         a zero signal is indistinguishable from "absent")
m        = max_j s[j]                   (selector combinator, select max)
e[j]     = EXP[(m − s[j])]              (64-level LUT, step 32 in Q.8 = 0.125,
                                         e = round(1024 · exp(−k/8)), 0 beyond 8.0;
                                         only the 47 levels that change e need a decider)
Z        = Σ e[j]
out      = (Σ_j e[j] · v_j) / Z          (one division, truncating toward zero)
```

Causal masking costs one decider per head. The 2^28 offset is added to every position, written or not, so a decider passes only the scores of positions on a mask wire (`position ≤ current`). Training uses the same staircase as a straight-through estimator: the forward pass uses the exact LUT value, the backward pass the gradient of the true exp.
</details>

---

## 7. Step 4: the MLP, residuals and RMSNorm

**How a GPT does it.** After attention, each layer runs a small **MLP**. It expands the 288-wide vector to 1,152 numbers, applies a nonlinearity, and projects back down to 288. Both attention and the MLP *add* their output to the residual stream instead of replacing it, which is what makes deep networks trainable. Before each of them, **RMSNorm** rescales the vector to a standard size.

**How I built it.**

- **MLP:** 1,152 neurons up and 288 neurons down per layer: **23,072 entities** across the 8 layers.
- **ReLU** is one decider combinator: `each > 0 → each`, which passes the positive values and drops the rest.
- **Residual add costs almost nothing.** Wires add everything connected to them. One combinator copies x onto a fresh wire, the block writes f(x) onto that same wire, and the game adds them: x + f(x) for one copy per residual.
- **RMSNorm** is the fiddly one. `each ^ 2 → one signal` gives the sum of squares in one combinator, and one division gives the mean. Then it needs 1/√mean, and there's no square root. So a **bank of deciders** implements 1/√x as a lookup table with geometric buckets 2<sup>¼</sup> apart (above 8; below that, one per integer). A final `each × INV`, then a shift, multiplies every element by the result.

![The residual add happens on the wire](assets/drawings/mlp-r1.svg)

*On the drawing: x is copied onto a fresh wire; f(x) joins it at the dot, and the game adds them.*

![RMSNorm without a square root: a bank of deciders](assets/drawings/mlp-r2.svg)

*On the drawing: the row of boxes is the decider bank; the mean square switches on every decider up to its value, and their corrections plus a starting constant give INV.*

![RMSNorm: a sum-of-squares combinator, a divider, and a bank of deciders that approximates 1/√x](assets/shots/v3_norm.jpg)

The model has **no biases** (like Llama), so there are no bias constants to wire in.

---

## 8. Step 5: choosing the next token

**How a GPT does it.** A final norm, then the **output head**: one score (logit) per vocabulary token. Pick the highest one (greedy decoding), or sample from the softmax.

**How I built it.** The head is **768 neurons**, one per token, each writing its score onto that token's own signal. All 768 scores land on one wire, and a **selector combinator set to "select max"** picks the winner in one tick. A decider turns it into a one-hot, and that one-hot *is* the next input token.

![The output head: 768 neurons, then a selector combinator that picks the top token](assets/shots/v3_head.jpg)

<details>
<summary><b>Deep dive: making argmax deterministic</b></summary>

When two logits tie exactly, which one does the selector return? With 42 letter signals that's easy to check. With 768 tokens spread over items, recipes and entities, the tie-break order is unknowable. So ties are made impossible:

```
u[t] = (logit[t] << 10) + 2^29 + (767 − t)
```

Every value is now unique, and the max is the lowest-id token among the true maxima, exactly what `numpy.argmax` does. The 2^29 offset keeps every value positive and non-zero (a zero signal would vanish from the wire).

![The tie-proof argmax value of a token](assets/drawings/argmax-h1.svg)

*On the drawing: both tokens have logit 12; only the low 10 bits differ, and the lower id wins.*
</details>

---

## 9. Step 6: tokens back into letters

A display panel shows one icon. A token can be up to 8 letters. So v3 needs a **detokenizer**, which a normal GPT does in one line of Python.

**How I built it.**

1. **Eight letter tables.** Constant combinator *j* holds, for every token, the code of that token's *j*-th letter (1–42, or nothing if the token is shorter). Dotting the committed token's one-hot with table *j* gives letter *j*'s code. One more table gives the token's length.
2. **A character cursor.** A memory cell `CUR` counts the letters on screen so far. After each token, `CUR += length`.
3. **A letter bus.** Letter *j* is sent to screen cell `CUR + j`. A one-hot on the cell's address signal is multiplied by the letter code, so a single wire carries up to 8 `(cell, letter)` pairs at once.
4. **768 screen cells.** Each cell is a memory cell that grabs its own address signal off the bus, plus a **display panel with 42 conditional records**: "if my value is 5, show the letter E".

![The detokenizer: token to letter codes to screen cells](assets/drawings/detok-k1.svg)

*On the drawing: each table turns token 190 into one letter code; the green cells are the five letters written at CUR.*

![The detokenizer: eight letter tables, the length table, and the bus that addresses the screen](assets/shots/v3_detok.jpg)

Here it is at **real speed**. This clip is not sped up: the game is stepped 12 ticks per frame and played back at 5 frames per second. Each token lands about every 4.8 seconds, a whole word at a time:

<video src="assets/video/chat_v3_realtime.mp4" poster="assets/video/chat_v3_realtime.jpg" autoplay muted loop playsinline width="100%"></video>

*Real time: v3 answering "DO YOU LIKE IRON?" (from the moment the prompt is in).*

---

## 10. The heartbeat: one token every 287 ticks

A combinator circuit has no "program counter"; everything runs every tick. So the build needs a **clock** that says when the data is ready.

- A **selector combinator in clock mode** reads the game tick.
- When you release RESET, it latches the start tick, and `PHASE = (tick − start) mod 287` counts through each step.
- Signals ripple through the datapath one combinator per tick. The longest path, from the input token through 8 layers to the argmax, settles in under 287 ticks. The generator computes this by walking the circuit graph, then adds a margin.
- At `PHASE = 286`, a **commit pulse** latches the next token, advances the position counter and writes the screen. Each layer's KV-cache write fires mid-step, at the exact tick its K and V have settled.

![One 287-tick step of the clock](assets/drawings/clock-c1.svg)

*On the drawing: the blue marks are the real ticks at which each layer writes its K and V; the red line is the commit pulse.*

The controller is 34 combinators. The keyboard is 31 keys, each a constant combinator plus two deciders that measure and gate it: you switch RESET on, put one letter signal in each key, and switch RESET off.

![The controller: clock, phase counter, position and token registers](assets/shots/v3_controller.jpg)

![The keyboard row: 31 keys, one character each](assets/shots/v3_keyboard.jpg)

---

## 11. Training the model

The game runs the model; it doesn't train this one. The 8.5M weights were learned in PyTorch, then baked into the constant combinators. (A smaller model *does* train in the game; see [section 15](#15-it-can-learn-inside-the-game-for-a-while).)

**Data.** There's no "Factorio chat" dataset, so I generated one. An LLM, prompted to play **FACTO**, a cheerful robot made of wires, wrote **172,316 short dialogues** (14.2M characters), using only 40 characters: A–Z, 0–9, space and `.` `?` `!`. It cost **$174.76** in API calls.

![The dataset: 172,316 dialogues, most with one or two turns](assets/charts/dataset_turns.svg)

**Quantization-aware training.** A model trained in floats and rounded to int8 afterwards loses accuracy: the rounding errors add up through 8 layers. So training ran in two phases:

1. **12,000 steps in float** (AdamW, cosine schedule).
2. **3,000 steps of quantization-aware training (QAT)**. The forward pass does *exactly* the circuit's integer math: int8 weights, power-of-two shifts, truncating division, the exp staircase, the 1/√x table. Gradients flow through the rounding with straight-through estimators.

![Quantization-aware training: integer forward pass, straight-through backward pass](assets/drawings/qat-q1.svg)

*On the drawing: integers on the way forward (top), and a gradient that skips the rounding on the way back (red, dashed).*

On one rented **H100**, v3 trained in **6.3 minutes**, sharing the GPU with v1. The previous letter-level v3 took 60 minutes on a MacBook.

![v3 validation loss per letter: characters vs BPE tokens](assets/charts/loss_v3.svg)

The tokenizer didn't just make replies faster; it made the model better. On the same validation chats, loss per letter dropped **12%** for v3 and **13%** for v1:

![Final loss per letter, characters vs BPE tokens](assets/charts/final_loss.svg)

<details>
<summary><b>Deep dive: how the QAT forward mirrors the circuit</b></summary>

- **Matmul:** `floor((x @ round(W·2^s).clamp(−127, 127)ᵀ) / 2^s)` with straight-through gradients for both round and floor. Shifts `s` are frozen per matrix after the float phase, as `floor(log2(127 / max|W|))`.
- **RMSNorm:** `x >> 4`, then `Σ x² / d`. The 1/√ value comes from the *same* decider-bank table the circuit uses (forward), with the gradient of the true 1/√.
- **Attention:** the scores use the same `>> 8`; softmax uses the exp staircase; the division truncates (`trunc_ste`).
- **Export:** int8 matrices plus shift amounts, Q.8 embeddings. Python's integer reference then replays the first 40 validation chats: **1,962 of 1,962** next-token predictions match the QAT model exactly.
</details>

---

## 12. Proving it's real

It's easy to build something that *looks* like it works. This one is checked at four levels, and each must match **letter for letter**:

| Level | What's compared | Result |
|---|---|---|
| Training | QAT model vs the integer reference, every position of 40 validation chats | 1,962 / 1,962 tokens |
| Bench world | in-game screen vs reference, fresh test world | 10 / 10 prompts across v1 and v3, plus the "screen full" stop |
| Blueprint | the exported 85 MB blueprint pasted into an empty world | matches |
| Your world | v3 deployed in the normal save | matches |

The integer reference (`intsim.py`) is about 160 lines of NumPy. Each operation mirrors one combinator: int32 wraparound, truncating division and arithmetic shifts, in the same order as the circuit. If the game and the reference disagree on a single letter anywhere, something is wired wrong.

The test prompts go beyond the demos ("WHAT DO YOU THINK OF TRAINS?" → "TRAINS AND TRAINS. CHOO CHOO!"). It's a small model, and some answers are odd, but they are *exactly* the answers the math says it should give.

---

## 13. Building 100,000 entities

Nobody places 100,093 entities by hand, so the circuit is generated by a Python program and built in-game by a script. Then it's exported as an ordinary blueprint, so anyone can paste it.

**Layout.** Every module is a column of 4-wide blocks of slots: a combinator plus its constant combinator. The blocks are separated by 2-tile lanes, and **1,807 substations** sit at the lane crossings to power everything.

**Wiring.** Combinator wires reach only about 9 tiles, so each of the circuit's nets is wired as a minimum spanning tree over the members' edge-to-edge distances. Nets that span too far (352 of them) are bridged by **1,436 big electric poles** placed in the lanes. That's **205,349 wires** in total.

![Power and relays: substations at the lane crossings, big poles carrying long wires](assets/shots/v3_power_lanes.jpg)

![Where v3's 100,093 entities go](assets/charts/v3_entities_by_part.svg)

![Where v3's 8,483,616 parameters go](assets/charts/v3_params_by_part.svg)

**Power.** Arithmetic, decider and selector combinators draw 1 kW each, and v3 has 74,037 of them: about **74 MW**. That's a large steam setup, or about 1,800 solar panels with accumulators for the night. The worlds here use an editor power source instead (the purple box just outside v3's top-left corner).

**Speed.** I benchmarked how fast the game runs as models grow. With every input changing every tick, the worst case, the cost is about **1.5 ns per signal-multiply per tick** on an M5 MacBook, so the time per tick grows with parameter count. A real build is cheaper than that: the letter-level v3 (8.07M parameters) ran at about **200 updates per second**, over 3× real time, so real time should hold up to roughly 25M parameters.

![Game speed vs number of neurons](assets/charts/ups_bench.svg)

![One full transformer layer of v3](assets/shots/v3_layer0.jpg)

---

## 14. Scaling up

The project went up a ladder. Each step reused the same generator and was verified the same way:

| Build | Params | Layers × width | Entities | Ticks per step | Tokens |
|---|---|---|---|---|---|
| v0 | 17,120 | 1 × 32 | 2,191 | 52 | characters |
| v1 (chars) | 814,720 | 4 × 128 | 19,574 | 148 | characters |
| v3 (chars) | 8,065,440 | 8 × 288 | 96,352 | 276 | characters |
| **v1** | **1,000,576** | 4 × 128 | **22,175** | **159** | **768 BPE** |
| **v3** | **8,483,616** | 8 × 288 | **100,093** | **287** | **768 BPE** |

![Parameters per build](assets/charts/ladder_params.svg)

The tokenizer costs a few ticks per step (the detokenizer and tie-proof argmax) but cuts the steps per reply by about 3×. Your prompt is still read one letter per step, so a whole exchange is about 2× faster:

![Time to answer "DO YOU LIKE IRON?", characters vs tokens](assets/charts/reply_time.svg)

The previous largest GPT in Factorio, by RomOSTiny, has **6.39M** parameters: 8 layers, width 256 and 37 characters. v3 is **8.48M**, uses a BPE tokenizer, and runs in the base game.

---

## 15. It can learn inside the game, for a while

Running a trained network is one thing. The second build **trains itself**: forward pass, loss, backpropagation and gradient descent, all in combinators.

**What it learns.** A ROM holds 40 Factorio words ("IRON", "COPPER", "STEEL", "PIPE"…). The model is a tiny one-layer transformer with attention (**3,040 parameters**). It sees one word per step and learns to predict each next letter.

**How it works.**

- **Weights live in memory cells** instead of constant combinators, so they can change.
- The **forward pass** is unrolled over all 8 positions at once, including attention.
- The **softmax cross-entropy gradient** is `probabilities − one_hot(target)`.
- **Backprop** runs through the output layer, the MLP and attention (including the softmax Jacobian) back to the embeddings.
- Each weight matrix gets its **gradient as an outer product**, one combinator per row.
- Once per step (63 ticks), an update pulse adds `−gradient / 2^k` to every weight cell: plain SGD.

![One SGD step in the in-game trainer](assets/drawings/trainer-g1.svg)

*On the drawing: the green 1 marks the right letter; amber is the update the optimizer applies to the weight cells.*

It's 9,366 entities. After 100 steps in-game, **all 3,040 weights equal the integer reference exactly**.

![The trainer: weight memory, forward and backward passes, and a display row](assets/shots/trainer_full.jpg)

<video src="assets/video/trainer_learning.mp4" poster="assets/video/trainer_learning.jpg" autoplay muted loop playsinline width="100%"></video>

*The trainer learning from scratch, from its starting weights to step 4,500 (5 steps per frame, then 20). The top row is the word being trained, the second row is the model's prediction for each next letter, and the row of lamps fills up as it puts more probability on the right letters. It starts by guessing "IZKZIPGV" for "TRAIN"; by the end it predicts "SUIENCE." for "SCIENCE.".*

And here's the honest part. It learns fast: **74% of letters correct by step 4,000**. That's the ceiling: no model can do better on these 40 words, because a word's first letter can't be predicted and words like STEEL, STONE and STEAM share their start. Then, **between steps 9,000 and 9,250**, the weights blow up from about 36,000 to 38 million and it collapses to guessing. The integer reference does exactly the same, so it isn't a wiring bug; it's the training recipe. Plain SGD in integers, with a fixed learning rate and no gradient clipping, holds steady for thousands of steps, then one run of oversized updates sends the weights out of range, and it never recovers.

![Trainer accuracy over 60,000 steps](assets/charts/trainer_accuracy.svg)

![Largest weight over 60,000 steps](assets/charts/trainer_weights.svg)

Left running for hours in my world, it ended up predicting "NLCKUJLH" for "PIPE":

![The diverged trainer: target PIPE, prediction NLCKUJLH](assets/shots/trainer_display.jpg)

Gradient clipping or a decaying learning rate would fix it. Both are buildable from the same parts.

---

## 16. Things that went wrong

A selection from the git history:

- **The silent `each`.** A decider combinator set to output `each` outputs *nothing* if none of its conditions use `each`. You need `everything`. This broke the first memory cells without any error.
- **Wire reach is measured between edges, not centers.** The first router used center-to-center distances and failed to wire anything wide. Probing the game showed reach is measured between bounding boxes.
- **Two control signals with the same name.** The trainer's TRAIN and the controller's RUN were both the check-mark signal. They shared a wire and added up.
- **The server died when the agent session ended.** The headless server quits when its stdin closes, so it died with whatever process started it. Fix: feed it from `tail -f /dev/null` in its own process group.
- **Commands were 2,700× slower while I was connected.** Uploading the 85 MB blueprint took ~27 seconds per 200 KB chunk. Every console command is forwarded to connected players and throttled to about 8 KB/s, and pausing doesn't help. With nobody connected, a 2 MB chunk took 0.09 s instead of 250 s.
- **Display panels have one record by default.** Setting record 2 of 42 fails until you `add_record`. My tests read wire values, so they passed; the build log's error list caught it, and a screenshot confirmed the fix.
- **Argmax ties.** These were hidden at 42 letters and unpredictable at 768 tokens, hence the tie-proof logits.

---

## 17. Limits and what's next

- **It's a small model.** 8.5M parameters trained on synthetic chats gives a cheerful, simple chatbot that loves belts. It's not a general assistant.
- **It always picks the top token** (greedy decoding), so the same question always gets the same answer. Sampling needs a random-number circuit and a weighted pick; both are buildable.
- **One question at a time.** The context window is 256 tokens and the data already has multi-turn chats, but RESET starts the controller over from position 0. Multi-turn chat is mostly a controller change.
- **The trainer diverges.** Clipping or a learning-rate schedule would fix it.
- **Speed.** The letter-level v3 ran at about 200 updates per second on a laptop, over 3× real time. Somewhere around 25M parameters, a build like this stops running in real time.

Everything above, including the circuit generator, the integer reference, training, the test harness and the blueprints, was built in about 27 hours, from the first commit to the tokenizer being verified in the world.

---

<details>
<summary><b>Appendix: v3 at a glance</b></summary>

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
| Loss per letter (QAT, validation) | 0.455 (letter-level v3: 0.516) |
| Verification | bit-exact against the integer reference on bench, blueprint paste and live world |
</details>
