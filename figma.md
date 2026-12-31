# Decant in Figma

File: https://www.figma.com/design/u87yJ7Exy1b6arB18KAl5m/Workspace?node-id=0-1 (page "Decant", `0:1`)

Baseline: Decant 1.6.3, commit e2c3172.

| Section | Node | Holds |
|---|---|---|
| 00 Cover | `6:3` | Index, status, changelog |
| 01 Product map | `6:4` | Structure and flow `15:5598`, data `15:5730`, formats and settings `15:5856`, screen states `15:6066` |
| 02 Foundations | `6:5` | Color `15:6178`, type, space and shape `15:6546`, motion, layout and code names `15:6710` |
| 03 Components | `6:6` | Icons `6:10`, actions `7:2`, controls `8:66`, files and formats `9:85`, navigation and containers `10:290`, site parts (archive only, except Banner) `17:5634`, tool parts (current) `28:12744` |
| 04 Screens | `6:7` | Today's design, 8 screens at 1440, 768 and 402. Dark at 1440 and 402 |
| 05 Policies | `6:8` | Design rules, product and release rules |
| 06 Proposals | `6:9` | Add, change, remove, and the decisions made on 2026-12-29 |
| 07 Convert | `32:12898` | The current design, built in the app. Phone, tablet and desktop, 19 screens each, plus notes. Replaces Home and Your files |
| 08 Settings | `38:18135` | Settings and formats at three sizes, built in the app |
| 09 Clean | `38:19883` | Clean at three sizes, built in the app |
| 10 LinkedIn launch | `61:32126` | Four posts to pick from, each with a cover, a read me and a decision record |
| 11 Install | `79:33424` | Adding Decant to a home screen: the card after a finished file, the row in Settings and the steps for an iPhone |
| 12 Offline downloads | `97:38978` | The warning on first open, the reminder, the notice on a file, and the converters in Settings |
| 13 Motion | `128:35447` | The five movements, step by step and playable, built in the app: button to progress, preview handoff, tab glide, switch squash, menu from its button |
| 14 Back and everyday checks | `232:36527` | Where Back leads, the everyday checks, and two clearer messages, built in the app |
| 15 App motion | `239:37545` | How every screen, list and file moves, built in the app. The code is `src/ui/motion.ts` |
| 90 Archive | `18:5762` | Home, first try. Do not build from it |
| 91 Archive | `23:8522` | Your files, first try. Do not build from it |

Phone screens are iPhone 16 Pro, 402 by 874, inside a device frame. The page is the layer named `page`.

Variables: `Decant / Primitives`, `Decant / Color` (Light, Dark), `Decant / Size`. The code syntax on each color is the CSS name from before the redesign. The new names are at the top of `src/styles/app.css`.

## How new work is laid out

It follows the method of the section `reference` (`46:38372`), which comes from another project. Take its method, not its look.

- Each feature gets one section. It opens with a read me, a dev map (each control and the code behind it), the parts used, and a record of decisions.
- Screens form a grid: one row per state, in the order a person meets them, and one column per width.
- Only what exists or was agreed is drawn, and stand-ins are named.

Section 08 has the first dev map (`56:32129`) and decision record (`56:32167`).
