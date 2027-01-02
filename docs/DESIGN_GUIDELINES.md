# Design guidelines

How every E-Clearance screen looks and behaves. `npm test` checks the rules marked with ✓.

## Colors

All colors are named in `src/tokens.css`, each with a light and a dark value. ✓ `src/styles.css` uses only the names.

| Share | Use | Names |
|---|---|---|
| About 60% | Page and panels | `page`, `sheet`, `raised` |
| About 30% | Headers, buttons, links | `brand`, `main` |
| About 10% | What comes next | `gold` |

- Status colors are `cleared`, `hold`, `next` and `locked`. Use them on icons, words, borders and light tints, never as a large solid block, and never without an icon and a word.
- ✓ Text has a contrast of 4.5 to 1 or more, and controls 3 to 1 or more, in light and dark.
- In dark, higher surfaces are lighter: page, panel, dialog. No pure black and no pure white text.
- The barcode is always black on white. Scanners need it.
- Printing always uses the light colors.

## Space, corners and type

- ✓ Padding, margins and gaps are steps of 4: `s4`, `s8`, `s12`, `s16`, `s20`, `s24`, `s32`, `s40`, `s48`.
- A surface inside a rounded surface uses the outer corner minus the padding. Example: 24 minus 16 is 8.
- Forms and text stay narrow. Tables use the full width and become stacked rows on a phone. Nothing makes the page scroll sideways, down to 320 pixels wide.
- Separate parts with space and one thin line. Do not put a bordered box inside another only for decoration. The steps on the path have borders because the border shows their status.
- Numbers line up in columns. Small text is 14 pixels and never thin.
- Button labels stay on one line.

## Words

- Short sentences and sentence case. Say what the button does: "Mark as Cleared", not "Submit".
- An error says what happened and what to do next. Never show a technical code.
- Every field has its label above it. A gray example inside a field is only an example.
- A button that is off says why, close to it: "Waiting for SBO", or "Choose students" on the button.
- The first choice of a filter is always "All".

## Loading, empty and offline

- Slow pages show gray placeholders after 0.2 seconds. Fast pages do not flash.
- An empty list says so and offers the next step.
- Without internet, a bar stays at the top until the connection is back.
- Dialogs are for one short task or a serious choice, such as removing a record.

## Motion

- 150 to 220 milliseconds, only moving or fading. Nothing moves when the device asks for less motion.
- Only three things move: a pressed button, an opening dialog or menu, and the Cleared stamp.

## Keyboard

- The focus ring is always visible, 2 pixels wide, orange on light and gold on green.
- Everything works with a keyboard and with a USB scanner. The scanner's Enter can never press a button.
