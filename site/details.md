---
title: "Random technical details"
---

# Random technical details

## Contents

1. [Attention](#1-attention)
2. [Choosing the next token](#2-choosing-the-next-token)
3. [Training the model](#3-training-the-model)

---

## 1. Attention

### Scores as whole numbers
<!-- scene: iattn 0-5 -->

---

## 2. Choosing the next token

### Making argmax deterministic
<!-- scene: tieproof 0-2 -->

Which of two exactly tied scores does a selector return? It depends on the signals' order in the game, which is hard to pin down across items, recipes and entities. So ties are made impossible: each score shifts up 10 bits, and 767 minus the token's id fills the gap. 2<sup>29</sup> is added so no value is 0, for the same reason as the 2²⁸ in scores. Among tied scores, the lowest id then wins.

---

## 3. Training the model

### How training matches the circuit
<!-- scene: qatdd 0-3 -->

Training's last phase runs the circuit's own integer math in PyTorch, step for step. So the trained model and the model in the game are the same.
