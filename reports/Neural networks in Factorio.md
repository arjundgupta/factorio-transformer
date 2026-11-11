# Vanilla combinators already run a GPT

**Yes, it is possible, and someone has already built one.** RomOSTiny's **factorio-transformer** (v1.0, released 2026-10-04) is a 6.4M-parameter, 8-layer, decoder-only character-level GPT that you can chat with in game. It runs on about 105K vanilla Factorio 2.0 + Space Age entities at **about 7 seconds per character** at 60 UPS ([GitHub](https://github.com/RomOSTiny/factorio-transformer); [HOW_TO_USE](https://github.com/RomOSTiny/factorio-transformer/blob/main/HOW_TO_USE.md)). The model is trained offline and the game does inference only. An offline script generates the circuit. No mods are used, and Lua is only needed for an optional teleport command. Factorio suits this far better than Minecraft. A single wire carries a whole vector of signals, and one combinator can process all of them in one tick. CraftGPT, a 5M-parameter model in redstone, would take roughly **9–10 years per reply** at vanilla tick rate ([GitHub](https://github.com/sammyuri/craftgpt)). The main limits are distinct-signal width, int32 fixed-point precision, tick latency and UPS. To build your own, start with a **~14K-parameter model**, check it against a bit-exact Python simulator, then scale up. Stand out from RomOSTiny with base-game-only support, an open generator, sampling, and possibly in-game training.

## Conflicts in the notes, resolved

| Conflict | Resolution |
|---|---|
| One note says no Factorio transformer exists; two notes found RomOSTiny | **RomOSTiny's build exists.** Its repo, release and `model.py` were read directly ([model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)). The note that found nothing simply missed it. |
| YouTube Short "A neural network in Factorio!" by "Under an AI" | The channel is an aggregator that started in Sept 2026. It reposted RomOSTiny's work one day after the release, and its description matches the repo's numbers ([YouTube](https://www.youtube.com/shorts/3ONNl0KVuA4)). |
| Can an arithmetic combinator multiply `each[red] * each[green]`? | The wiki says "up to one operand can be Each" ([Wiki](https://wiki.factorio.com/Arithmetic_combinator)). A forum post says 2.0 added each-op-each ([Forum](https://forums.factorio.com/viewtopic.php?p=605070)), and RomOSTiny's build apparently relies on it. **Unresolved. Test it in game first.** There is a fallback (squares trick) if it fails. |
| MNIST build author: "MrTrupen" vs "u/Reikling" | Both notes point to the same Reddit post, 1jzlin2 (Apr 2025). The r/Factorio X account credits @MrTrupen ([X](https://x.com/FactorioR/status/1913481954684477570)). The model is about 950 parameters with 25-pixel input and over 92% accuracy ([Reddit mirror](https://redlib.hbubli.cc/r/factorio/comments/1jzlin2/neural_network_in_factorio_handwritten_digit/mn75652)). |
| Virtual signal count: 177/241 vs 102/172 | The wiki pages disagree ([Circuit network](https://wiki.factorio.com/Circuit_network); [Tutorial](https://wiki.factorio.com/Tutorial:Combinator_tutorial)). Treat both as approximate and count signals in game. |
| RomOSTiny entity counts (53.6K arithmetic, 18.7K decider, 18.9K constant combinators) | These come from a search snippet of an older README that has since been removed. The YouTube description ("~105,000 combinators") roughly supports the total. |

## What already exists

| Build | Platform | Model | Speed | Notes |
|---|---|---|---|---|
| **factorio-transformer** (RomOSTiny, Oct 2026) | Factorio 2.0 + Space Age | 6.4M params, 8 layers, 8 heads, d=256, FFN 1024, 256-char context, 37-char vocab, greedy decoding | ~7 s/char | Generator **not published**. The save, the integer Python reference, the weights and the training data are published ([repo](https://github.com/RomOSTiny/factorio-transformer)) |
| Gomoku CNN (deep_remi, 2022) | Factorio 1.1 | Small 3×3 conv net, AlphaZero-style training | Runs just over 50 FPS | Script converted the trained net into a blueprint of about 5 MB ([Forum](https://forums.factorio.com/viewtopic.php?t=101934)) |
| MNIST MLP (Apr 2025) | Factorio 2.0 (likely) | ~950 params | n/a | PyTorch weights exported as constant combinators in blueprint JSON |
| CraftGPT (sammyuri, 2025) | Minecraft redstone | 5.09M params, 6 layers, d=240, 1,920-token vocab, 64-token context | ~2 h per reply at 40,000× (MCHPRS server) | 1.54M views; bit-exact `emulator.py` published ([YouTube](https://www.youtube.com/watch?v=VaeI9YgE1o8); [GitHub](https://github.com/sammyuri/craftgpt)) |
| Green Code Scratch NN (Jan 2026) | Scratch | ~1K-param MLP, zeros vs ones | n/a | Verified against NumPy first, then **trained inside Scratch** ([YouTube](https://www.youtube.com/watch?v=5COUxxTRcL0)) |
| Transformer in Desmos (Oct 2026) | Desmos | 105K params, 2 layers; a second 1-layer model **trains in-Desmos** | ~5 char/s | Shows that in-medium training of a tiny transformer is achievable ([GitHub](https://github.com/oneKn8/transformer-in-desmos)) |

**Nobody has trained a neural network on Factorio combinators.** Every Factorio build found is inference-only.

## How a GPT maps onto combinators

Every serious build follows the same pipeline. Train in PyTorch, quantize to integers, then have a script emit a blueprint with the weights stored in constant combinators.

| Transformer piece | Vanilla combinator implementation |
|---|---|
| Vectors | One wire carries a whole vector, one signal per dimension. **Addition and residuals are free** because joined wires sum their signals ([Wiki](https://wiki.factorio.com/Circuit_network)) |
| Matrix-vector product | Weight rows in constant combinators. One `each × each → single signal` arithmetic combinator per output neuron gives a dot product in 1 tick. Rescale with `/1000` |
| Fixed point | Weights `round(w*1000)`, LayerNorm params `×100`. Division truncates toward zero ([model.py](https://github.com/RomOSTiny/factorio-transformer/blob/main/model/model.py)) |
| ReLU (use it instead of GELU) | One decider: `Each > 0 → Each` |
| exp in softmax | Subtract the row max, then a **bank of ~200 threshold deciders** whose constant outputs sum to a step function, then divide by the sum |
| max / argmax | Selector combinator, sort descending, index 0 ([Wiki](https://wiki.factorio.com/Selector_combinator)) |
| LayerNorm | Integer variance, then a 4-iteration Newton integer square root (RMSNorm is cheaper) |
| KV cache | Memory cells (deciders looped onto themselves), each holding a whole vector, written by a position-gated decider |
| Input / output | Constant combinators as the keyboard plus a SEND toggle; a lamp matrix or display panels (up to 100 messages) for output ([Display panel](https://wiki.factorio.com/Display_panel)) |

On the "no Lua" question, a generator that only emits a blueprint is **the accepted community norm**: the gomoku, MNIST and RomOSTiny builds all did it. Lua is needed only to automate placing and reading circuits during testing. Keep that Lua in a throwaway CI save so the build you ship stays pure.

## Limits that set the ceiling

| Limit | Impact |
|---|---|
| **Distinct signals per wire** | Caps vocabulary, FFN width and context per wire. Width 1024 is proven with Space Age, possibly because quality variants multiply the signal IDs; this is unconfirmed. The base game likely gives **fewer than 1024**, so wide vectors must be split across wires |
| **int32 with silent wraparound** | Keep scale × fan-in below 2^31 in every accumulator. Use quantization-aware training |
| **Tick latency** (1 tick per combinator, 60 ticks/s) | Generation goes one token at a time, so depth matters. At 6.4M params it takes ~420 ticks per character |
| **UPS** | ~105K entities reportedly runs at 60 UPS on a Ryzen 5 5600. Beyond that is unmeasured; check with `--benchmark` ([Wiki](https://wiki.factorio.com/command_line_parameters)) |
| **Blueprint size** | A 5 MB blueprint already strains the game UI. Split large builds into a blueprint book |
| **Undocumented specs** | Signals per constant combinator, selector tie-break order, divide-by-zero behavior, and whether Factorio 2.1 changes wiring |

## Recommended build plan

**Starter model (about 14K params):** 1 layer, d_model 32, 2 heads (head dim 16), FFN 128, ReLU, RMSNorm, 32-character context, ~32-character vocab, tied embeddings, greedy argmax. Every vector stays at 128 wide or less, so it fits the base game. Estimated cost is **~300–1,500 combinators and roughly 1 token per second**. These are first-principles estimates. For a first test of the pipeline, a SNES-GPT-sized model (4K params, d=16, context 8, generates names) is enough ([snes-gpt](https://github.com/vabruzzo/snes-gpt)).

1. **Verify primitives in the map editor.** Check `each[red]*each[green]`, constant outputs on Each deciders, the usable signal count S, constant-combinator capacity, and selector tie-breaks.
2. **Train in PyTorch** with integer-friendly choices: ReLU, RMSNorm, no biases, 1/√d folded into Wq, and quantization-aware training to int8 weights in ×1000 fixed point. Tune the exp lookup range: a C64 transformer showed that a bad score shift makes attention near-uniform ([summary](https://aitoolly.com/ai-news/article/2026-04-21-soul-player-c64-implementing-a-real-25000-parameter-transformer-on-a-1-mhz-commodore-64)).
3. **Write a bit-exact integer simulator** that models int32 wraparound, truncating division and 1-tick latency, like CraftGPT's `emulator.py` and RomOSTiny's `model.py`.
4. **Write the generator** with factorio-draftsman 4.x, which supports the 2.0 and 2.1 formats ([repo](https://github.com/redruin1/factorio-draftsman)). Emit raw JSON for diffable debugging. Build reusable layer macros: matvec, norm, softmax, KV cell, argmax, controller.
5. **Test in a sandbox** layer by layer against the simulator, then run `--benchmark` to measure UPS.
6. **Scale up** in steps: 4K → 14K → ~100K params (2 layers, d=64, context 64, estimated 3–8K combinators, ~2–4 s/token) → 1M+.

### How to differentiate from RomOSTiny

| Angle | Why it is new |
|---|---|
| **Base game only, Factorio 2.1** | RomOSTiny requires Space Age, for reasons not stated |
| **Open-source generator + simulator** | RomOSTiny's generator is unpublished, so nobody can reproduce or remix the build |
| **In-game training** (stretch goal, tiny 1-layer model) | No Factorio precedent exists. Desmos and Scratch have done in-medium training |
| **Sampling and a subword vocabulary** | RomOSTiny uses greedy decoding over 37 characters. CraftGPT used top-k sampling with an LFSR and a 1,920-token vocabulary |
| **Visible internals** | Lamp heatmaps of attention and activations make the circuit readable on camera |
| **Green Code-style ladder video** | Show PyTorch → simulator → combinators, plus on-screen figures for parameters, combinators, ticks per token and "years in Minecraft" |

## Conclusion

The question is no longer whether this can be done, because it has been done. Factorio's vector-per-wire model makes transformers cheap to wire. The hard parts are softmax, normalization, KV-cache control and the generator itself. The defensible novelty is openness, a base-game build, and especially in-game training. The fastest credible path is to start with a 14K-parameter model, make the bit-exact simulator the source of truth, and scale only after the in-game output matches it.
