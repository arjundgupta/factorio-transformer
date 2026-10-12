---
title: "I built an 8.5-million-parameter GPT out of Factorio combinators"
description: "A GPT-style chatbot made of 100,093 pieces of the base game. Type a question and it writes the answer on a screen of display panels, about three letters every 4.8 seconds, and every reply tested matches an exact Python simulation, letter for letter."
---

# I built an 8.5-million-parameter GPT out of Factorio combinators

*Arjun Gupta · November 2026*

<video src="assets/white/video/chat_hero.mp4" poster="assets/white/video/chat_hero.jpg" autoplay muted loop playsinline width="100%"></video>

*“TELL ME A JOKE” → “WHY DID THE BELT STOP? IT WAS TIRED!” Sped up 9×. The model reads the question a letter at a time and writes the answer about three letters at a time.*

**8,483,616** parameters · **205,349** wires · **768** BPE tokens

---

## Contents

1. [Factorio](#1-factorio)
2. [Walkthrough](#2-walkthrough)
3. [Factorio is a computer made of numbered wires](#3-factorio-is-a-computer-made-of-numbered-wires)
4. [Turning text into tokens](#4-turning-text-into-tokens)
5. [Turning tokens into vectors](#5-turning-tokens-into-vectors)
6. [Looking back (attention)](#6-looking-back-attention)
7. [Processing each token (MLP, residuals, RMSNorm)](#7-processing-each-token-mlp-residuals-rmsnorm)
8. [Choosing the next token](#8-choosing-the-next-token)
9. [Spelling it out on the screen](#9-spelling-it-out-on-the-screen)
10. [The clock: one token every 287 ticks](#10-the-clock-one-token-every-287-ticks)
11. [Training the model](#11-training-the-model)
12. [Verification](#12-verification)
13. [Building 100,000 entities](#13-building-100000-entities)
14. [It can learn inside the game, for a while](#14-it-can-learn-inside-the-game-for-a-while)
15. [What it can't do, and what's next](#15-what-it-cant-do-and-whats-next)

---

## 1. Factorio

### Factorio
<!-- scene: youtube oF1zCD7NwNY 24 48 -->

<iframe src="https://www.youtube-nocookie.com/embed/oF1zCD7NwNY?start=24&end=48" width="100%" height="400" allowfullscreen></iframe>

*From Factorio’s official trailer.*

> Factorio is a game in which you build and maintain factories. You will be mining resources, researching technologies, building infrastructure, automating production, and fighting enemies. Use your imagination to design your factory, combine simple elements into ingenious structures, apply management skills to keep it working, and protect it from the creatures who don't really like you.
>
> — [factorio.com](https://factorio.com)

### A small factory
<!-- scene: world toy:factory -->

In this small factory, mining drills dig iron ore, belts carry it, inserters load the furnaces that smelt it into plates, and an assembling machine turns the plates into gears.

### The circuit network
<!-- scene: world toy:types -->

To control a factory, the game has a **circuit network**: red and green wires that carry numbers between machines, and **combinators**, small blocks that compute with those numbers. There are four kinds:

- **constant**: holds numbers
- **arithmetic**: +, −, ×, ÷ and more
- **decider**: if this, then that
- **selector**: picks the largest, sorts a list, or reads the game clock

### Building blocks for a GPT
<!-- scene: world view:v3 -->

A **GPT** is a model that writes text one small piece, a **token**, at a time: it scores every possible token for what comes next, takes the best and repeats. It needs a handful of operations, and the circuit network has each one:

- **a list of numbers** (a vector): one wire carries many numbers at once
- **multiply and add**, the core of a neuron: an arithmetic combinator
- **the learned numbers**, its **parameters**: constant combinators hold them
- **memory and comparisons**: decider combinators
- **picking the top-scoring token**: a selector combinator
- **the answer**: display panels

100,093 of these parts, on 205,349 wires, make a GPT with 8,483,616 parameters. It answers as FACTO, a cheerful robot made of wires.

1,418 tiles wide and 394 tall. Your question goes in on the left, a character at a time, and passes through eight identical layers. The next piece of the answer comes out on the right.

![The world: the GPT and the in-game trainer](assets/shots/world_context.jpg)

---

## 2. Walkthrough

### Walkthrough
<!-- scene: world shot:v3_keyboard shot:v3_controller shot:v3_embedding shot:v3_layer0 shot:v3_head shot:v3_detok view:screen; video chat_hero; notext -->

![The GPT from above: 1,418 × 394 tiles](assets/shots/v3_full.jpg)

<video src="assets/video/flyover_v3.mp4" poster="assets/video/flyover_v3.jpg" autoplay muted loop playsinline width="100%"></video>

*Fly-over: from the keyboard, across all 8 layers to the output head, then out over the build.*

---

## 3. Factorio is a computer made of numbered wires

### A wire is a vector
<!-- scene: dot 0-1 -->

A red or green wire carries **signals**: a name, like iron plate or the letter A, plus a whole number. One wire carries many signals at once, each with its own number. So a wire is a vector, one dimension per signal name. The game has [1,210](#rule-width) signal names: every item, fluid, recipe and entity, plus letters, digits and symbols. That limit sets the widest vector the model can have.

![One neuron: two wires into one combinator](assets/drawings/neuron-n1.svg)

### One combinator is one neuron
<!-- scene: dot 2-4 -->

Set an arithmetic combinator to [`each × each`](#rule-dot) with one output signal. It multiplies each pair of same-named signals on its two input wires and adds the products into one number. The result appears [one tick](#rule-tick) (one game update; 60 per second) later. That is a **dot product**, the core of a neuron, in one entity; its weights sit in a constant combinator next to it. The build rests on this one fact, so it was the first thing I tested.

### The same circuit, in the game
<!-- scene: dot 5 -->

One constant combinator holds the input x on the red wire, another holds the weights w on the green, and the arithmetic combinator reads both. The display panel shows the result, 4. It is set up like the model's screen: one rule per value, "if N is 4, show 4".

### A layer is many neurons on one wire
<!-- scene: dot 6-7 -->

A layer is many of these side by side, all reading the same input wire. Each writes its result on its own signal, and one output wire collects them, so the results sit side by side as a new vector: y = W x, where W holds the weights.

![A layer: neurons side by side on one wire](assets/drawings/neuron-n2.svg)

### Neurons in the build
<!-- scene: dot 8-9 -->

Each neuron is that pair: a constant combinator holding one row of weights, and the arithmetic combinator beside it.

![One neuron: a constant combinator holds the weight row (red), an arithmetic combinator computes each × each (blue)](assets/shots/v3_neuron.jpg)

![A block of neurons in the first layer](assets/shots/v3_neurons_block.jpg)

---

## 4. Turning text into tokens

### What a token is
<!-- scene: tokens 0-2 -->

A language model reads **tokens**: chunks of text from a fixed vocabulary. The vocabulary comes from **byte-pair encoding** (BPE): start from single characters, merge the most common adjacent pair into a new token, and repeat. The model has **768 tokens**: 42 characters (40 for text, plus `<` and `>`: `<` starts a question and ends a reply, and `>` starts the reply) and 726 merged tokens learned on the bot's replies, like `␣THE`, `␣BELT` and `ING` (␣ is a space). No token crosses a word boundary or is longer than 8 characters. `␣BELT` takes four merges to become token 190.

![BPE merging " BELT" into one token](assets/drawings/tokens-t1.svg)

### How big a vocabulary?
<!-- scene: chart tokenizer_compression -->

The model's input wire also carries 256 position signals, one per place in the conversation. A wire holds at most 1,210 signals, so at most 954 are left for tokens. More tokens means more characters per token, with diminishing returns: 512 tokens give 2.71 characters per token, 768 give **3.02** and 900 would give 3.13. Each token also adds 576 weights to the model. At 768, a reply needs about a third as many steps as one character per step would.

![More tokens means more characters per step, with diminishing returns](assets/charts/tokenizer_compression.svg)

### 36 characters, 11 tokens
<!-- scene: tokens 3 -->

"WHY DID THE BELT STOP? IT WAS TIRED!" is 36 characters but **11 tokens**. Your question stays as single characters, which are tokens too, so the keyboard feeds one character per step and nothing needs splitting. Only the bot's replies use merged tokens, and the model was trained on that mix.

### Every token is a signal
<!-- scene: tokens 4; world toy:tokens; widget tokenizer -->

The characters travel on the game's letter, digit and symbol signals, so they can be typed straight into the keyboard.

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

<details data-md>
<summary><b>Deep dive: tokenizer details</b></summary>

- Pre-tokenization uses the regex ` ?[A-Z0-9]+| ?[.?!]+| +`, so spaces stick to the following word.
- Merges are learned on chunk frequencies over all bot replies, skipping any pair whose merge would exceed 8 characters.
- The model's sequence is `<` + prompt letters + `>` + BPE reply + `<`, repeated per turn. The median dialogue is 90 characters but 51 tokens; the prompt half doesn't compress, by design.
- Merged tokens use signals 256 onward of the free signal list. Signals 0–255 carry attention positions, so a token can never collide with a position one-hot on the same wire.
</details>

---

## 5. Turning tokens into vectors

### Token and position
<!-- scene: embed 0-1 -->

Each token picks a row from a learned table, the **token embedding**: 288 numbers. A second table adds a vector for the token's **position**, so the same token in two places gives two different vectors. Their sum is the model's working vector, the **residual stream**. In the build, the token and its position each arrive as a **one-hot**: one signal set to 1, every other signal absent.

### A lookup is a dot product
<!-- scene: embed 2-4; world shot:v3_embedding -->

Neuron *i*'s constant combinator holds column *i* of both tables: 768 + 256 = 1,024 numbers. Times the two one-hots, all but two products are zero, so it adds one number from each table. So 288 neurons give this token's embedding at this position.

![An embedding lookup as one dot product](assets/drawings/embed-e1.svg)

![The embedding block: 288 neurons, each holding one column of the token and position tables](assets/shots/v3_embedding.jpg)

### Deep dive: fixed point
<!-- scene: fixed 0-2 -->

<details data-md>
<summary><b>Deep dive: fixed point</b></summary>

Activations are **Q.8** fixed point: the integer 256 means 1.0. Embedding tables are stored directly in Q.8. All other weights are **int8** (−127…127) with one power-of-two scale per matrix, so a matrix-vector product is `(each × each)` [`>> s`](#rule-shift): one neuron combinator, then one shift combinator for the whole output vector.
</details>

---

## 6. Looking back (attention)

### Query, key and value
<!-- scene: attn 0-2 -->

Each layer has two blocks, attention and then the MLP. Each block reads a copy of the residual stream x rescaled to a standard size, written norm(x) (RMSNorm, explained with the MLP below), and adds its result back into it. For the token being read, attention computes three vectors: a **query** (what am I looking for?), a **key** (what do I contain?) and a **value** (what do I pass on?). Each is a 288-neuron matrix product. The 288 numbers split into **8 heads** of 36, each an attention of its own. The drawings show the model's numbers for layer 3, head 3, at ">", the token that starts the reply, for "TELL ME A JOKE" or the question you ran.

### The KV cache is memory
<!-- scene: attn 3-5; world shot:v3_attention_kv -->

Keys and values of earlier tokens never change, so the model keeps them. Every layer has a key cell and a value cell for each of the 256 positions. A cell is two deciders: one lets a value in while a write pulse is on, the other feeds its own output back to hold it. When this token's key and value have settled, a pulse writes them into its row, where they stay for the rest of the conversation.

![Attention scores against the KV cache](assets/drawings/attention-a1.svg)

### All scores in one tick
<!-- scene: attn 6-9 -->

Each head's query runs down its own wire past every cached key. Beside each key, one `each × each` combinator per head computes query · key, the score, so a head's scores land on one wire in the same tick. A decider drops the positions that haven't been written, and a selector combinator finds the largest score.

### Softmax from a staircase
<!-- scene: attn 10-13; world shot:v3_softmax -->

**Softmax** turns the scores into weights that are positive and add up to 1: each is e<sup>score</sup> divided by the sum of all of them. Factorio has no exp (`^` only raises to whole-number powers). Each score has the largest subtracted from it, then passes a bank of 47 decider combinators. Each decider adds its own step once the score passes its threshold, so together they trace e<sup>x</sup> as a staircase. Call each result e: their sum is Z, and e / Z are the attention weights.

![Softmax built from a staircase of deciders](assets/drawings/attention-a2.svg)

### Weighted values
<!-- scene: attn 14-16 -->

Beside every cached value sit 8 combinators, one per head, that multiply it by that row's e. The products land on one wire, and one division by Z finishes the average. The 8 heads' outputs, 288 numbers in all, then pass through one more 288-neuron matrix, the output projection, and the result is added back into the residual stream.

### Attention in the build
<!-- scene: attn 17-19 -->

One layer in the build. Each row of the grid is one position: its key cells, a score combinator per head, its value cells and the weighted values, with the softmax deciders at the end.

![Layer 1's attention grid: one row per context position, KV-cache memory cells and score combinators](assets/shots/v3_attention_kv.jpg)

![Layer 1's softmax: a selector for the max, then a staircase of deciders that approximates exp](assets/shots/v3_softmax.jpg)

### What it looks at
<!-- scene: widget attention -->

The same head's attention weights for "TELL ME A JOKE". While the question is read, every row puts its weight on "<": the solid column on the left. At ">" the weight spreads: 40% on ">", about a quarter on TELL and a quarter on JOKE. In the reply, each row puts most weight on one earlier token: ">" for WHY and DID, then DID, then STOP, then WAS.

<!-- widget:attention -->

### Deep dive: integer attention, step by step
<!-- scene: iattn 0-5 -->

<details data-md>
<summary><b>Deep dive: integer attention, step by step</b></summary>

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

The scale 1/√36 (36 is the width of one head) is multiplied into the weights before they go into the game. Causal masking costs one decider per head. The 2<sup>28</sup> offset is added to every position, written or not, so a decider passes only the scores of positions on a mask wire (`position ≤ current`). Training uses the same staircase as a straight-through estimator: the forward pass uses the exact LUT value, the backward pass the gradient of the true exp.
</details>

---

## 7. Processing each token (MLP, residuals, RMSNorm)

### The MLP
<!-- scene: mlp 0-2 -->

After attention, each layer runs an **MLP**, two layers of neurons: 1,152 neurons widen the 288 numbers to 1,152, a ReLU zeroes the negatives, and 288 neurons narrow them back. The ReLU is one decider combinator, `each > 0 → each`. 1,152 is the widest vector in the model, and it fits on one wire. The model has no biases (numbers added after a matrix product), so there are no bias constants to wire in.

### The residual add is a wire
<!-- scene: mlp 3; world toy:sum -->

Attention and the MLP add their output to the residual stream instead of replacing it, which is what makes deep networks trainable. In Factorio the add is almost free: a wire sums same-named signals. One combinator copies x, the residual stream, onto a fresh wire, the block writes its output f(x) onto it, and the game adds them.

![The residual add happens on the wire](assets/drawings/mlp-r1.svg)

### RMSNorm without a square root
<!-- scene: mlp 4-7; world shot:v3_norm -->

Before each block, **RMSNorm** rescales the residual stream to a standard size: it divides every number by the square root of the mean of the squares. In the game that takes four steps:

- **Square and add.** A shift right by 4 makes the numbers 16 times smaller, so the sum of their squares stays under the game's limit of about 2.1 billion. Then [`each ^ 2`](#rule-square) squares them and adds them up.
- **Divide by 288.** One division gives the mean square, ms.
- **Look up 1/√ms.** Factorio has no square root, so a bank of 60 deciders finds INV ≈ 65,536 / √ms: each threshold ms passes, 2<sup>¼</sup> apart, lowers INV a step.
- **Multiply.** `each × INV`, then a shift right by 12, scales every number. The result is back in Q.8, where 256 means 1.0.

RMSNorm's learned gains, one per number, are multiplied into the next weights before they go into the game, so they cost nothing.

![RMSNorm without a square root: a bank of deciders](assets/drawings/mlp-r2.svg)

![RMSNorm: a sum-of-squares combinator, a divider, and a bank of deciders that approximates 1/√x](assets/shots/v3_norm.jpg)

---

## 8. Choosing the next token

### 768 scores
<!-- scene: head 0-1 -->

A final RMSNorm, then the **output head**: 768 neurons, one per token, each writing its score (its **logit**) onto that token's own signal. All 768 scores land on one wire.

### One selector picks it
<!-- scene: head 2-4; world toy:max shot:v3_head -->

Every score is first made unique, so ties go to the lower token id. A **selector combinator** set to select max then picks the winner, the **argmax** (the token with the top score), in one tick, and a decider turns it into a one-hot: the next input token.

![The output head: 768 neurons, then a selector combinator that picks the top token](assets/shots/v3_head.jpg)

### Deep dive: making argmax deterministic
<!-- scene: tieproof 0-2 -->

Which of two exactly tied scores does a selector return? It depends on the signals' order in the game, which is hard to pin down across items, recipes and entities. So ties are made impossible: each score shifts up 10 bits, and 767 minus the token's id fills the gap. 2<sup>29</sup> is added so every value stays above zero, since a signal at zero vanishes from the wire. Among tied scores, the lowest id then wins.

<details data-md>
<summary><b>Deep dive: making argmax deterministic</b></summary>

When two logits tie exactly, which one does the selector return? With 42 letter signals that's easy to check. With 768 tokens spread over items, recipes and entities, the tie-break order is impractical to pin down. So ties are made impossible:

```
u[t] = (logit[t] << 10) + 2^29 + (767 − t)
```

Every value is now unique, and the max is the lowest-id token among the true maxima. The 2<sup>29</sup> offset keeps every value positive and non-zero (a zero signal would vanish from the wire).

![The tie-proof argmax value of a token](assets/drawings/argmax-h1.svg)

*Both tokens have logit 12; only the low 10 bits differ, and the lower id wins.*
</details>

---

## 9. Spelling it out on the screen

### The detokenizer
<!-- scene: detok 0-2 -->

A display panel shows one icon, and a token can be up to 8 characters. So the build has a **detokenizer**: eight constant-combinator tables hold, for every token, the code of its first, second … eighth character, and a ninth holds its length. Multiplying the token's one-hot with each table picks out its characters.

![The detokenizer: token to letter codes to screen cells](assets/drawings/detok-k1.svg)

### Onto the screen
<!-- scene: detok 3-6; world shot:v3_detok -->

A memory cell, CUR, counts the characters on screen. Each screen cell has its own signal. To send character *j* to cell CUR + *j*, the build sets that cell's signal to the letter's code, so one shared wire carries all 8 characters at once. Then CUR grows by the token's length. Each of the 768 screen cells is a memory cell and a display panel with 42 rules: "if my value is 5, show E". (768 cells give three characters to each of the 256 tokens it can hold.)

![The detokenizer: eight letter tables, the length table, and the bus that addresses the screen](assets/shots/v3_detok.jpg)

### At real speed
<!-- scene: video chat_v3_realtime -->

The model answering "DO YOU LIKE IRON?" at normal game speed, from the moment the prompt is in. A token lands about every 4.8 seconds, often a full word.

<video src="assets/video/chat_v3_realtime.mp4" poster="assets/video/chat_v3_realtime.jpg" autoplay muted loop playsinline width="100%"></video>

---

## 10. The clock: one token every 287 ticks

### Waiting for the longest path
<!-- scene: clock scrub 6 -->

A **tick** is one update of the game, which runs 60 ticks a second. On each tick, every combinator reads its inputs and writes its result, so a signal moves through one combinator per tick. One step of the model, reading one token and choosing the next, takes 287 ticks: 4.8 seconds. Counting from the start of a step:

- **tick 6:** the embedding is ready.
- **ticks 7 to 262:** the 8 layers, 32 ticks each. Each layer saves its key and value as soon as they're ready.
- **tick 273:** the output head has picked the next token.
- **tick 277:** the detokenizer has spelled it out.
- **tick 286:** the token goes to the screen and becomes the next input. The next step starts.

![One 287-tick step of the clock](assets/drawings/clock-c1.svg)

### The controller and the keyboard
<!-- scene: world shot:v3_keyboard shot:v3_controller -->

To ask, you put one character in each of the 31 keys, left to right. Each key is a constant combinator and two deciders: one counts the key toward the question's length, the other lets its character through on its step. RESET, a constant combinator at the left end of the row, stays on while you type; switching it off starts the clock.

![The keyboard row: 31 keys, each holding one character of the question](assets/shots/v3_keyboard.jpg)

![The controller: clock, phase counter, position and token registers](assets/shots/v3_controller.jpg)

*The combinators never stop computing, so something has to say when a step is done. That is the controller, the small block beside the keyboard. Switching RESET off starts it. It counts the ticks of each step from 0 to 286, and at tick 286 it locks in the chosen token: the token goes to the screen, becomes the next input, and the next step begins. It stops when the model writes `<`, the end of its answer, or when the screen is nearly full.*

---

## 11. Training the model

### The data
<!-- scene: chart dataset_turns -->

The game runs the model; the 8.5M weights were learned in PyTorch, then baked into the constant combinators. There's no Factorio chat dataset, so I had Claude Opus 5.5 play **FACTO** and write **172,316 short dialogues** (14.2M characters), most with one or two question-and-answer turns, in the model's 40 characters: A–Z, 0–9, space and `.` `?` `!`. It cost **$174.76**. Three of them:

- WHAT DO GEARS DO? → GEARS HELP MAKE BELTS AND MACHINES. SPIN SPIN!
- I HAD PASTA TODAY. → NICE! PASTA LOOKS LIKE LITTLE WIRES. YUM.
- WHAT IS YOUR NAME? → I AM FACTO! A ROBOT MADE OF CIRCUITS. Then: THAT IS A COOL NAME. → THANK YOU! IT MAKES MY LAMPS GLOW.

![The dataset: 172,316 dialogues, most with one or two turns](assets/charts/dataset_turns.svg)

### Training through rounding
<!-- scene: qat 0-3 -->

Training lowers the **loss** (cross-entropy, in nats), a measure of how little probability the model gives the right next token. Each step moves every weight a little against its **gradient**, the direction that would raise the loss. **Backpropagation** works out the gradients layer by layer, from the output back. Training starts in ordinary floating point. Run through the circuit's integer math instead (int8 weights, truncating division, shifts, the exp and 1/√x tables), that model loses little: loss on chats held out from training goes from 0.797 to 0.803 per token. Training then finishes in that same math, as **quantization-aware training** (QAT): round() and floor() have no gradient, so gradients pass through them as if they weren't there. The loss ends at 0.782 per token. A question token is one character and a reply token about three, so per character it is 0.455.

![Quantization-aware training: integer forward pass, straight-through backward pass](assets/drawings/qat-q1.svg)

*The schedule: 12,000 steps in float, then 3,000 quantization-aware steps. On one rented H100 GPU it took 6.3 minutes.*

### Deep dive: how training mirrors the circuit
<!-- scene: qatdd 0-3 -->

The quantization-aware forward pass is the circuit, written in PyTorch, step for step.

<details data-md>
<summary><b>Deep dive: how the QAT forward mirrors the circuit</b></summary>

- **Matmul:** `floor((x @ round(W·2^s).clamp(−127, 127)ᵀ) / 2^s)` and the backward pass treats round and floor as if they weren't there. Shifts `s` are frozen per matrix after the float phase, as `floor(log2(127 / max|W|))`.
- **RMSNorm:** `x >> 4`, then `Σ x² / d`. The 1/√ value comes from the *same* decider-bank table the circuit uses (forward), with the gradient of the true 1/√.
- **Attention:** the scores use the same `>> 8`; softmax uses the exp staircase; the division truncates (`trunc_ste`).
- **Export:** int8 matrices plus shift amounts, Q.8 embeddings: the numbers the Python generator writes into the combinators.
</details>

---

## 12. Verification

### Four checks
<!-- scene: proof 0-3 -->

The model is checked against a bit-exact integer reference, a NumPy copy of the circuit's math, at four levels, from the trained weights to the model in the save, and each must match it **letter for letter**.

| Level | What's compared | Result |
|---|---|---|
| Training | QAT model vs the integer reference, every position of 40 validation chats | 1,962 / 1,962 tokens |
| Bench world | in-game screen vs reference, fresh test world | 10 / 10 prompts, including the stop when the screen fills up |
| Blueprint | the exported 85 MB blueprint (the game's copy-paste format) pasted into an empty world | 3 / 3 prompts |
| Main save | the model deployed in the normal save | 8 / 8 prompts, including every reply quoted in this post |

### The reference
<!-- scene: proof 4-5 -->

Asked "DO YOU LIKE IRON?", the game's screen reads "YES! IRON PLATES ARE MY FAVORITE THING.", matching the reference letter for letter. The integer reference (`intsim.py`) is 167 lines of NumPy, and each operation mirrors one combinator: [int32 wraparound](#rule-int), [truncating division](#rule-div) and arithmetic shifts, in the circuit's order.

---

## 13. Building 100,000 entities

### Generated, then pasted
<!-- scene: world shot:v3_layer0 -->

The circuit is generated by a Python program, placed in a test world by a Lua script that only places entities and never computes, and exported as an ordinary blueprint.

![One full transformer layer](assets/shots/v3_layer0.jpg)

### Power and wires
<!-- scene: world shot:v3_power_lanes -->

The build is columns of blocks with 2-tile lanes between them. **1,807 substations** at the lane crossings power the 74,037 combinators that draw power, 1 kW each: about **74 MW**, the output of about 82 steam engines. (In the save, a map-editor power source supplies it.)

A combinator wire reaches [about 9 tiles](#rule-reach), so each net (the entities on one wire) is joined by the shortest set of wires, and **1,436 big electric poles** in the lanes relay the nets that span too far. That's **205,349 wires** in all.

![Power and relays: substations at the lane crossings, big poles carrying long wires](assets/shots/v3_power_lanes.jpg)

### Where it all goes
<!-- scene: world shot:v3_section; chart v3_entities_by_part; chart v3_params_by_part -->

The KV cache and score grid are 45% of the entities but hold no weights: they are memory and scoring, built once per position. The MLP is the reverse: 23% of the entities, 63% of the weights.

![Where the 100,093 entities go](assets/charts/v3_entities_by_part.svg)

![Where the 8,483,616 parameters go](assets/charts/v3_params_by_part.svg)

### Speed
<!-- scene: chart ups_bench -->

The game normally runs at 60 updates per second (UPS). The chart measures test blocks of neurons whose inputs change every tick: about [**1.5 ns per signal-multiply per tick**](#rule-cost) on an M5 MacBook. At that rate the GPT's weights would allow about 79 updates per second if every input changed every tick. Most inputs sit still on most ticks, because the token's numbers sweep through the layers once per step. With the speed limit lifted, the save runs at 144 to 168 updates per second on the same Mac while the GPT answers, so at the normal 60 it keeps up with room to spare.

![Benchmark: game speed vs signal-multiplies per tick, with the GPT marked](assets/charts/ups_bench.svg)

---

## 14. It can learn inside the game, for a while

### A model that trains itself
<!-- scene: world shot:trainer_full -->

A second, much smaller build also does its own training: forward pass, loss, backpropagation and gradient descent, all in combinators. It uses plain SGD (stochastic gradient descent): after each word, every weight takes one small step against its gradient. A bank of constant combinators holds 40 Factorio words ("IRON", "COPPER", "STEEL", "PIPE"…). A one-layer version of the GPT, with **3,040 parameters**, trains on one word per step to predict each next letter.

![The trainer: weight memory, forward and backward passes, and a display row](assets/shots/trainer_full.jpg)

### One step of gradient descent
<!-- scene: trainer 0-4 -->

The weights live in memory cells so they can change. The forward pass runs over all 8 letter positions at once. The error is the predicted probabilities minus the one-hot of the right letter; backprop carries it through the output layer, the MLP and attention, and each matrix gets its gradient as an outer product, one combinator per row. Every 63 ticks, an update pulse adds −gradient / 2<sup>k</sup> to every weight. After 100 steps, all 3,040 weights equal the integer reference exactly.

![One SGD step in the in-game trainer](assets/drawings/trainer-g1.svg)

### Learning
<!-- scene: video trainer_learning; chart trainer_accuracy -->

In the video, the top row is the word being trained, the second row the model's guess for each next letter, and the lamps fill as it puts more probability on the right letters. From random weights it learns fast: **74% of letters correct by step 4,000**. That is the ceiling. Of the 238 next-letter predictions (the end of each word counts as one), no predictor can get more than 177 right: a word's first letter can't be predicted, and STEEL, STONE and STEAM share their start.

<video src="assets/video/trainer_learning.mp4" poster="assets/video/trainer_learning.jpg" autoplay muted loop playsinline width="100%"></video>

*The trainer learning from scratch, to step 4,500. It starts by guessing "IZKZIPGV" for "TRAIN"; by the end it predicts "SUIENCE." for "SCIENCE.".*

![Trainer accuracy over 60,000 steps](assets/charts/trainer_accuracy.svg)

### Then it breaks
<!-- scene: chart trainer_weights; world shot:trainer_display -->

The weights are stored as whole numbers, with 16,384 standing for 1.0. Between steps 9,000 and 9,250 the largest weight jumps from 36,049 (about 2.2) to 38 million (about 2,300), and the model collapses to guessing. It keeps climbing, to 954 million (about 58,000) by step 57,750. These curves come from the integer reference, so the cause is the training recipe: plain SGD in integers, with a fixed learning rate and no gradient clipping (a cap on gradient size). The trainer in the game, left running, diverged too, predicting "XLPNUYFZ" for "STONE". Clipping or a decaying learning rate would likely fix it.

![Largest weight over 60,000 steps](assets/charts/trainer_weights.svg)

![The diverged trainer: target STONE, prediction XLPNUYFZ](assets/shots/trainer_display.jpg)

---

## 15. What it can't do, and what's next

### What it can't do, and what's next
<!-- scene:  -->

It plays FACTO well: asked “DO YOU LIKE BITERS?”, it says “NO! THEY SCARE MY LITTLE WIRES.” It is not reliable: “WHAT IS 7 TIMES 8?” gets “7 TIMES 9 IS 10.”, and “WHAT DO YOU THINK OF TRAINS?” gets “TRAINS AND TRAINS. CHOO CHOO!”

It is small: an alphabet of 40 characters, questions of up to 31, a memory of 256 tokens and a screen of 768 characters. It answers one question per reset, so there are no follow-ups. It always takes the top-scoring token, so the same question always gets the same answer. And it is slow: each step takes 4.8 seconds and the question is read one character per step, so "DO YOU LIKE IRON?" takes 139 seconds from typing it in to the last letter of the reply.

Two things are left: follow-up questions, which more than half the training dialogues include, though the circuit stops after one reply; and a trainer that doesn't blow up.

The code is at [github.com/arjundgupta/factoriogpt](https://github.com/arjundgupta/factoriogpt), and the 85 MB blueprint and the save are in its [latest release](https://github.com/arjundgupta/factoriogpt/releases/latest). This post is also a [plain Markdown edition](factoriogpt.md) and a [single-column edition](single.html).

---

<details>
<summary><b>Appendix: the game's arithmetic</b></summary>

What the model relies on, measured in a test world (Factorio 2.1.24) before any model code was written. There are no decimals: every number is a whole number.

| Rule | Example | Used for |
|---|---|---|
| `each × each` multiplies two wires signal by signal and adds the products | (3, −1, 2) · (2, 4, 1) = 4 | one combinator per neuron |
| `each × R` multiplies every signal on a wire by one number | 2 × (3, −1, 2) = (6, −2, 4) | scaling a vector |
| `each ^ 2` squares every signal and adds them | 3² + 1² + 2² = 14 | RMSNorm |
| A wire holds at most 1,210 signals, one per signal name in the game | the 1,152 MLP neurons fit on one wire | the widest vector |
| Numbers are 32-bit whole numbers that wrap past the largest | 2,147,483,647 + 1 = −2,147,483,648 | fixed point everywhere |
| `>>` shifts right and keeps the sign | −20 >> 2 = −5 | rescaling after a matrix product |
| Division rounds toward zero, and dividing by zero gives zero | −7 / 2 = −3 | softmax |
| Each combinator adds one tick of delay | three in a row: 3 ticks | the clock |
| A wire reaches about 9 tiles | | layout and wiring |
| Each multiply costs about 1.5 ns per tick (M5 MacBook) | | game speed |
</details>

<details>
<summary><b>Appendix: at a glance</b></summary>

| | |
|---|---|
| Parameters | 8,483,616 |
| Layers / width / heads / MLP | 8 / 288 / 8 × 36 / 1,152 |
| Context | 256 tokens |
| Vocabulary | 768 BPE tokens (42 characters + 726 merges, ≤ 8 characters) |
| Number formats | int8 weights with per-matrix power-of-two scales; Q.8 activations; int32 accumulators |
| Entities | 100,093 (55,186 arithmetic, 22,045 constant, 18,785 decider, 1,807 substations, 1,436 big poles, 768 display panels, 66 selector) |
| Wires | 205,349 |
| Footprint | 1,418 × 394 tiles |
| Step | 287 ticks per token (4.8 s at 60 UPS) |
| Power | ~74 MW |
| Training | 12,000 float + 3,000 QAT steps, one H100, 6.3 min |
| Data | 172,316 synthetic dialogues, 14.2M characters |
| Loss per character (QAT, validation) | 0.455 |
| Verification | bit-exact against the integer reference on bench, blueprint paste and live world |
| Speed | 144–168 UPS with the speed limit lifted, while answering (the save, M5 MacBook); 139 s for “DO YOU LIKE IRON?” |
</details>
