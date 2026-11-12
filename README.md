<img src="assets/icon.svg" width="64" height="64" alt="">

# FactorioGPT

A GPT-style transformer built only from **vanilla Factorio combinators**: base game, no mods, no Space Age.
It chats with a real **BPE tokenizer** like production LLMs, and a second, smaller build **trains itself inside the game** with backpropagation and SGD.

| Build | Params | Entities | Reply speed (60 UPS) | Status |
|---|---|---|---|---|
| **v0** (proof) | 17K | 2.2K | ~1 char/s | character-level; matches the integer simulator bit-for-bit |
| **v1** (chat) | 1.0M | 22.2K | ~0.9 s/char | 768-token BPE tokenizer, 4 layers |
| **trainer** (in-game learning) | 3K | 9.4K | ~1 SGD step/s | learns Factorio words from a ROM |
| **v3** (scale-up) | **8.48M** | **100.1K** | ~1.6 s/char | 768-token BPE tokenizer, 8 layers; bigger than the previous 6.4M-param Factorio GPT, base game only |

The first chat builds were character-level (v1: 815K params, v3: 8.07M). Their blueprints are kept as
`blueprints/factoriogpt_v1.txt` / `factoriogpt_v3.txt` (v3 is gitignored for size).

**Tokenizer vs characters** (same data, same training budget, loss per character on the same validation chats):

| | Characters | BPE tokens | Whole reply, "DO YOU LIKE IRON?" |
|---|---|---|---|
| v1 | 0.617 | **0.535** | |
| v3 | 0.516 | **0.455** | 322 s → **139 s** at normal game speed |

Sample replies (v3):
```
<HI>                 HI THERE! WANT TO TALK ABOUT BELTS?
<WHAT IS YOUR NAME?> I AM FACTO! A ROBOT MADE OF WIRES.
<DO YOU LIKE IRON?>  YES! IRON PLATES ARE MY FAVORITE THING.
<TELL ME A JOKE>     WHY DID THE BELT STOP? IT WAS TIRED!
<I AM SAD>           OH NO. I AM HERE WITH YOU.
<WHAT DO YOU THINK OF TRAINS?> TRAINS AND TRAINS. CHOO CHOO!
```

**Write-up:** `site/index.html` (interactive) and `site/factoriogpt.md` (blog post), with in-game screenshots, videos and charts.

## Verification

Every build is checked against a bit-exact integer simulator (`fgpt/intsim.py`, `fgpt/trainsim.py`):

- **v0, v1, v3:** the in-game screen matches the simulator character for character, including after pasting the exported blueprint into a fresh world. This holds for the character-level builds and the tokenizer builds, including the "screen full" stop.
- **Trainer:** after 100 SGD steps in-game, all ~3,000 weights equal the integer reference exactly, including after pasting the blueprint into a fresh world.

## Where things are in the test world (`harness/server/data/saves/main.zip`)

All builds are on Nauvis. The world runs in peaceful mode with enemy expansion off.

| Build | Location |
|---|---|
| one-neuron demo | around (30, 2) |
| v0 | x 46..170, y 2..96 |
| v1 | x -293..215, y 132..350 (keyboard top-left, screen at the bottom) |
| trainer | x -290..-30, y 380..650 |
| v3 | x -895..523, y 768..1162 (south of the trainer; site cleared, water landfilled, refined concrete) |

## Using the chat builds

1. Paste the blueprint from `blueprints/` and power the substation grid (the test world uses an editor energy interface).
2. **Hold RESET:** turn ON the constant combinator at the far left of the keyboard row.
3. **Type:** in each keyboard constant combinator after RESET, set one letter signal with value 1. Use A–Z, 0–9, `.` `?` `!`, and the horizontal-line shape for a space. Fill the slots left to right.
4. **Release RESET:** turn it OFF. The prompt appears on the display-panel screen, followed by FACTO's reply: one character at a time on v0, one token (about 3 letters) at a time on v1 and v3.

## How it works

- **Vectors are wires.** Each of the 1,210 distinct signals is one dimension. One arithmetic combinator set to `each × each → one signal` computes a whole dot product, so each neuron costs one combinator plus one constant combinator for its weight row.
- **Numbers are integers.** Weights are int8 with power-of-two scales and activations are Q.8 fixed point. Softmax uses an exp lookup table and RMSNorm a 1/√x table, both built from banks of deciders. The models are trained in PyTorch with quantization-aware training that mirrors the circuit exactly.
- **Controller.** A selector combinator reads the game tick. Each character takes a fixed number of ticks, and a commit pulse latches the next token and advances the position. The KV cache is memory cells (two deciders each) written once per layer per token.
- **Tokenizer.** v1 and v3 use a 768-token BPE vocabulary trained on the bot's replies (`fgpt/tokenizer.py`). The 42 characters are tokens too, so the prompt is still typed one letter per key. Each token is a signal. A detokenizer looks up the committed token's letters in 8 ROM constant combinators, and a character cursor `CUR` sends letter codes over a bus to screen cells `CUR..CUR+7`. Each display panel shows the letter whose code it holds. Argmax ties are impossible: logits are shifted left 10 bits plus a unique per-token offset.
- **In-game training.** Weights live in memory cells. The forward pass, softmax cross-entropy gradient, backward pass (including attention) and outer-product weight gradients are all unrolled over 8 positions. Once per step a pulse adds `grad / -2^k` into every weight cell.

## Repository

| Path | What |
|---|---|
| `fgpt/spec.py`, `fgpt/luts.py`, `fgpt/fixed.py` | configs, signal mapping, lookup tables, exact game integer math |
| `fgpt/intsim.py` | bit-exact integer reference of the chat circuit |
| `fgpt/tokenizer.py`, `fgpt/tokens_768.json` | BPE tokenizer and its 768-token vocabulary |
| `fgpt/trainsim.py` | bit-exact integer reference of in-game training |
| `fgpt/circuit.py` | netlist, block/lane layout, power grid, wire routing with big-pole relays |
| `fgpt/gpt_circuit.py`, `fgpt/train_circuit.py` | circuit generators |
| `train/` | dataset generation (Claude Batches API), PyTorch model, QAT training (runs on CUDA, MPS or CPU; the tokenizer builds were trained on one H100 in about 5 minutes) |
| `harness/` | headless test server, RCON, build/drive/verify scripts (`test_gpt.py`, `paste_test.py`, `deploy_build.py`), MCP connector (`factorio_mcp.py`) |
| `notes/game_facts.md` | measured combinator behavior (Factorio 2.1.24) |
| `PLAN.md` | the full plan |
