# Alight design system

World: Singapore's 1960s-70s definitive stamps. Flat gravure inks, one motif per stamp, plain sans lettering, white
paper margin with perforations, a denomination in the corner, and a round postmark that means "I was here".
The map is the miniature sheet. Every station is a stamp. Visiting cancels it.

What the world does (function, not costume)
- Denomination = station code. Always the first thing you read, always on its line colour.
- Mint = not visited, colour muted. Cancelled = visited, full colour plus dated postmark.
- Solid ink = live or official. Hairline or dashed = estimated or simulated. Never mix them.
- Sound, trains and clocks share one clock: real Singapore time.

Ground: the sea takes the colour of Singapore's sky now (day / dusk / night by Singapore clock). Land is paper.
Tokens live in `src/app/globals.css`; canvas reads the same values from `src/engine/palette.ts`.

| Token | Day | Night | Use |
|---|---|---|---|
| --sea | #78c9c4 | #10233f | full-bleed ground |
| --land | #fbfdfb | #1b3355 | island, diagram disc |
| --paper | #ffffff | #162a49 | panels, sheets |
| --ink | #12263f | #eef5f6 | text, station outlines |
| --ink-2 | #47596c | #a9bccb | secondary text |
| --rule | #d5dfe2 | #2d4566 | hairlines |
| --wash | #e9f4f3 | #213a5c | fills, hover |
| --mark | #d3225a | #ff6d94 | postmark ink, primary action, selection |
| --on-mark | #ffffff | #2a0713 | text on mark |

Dusk uses the day set with --sea #f2a48b.

Type: Mona Sans only, one variable family worked through its width axis. Display: wdth 118, wght 800, tight. UI: wdth 100,
wght 450-650. Map labels and codes: wdth 88, wght 650. Scale (rem): .75 .8125 .9375 1.0625 1.375 1.875 2.75 4.
Numbers proportional (Mona's tabular set has slab figures that break the voice). Chinese/Tamil fall to system faces.

Names on the map: level by default, one slant (rising to the right) as a last resort. A name never touches another name or a
dot and keeps off the tracks where it can; where it must cross one it is knocked out in the colour of the ground. Downtown a
name may stand off its dot on a short hairline. When there is no room the lesser name is left out until you zoom in:
selected, on the route and marked names always show, then interchanges, ends of lines, the rest, LRT. Names hold still while
the map moves and settle once it rests. `node scripts/labels.mjs` measures all this in the running app.

Shape: paper is square-cornered (2px). Controls are 2px. Only postmarks, stations and trains are round. Perforations only on
real stamps and on the outer edge of the main sheet. No drop shadows except the main sheet: 0 12px 32px rgb(8 30 50 / .18).
Spacing: 4px base; 8 12 16 24 32 48.

Panel order: what you came to do, then whether trains run, then everything else. Normal service is one quiet line; a disruption
is a solid --bad block in the same place. Planned notices stay folded in one bordered row, which names a change only when it
affects today.

Motion: one authored moment, the map morph (900 ms, exponential out) and the postmark thump (220 ms). UI state changes 160 ms.
prefers-reduced-motion: morphs cut, trains step once a second, no thump.

Copy: plain, short, dry. Say "timetable estimate" for simulated things. No exclamation marks, no eyebrow labels above headings.
Icons: 1.75px stroke, 20px box, square caps, authored in `src/components/icons.tsx`.
Not allowed: gradients on text, glass blur, neon glow, one-sided coloured bars, emoji as icons, nested cards.
