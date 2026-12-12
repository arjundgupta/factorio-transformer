# FactorioGPT

I built an 8.5M-parameter chatbot in vanilla Factorio. It uses 100,093 parts and 205,349 wires.

<p align="center">
  <img src="assets/neuron.jpg" height="210" alt="A row of weights wired to an arithmetic combinator">
  <img src="assets/transformer.jpg" height="210" alt="All eight layers of the transformer from above">
</p>

[Interactive write-up](https://www.arjundg.com/writing/factoriogpt/)

## What it does

- Reads a prompt one letter at a time.
- Writes one token every 287 ticks, about 4.8 seconds at normal game speed.
- Displays each letter on its own panel.

<p align="center">
  <img src="assets/belt-joke.gif" width="788" alt="Sped-up reply to TELL ME A JOKE. WHY DID THE BELT STOP? IT WAS TIRED!">
</p>

[Watch a reply at normal game speed](https://www.arjundg.com/writing/factoriogpt/assets/video/chat_v3_realtime.mp4)

## How it works

- A red wire carries the inputs. A green wire carries the weights.
- One arithmetic combinator multiplies matching signals and adds the products. That's one neuron.
- After eight layers, the model scores 768 possible tokens. The highest score wins.

[Watch the 17-second flyover](https://www.arjundg.com/writing/factoriogpt/assets/video/flyover_v3.mp4)

## Training

- I trained the chatbot outside the game on 172,316 short conversations.
- A smaller model [learns Factorio words inside the game](https://www.arjundg.com/writing/factoriogpt/assets/video/trainer_learning.mp4). Combinators calculate the gradients and update the weights.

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
