<img src="assets/icon.svg" width="64" height="64" alt="">

# FactorioGPT

A GPT-style transformer built only from **vanilla Factorio combinators**: base game, no mods, no Space Age.
It chats, and a second, smaller build **trains itself inside the game** with backpropagation and SGD.

| Build | Params | Entities | Speed (60 UPS) | Status |
|---|---|---|---|---|
| **v0** (proof) | 17K | 2.2K | ~1 char/s | matches the integer simulator bit-for-bit |
| **v1** (chat, headline) | 815K | 19.6K | ~2.5 s/char | trained on 65K synthetic chats |
| **trainer** (in-game learning) | 3K | 9.4K | ~1 SGD step/s | learns Factorio words from a ROM |

Sample replies from v1:
```
<HI>                 HI THERE! WANT TO TALK ABOUT BELTS?
<WHAT IS YOUR NAME?> I AM FACTO! A ROBOT MADE OF WIRES.
<DO YOU LIKE IRON?>  YES! IRON PLATES ARE MY FAVORITE THING EVER.
<TELL ME A JOKE>     WHY DID THE BELT STOP? IT WAS TIRED!
<I AM SAD>           OH NO. I WILL BLINK A LAMP FOR YOU.
```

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
