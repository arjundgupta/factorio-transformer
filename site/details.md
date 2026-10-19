---
title: "Random technical details"
---

# Random technical details

## Contents

1. [Attention](#1-attention)
2. [Choosing the next token](#2-choosing-the-next-token)

---

## 1. Attention

### Scores as whole numbers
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

## 2. Choosing the next token

### Making argmax deterministic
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
