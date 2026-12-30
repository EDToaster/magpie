import type { Theme } from "../../../packages/sdk/contract";
import stones from "./river-stones.svg";
import soundings from "./soundings.svg";
import daybreak from "./daybreak.svg";
import silk from "./silk.svg";
import afterglow from "./afterglow.svg";

export type ScenicTheme = Exclude<Theme, "original">;
// Centres, bounds and preferred type size in the artwork's 1200 × 675 viewBox.
// Slots are in reading order: anchor, support, then feature. No copy lives in the SVGs.
export type Slot = readonly [
  x: number,
  y: number,
  width: number,
  height: number,
  typeSize: number,
  tilt?: number,
];
type Scene = {
  name: string;
  art: string;
  solo: Slot;
  duo: [Slot, Slot];
  trio: [Slot, Slot, Slot];
};
export const scenes: Record<ScenicTheme, Scene> = {
  "river-stones": {
    name: "River Stones",
    art: stones,
    solo: [598, 342, 455, 206, 34],
    duo: [
      [550, 427, 458, 200, 31],
      [768, 211, 288, 118, 27],
    ],
    trio: [
      [404, 466, 460, 200, 30],
      [621, 249, 288, 115, 26],
      [920, 476, 312, 132, 23],
    ],
  },
  soundings: {
    name: "Soundings",
    art: soundings,
    solo: [605, 327, 378, 266, 35],
    duo: [
      [828, 322, 375, 227, 30],
      [337, 344, 310, 218, 29],
    ],
    trio: [
      [828, 322, 375, 227, 30],
      [335, 280, 297, 107, 27],
      [333, 426, 276, 143, 22],
    ],
  },
  daybreak: {
    name: "Daybreak",
    art: daybreak,
    solo: [798, 256, 425, 208, 36],
    duo: [
      [798, 231, 426, 184, 31],
      [399, 496, 395, 119, 28],
    ],
    trio: [
      [798, 231, 426, 184, 31],
      [375, 496, 352, 112, 29],
      [808, 492, 372, 118, 25],
    ],
  },
  silk: {
    name: "Silk",
    art: silk,
    solo: [559, 245, 600, 158, 35],
    duo: [
      [553, 240, 575, 155, 31],
      [411, 493, 362, 96, 28],
    ],
    trio: [
      [553, 240, 575, 155, 31],
      [403, 492, 350, 93, 27],
      [849, 449, 255, 82, 23, -12],
    ],
  },
  afterglow: {
    name: "Afterglow",
    art: afterglow,
    solo: [579, 354, 558, 157, 35],
    duo: [
      [435, 328, 361, 205, 30],
      [808, 360, 279, 135, 27],
    ],
    trio: [
      [427, 296, 360, 173, 30],
      [434, 411, 318, 79, 25],
      [809, 358, 287, 148, 23],
    ],
  },
};
