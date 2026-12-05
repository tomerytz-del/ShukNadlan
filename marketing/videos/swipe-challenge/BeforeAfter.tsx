// A before/after comparison: the "after" picture is uncovered by a handle that sweeps across, as on a property page.
// Sliders fill left to right in any language. Use it to show a renovation or an AI visualisation of the same room.
import React from "react";
import { Img, interpolate, useCurrentFrame } from "reelkit/frame";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const BeforeAfter: React.FC<{
  before: string;
  after: string;
  width: number;
  height: number;
  from: number; // frame the sweep starts
  frames: number; // how long it takes
  end?: number; // where the handle rests, 0..1 from the left (default 0.12: most of the picture is "after")
  accent: string;
}> = ({ before, after, width, height, from, frames, end = 0.12, accent }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [from, from + frames], [1, end], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const x = width * p;
  const img = { position: "absolute", inset: 0, width, height, objectFit: "cover" } as const;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <Img src={after} style={img} />
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: x, overflow: "hidden" }}>
        <Img src={before} style={img} />
      </div>
      <div style={{ position: "absolute", left: x - width * 0.006, top: 0, bottom: 0, width: width * 0.012, background: "#ffffff", boxShadow: "0 0 12px rgba(0,0,0,0.35)" }} />
      <div style={{ position: "absolute", left: x - width * 0.07, top: height * 0.5 - width * 0.07, width: width * 0.14, height: width * 0.14, borderRadius: "50%", background: "#ffffff", border: `${width * 0.012}px solid ${accent}`, boxShadow: "0 6px 20px rgba(0,0,0,0.3)" }} />
    </div>
  );
};
