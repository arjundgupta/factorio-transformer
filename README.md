<img src="assets/icon.svg" width="64" height="64" alt="">

# FactorioGPT

A GPT-style transformer built only from **vanilla Factorio combinators**: base game, no mods, no Space Age.
It chats, and a second, smaller build **trains itself inside the game** with backpropagation and SGD.

| Build | Params | Entities | Speed (60 UPS) | Status |
|---|---|---|---|---|
| **v0** (proof) | 17K | 2.2K | ~1 char/s | matches the integer simulator bit-for-bit |
| **v1** (chat, headline) | 815K | 19.6K | ~2.5 s/char | trained on 65K synthetic chats |
| **trainer** (in-game learning) | 3K | 9.4K | ~1 SGD step/s | learns Factorio words from a ROM |
| **v3** (scale-up) | **8.07M** | **96.4K** | ~4.6 s/char (runs at ~200 UPS) | bigger than the previous 6.4M-param Factorio GPT, base game only |

Sample replies (v1 / v3 are similar; v3 has lower loss, 0.52 vs 0.67):
```
<HI>                 HI THERE! WANT TO TALK ABOUT BELTS?
<WHAT IS YOUR NAME?> I AM FACTO! A ROBOT MADE OF WIRES.
<DO YOU LIKE IRON?>  YES! IRON PLATES ARE MY FAVORITE THING EVER.
<TELL ME A JOKE>     WHY DID THE BELT STOP? IT WAS TIRED!
<I AM SAD>           OH NO. I WILL BLINK A LAMP FOR YOU.
```

## Verification

Every build is checked against a bit-exact integer simulator (`fgpt/intsim.py`, `fgpt/trainsim.py`):

- **v0, v1, v3:** the in-game screen matches the simulator character for character, including after pasting the exported blueprint into a fresh world (v3: 96,352 entities from a 78.6 MB string).
- **Trainer:** after 100 SGD steps in-game, all ~3,000 weights equal the integer reference exactly, including after pasting the blueprint into a fresh world.

## Where things are in the test world (`harness/server/data/saves/main.zip`)

All builds are on Nauvis. The world runs in peaceful mode with enemy expansion off.

| Build | Location |
|---|---|
| one-neuron demo | around (30, 2) |
| v0 | x 46..170, y 2..96 |
| v1 | x -290..202, y 132..330 (keyboard top-left, screen at the bottom) |
| trainer | x -290..-30, y 380..650 |
| v3 | x -896..510, y 768..1131 (south of the trainer; site cleared, water landfilled, refined concrete) |

## Using the chat builds (v0 / v1)

1. Paste the blueprint from `blueprints/` and power the substation grid (the test world uses an editor energy interface).
2. **Hold RESET:** turn ON the constant combinator at the far left of the keyboard row.
3. **Type:** in each keyboard constant combinator after RESET, set one letter signal with value 1. Use A–Z, 0–9, `.` `?` `!`, and the horizontal-line shape for a space. Fill the slots left to right.
4. **Release RESET:** turn it OFF. The prompt appears on the display-panel screen, followed by FACTO's reply, one character at a time.

## How it works

- **Vectors are wires.** Each of the 1,210 distinct signals is one dimension. One arithmetic combinator set to `each × each → one signal` computes a whole dot product, so each neuron costs one combinator plus one constant combinator for its weight row.
- **Numbers are integers.** Weights are int8 with power-of-two scales and activations are Q.8 fixed point. Softmax uses an exp lookup table and RMSNorm a 1/√x table, both built from banks of deciders. The models are trained in PyTorch with quantization-aware training that mirrors the circuit exactly.
- **Controller.** A selector combinator reads the game tick. Each character takes a fixed number of ticks, and a commit pulse latches the next token and advances the position. The KV cache is memory cells (two deciders each) written once per layer per token.
- **In-game training.** Weights live in memory cells. The forward pass, softmax cross-entropy gradient, backward pass (including attention) and outer-product weight gradients are all unrolled over 8 positions. Once per step a pulse adds `grad / -2^k` into every weight cell.

## Repository

| Path | What |
|---|---|
| `fgpt/spec.py`, `fgpt/luts.py`, `fgpt/fixed.py` | configs, signal mapping, lookup tables, exact game integer math |
| `fgpt/intsim.py` | bit-exact integer reference of the chat circuit |
| `fgpt/trainsim.py` | bit-exact integer reference of in-game training |
| `fgpt/circuit.py` | netlist, block/lane layout, power grid, wire routing with big-pole relays |
| `fgpt/gpt_circuit.py`, `fgpt/train_circuit.py` | circuit generators |
| `train/` | dataset generation (Claude Batches API), PyTorch model, QAT training |
| `harness/` | headless test server, RCON, build/drive/verify scripts, MCP connector (`factorio_mcp.py`) |
| `notes/game_facts.md` | measured combinator behavior (Factorio 2.1.24) |
| `PLAN.md` | the full plan |
