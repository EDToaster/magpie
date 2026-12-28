# Design for the glass

The test for a good layout is whether someone can trace the LCD rectangle from the lit pixels. The answer should be no, regardless of the active modules. The current styling is a study, not a final theme.

## Shared rules

- Design for a horizontal mirror. Calibrate the actual illuminated rectangle and the comfortable reading area separately. The LCD may be offset inside the glass. Center content in the chosen reading area rather than assuming the center of the wall, glass and LCD coincide.
- Keep unused pixels pure black. Leave room for the reflection. Avoid corner widgets, headers, bars, cards, full-screen washes, scrollbars and edge-originating motion. Include glows and intermediate animation frames in the safe area.
- The display owns typography, color roles, contrast, spacing, alignment and motion. Modules supply content and intent. Layouts should collapse unused space rather than preserve vacant cells.
- Keep text still after arrival. Animate changes locally, honor reduced motion and stop drawing the sensing canvas when hidden. If the Pi struggles, reduce particle count and resolution before compromising reading speed.
- Black pixels alone cannot guarantee invisible edges. Check LCD leakage in a dark room, dim when possible and turn the backlight off at rest.

## Motion contract

| State | Visible behavior | Exit |
| --- | --- | --- |
| Rest | Black glass, no status light or controls | Local presence |
| Server unavailable while awake | Centered connection error, no old content or sensing loop | Fresh server snapshot or local sleep |
| Sensing or profile loading | One organic shape blooms near the center. No spinner, text, or fixed minimum duration. | Profile ready, timeout to guest, or departure |
| Reveal | The shape breaks into light as content resolves into place. A fast result can interrupt the bloom. | The light disappears completely |
| Reading | Only the chosen information, with no reserved space for the blob | Data update, changed audience or departure |
| Departure | Content fades into black without bringing the blob back | Backlight off, or reverse if someone returns |

A routine data refresh is not a new encounter. Change only what changed. When the audience changes, remove the previous personal view before showing another one. Never let a stale response restore a departed person's calendar.

## Input and configuration

The baseline interaction is walking up. A phone or desktop is the place to choose modules, connect accounts, reorder information, preview a profile, correct a mistaken match or hide the screen. No settings icon should float on the mirror.

Map any future gesture, voice command or physical button to the same small set of actions: next, previous, dismiss, select a view, sleep. Test deliberate gestures against normal grooming movements before relying on them. Voice and touch are optional, not hardware requirements. Editing accounts always happens through the separately authenticated management UI.

## Review the study

Run the [simulator](../README.md#run-the-simulator) and test these cases:

1. Wake and hold sensing with **S** once the dashboard is visible. Release with **S**. Watch the center: the light must disappear, with no residual particles or gap.
2. Press **P** twice before the first switch finishes. The last selection wins. Press **Space** during a transition, then wake again. A pending fade must not switch off the new view.
3. Try **R** and the click-to-reveal controls. These are simulation tools only. Production kiosk mode has no overlay, pointer or keyboard hints.
4. Compare the view in a wide browser, on a phone and with reduced motion enabled. Phone stacking is for review; the installed target is landscape.
5. On hardware, repeat from actual standing distance under daytime and nighttime lighting. Inspect for visible edges, glare, clipped motion, readability and dropped frames.
