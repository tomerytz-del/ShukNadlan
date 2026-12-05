// A stack of phone-screen cards (screenshots) that fly right (save) or left (skip) at given frames, the way a
// swipe-to-browse app does: a short drag, then a fling with a stamp. Use it inside a phone screen box.
import React from "react";
import { Img, interpolate, useCurrentFrame } from "reelkit/frame";

export type Fling = { at: number; dir: 1 | -1 };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export const SwipeDeck: React.FC<{
  srcs: string[]; // card images, top first
  flings: Fling[]; // one per card, in order; card i leaves at flings[i]
  width: number;
  height: number;
  saveLabel: React.ReactNode;
  skipLabel: React.ReactNode;
  overlay?: (index: number) => React.ReactNode; // drawn on top of a given card (moves with it)
}> = ({ srcs, flings, width, height, saveLabel, skipLabel, overlay }) => {
  const frame = useCurrentFrame();
  const PRE = 5, FLY = 9;
  let top = flings.findIndex((f) => frame < f.at + FLY);
  if (top === -1) top = srcs.length - 1;
  const cards = [] as React.ReactNode[];
  for (let i = Math.min(srcs.length - 1, top + 1); i >= top; i--) {
    const f = flings[i];
    let x = 0, rot = 0, stamp = 0;
    if (f && i === top) {
      const t = frame - (f.at - PRE);
      const pre = interpolate(t, [0, PRE], [0, 1], { ...clamp, easing: ease });
      const fly = interpolate(t, [PRE, PRE + FLY], [0, 1], { ...clamp, easing: (u) => u * u });
      x = f.dir * width * (0.1 * pre + 1.25 * fly);
      rot = f.dir * (4 * pre + 14 * fly);
      stamp = interpolate(t, [1, PRE + 2], [0, 1], clamp);
    }
    // the card below grows slightly into place as the top card leaves
    const under = i === top + 1 && flings[top] ? interpolate(frame - flings[top].at, [-PRE, FLY], [0.96, 1], clamp) : 1;
    cards.push(
      <div key={i} style={{ position: "absolute", inset: 0, transform: `translateX(${x}px) rotate(${rot}deg) scale(${under})`, transformOrigin: "50% 90%" }}>
        <Img src={srcs[i]} style={{ width, height, objectFit: "cover", display: "block" }} />
        {overlay ? overlay(i) : null}
        {f && stamp > 0 ? (
          <div style={{ position: "absolute", top: height * 0.3, [f.dir === 1 ? "left" : "right"]: width * 0.08, opacity: stamp, transform: `rotate(${f.dir === 1 ? -12 : 12}deg) scale(${1.25 - 0.25 * stamp})` }}>
            {f.dir === 1 ? saveLabel : skipLabel}
          </div>
        ) : null}
      </div>
    );
  }
  return <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>{cards}</div>;
};
