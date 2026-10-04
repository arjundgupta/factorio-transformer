# Neural Networks and Language Models Built Inside Other Games and Unusual Platforms (techniques that transfer to Factorio)

Scope note: the coordinator later asked me to put transformer builds first (CraftGPT and other LLMs running in games or on unusual hardware), with exact architecture numbers and how each one handled softmax, LayerNorm, attention, the KV cache, quantization, tokenization, training and weight export. Most of the CraftGPT internals below come from reading the primary source, `emulator.py` in sammyuri's repo. That file is a bit-exact Python emulator of the redstone build, which the README tells you to try before running the real thing in-game. Anything I worked out from that code, rather than read in a statement, is marked as an inference.

## Q1: CraftGPT (sammyuri) and other Minecraft LLM / neural-net builds: architecture, quantization, data, size, speed, simulator, and how they were built

### Takeaway
CraftGPT is a GPT-2-style decoder: 6 layers, d_model 240, 5 heads of 48 dimensions, MLP 240→960→240 with ReLU, 1,920-token vocabulary, 64-token context, 5,087,280 parameters. There are no biases and no LayerNorm beta. Most weights are a custom 8-bit log-like format, embeddings are 18-bit, LayerNorm gains are 24-bit, activations are 24-bit fixed point, and Q/K/V are FP16-like inside attention. Softmax uses a 1,024-entry exp lookup table and a single division. The model was trained in Python on TinyChat and the quantized weights were written into hundreds of separate redstone ROM sections. The build is 1020×260×1656 blocks (about 439M blocks). One response takes about 2 hours on MCHPRS at about 40,000× speed, versus an estimated 10+ years at vanilla tick rate. Other Minecraft NN builds are mostly MNIST MLPs or CNNs. Those used command blocks or datapacks, or stochastic or analog redstone tricks.

### Cited Findings

**CraftGPT: official numbers (video description, uploaded 2025-09-28)**
- Video "I built ChatGPT with Minecraft redstone!" by sammyuri. Uploaded 2025-09-28, 213 seconds long, about 1.54M views when I fetched it on 2026-11-10 (from the YouTube page metadata) — [YouTube](https://www.youtube.com/watch?v=VaeI9YgE1o8)
- Description, verbatim: "I built a small language model in Minecraft using no command blocks or datapacks! The model has 5,087,280 parameters, trained in Python on the TinyChat dataset of basic English conversations. It has an embedding dimension of 240, vocabulary of 1920 tokens, and consists of 6 layers. The context window size is 64 tokens… Most weights were quantized to 8 bits, although the embedding and LayerNorm weights are stored at 18 and 24 bits respectively. The quantized weights are linked below; they are split into hundreds of files corresponding to the separate sections of ROM in the build." — [YouTube](https://www.youtube.com/watch?v=VaeI9YgE1o8)
- "The build occupies a volume of 1020x260x1656 blocks." The Distant Horizons mod was used to film the whole build. "It can produce a response in about 2 hours when the tick rate is increased using MCHPRS … to about 40,000x speed." — [YouTube](https://www.youtube.com/watch?v=VaeI9YgE1o8)
- The training dataset is TinyChat (starhopp3r/TinyChat on Hugging Face) — [GitHub README](https://github.com/sammyuri/craftgpt)
- README: the model is "very prone to going off topic, producing responses that are not grammatically correct, or simply outputting garbage", and "the conversations in the showcase video show the model at its best" — [GitHub](https://github.com/sammyuri/craftgpt)
- README: vanilla "could take upwards of 10 years to generate a response without increasing the tick rate"; "Even with MCHPRS it can still take hours". Running it needs ≥32GB RAM, ideally 64GB or more. MCHPRS plot scale is set to 7, on MC 1.20.4. `/rp c -io` compiles the redstone (about 10 minutes); the `-io` flag means only input/output block updates are sent to the player. After that, `/rtps unlimited` and `/wsr 1`. A progress bar shows progress on the current token and a binary counter shows tokens processed. There is no reset or backspace button — [GitHub](https://github.com/sammyuri/craftgpt)
- A Hacker News commenter estimated "just over 9 years" per response at the normal redstone tick rate (as reported secondhand by Decrypt) — [Decrypt](https://decrypt.co/341930/someone-built-working-ai-chatbot-inside-minecraft)
- The Register gives the same numbers: 5,087,280 parameters, 1,920 vocab, 6 layers, 64 context, 1,020×260×1,656 — [The Register](https://www.theregister.com/2025/10/02/minecraft_ai_chatbot/). Tom's Hardware headlines it as a "5 million parameter" model made with "439 million blocks" — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/famed-gamer-creates-working-5-million-parameter-chatgpt-ai-model-in-minecraft-made-with-438-million-blocks-ai-trained-to-hold-conversations-working-model-runs-inference-in-the-game)
- Conflict: one aggregator headline calls it a "500-Million-Parameter ChatGPT Clone". That is wrong; the primary source says 5,087,280 — [besthub.dev](https://www.besthub.dev/articles/how-a-500-million-parameter-chatgpt-clone-runs-inside-minecraft-s-redstone-36b3d904a752) vs [YouTube](https://www.youtube.com/watch?v=VaeI9YgE1o8)

**CraftGPT internals: read directly from `emulator.py`** (all from [github.com/sammyuri/craftgpt/emulator.py](https://github.com/sammyuri/craftgpt))
- Constants: `LAYERS = 6`, `HEADS = 5`, `MLP_SCALE = 4`, `EMBED_SIZE = 240`, `HEAD_SIZE = 48`, `VOCAB_SIZE = 1920`, `OUTPUT_SIZE = 8`, `FIXED_POINT_SIZE = 24`, `MATMUL_FIXED_POINT = 18`, `MATMUL_EXTRA_PRECISION = 4`.
- Parameter count check: 6 blocks × (4·240² attention + 2·4·240² MLP) = 4,147,200. Add wte 1920×240 = 460,800, wpe 64×240 = 15,360, a separate untied lm_head 1920×240 = 460,800, and 13 LayerNorm gain vectors × 240 = 3,120. The total is **5,087,280**, which matches the official figure exactly. So the model has **no biases anywhere and no LayerNorm beta**. My own arithmetic from the emulator's shapes.
- **Activations:** 24-bit two's-complement fixed point, masked with `& FIXED_POINT_MASK` after every add (wraparound arithmetic). The MatMul input is sign-extended to 28 bits (24 + 4 extra precision bits) for each product.
- **8-bit weight format (custom, non-uniform, roughly logarithmic):** 1 sign bit plus a 7-bit code. The code decodes to `(neg, shift, big, small)` and the product is `(x·big >> shift) + (x·small >> (shift+3))`, so each multiply is two 3-bit multiplies plus shifts. When I decoded the code ranges, the magnitudes fall into five bands, each finer near zero (in units of the activation scale):
  - codes 0–63: 0 to 0.0308, step 1/2048
  - codes 64–95: 0.031 to 0.062, step 1/1024
  - codes 96–111: 0.0625 to 0.121, step 1/256
  - codes 112–119: 0.125 to 0.234, step 1/64
  - codes 120–127: 0.25 to 0.469, step 1/32

  It works like a tiny floating-point format, with more resolution for small weights.
- **Embeddings:** wte and wpe are stored as 3-byte values, sign-extended from bit 17 (18-bit). The positional embedding is learned, and the code asserts `0 <= pos < 64`. wte is split across 60 files of 32 tokens each, and wpe across 2 files of 32 positions.
- **Weight ROM layout:** each attention, MLP or lm_head ROM file is 9,600 bytes (40 rows × 240). Each block has 24 attention files and 48 MLP files, and lm_head has 48 files. Rows are interleaved even/odd across the 24 files.
- **MLP activation:** plain **ReLU** on the up-projection (MatMul with `relu=True`, which zeros negative results), not GELU.
- **LayerNorm (all integer):**
  - Mean: sum all 240 values, then multiply by the constant `2^32/240` and shift right 32. This is a reciprocal-multiply instead of a divide.
  - Variance: a 48-bit sum of squares of (x − mean), plus a scaled epsilon.
  - Normalization: an integer `sqrt`, then a multiply by `2^27/sqrt(240)`, then **one division** `(1<<36)//sigma` to get 1/σ, then a multiply of each element by 1/σ and by its 24-bit gain.
  - No bias add. The model has 13 LayerNorms: 2 per block plus the final ln_f.
- **Attention:**
  - Q, K and V come out of the 8-bit matmuls in 24-bit fixed point. They are then converted to a custom **16-bit float** (sign, 5-bit exponent, 10-bit mantissa, found by scanning for the leading 1).
  - Dot products use a float-multiply routine (add exponents, multiply 11-bit mantissas, shift back to fixed point).
  - Scores are scaled by `ATT_CONST = 2^26/sqrt(240)`. Note that this uses sqrt(EMBED_SIZE), not sqrt(head_size).
- **KV cache:** each head keeps a list of FP16 K and V vectors per position, up to 64 positions. Every new token appends one K and one V and attends over the whole cache, so there is no recompute. The README mentions "attention block token counters" that have to be reset.
- **Softmax, attention and output (same trick both places):**
  - Flip the sign bit so signed scores compare as unsigned, then find the max.
  - For each score, compute `(max − score) >> 10`. Attention uses a shift of 10 and the output uses 12.
  - Use that as an index into a **1,024-entry exp lookup table** of 24-bit entries. Attention and output have separate tables, `softmax.bin` and `softmax_2.bin`. An index ≥1024 maps to 0.
  - Sum the looked-up values, take **one reciprocal division** (`(1<<39)//sum`, or `(1<<46)//sum` for the output), and multiply each exp by it.
  - In attention, the resulting probabilities are converted back to FP16 and multiplied into V.
- **Output and sampling:**
  - The lm_head runs over all 1,920 logits, followed by the softmax LUT.
  - Only the **top 8** (probability, token-id) pairs are kept, via an insertion and swap chain. Each pair is packed as `prob<<11 | id`.
  - Randomness comes from a **23-bit LFSR** (feedback from bits 22 and 17), clocked 256 times per token. The seed is entered in binary in-world.
  - Sampling walks candidates 7 down to 1 and skips any whose probability is below 2^20/2^23 = 12.5%. If none is chosen, it falls back to the top token. So in effect it is top-k = 8 with a 12.5% minimum probability.
- **Tokenizer:**
  - Vocabulary: `tokens.txt` lists 1,920 lowercase, mostly whole-word or subword tokens. A leading `_` means a space (e.g. `_the`, `_and`, `ing`). The longest token is 16 characters.
  - Special tokens: `_[inst]` (id 0) and `_[/inst]` (id 1). They mark turns and act as end of response.
  - Prompt encoding: the prompt is lowercased, prefixed with a space, and encoded by **greedy longest-match** against the vocabulary.

  — [tokens.txt / emulator.py](https://github.com/sammyuri/craftgpt)
- The repo contains `emulator.py`, `tokens.txt`, `weights/` (`input.txt` and a 93KB `layout.json`, plus `weight_files/`), and an MIT license. The emulator writes the expected binary state (`expect_output.txt`) and compares it line by line with `output.txt` to debug the build — [GitHub](https://github.com/sammyuri/craftgpt)

**Background on sammyuri**
- Coverage calls sammyuri the YouTuber "known for a 1Hz redstone CPU" — [The Register](https://www.theregister.com/2025/10/02/minecraft_ai_chatbot/). GamesRadar's headline frames it as "mythical player vanishes for 3 years and builds a redstone ChatGPT that fits over 400 million blocks" — [GamesRadar](https://www.gamesradar.com/games/minecraft/minecraft-community-stunned-as-mythical-player-vanishes-for-3-years-and-builds-a-redstone-chatgpt-that-fits-over-400-million-blocks-craftgpt-is-an-in-game-ai-smart-enough-for-short-conversations-like-saying-yes-it-knows-its-a-machine)

**Other Minecraft neural-net builds**
- **StochasticNet** (pure redstone):
  - Network: a LeNet-5-style CNN that reads 15×15 handwritten digits, with up to 80% accuracy.
  - Method: **stochastic computing** (numbers as random bitstreams, so multiplication becomes an AND gate), which simplifies the layout a lot.
  - Speed: over 20 minutes per digit. The video is on bilibili and no clear code was released.

  — [gitee StochasticNet](https://gitee.com/RV4Kids/StochasticNet)
- **SirBeNet (2019):** a command-block digit recognizer with a drawing canvas. Needs about 6GB RAM to run — [GIGAZINE](https://www.gigazine.net/gsc_news/en/20190128-neural-network-digit-recognition-minecraft)
- **ajjnn:** a datapack library that runs PyTorch-trained models in vanilla Minecraft. The demo is an MNIST fully connected net with a raycast drawing canvas — [GitHub ajjnn](https://github.com/AjjMC/ajjnn)
- **DeepMine:** a 784→32→16→10 MLP trained in Python and exported to mcfunction, with a 28×28 block drawing grid (per search summary of [taj-gillin.github.io](https://taj-gillin.github.io/projects/minecraft); I didn't fetch the page directly).
- **Yannic Kilcher, "I BUILT A NEURAL NETWORK IN MINECRAFT | Analog Redstone Network w/ Backprop & Optimizer (NO MODS)":** uses **analog redstone signal strength (0–15)** rather than binary, and includes in-game backprop and an optimizer — [video mirror](https://rosetta.to/u/yannickilcher/i-built-a-neural-network-in-minecraft-analog-redstone-network-w-backprop-optimiz?t=0)

### Inferences
- **CraftGPT's most transferable design choices.** All of these are inferences from the emulator:
  - Drop every bias and the LayerNorm beta.
  - Use ReLU instead of GELU.
  - Untie embedding and unembedding, so each can live in its own ROM.
  - Use exactly one division per LayerNorm (1/σ) and one per softmax (1/Σexp). Do everything else with multiplies, shifts and adds.
  - Implement exp as a 1,024-entry LUT indexed by (max − x) >> k.
  - Convert to a narrow float only where dynamic range matters, i.e. Q·K and attn·V.
  - Use a small log-like 8-bit weight code, so each "multiply" is a couple of small multiplies plus shifts.

  Factorio combinators natively support `*`, `/`, `>>` and `<<` on 32-bit signed ints, so the float tricks may be unnecessary there. A single 32-bit signal could hold the whole 24-bit fixed-point pipeline with headroom. That point needs to be checked against the Factorio research notes.
- **Parallelism.** The weight files are interleaved across 24 files per block (2 output rows per file). This suggests about 24 parallel dot-product units, each with its own ROM slice, handling 48 outputs at a time. That would match 48 = head_size and 240 = 5 × 48. This is my inference, not something the author documented.
- **KV cache cost.** The cache is small: 6 layers × 5 heads × 64 positions × 2 × 48 values = 184,320 FP16 values, my own arithmetic. In Factorio, each cached K/V vector could be one combinator memory cell holding many signals (one signal per dimension).
- **Speed.** At about 2 hours per response at 40,000× vanilla, the vanilla-equivalent time is about 80,000 hours (~9 years). That agrees with the "9–10 years" estimates. Per-token latency isn't published; if a typical exchange is around 20–40 tokens of prompt plus reply, it would be roughly 3–6 minutes per token on MCHPRS, but that is a rough guess.
- **Simulator.** MCHPRS works because it compiles the redstone into a graph and only sends I/O updates to the client. Factorio's closest equivalents are running headless or at high game speed (`/c game.speed`) — check other notes for the limits.

### Gaps
- **How the CraftGPT world was generated** (scripted placement vs hand-building, e.g. via WorldEdit/schematics or a custom generator). This is not stated in the video description or README. The 93KB `weights/layout.json` hints at a programmatic layout, but I couldn't confirm it.
- **CraftGPT training details:** optimizer, epochs, whether quantization-aware training was used, and how the 8-bit code book was fitted. Not published beyond "trained in Python on TinyChat".
- **Per-token latency, the exact MCHPRS tick throughput, and the breakdown by component** (ROM, matmul units, LUTs). Not published.
- **Whether a full Hacker News thread exists with author comments.** I only saw it quoted secondhand.
- **Any other Minecraft LLM** (a real transformer, not a lookup chatbot) before or after CraftGPT. I found none in my searches.

## Q2: Green Code's "I Built a Neural Network from Scratch in SCRATCH"

### Takeaway
It is a binary MNIST classifier (zeros vs ones). The images are downsampled to 10×10 for Scratch, the hidden layer was cut from 100 to 10 neurons, and there is one sigmoid-style output. The model was first trained in NumPy and its weights imported as Scratch lists to verify the forward pass. Then the full training loop (BCE loss and backprop) was built in Scratch itself, with "Turbo Mode" needed for speed. Accuracy in Scratch is described only as "pretty decent… for only having been trained with a 100 images". The PyTorch version got 99% on the test set.

### Cited Findings
- Channel: Green Code (194,458 subscribers per the description). Published 2026-01-10, 651 seconds long (~10:51), about 329,806 views at fetch time. Sponsored by Brilliant. The description says the GitHub code was "not released yet" — [YouTube](https://www.youtube.com/watch?v=5COUxxTRcL0)
- Structure: "build the same neural net in four levels of difficulty from PyTorch and Numpy all the way to C. And finally building this thing in pure scratch." — [YouTube transcript](https://www.youtube.com/watch?v=5COUxxTRcL0)
- Task: "recognizes zeros and ones". 28×28 → 784 inputs, a hidden layer of "about 100 neurons", 1 output neuron. Uses "12,665 28x28 grayscale images of handwritten zeros and ones", split into train, dev and test. Loss is binary cross-entropy and the optimizer is SGD. "with PyTorch, I'm getting 99% accuracy on the test set after a few seconds of training." — [YouTube transcript](https://www.youtube.com/watch?v=5COUxxTRcL0)
- The NumPy version is "under 200 lines". In C, images were exported "into binary files with Python and then read that in C" — [YouTube transcript](https://www.youtube.com/watch?v=5COUxxTRcL0)
- The Scratch version:
  - Downsized the images "instead of 28x28… into 10x10" and imported MNIST "as this like really big … list", about 100 images. That took about 2 hours.
  - Visualized the network for debugging.
  - Hit 1-based indexing bugs, and notes "There are no matrices in Scratch".
  - Strategy: "First, I trained the exact same neural net using Numpy. Got the weights and biases after training and imported them into Scratch as lists. That way, at every point, I could check if the outputs were the same as NumPy."
  - Then implemented the loss ("the thickest scratch block ever") and the backward pass in Scratch.
  - "I did lower the number of neurons of the hidden layer to 10 instead of 100."
  - Training "was too slow… But then I discovered Turbo Mode".
  - Final claim: "pretty decent high accuracy for only having been trained with a 100 images."

  — [YouTube transcript](https://www.youtube.com/watch?v=5COUxxTRcL0)
- In late 2026 Green Code's GitHub has repos such as a fork of Stanford CS336 "Language Modeling From Scratch" assignment1. I found no published Scratch NN repo — [GitHub API: theGreen-Coder](https://github.com/theGreen-Coder)

### Inferences
- The workflow that transfers to Factorio is: train in a real framework, export the weights as a list or constant table, and check the in-game forward pass layer by layer against the reference. Only after that, optionally, attempt in-game training. CraftGPT does the same thing with its bit-exact `emulator.py`.
- The Scratch network is about 10·100 + 10 + 10 + 1 ≈ 1,021 parameters (10×10 input, 10 hidden, 1 output, with biases). That is my estimate; no exact count was given. It is a realistic "first build" scale.

### Gaps
- No exact Scratch-side accuracy figure, number of training epochs, learning rate, or activation function was stated in the transcript (sigmoid output is implied by BCE but not stated).
- No Scratch project link was found.

## Q3: Other notable "neural net or LLM in a game, spreadsheet or weird hardware" builds and their design tricks

### Takeaway
Across these builds the same pattern keeps showing up:
- Train offline in Python or PyTorch.
- Quantize to int8 or Q8.8 fixed point, ideally with quantization-aware training and checkpoints chosen by quantized accuracy.
- Store the weights in ROM or constant tables.
- Use RMSNorm or LayerNorm without bias, ReLU or ReLU², and learned positional embeddings.
- Implement exp (and 1/sqrt) as 128 to 1,024-entry lookup tables after subtracting the max.
- Keep a KV cache sized to a tiny context (8–64 tokens).
- Use character-level or small word vocabularies (27–1,920 tokens).

### Cited Findings

**SNES GPT (vabruzzo)**
- 1-layer decoder, `n_embd=16, n_head=4, head_dim=4, block_size=8, vocab_size=27 (BOS + a-z)`, ReLU², RMSNorm, learned positions, no biases, **4,064 parameters**. It generates names — [GitHub snes-gpt](https://github.com/vabruzzo/snes-gpt)
- All math is **Q8.8 signed fixed point**. Multiplies use the SNES PPU hardware multiplier (four 8×8 partial products). Division is 16-iteration restoring division. **exp() and 1/sqrt() are 256-entry ROM lookup tables** covering exp on [-4, 4) and 1/sqrt on (0, 4). The KV cache is 8 positions × 16 dims. Sampling uses temperature 0.6 with a 16-bit xorshift PRNG and cumulative-sum sampling. The weights take 8,128 bytes of ROM. `make` trains (~500 steps), exports Q8.8 weights, and generates the lookup tables. It is based on Karpathy's micro-gpt — [GitHub snes-gpt](https://github.com/vabruzzo/snes-gpt)

**Soul Player C64 (gizmo64k, April 2026)**
- 2-layer decoder-only transformer on an unmodified 1 MHz Commodore 64. About 25,000 int8 parameters with per-tensor shift scaling. 4 heads per layer, 32-dim embeddings, 64-unit FFN, RMSNorm, softmax with a **128-entry exp LUT**. About 60 seconds per token. Hand-written 6502 assembly, trained with a Python/NumPy/Torch pipeline, distributed on one floppy (.d64) — [AIToolly summary](https://aitoolly.com/ai-news/article/2026-04-21-soul-player-c64-implementing-a-real-25000-parameter-transformer-on-a-1-mhz-commodore-64), repo [github.com/gizmo64k/soulplayer-c64](https://github.com/gizmo64k/soulplayer-c64)
- Key bug: shifting attention scores by 17 bits made the exp table's dynamic range too narrow, which gave near-uniform attention. **Shifting by 14 bits fixed it.** Also reported: Q8.8 activations, shift-and-add matmuls (the 6502 has no multiply instruction), and quantization-aware training with checkpoints chosen by int8 accuracy. These are secondhand via a Korean blog summary, with a 403 on the direct fetch — [wikidocs blog via search](https://wikidocs.net/blog/@jaehong/12134/)
- Note: the AIToolly summary says it "is not mentioned" whether QAT was used, which conflicts with the Korean blog.

**Transformer in Desmos (oneKn8, dated 2026-10-22)**
- Text model:
  - Architecture: 105k parameters, 2 layers, d_model 64, 2 heads × 32 dims per layer, MLP 256, RMSNorm, GELU, learned positions.
  - Tokens and context: 32-character context, character-level 32-symbol vocabulary.
  - Training and accuracy: trained offline in Python on Butler's *Odyssey*/*Iliad*, reaching 1.76 bits/char.
  - Desmos tricks: Desmos caps matrices at 32×32, so the weights are tiled into 32×32 blocks, with one head per block. `gen_desmos.py` exports the weights as a Desmos graph-state JSON.
  - Speed and correctness: about 5 chars/sec on a 15W laptop, with logits matching NumPy float64 to 2.3e-14.
- A second 1-layer model **trains inside Desmos** with a hand-written backward pass and AdamW. It groks (a+b) mod 31 to 99.17% at step 587.

— [GitHub transformer-in-desmos](https://github.com/oneKn8/transformer-in-desmos)

**GPT-2 in Excel ("Spreadsheets-are-all-you-need", Ishan Anand, 2024)**
- Implements the full GPT-2 Small (124M) forward pass in Excel "using standard spreadsheet functions", with no VBA. Attention is written as formulas like `SOFTMAX(MMULT(...)/SQRT(64))` — [GitHub](https://github.com/ianand/spreadsheets-are-all-you-need); [site](https://spreadsheets-are-all-you-need.ai/)
- The file is about 1.25GB .xlsb. It started on Google Sheets but the model was too large, and the author warns that it can freeze on macOS — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/chatgpts-ancestor-gpt-2-jammed-into-125gb-excel-sheet-llm-runs-inside-a-spreadsheet-that-you-can-download-from-github); [The Decoder](https://the-decoder.com/developer-squeezes-entire-gpt-2-ai-model-into-a-single-excel-spreadsheet/) (~1.2GB)
- Its purpose is teaching how transformers work — [The Decoder](https://the-decoder.com/developer-squeezes-entire-gpt-2-ai-model-into-a-single-excel-spreadsheet/)

**Llama 2 on Windows 98 (EXO Labs, Dec 2024/Jan 2025)**
- Pentium II 350MHz with 128MB RAM, using a llama2.c-based engine compiled with Borland C++ 5.02. The 260K-parameter model ran at 39.31 tok/s and the 15M model at 1.03 tok/s — [Hackaday](https://hackaday.com/2025/01/13/modern-ai-on-vintage-hardware-llama-2-runs-on-windows-98). Tom's Hardware gives 35.9 tok/s for the Pentium II run, a conflicting figure — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/ai-language-model-runs-on-a-windows-98-system-with-pentium-ii-and-128mb-of-ram-open-source-ai-flagbearers-demonstrate-llama-2-llm-in-extreme-conditions)

**Other mentions (not verified in depth)**
- ytmytm/llama2.c64 runs llama2.c-style models on the C64 with custom `my_exp`, `my_sin` and `my_cos` — [GitHub](https://github.com/ytmytm/llama2.c64)
- An N64 LLM ("Legend of Elya") also exists. I did not verify it — [GitHub](https://github.com/sophiaeagent-beep/n64llm-legend-of-Elya)

### Inferences
- **Recommended Factorio "tiny GPT" ladder,** by analogy with these builds:
  - **Tier 1:** SNES-GPT scale (~4K params, char-level 27 vocab, 8 context, 1 layer, d=16). This is very feasible for a first video.
  - **Tier 2:** C64 or Desmos scale (25K–105K params, 2 layers, d=32–64, 32 context).
  - **Tier 3:** CraftGPT scale (5M params, 6 layers, d=240, 1,920 vocab, 64 context). This is a megabase-class build.
- **Softmax lesson from the C64 build.** Tune the shift that maps (max − score) into the exp LUT index range. If it is too coarse, attention goes uniform. CraftGPT uses shifts of 10 (attention) and 12 (output) into a 1,024-entry table.
- **The verification approach is the same everywhere.** Each build compares against a bit-exact reference: CraftGPT's emulator.py, the Desmos repo against NumPy, Green Code against NumPy. Factorio should get an integer-exact Python model of the combinator arithmetic, including 32-bit wraparound and truncating division, before anything is built.

### Gaps
- No Terraria, Powder Toy or Factorio-adjacent game LLM turned up in my searches. Terraria and Powder Toy have well-known CPU builds, but I found no neural net or LLM sources for them. Existing Factorio builds are covered in a sibling note (`existing_factorio_builds.md`).
- The Soul Player C64 context length and vocabulary size weren't stated in the sources I could reach.

## Q4: What made these videos go viral and their story structure

### Takeaway
CraftGPT went viral with a 3.5-minute, narration-free showcase set to music:
- A familiar, provocative title: "I built ChatGPT with Minecraft redstone!"
- Huge concrete numbers: 5M params, 439M blocks, 1020×260×1656.
- An absurd cost: hours per reply, "10 years" in vanilla.
- Candid caveats about output quality.
- A downloadable world and emulator.
- The author's mythic reputation and three-year absence, which the press turned into the story.

Green Code went viral with an escalating-difficulty format (PyTorch → NumPy → C → Scratch), comedic self-deprecation, a mid-video "confession", and a final "it works" reveal in about 11 minutes.

### Cited Findings
- CraftGPT video: 213 seconds, about 1.54M views. The description's only credited audio is the music track (TheFatRat "Fire") and the video uses no narration. Links include the world downloads (vanilla and MCHPRS), the emulator, the weights and MCHPRS — [YouTube](https://www.youtube.com/watch?v=VaeI9YgE1o8). (That it has no narration is my inference from the description; I didn't watch it.)
- Press framing:
  - "the gamers have done it again… but before you get too excited it takes literally hours to provide a response" — [PC Gamer](https://www.pcgamer.com/software/ai/the-gamers-have-done-it-again-this-time-building-a-functional-chatgpt-in-minecraft-but-before-you-get-too-excited-it-takes-literally-hours-to-provide-a-response)
  - "mythical player vanishes for 3 years and builds a redstone ChatGPT… smart enough for short conversations like saying yes it knows it's a machine" — [GamesRadar](https://www.gamesradar.com/games/minecraft/minecraft-community-stunned-as-mythical-player-vanishes-for-3-years-and-builds-a-redstone-chatgpt-that-fits-over-400-million-blocks-craftgpt-is-an-in-game-ai-smart-enough-for-short-conversations-like-saying-yes-it-knows-its-a-machine)
  - "nothing short of spectacular" — [TweakTown](https://www.tweaktown.com/news/108027/someone-built-an-ai-in-minecraft-and-craftgpt-is-nothing-short-of-spectacular-frankly/index.html)
  - Other coverage: Tom's Hardware, The Register, Windows Central, 80.lv, GIGAZINE, Decrypt and others (see the links above).
- Green Code video:
  - About 330K views, 10:51 long, Brilliant sponsor.
  - Format: "four levels of difficulty" with each level announced on screen.
  - Hook: "This is a neural network that I built from scratch in scratch… spoiler, it's going to be hard."
  - Beats: nostalgia ("I haven't seen this guy since I was like 12"), visible debugging struggle (1-based indexing), confession (hidden layer cut to 10), discovering Turbo Mode, and the payoff: "I present to you a fully functional neural network in Scratch."

  — [YouTube](https://www.youtube.com/watch?v=5COUxxTRcL0)
- The Excel GPT-2 drew press coverage built on the "once too scary to release" GPT-2 angle — [Kowatek/press](https://blog.kowatek.com/?p=40436) — and on the oddity of the platform ("1.25GB Excel sheet") — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/chatgpts-ancestor-gpt-2-jammed-into-125gb-excel-sheet-llm-runs-inside-a-spreadsheet-that-you-can-download-from-github)

### Inferences
- **Title formula for a Factorio video:** "I built ChatGPT in Factorio" (familiar brand plus unexpected medium), or a Green Code-style ladder such as "Python → combinators → …".
- **Numbers worth putting on screen:** parameter count, combinator or entity count, footprint in tiles, UPS cost, time per token, and a "would take X years at 60 UPS" style comparison.
- **The honest caveat about output quality boosts engagement** rather than hurting it. Press headlines leaned on the slowness and the garbage output.
- **Releasing the save/blueprint plus a Python emulator** invites replication and gives coverage something concrete to point to.
- **A short showcase plus a separate long explainer** may suit different audiences. CraftGPT went viral with only 3.5 minutes.

### Gaps
- I found no view-count trajectory or analytics. I also didn't verify whether sammyuri later posted a long-form explainer on how CraftGPT was built.
- My claim that the CraftGPT video has no narration is inferred from its description, not from watching it.
