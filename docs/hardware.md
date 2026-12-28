# Hardware field notes

The first test platform is a Raspberry Pi 3 Model B and a home server. No Mirror, camera, sensor placement or landscape mount has been validated for Magpie. The paths below come from other builders and panel specifications. **Identify the actual panel before ordering a controller.**

## What to ask a seller

Ask for a photo of the rear model/FCC label and, if convenient, a photo with the screen lit and a tape measure across the lit diagonal. They need not open the unit. A lit image also helps spot lines, dark areas and uneven illumination.

- Model One / `2AOSD-RLSYM1R0` suggests Gen 1 (Qualcomm). Model 1.1 / `VPYLBEE5HY1MW` suggests Gen 2 (NXP). The label identifies a board family, not the panel.
- A lit diagonal around 43 inches points to BOE. A 40-inch measurement leaves two materially different controller paths. Do not infer a panel from the sale year, exterior branding or reset button alone.

See the [identification guide](https://lemon.glass/docs/mirror/identify/) for label photos and exceptions. If the controller cost determines whether the purchase makes sense, budget for the difficult path until the internal label is confirmed.

## Panel choice

All three documented panels are 1920 × 1080. The brightness and contrast figures below are nominal panel specifications, not measurements through the mirror. The [board-swap guide](https://lemon.glass/docs/mirror/panels/) records working and failed combinations.

| Panel and specification | Size | Typical light / contrast | HDMI conversion |
| --- | --- | --- | --- |
| [BOE DV430FHM-NN5](https://www.idtdisplay.com/products/boe-lcd-displays/othersize/DV430FHM-NN5.html) | 43 in | 700 nits / 1200:1 | Prefer a matching generic controller kit. Several owners report success. |
| [LM40SAMFHD700AG25WV, Samsung cell](https://www.panelook.com/upload/product/210800/202302093705.pdf) | 40 in | 700 nits / 3000:1 | A matching LVDS controller is a documented option. Verify the exact cable and power switch arrangement. |
| [Samsung LTI400HN01](https://www.twscreen.com/en/lcdpanel/19511) | 40 in | 700 nits / 4000:1 | Specific Samsung TV boards and a custom harness. Do not assume the other 40-inch kit will work. |

For the simplest conversion, favor the BOE or LM40. On paper the higher contrast of the 40-inch units could help hide black backgrounds. It does not establish a winner behind reflective glass. Compare leakage, viewing angle, panel condition and local controller availability before paying a premium.

For LTI400HN01, [builders report](https://github.com/olm3ca/mirror/issues/24) success with BN94-06778C. If scarce or expensive, investigate BN94-06711E, BN94-09776A and the [BN94-06692C build report](https://github.com/olm3ca/mirror/issues/24#issuecomment-7689304427). These are leads, not interchangeable kits. Check the board revision, LVDS mapping, power, backlight control and total cost including cables. Consider keeping the original electronics first.

**Electrical and mechanical safety:** The [teardown](https://lemon.glass/docs/mirror/hardware/) documents mains voltage and high-voltage LED outputs. Unplug before opening; have a qualified person handle power, harness and backlight work. Do not infer pinouts from connector shape. Horizontal mounting is unresolved. Verify frame load paths, retention of the glass and panel, ventilation, anchor ratings and wall structure before hanging it. Do not assume portrait hardware is rated sideways.

## Pick the least invasive client that passes

1. **Try the original compute board first if accessible.** It may preserve the camera, display and backlight controls without an HDMI conversion. A [Gen 2 Chromium kiosk](https://github.com/jmurzy/mirror1.1/blob/main/docs/gui.md) is documented. Test launch after reboot, rendering, camera access and memory pressure on the specific board. A working browser alone is insufficient.
2. **Use the Pi 3B as the reference thin client.** Start on a spare monitor with wired Ethernet and a USB UVC camera. Run the browser and capture agent together, leaving inference on the server. If this works and the stock board does not, fit the panel-specific controller. Upgrade the Pi only after identifying a rendering, capture or memory bottleneck.
3. **Treat stock camera reuse as optional.** The [camera teardown](https://lemon.glass/docs/mirror/hardware/) describes a 5 MP OV5640 and a reported OV5645 variant over MIPI CSI. Sharing an interface family with a Pi does not establish compatible wiring, power, drivers or optics. Avoid buying a ribbon adapter on that basis.

With the original board retained, [Glassworks' Gen 1 notes](https://github.com/GlassworksHQ/glassworks/blob/main/frames/lululemon-mirror/research/camera-stock.md) describe RTSP capture and [LemonadeMirror's Gen 2 guide](https://github.com/ikiiftekhar2/lemonademirror/blob/main/docs/developer-guide.md) exposes a V4L2 stream at `/dev/video10` in that stack. Neither is a guaranteed factory interface. Measure buffering, orientation and usable face size after rotating the mirror. A camera formerly at the top will now be off to one side.

## Presence and power

Start with low-rate, local camera motion detection. Keep frames local until a candidate approach. Compare that with a dedicated sensor if it misses still people, reacts to passersby or keeps the camera busier than desired.

The [sensor build notes](https://lemon.glass/docs/mirror/panels/) include LD2410C mmWave and ambient-light sensing. Whether radar works behind this particular coated glass and metalwork is an experiment. Compare an exposed sensor, a position behind glass outside the LCD footprint, and a discreet external position. Test with the enclosure closed. Measure misses, false wakes, the useful distance and departure delay. Do not rely on a PIR behind the glass without verifying it.

Aim to leave the controller, browser and capture path warm while switching just the backlight. Verify that the board supports independent blanking and dimming. If it does not, compare the latency and idle power of display standby against all-black pixels. Test for a gray rectangle at night, a vendor logo on wake and any HDMI renegotiation delay.

## Bench checklist

- [ ] Record model, board revision and panel label; omit serial numbers and personal photos from public logs.
- [ ] Test the stock kiosk, camera and backlight before replacing parts. Confirm a clean reboot without a keyboard.
- [ ] Measure the active rectangle within the glass. The [frame is about 1336 × 536 mm](https://lemon.glass/docs/mirror/hardware/) and only about two-thirds of its long axis is illuminated. Check both landscape orientations, overscan and where a person naturally stands.
- [ ] Verify camera framing, image rotation and exposure with the actual glass, both bright and dim. Compare camera-only wake and sensor placement.
- [ ] Run the [latency and recognition matrix](architecture.md#latency-budget-and-validation) while the browser animates and the server is busy. Record dropped frames, memory pressure, thermal behavior, wake power and idle power.
- [ ] Disconnect the network. Check for a connection error, no lingering agenda and automatic recovery. Separately, cover the camera while online and check the guest fallback.
- [ ] Resolve safe horizontal mounting and cable strain relief before installation.
