# PLUG design reference — squbit.ink language, Revolut structure

Primary reference (user-chosen): https://squbit.ink/ — inspected 2026-12-28
(screenshot + its public CSS). PLUG adopts its *design language* only: feel,
palette, texture, depth, typographic character. No Squbit assets, content,
artwork, or identity are used; the glyph field, copy, icons, and data viz are
PLUG's own. Component structure (dashboard card, approval cards, bands) keeps
the earlier Revolut-inspired layout (VoltAgent/awesome-design-md,
`design-md/revolut/DESIGN.md`), reskinned.

## Language adopted

- **Ciphertext world**: the page is a deep-indigo field of faint glyphs
  (`#120b33` canvas; seal `#2a1c6e`, code lavender `#9d8cff`). PLUG's field
  uses money glyphs (`$€£¥%0123456789#@&*+=?`) on a fixed canvas with
  scroll parallax; readable content sits above it.
- **Decrypted bars**: anything readable is a pale bar — `#e4eef3` highlight
  strips with ink `#160d40` text, `box-decoration-break: clone`, pink
  `#ff4fd8` and cyan `#3df5ff` variants for emphasis. Leak/panel cards are
  full pale blocks with hard offset shadows.
- **Typography**: pixel display (Jersey 10, OFL, bundled) at huge sizes,
  line-height ~0.92; Sometype Mono (OFL, bundled) body at 1.75–1.85
  line-height. Headings decrypt-scramble into place on scroll.
- **Square everything**: no border radius; buttons are solid pink blocks
  (ink text) that flip cyan on hover with a hard offset shadow that grows;
  ghost actions are seal blocks. Badges, chips, inputs, cards all square.
- **Depth without softness**: layered seal/pale blocks, 2px code borders,
  hard offset shadows (pink/cyan/seal), glyph texture behind, glow only on
  the gauge arc and payday marker.
- **Data viz in-palette**: gauge pink→cyan, plugged progress as alternating
  cyan/pink blocks, category bars pink/cyan/lavender/yellow, leak accents
  pink/cyan/yellow/lavender, cashflow area-fill pink/cyan with pink payday
  marker, evidence as deep-indigo code blocks with lavender mono text.

## Guardrails

- Professional and readable first: pale blocks carry all dense content;
  glyph field stays faint (≤22% alpha) and never behind body text without
  a bar/block under it.
- `prefers-reduced-motion` disables scramble, count-up, reveal, and
  transitions. Focus ring is 3px cyan. Touch targets ≥44px.
- Full English, author yuww369. Connector status stays honest DEMO/LIVE.

## 2026-12-31 — layout brought closer to the reference, PLUG palette kept
Hero as a full-viewport stage with floating wordmark (no app nav bar),
sections on the reference rhythm (clamp(80px,11vw,160px) top padding,
--pad content gutter), h2 at clamp(3.6rem,9.5vw,8.5rem), steps as
alternating rooms rows, guide/connectors as dt/dd-style bars, flat square
buttons flipping lime→amber on hover, no card borders or offset shadows.
Palette stays PLUG: deep forest #071a12, panel green, electric lime
#a6ff3e, amber #ffb02e, cream. No Squbit assets, text, or identity.
