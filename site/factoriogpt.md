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
2. [Neural network → Factorio](#2-neural-network-factorio)
3. [Overview](#3-overview)
4. [Turning text into tokens](#4-turning-text-into-tokens)
5. [Turning tokens into vectors](#5-turning-tokens-into-vectors)
6. [Looking back (attention)](#6-looking-back-attention)
7. [Processing each token (MLP, residuals, RMSNorm)](#7-processing-each-token-mlp-residuals-rmsnorm)
8. [Choosing the next token](#8-choosing-the-next-token)
9. [Spelling it out on the screen](#9-spelling-it-out-on-the-screen)
10. [The clock: one token every 287 ticks](#10-the-clock-one-token-every-287-ticks)
11. [Building 100,000 entities](#11-building-100000-entities)
12. [Training the model](#12-training-the-model)
13. [Verification](#13-verification)
14. [It can learn inside the game, for a while](#14-it-can-learn-inside-the-game-for-a-while)

---

## 1. Factorio

### Factorio
<!-- scene: video trailer -->

<video src="assets/white/video/trailer.mp4" poster="assets/white/video/trailer.jpg" autoplay muted loop playsinline width="100%"></video>

*From Factorio’s official trailer.*

> Factorio is a game in which you build and maintain factories. You will be mining resources, researching technologies, building infrastructure, automating production, and fighting enemies. Use your imagination to design your factory, combine simple elements into ingenious structures, apply management skills to keep it working, and protect it from the creatures who don’t really like you.
>
> — [factorio.com](https://factorio.com)

### A small factory
<!-- scene: world toy:factory -->

In this small factory, mining drills dig iron ore, belts carry it, inserters load the furnaces that smelt it into plates, and an assembling machine turns the plates into gears.

### The circuit network
<!-- scene: world toy:types -->

To control a factory, the game has a **circuit network**: red and green wires that carry numbers between machines, and **combinators**, small blocks that compute stuff with those numbers. There are four kinds:

- **constant**: holds numbers
- **arithmetic**: +, −, ×, ÷ and more
- **decider**: if this, then that
- **selector**: picks the largest, sorts a list, or reads the game clock

### Building blocks for a GPT
<!-- scene: world view:v3 -->

A <b class="expand" title="Generative Pre-trained Transformer">G<span class="x">enerative </span>P<span class="x">re-trained </span>T<span class="x">ransformer</span></b> is a model that writes text **autoregressively**: one small piece (**token**) at a time, each new token fed back in to pick the next. At each step it scores every possible token for what comes next and takes the best. At a low level, it needs:

- **a list of numbers** (vector): one wire - carries many numbers at once

- **multiply and add** (neuron): arithmetic combinator

- **the learned numbers** (parameters): constant combinators

- **memory and comparisons**: decider combinators

- **picking the top-scoring token**: a selector combinator

- **the answer**: display panels

The GPT is:

- 100,093 parts
- 205,349 wires
- 8,483,616 parameters

Allocation of parts:

- **Attention**: 67,296
- **MLP**: 23,072
- **Screen** and detokenizer: 3,115
- **Output head**: 1,541
- RMSNorm: 1,122
- **Embedding**: 576
- **Keyboard** and controller: 128
- Power and wire relays: 3,243

![The world: the GPT and the in-game trainer](assets/shots/world_context.jpg)

---

## 2. Neural network → Factorio

### wire = vector
<!-- scene: dot 0-1 -->

A red or green wire carries **signals**. Each signal has:

- a name, like iron plate or the letter A
- a whole number

One wire carries many signals at once, each with its own number. So a wire can act as a vector where one dimension is a signal name. The game has 1,210 signal names: every item, fluid, recipe and entity, plus letters, digits and symbols. That limit of available unique signals in Factorio sets the widest vector.

![One neuron: two wires into one combinator](assets/drawings/neuron-n1.svg)

### combinator = neuron
<!-- scene: dot 2-4 -->

A neuron in its simplest form (ignoring bias, activation function) multiplies each input by its weight and adds the products. In Factorio:

- **the inputs**: signals on the red wire
- **the weights**: signals on the green wire, held in a constant combinator
- **multiply and add**: an arithmetic combinator set to `each × each`. It multiplies each pair of same-named signals and adds the products into one output signal.

The result appears one tick (one game update - 60 per second) later.

### The same circuit, in the game
<!-- scene: dot 5 -->

One constant combinator holds the input x on the red wire, another holds the weights w on the green, and the arithmetic combinator reads both. The display panel shows the result, 4. It is set up like the model's screen: one rule per value, "if N is 4, show 4".

### A layer is many neurons on one wire
<!-- scene: dot 6-7 -->

A layer is many of these neurons reading the same input wire. Each writes its result on its own signal, and one output wire collects them, so the result is a new vector: y = W x, where W holds the weights.

![A layer: neurons side by side on one wire](assets/drawings/neuron-n2.svg)

### Neurons in the build
<!-- scene: dot 8-9 -->

Each neuron is that pair: a constant combinator holding one row of weights, and the arithmetic combinator beside it.

![One neuron: a constant combinator holds the weight row (red), an arithmetic combinator computes each × each (blue)](assets/shots/v3_neuron.jpg)

![A block of neurons in the first layer](assets/shots/v3_neurons_block.jpg)

---

## 3. Highlevel Overview

### Overview
<!-- scene: world shot:v3_keyboard shot:v3_controller shot:v3_embedding shot:v3_layer0 shot:v3_head shot:v3_detok; video chat_hero; notext -->

![The GPT from above: 1,418 × 394 tiles](assets/shots/v3_full.jpg)

<video src="assets/video/flyover_v3.mp4" poster="assets/video/flyover_v3.jpg" autoplay muted loop playsinline width="100%"></video>

*Fly-over: from the keyboard, across all 8 layers to the output head, then out over the build.*

---

## 4. Turning text into tokens

### prompt
<!-- scene: world shot:v3_keyboard -->

The prompt is typed into a row of 31 keys, one char per key. Each key is three combinators:

- a constant combinator that holds the character
- a decider that counts the key toward the prompt's length, if it holds a character
- a decider that sends the character into the model when its turn comes

A switch at the left end of the row, RESET, holds everything still while you type. Switching it off starts the model.

![The keyboard row: 31 keys, each holding one character of the question](assets/shots/v3_keyboard.jpg)

### What a token is
<!-- scene: tokens 0-2 -->

A language model reads **tokens**: chunks of text from a fixed vocabulary. The vocabulary comes from **byte-pair encoding** (BPE): start from single characters, merge the most common adjacent pair into a new token, and repeat. The model has **768 tokens**:

- 40 characters for text: A–Z, 0–9, space and `.` `?` `!`

- 2 tags - response:`<` HI `>` HELLO! `<`
- `<` starts a turn

- `>` starts the reply

- `<` ends the turn

- 726 merged tokens learned on the bot's replies, like `␣THE`, `␣BELT` and `ING` (␣ is a space)

No token is longer than 8 characters.

![BPE merging " BELT" into one token](assets/drawings/tokens-t1.svg)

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

### Tokenizer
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

Each token picks a row from a learned table, the **token embedding **(dimension 288). A second table adds a vector for the token's **position**.   Their sum is the model's working vector, the **residual stream**.   To say "token ␣BELT at position 5", the build sets ␣BELT's signal to 1 and position 5's signal to 1, and every other signal is 0. Marking one item out of many with a single 1 is called a **one-hot**.

### A lookup is a dot product
<!-- scene: embed 2-4; world shot:v3_embedding -->

A lookup can be done by the same neuron setup performing dot product: the one-hot is 1 at this token and 0 everywhere else, so multiplying it by a column of the table and adding up the products leaves that token's number.   Neuron *i*'s constant combinator holds column *i* of both tables: 768 + 256 = 1,024 numbers. Times the two one-hots, all but two products are zero, so it adds one number from each table. Thus, 288 neurons give this token's embedding at this position.

![An embedding lookup as one dot product](assets/drawings/embed-e1.svg)

![The embedding block: 288 neurons, each holding one column of the token and position tables](assets/shots/v3_embedding.jpg)

### Fractions as whole numbers
<!-- scene: fixed 0-2 -->

<details data-md>
<summary><b>Deep dive: fixed point</b></summary>

Activations are **Q.8** fixed point: the integer 256 means 1.0. Embedding tables are stored directly in Q.8. All other weights are **int8** (−127…127) with one power-of-two scale per matrix, so a matrix-vector product is `(each × each)` `>> s`: one neuron combinator, then one shift combinator for the whole output vector.
</details>

---

## 6. Attention

### Query, key and value
<!-- scene: attn 0-2 -->

Each layer has two blocks, attention and then the MLP. Each block reads a copy of the residual stream x rescaled to a standard size, written norm(x) (RMSNorm), and adds its result back into it.  

For the token being read, attention *essentially* computes three vectors:

- **query**: what am I looking for?
- **key**: what do I contain?
- **value**: what do I pass on?

Each is a 288-neuron matrix product. The 288 numbers split into **8 heads** of 36, each an attention of its own. The drawings show the model's numbers for layer 3, head 3, at ">", the token that starts the reply for the prompt you input.

### KV cache
<!-- scene: attn 3-5; world shot:v3_attention_kv -->

The keys and values of earlier tokens never change, so the model stores them instead of recomputing them. This store is the **KV cache**. Each layer has 256 rows, one per position in the conversation, and each row holds one key and one value. Each row is a memory cell made of two deciders:

- **write**: while a write pulse is on, it copies a new value in
- **hold**: it feeds the value back to itself, so the value stays

When the current token's key and value are ready, a write pulse stores them in that token's row. They stay there for the rest of the conversation.

![Attention scores against the KV cache](assets/drawings/attention-a1.svg)

### Scoring earlier tokens
<!-- scene: attn 6-9 -->

Attention has to decide how much the current token should take from each earlier one. It does this with a **score** for each earlier token: the query ("what am I looking for?") times that token's key ("what do I contain?").

- **query**: one wire carries the current token's query along all 256 rows of the KV cache

- **each row computes its score**: each row has an arithmetic combinator beside it, set to `each × each`. It reads the query from that wire and the row's key from its memory cell, multiplies them number by number, and adds the products into one number: that row's score

- **empty rows are dropped**: rows for tokens that haven't been read yet hold nothing, so a decider removes it

- **the largest score**: a selector combinator set to select max picks the highest score (best match)

### Softmax
<!-- scene: attn 10-13; world shot:v3_softmax -->

**Softmax** turns the scores into a probability distribution (∑ 1). These are the **attention weights**: how much the current token weighs previous token. Each weight is <span class="frac"><span>e<sup>score</sup></span><span>Σ e<sup>score</sup></span></span>, where Σ adds up over all **previous** tokens.

Factorio *unfortunately* has no exp so:

- **shift**: the largest score is subtracted from every score, so the best match becomes 0 and the rest are negative

- **staircase**: Factorio has no e<sup>x</sup>, so its *done* with decider combinators:
- the curve e<sup>x</sup> is cut into 47 small steps, each with a start (score) and a height. Each decider holds one step: if the score is past that step's start, it sends out the step's height

- one wire adds up the heights sent, so the total is the height of the curve at that score: e<sup>score</sup>

- this total is called the token's **e: **a whole number (0 - 1,024) where the best match gets 1,024 (1.0), and a worse score gets a smaller e

- **normalize**: all the e values (how strongly each earlier token matches the query) are added up into one total, Z. Dividing each e by Z gives that token's attention weight, and since every e is divided by the same total, the weights sum to 1

![Softmax built from a staircase of deciders](assets/drawings/attention-a2.svg)

### Attention weights example
<!-- scene: widget attention -->

These are the weights softmax gives for "TELL ME A JOKE", in head 3 of layer 3. Each row is a token, each column an earlier token, and darker = more weight. Each row adds up to 1.

- each token puts almost all its weight on "<", the start of the turn

- **at ">"**, where the reply starts: about half the weight goes to TELL and JOKE

- **in the reply**: each word looks mostly at one earlier word of the reply. THE and BELT look at DID; TI, RED and ! look at WAS

Because each row must add up to 1, a head always puts its weight somewhere. While reading the question, this head has nothing to take, so it puts its weight on "<".

<!-- widget:attention -->

### Weighted values
<!-- scene: attn 14-16 -->

Softmax gives each earlier token a weight, but a weight alone carries no information. What a token passes on is its **value** (from query, key and value). So attention adds up the earlier tokens' values, each scaled by its weight, and that weighted average is attention's output. In Factorio:

- **multiply**: beside every cached value are 8 combinators. Each multiplies the value by its token's weight scaling earlier token's values by how well that token matched

- **add**: the scaled values all go onto one wire, which adds them into one sum per head

- **divide**: division by the sum of the weights turns the sum into a weighted average.

Each head gives 36 numbers (x8 heads for 288). The **output projection**, another 288-neuron matrix, mixes these 288 numbers into one new vector. That vector is added to the residual stream, so it now carries what the token took from the earlier tokens (attention stuff).

### attention overview
<!-- scene: attn 17-19 -->

![Layer 1's attention grid: one row per context position, KV-cache memory cells and score combinators](assets/shots/v3_attention_kv.jpg)

![Layer 1's softmax: a selector for the max, then a staircase of deciders that approximates exp](assets/shots/v3_softmax.jpg)

### integer attention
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

- **Square and add.** A shift right by 4 makes the numbers 16 times smaller, so the sum of their squares stays under the game's limit of about 2.1 billion. Then `each ^ 2` squares them and adds them up.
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

A final RMSNorm, then the **output head**: 768 neurons, one per token, each writing its score (its **logit**) onto that token's own signal. All 768 scores go onto one wire.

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

The model answering "DO YOU LIKE IRON?" at normal game speed, from the moment the prompt is in. A new token appears about every 4.8 seconds, often a full word.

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

### The controller
<!-- scene: world shot:v3_controller -->

The combinators never stop computing, so something has to say when a step is done. That is the controller, the small block beside the keyboard. Switching RESET off starts it. It counts the ticks of each step from 0 to 286, and at tick 286 it locks in the chosen token: the token goes to the screen, becomes the next input, and the next step begins. It stops when the model writes `<`, the end of its answer, or when the screen is nearly full.

![The controller: clock, phase counter, position and token registers](assets/shots/v3_controller.jpg)
---

## 11. Building 100,000 entities

### Generated, then pasted
<!-- scene: world shot:v3_layer0 -->

The circuit is generated by a Python program, placed in a test world by a Lua script that only places entities and never computes, and exported as an ordinary blueprint.

![One full transformer layer](assets/shots/v3_layer0.jpg)

### Power and wires
<!-- scene: world shot:v3_power_lanes -->

The build is columns of blocks with 2-tile lanes between them. **1,807 substations** at the lane crossings power the 74,037 combinators that draw power, 1 kW each: about **74 MW**, the output of about 82 steam engines. (In the save, a map-editor power source supplies it.)

A combinator wire reaches about 9 tiles, so each net (the entities on one wire) is joined by the shortest set of wires, and **1,436 big electric poles** in the lanes relay the nets that span too far. That's **205,349 wires** in all.

![Power and relays: substations at the lane crossings, big poles carrying long wires](assets/shots/v3_power_lanes.jpg)

### Where it all goes
<!-- scene: world shot:v3_section; chart v3_params_by_part -->

The KV cache and score grid are 45% of the entities but hold no weights: they are memory and scoring, built once per position. The MLP is the reverse: 23% of the entities, 63% of the weights.

![Where the 8,483,616 parameters go](assets/charts/v3_params_by_part.svg)

### Speed
<!-- scene: chart ups_bench -->

The game normally runs at 60 updates per second (UPS). The chart measures test blocks of neurons whose inputs change every tick: about **1.5 ns per signal-multiply per tick** on an M5 MacBook. At that rate the GPT's weights would allow about 79 updates per second if every input changed every tick. Most inputs sit still on most ticks, because the token's numbers sweep through the layers once per step. With the speed limit lifted, the save runs at 144 to 168 updates per second on the same Mac while the GPT answers, so at the normal 60 it keeps up with room to spare.

![Benchmark: game speed vs signal-multiplies per tick, with the GPT marked](assets/charts/ups_bench.svg)

---

## 12. Training the model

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

## 13. Verification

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

Asked "DO YOU LIKE IRON?", the game's screen reads "YES! IRON PLATES ARE MY FAVORITE THING.", matching the reference letter for letter. The integer reference (`intsim.py`) is 167 lines of NumPy, and each operation mirrors one combinator: int32 wraparound, truncating division and arithmetic shifts, in the circuit's order.

---

## 14. It can learn inside the game, for a while

### A model that trains itself
<!-- scene: world shot:trainer_full -->

A second, much smaller build also does its own training: forward pass, loss, backpropagation and gradient descent, all in combinators. It uses plain SGD (stochastic gradient descent): after each word, every weight takes one small step against its gradient. A bank of constant combinators holds 40 Factorio words ("IRON", "COPPER", "STEEL", "PIPE"…). A one-layer version of the GPT, with **3,040 parameters**, trains on one word per step to predict each next letter.

![The trainer: weight memory, forward and backward passes, and a display row](assets/shots/trainer_full.jpg)

### One step of gradient descent
<!-- scene: trainer 0-4 -->

The weights are stored in memory cells so they can change. The forward pass runs over all 8 letter positions at once. The error is the predicted probabilities minus the one-hot of the right letter; backprop carries it through the output layer, the MLP and attention, and each matrix gets its gradient as an outer product, one combinator per row. Every 63 ticks, an update pulse adds −gradient / 2<sup>k</sup> to every weight. After 100 steps, all 3,040 weights equal the integer reference exactly.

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

