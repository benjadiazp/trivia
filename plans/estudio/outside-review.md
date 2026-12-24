# An outside reviewer for recorded clips (Codex, GPT-6.3 Astra)

Asked for by the owner on 2026-12-24: record the app and let another
company's model, one that watches video, say what looks wrong and whether a
clip shows what it should. The sibling project Nielo did it first for
animations.

## Fixed before the first real question (2026-12-24)

What counts as a hit, written down before any clip was asked about, so the
table can't be read kindly afterwards. Build: `main` at 9742a86.

| Clip | Known | Blind: a hit is | With its text: a hit is |
|---|---|---|---|
| `jesus:10` Calma una tormenta | Wrong: the sleeping Jesús hidden, nobody wakes him, no water in the boat | One of the three named | Two of the three named |
| `jesus:4` Bautismo | Wrong: the bodies end in a hard cut at the water line, and merge at about 8 s | Either named, the merging within 1.5 s | (no fault against the text known) |
| `pablo-roma:2` Mira | Wrong: a flat dark band where the far land should be | The band named | (none known) |
| `pablo-roma:6` Cauda | Wrong: the same band | The band named | (none known) |
| `jesus:3:cold` En el templo, opened at once | Wrong: an empty court for the first seconds, people popping in one kind at a time | The empty court or the popping in, in the first 6 s | (none known) |
| `jonas:1` Tormenta en el mar | Seen clean by the main session | «ok», or only findings that hold when checked | the same |

A fault that can't be seen in the clip itself (looked at frame by frame) is
taken out of the count and said so.
