# FactorioGPT

I built an 8.5M-parameter chatbot in vanilla Factorio. The [transformer](assets/transformer.jpg) runs on 100,093 parts and 205,349 wires.

<p align="center">
  <img src="assets/keyboard.webp" height="221" alt="Flying from the keyboard to the first layer">
  <img src="assets/flyover.webp" height="221" alt="Pulling back from the output head to show all eight layers">
</p>

[Try it in the interactive write-up](https://www.arjundg.com/writing/factoriogpt/)

## What it does

The model reads `TELL ME A JOKE` one letter at a time. It replies in chunks called tokens. It writes `WHY` in one step and `TIRED` in two (`TI` + `RED`).

<p align="center">
  <img src="assets/belt-joke.gif" width="788" alt="Sped-up reply to TELL ME A JOKE. WHY DID THE BELT STOP? IT WAS TIRED!">
</p>

[Watch a reply at normal game speed](https://www.arjundg.com/writing/factoriogpt/assets/video/chat_v3_realtime.mp4) · [Full flyover](https://www.arjundg.com/writing/factoriogpt/assets/video/flyover_v3.mp4)

## How it works

- A red wire carries 288 inputs at once. A green wire carries the weights for [one neuron](assets/neuron.jpg).
- One arithmetic combinator multiplies matching signals and adds the products in a single tick.
- Circuit signals are integers. I use fixed-point math so a neuron can send `256` to mean `1.0`.
- Each of the eight layers has eight attention heads. Memory cells store keys and values for up to 256 tokens.
- A selector picks the highest of 768 token scores. The circuit writes the winning token to the screen and feeds it back in.

Here's the clock for `WHY`. The circuit spends 7 ticks on the embedding, 32 on each layer and 24 picking and displaying the token.

`7 + 8 × 32 + 24 = 287 ticks`, about 4.8 seconds at normal game speed.

<p align="center">
  <img src="assets/clock.gif" width="788" alt="The circuits light up in order as the model predicts WHY from TELL ME A JOKE">
</p>

## Training

I trained the chatbot outside the game on 172,316 short conversations. Near the end, I switched to the circuit's integer math so the model could learn to work with rounded weights.

I also built a smaller transformer that learns Factorio words inside the game. Every 63 ticks, combinators calculate gradients and update all 3,040 weights.

<p align="center">
  <img src="assets/training.gif" width="788" alt="The smaller model learns to predict letters in words like TRAIN, GEAR and SCIENCE">
</p>

The top row shows the target word. The bottom row shows the guesses. More lamps light up as the model gives the correct letters higher probabilities.

[Watch the full training run](https://www.arjundg.com/writing/factoriogpt/assets/video/trainer_learning.mp4)

## Tech

factorio, pytorch, rcon

## Structure

```text
├── fgpt/        # circuit generators and integer simulators
├── train/       # training data and models
├── blueprints/  # smaller builds and world coordinates
├── harness/     # in-game tests and recordings
├── site/        # interactive write-up and browser demo
└── tests/       # arithmetic and tokenizer tests
```
