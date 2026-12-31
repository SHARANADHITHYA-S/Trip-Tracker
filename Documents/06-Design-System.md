# 06 · Design system

These are the calm, neutral app rules FinTrack settled on: one accent colour, no glows, gradients or glass.

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| bg (page) | #F7F8FA | #0B0B0C | Page background |
| card | #FFFFFF | #141415 | Cards, popups |
| card-2 | #F3F4F6 | #1C1C1E | Inputs, chips, subtle fills |
| line | #E5E7EB | #2A2A2C | 1px borders and dividers |
| fg | #111111 | #F5F5F5 | Main text |
| muted | #5F6368 | #B4B4B4 | Secondary text |
| faint | #6B6B6B | #949494 | Hints, placeholders (still readable) |
| teal (accent) | #0F766E | #3CC7B4 | Links, selected state, focus |
| inc (money in) | #247B50 | #3FC07A | Income, gains |
| exp (money out) | #C4242A | #EF6B7E | Expenses, losses |
| inv | #9A5B0B | #E3B04F | Investments |
| net | #1D5FB4 | #6AA6FF | Net balance, transfers |
| warn | #B45309 | #F0A43A | Below goal, warnings |
| primary button | #1D1F20 | #F5F5F5 | One filled button per screen |

**Rules**

- One accent (teal) only.
- Colour goes on the data, not on the chrome around it.
- Text must reach 4.5:1 contrast.
- No violet, no navy.

## Type

- **Faces:** Inter for text, Plus Jakarta Sans for page titles only. Two faces at most.
- **Sizes:** page title 22–26px · card title 15px · body 13.5–14px · labels 12.5px · meta 12px · minimum 11px.
- **Numbers:** fixed-width (tabular) figures everywhere.
- **Case:** sentence case.

## Spacing and shape

- **Grid:** 4px base. Card padding 16–24px. Gap between cards 20px.
- **Radius:** cards 16px · controls 10px · chips full pill.
- **Height:** **every control (input, dropdown, button) is 40px tall.** Small buttons are 32px.
- **Shadows:** cards have a 1px border and no shadow; only popups and menus float with a shadow.

## Components

| Component | Spec |
|---|---|
| Stat card | Coloured dot + label, value 20–26px semibold, note line, chevron when it can be tapped |
| Category tile | Min 50px tall, icon 16px grey (teal when selected), name 11.5px over up to 2 lines; 3 columns on phone, 5 on desktop |
| Mode chips | 40px, 3 per row (2 or 4 for income), selected = teal tint |
| Popup | Max width 420 / 480 / 560px; title 17px; footer with Cancel + one primary |
| Badge / pill | 11.5px, pale tint with dark text of the same hue |
| Charts | One hue per series; thin donut with a legend table; 3–5 faint grid lines; ₹k axis labels |
| Card visual | Flat solid colour (6 choices), white text, usage bar |
| Empty state | Neutral round icon, heading, one sentence, action |

## Motion

- Entrances: 200–350ms fade and rise.
- Theme switch: a 380ms cross-fade.
- All motion is turned off when the device asks for reduced motion.

## Layout rules

- Cards in the same row share width and height, with no empty space at the bottom.
- Two-column summary on phones, four on desktop.
- Equal page margins (16px on phone, 24px on desktop).
