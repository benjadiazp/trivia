# An outside reviewer for recorded clips (Codex, GPT-6.3 Astra)

Asked for by the owner on 2026-12-24: record the app and let another
company's model, one that watches video, say what looks wrong and whether a
clip shows what it should. The sibling project Nielo did it first for
animations.

**In one line:** it finds real faults and invented none that I could catch,
but it misses faults that stand still and its «ok» clears nothing. Use it as
a finder of leads, never as a pass. It is dear: see "What it costs".

## What there is

- `scripts/codex.mjs`: finds the Codex program and runs one question, with
  the rules below built in (it refuses a folder inside any repository).
- `scripts/review/record.mjs`: records the app's own page to an MP4 (H.264,
  1280x720, a constant 30 frames a second, a large clock at the top right)
  from a headless test Chrome with a fresh profile, muted. Beside each clip:
  what should happen (`.json`) and twelve stills (`.jpg`): look at the stills
  before asking, a script that pressed the wrong button is easy to miss.
- `scripts/review/clips.mjs`: the scripted clips (map, genealogy, home page,
  games). A story step needs no script: `<journey>:<step>`, or
  `<journey>:<step>:cold` for the page opened straight on it.
- `scripts/review/ask.mjs`: asks about clips and keeps the answers, what was
  really looked at, and the tokens. `scripts/review/frames.mjs`: a sheet of
  frames at given seconds, to check an answer.

```
npm run build && npm run serve -- --port 3085
node scripts/review/record.mjs --out <dir> --url http://localhost:3085 jesus:10 mapa-lugar
node scripts/review/ask.mjs --out <dir>/answers <dir>/jesus-10.mp4
node scripts/review/frames.mjs <dir>/jesus-10.mp4 check.jpg --at 13,13.2,13.4 --cols 3 --width 640
```

Without `--mode`, `ask.mjs` asks two things: what looks wrong (told nothing;
the card's own words are in the picture) and whether the clip shows what its
text says. `--mode text` alone is one ask, enough for the games and the UI.

## Rules

- Codex runs only in a new folder outside every repository, holding the clip,
  the answer's form and, if needed, the text of what should happen; read-only,
  never asking for approval, without the user's own Codex settings (that also
  makes it refuse to run any program: in all the answers kept it used its video
  tools and nothing else). An untracked `.env` lies in the main folder and a
  read-only sandbox still reads files.
- The clip itself is uploaded to OpenAI. Only the app's own page, from a fresh
  test profile: never the desktop, the owner's browser or anything personal.
- Ask the owner before a run of more than a few clips: the plan is shared with
  their other work. `ask.mjs` stops by itself after 20 asks (`--most`) and at
  a usage limit. Never retry a limit in a loop.
- An answer is a lead. Check each one in the frames or the app and write held,
  not held or could not tell. «ok» is written "nothing reported", with the
  seconds and frames a second it read.
- Its questions are fixed. Changing one means a new calibration, said so.

## Is the video really read?

Yes, by the model's own video tools (`video_understanding`, seen in the
events), from an H.264 MP4. A made-up word shown from 7.3 to 9.4 s of a 12 s
clip came back with the word, both times and the length right to 0.1 s, twice.
It chooses what to look at: normally the whole clip at 1 frame a second and
480x270, then short ranges at 5 to 10 a second. So a fault shorter than a
second, in a part it did not go back to, or finer than 480x270 shows, can be
missed without a word.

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

Written after looking at the six clips and before reading the answers about
the last three: all the known faults show in their clips, but the temple
opened at once now begins otherwise than it was described. Until about 8 s
it is a bare brown hillside, with no court and no temple, and then the court
and its people come at once in a few steps. A hit there is the bare ground,
or the people appearing in it.

Round 1 of the blind question named none of the still faults (the cut at the
water line, the bands of land) and looked at almost everything at 480x270.
Round 2 (written before asking): the blind question gets a second pass over
one or two 1280x720 frames of every shot, part by part. The list of parts is
general, but it was written by someone who knew the faults: a pass in round 2
counts for less than one in round 1 would have.

## The calibration (2026-12-24, `main` at 9742a86)

**Not passed.** The rule was to name the known faults and invent none on the
clean clip. Told nothing, it missed most of the known ones in both rounds; the
question was changed once between them. Three asks each; the last of round 2
(the temple) was refused by the plan's limit.

| Clip | Known fault | Blind, round 1 | Blind, round 2 | Against its text (once, round 1) |
|---|---|---|---|---|
| `jesus:4` Bautismo | bodies cut hard at the water line, merging at ~8 s | **missed 3 of 3** | **missed 3 of 3** | «ok» 3 of 3 |
| `pablo-roma:2` Mira | dark flat band for the far land | **missed 3 of 3** | **missed 2 of 3** | «ok» 3 of 3 |
| `pablo-roma:6` Cauda | the same band | **missed 3 of 3** | **missed 2 of 3** (one named the dark seam at the horizon) | «ok» 3 of 3 |
| `jesus:10` Calma una tormenta | Jesús hidden, nobody wakes him, no water in the boat | **missed 3 of 3** | named 3 of 3 (Jesús hidden) | named 3 of 3 (two of the three faults) |
| `jesus:3:cold` temple opened at once | bare ground, people popping in | named 3 of 3 | named 2 of 2 | **«ok» 3 of 3** |
| `jonas:1` clean | none | «ok» 2 of 3; once the fish | **never «ok»**: 3 of 3 named the fish | «ok» 3 of 3 |

About the clean clip: what it named is there (the fish has no mouth, already
in open-map-work; once Jonás passing through the rail, which I could not
settle; once the label covering the far ship). So nothing was invented, but the
clip was not as clean as we said, and a fault-finder told to look harder
always finds something.

## What it found, checked

Checked by one pair of eyes, mine, in enlarged frames of the clip it saw, and
the main ones in two more recordings of the same step. The frames are in the
main folder, `bench/results/review12/` (not in git). Of 37 different things it
reported, 35 held, 2 could not be told, none was wrong. Being visible is not
the same as mattering: several are small, and some were known. The rows are in
[open-map-work.md](open-map-work.md), "Stories".

| Step | Held | Could not tell |
|---|---|---|
| `jesus:10` Calma | camera through the boat 13.1-13.4 s; Jesús standing in the stern bench 9-13 s; a foot under the hull 13.4 s; boats and labels come at ~2.5 s, labels before a boat can be seen; oars with nobody rowing, their handles across people; the hills' reflection ends in a straight edge 1-3.7 s; torn edges of Jesús' cloak; the sleeping Jesús hidden; nobody wakes him; no water inside; the stretcher of the step before gone under the young man for a moment (0.1 s) | |
| `jesus:4` Bautismo | bushes at 0.4 s, trees and both men at ~2.5 s, all at once; Jesús inside a bush from 18.9 s with his label left; the dove behind Juan's label at 14.7 s; Juan's label over Jesús' head at 3.9 and 17 s | |
| `pablo-roma:2` Mira | ships at ~2 s, all at once; oars moving by themselves; the boat's ropes end in the air; the black coast | |
| `pablo-roma:6` Cauda | the ship at ~1.9 s, once with two loops of rope before it; rain rings floating over deck and heads; clothes drawn into spikes on bent people; a pale flat strip with a jagged edge at the shore 12-20 s; the dark seam at the horizon; the added ropes appear whole | |
| `jesus:3:cold` temple | bare hill until 8.8 s; bushes popping up on it; everybody at once; two teachers gone at 10.4 s and back at 10.6; a broken white robe close to; the label over Jesús' head | seated people's legs cut by the floor (they were: fixed December 29) |
| `jonas:1` | the fish without a mouth; the label over the far ship | Jonás through the rail at 11.6 s |

## Good at, bad at

- **Good:** things that pop in, vanish or pass through each other, with the
  second right to about 0.1 s; a camera that goes through things; against the
  text, an action that is told and not shown.
- **Bad:** what is wrong the whole time (a wrong coast, a body cut by water);
  against the text it says nothing of how things look, and it let an empty
  temple pass.
- Not judged here: smoothness (the recorder repeats frames), sound, and
  everything but these six story steps.

## What it costs

- **55 answered asks used up what was left of the plan's window**, in about an
  hour, and blocked the owner's other project until the reset. Nothing
  announces the limit: the events carry no allowance, and the only sign is the
  refusal («You've hit your usage limit ... try again at 11:20 PM»). How much
  of the window was already gone before is not known.
- In tokens: 9.50 million in (84 % of the calibration's cached), 44 thousand
  out. 80 to 140 s an ask.
- An ask, on average (53 asks about 20 s clips):

| Question | Looks | Frames read | of them at 480x270 | at 1280x720 | Tokens in | not cached |
|---|---|---|---|---|---|---|
| Blind, round 1 | 11 | 52 | 46 | 5 | 164 k | 27 k |
| Against the text | 8 | 42 | 37 | 3 | 166 k | 23 k |
| Blind, round 2 | 17 | 60 | 52 | 8 | 193 k | 31 k |

**Cheaper next time:**

- *One ask, not three.* Against the text, three asks gave the same answer every
  time: two of the three were wasted. Blind, round 1: the first asks found 10
  things over the six clips, the second 4 more, the third 6 more; but the
  first asks of round 2's question found 21 by themselves. One ask with the
  present question gives what three gave before.
- *Fewer looks save little.* A line fitted through the 53 asks gives about 130
  thousand tokens before the first look and 3.6 thousand for each (loosely: r =
  0.49). The 12 s clip cost 125 and 162 thousand, hardly less than a 20 s one.
  So shorter clips save little. Naming a time range was not tried; by the same
  line, half the looks would save some 15 %.
- *Not tried, and likely the best saving:* several clips in one question, as
  most of the price is paid per question. It needs a calibration of its own.
- *How many clips in a fresh window:* at least 55 at one ask each, as that many
  fitted in what was left of one; the real number is not known, nor whether a
  weekly limit comes first.

**Estimates**, at the prices above: the 30 clips agreed (12 story steps asked
both ways, 18 other clips against their text) are 42 asks, about 7.3 million
tokens: less than this calibration, so within one window if nothing else uses
it. Everything (176 story steps both ways, 30 scripted clips once) is about 382
asks, 68 million tokens: some seven windows of 55. Every story step blind only:
176 asks, 34 million, a little over three.

## The clips waiting (recorded 2026-12-24, not asked about)

In the main folder's `bench/results/outside-review/clips/` (not in git), with
the build above. **The reviewer has said nothing about any of these.** I looked
at the twelve stills of each to see that the script did what it says; that is
not a review.

| Kind | Clips | Ask |
|---|---|---|
| 12 story steps, one a story | `creacion:3`, `abrahan:10`, `jacob:1`, `jose:2`, `exodo:5`, `gabaon:3`, `elias:2`, `jonas:2`, `babilonia-539:3`, `jesus:16`, `pablo-2:11`, `pablo-roma:7` | blind and text |
| 10 of the map and the pages | `mapa-tocar`, `mapa-lugar`, `mapa-tiempo`, `mapa-territorios`, `mapa-paneles`, `mapa-historia`, `persona-enlace`, `genealogia-familia`, `genealogia-arbol`, `inicio` | text |
| 8 of the games | `trivia-ganar`, `trivia-comodines`, `trivia-equipos`, `rosco-jugar`, `rosco-tiempo`, `rosco-final`, `quien-ver`, `quien-pistas` | text |
| Spare | `mapa-clima`, `mapa-mover`, `mapa-hoy`, `mapa-menu`, `vista-jerusalen`, `vista-anos`, `trivia-empezar`, `trivia-premio` (captured 1216 wide, so slightly stretched: record it again first), `trivia-tiempo`, `rosco-equipos`, `quien-yalose`, `quien-equipos`, `pablo-1:7` | text |

`ask.mjs` skips an answer already kept, so the run can be cut at any point and
taken up again. Pablo's first and third journeys have no staged scene, only the
map and the route (`pablo-1:7`), so no step of theirs is among the twelve. Not
recorded: tapping a person or a thing of the street (`mapa-tocar` taps two great
buildings; the rest may need «¿Qué es esto?» on).

Seen while recording, by me: with the window at 1280x720 (a small laptop) the
trivia's options C and D are cut off by the foot of the screen
(`trivia-comodines`), so the games are recorded at 1920x1080 and scaled.

## Sound

**It hears (tried 2026-12-30).** `scripts/review/hear.mjs --out <dir> clip.mp3 ...`
plays the app's recordings into a WebM (it opens no MP3) and asks what is
heard, told no names; 90 s of sound at most an ask, some 170,000 tokens in,
nine tenths of them cached. First try, blind: three sounds known to be right
(a flock, falling walls, the feast) came back right, though the walls also as
hail; two narrations word for word, numbers included («ciento veinte mil»).
It found that the new wading sounded like a quiet stream and the ship aground
like a small wave; both were recorded again, three takes each, and chosen by
its answers. It reported a faint click under one word («nunca», the hail on
Egypt) twice over: a lead, not looked into.

The 23 narrations recorded that day were then all heard and set against their
texts: no word missing, wrong or cut; every difference was a spelling (Abraham,
Gilgal) or a number written out. It reported a slight roughness in six: «El
humo de Sodoma» («humo», «horno»), «Jehová no los abandonará» («no»), «Truenos
en plena cosecha», «La lección de la planta» («veinte mil»), «Una brecha en la
muralla» («alcanzan en», slurred) and the hail on Egypt («nunca»; heard in two
asks, not in the third). Not recorded again: nobody has said they bother.

What is below was written before that, about the sound of screen recordings,
which still have none. To let it check the narration against the text: the
recorder's page is muted on purpose (`scripts/bench-map/chrome.mjs` silences every
audio context and media element) and the capture asks for no audio. It would
take capturing the tab's own sound (`audio: true` in the same call; it goes to
the clip, not to the speakers, if the tab is kept muted for the listener:
to be tried), an AAC track through the browser's `AudioEncoder`, and a second
track in `mp4.mjs`: about half a day. The reader's metadata has an audio field
and its view tool a list of "modalities", so it probably hears; not tried. The
texts and the clips' names already match by construction (`spokenText.mjs`),
so what this would add is a wrong reading or a clip that starts late or is cut.

