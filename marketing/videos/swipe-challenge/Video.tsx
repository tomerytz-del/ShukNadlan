import React from "react";
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "reelkit/frame";
import { Captions, Grain, Music, SceneFrame, Sfx, Vignette, Voiceover, font, onWord, sceneById, wordFrame } from "reelkit/kit";
import type { VideoProps } from "reelkit/kit";
import { SwipeDeck } from "./SwipeDeck";
import type { Fling } from "./SwipeDeck";
import { BeforeAfter } from "./BeforeAfter";

// "How many apartments can you find before this video ends?" - a challenge reel for buyers and renters.
// Same series look as one-place: warm off-white ground, sapphire, gold, heebo. The phone shows the real /swipe
// screens captured from the live site; the before/after is a real listing photo and its real AI visualisation.
const palette = {
  bg: "#F7F5F0",
  ink: "#0d1b3d",
  hero: "#0e2a6b",
  accent: "#c9a227",
  save: "#1f8a4c",
  skip: "#0e2a6b",
  heart: "#e5484d",
};
const heebo = font("heebo");

const IMG = {
  logo: "assets/user/a-a8d210c2-logo-shuknadlan.png",
  bottom: "assets/user/a-d8c362b5-bottom.png",
  before: "assets/user/a-70acf621-viz-b9.jpg",
  after: "assets/user/a-1374654e-viz-a9.jpg",
  c00: "assets/user/a-5280737f-card00.jpg",
  c01: "assets/user/a-6ee65344-card01.jpg",
  c02: "assets/user/a-cc375b97-card02.jpg",
  c10: "assets/user/a-b836f8b9-card10.jpg",
  c14: "assets/user/a-0a71c472-card14.jpg",
  c28: "assets/user/a-21e7100e-card28.jpg",
  c29: "assets/user/a-b47d84ce-card29.jpg",
};
const SFX = {
  whoosh: "assets/lib/sfx-ui-soft-whoosh/clip.mp3",
  pop: "assets/lib/sfx-ui-bubble-pop/clip.mp3",
  tap: "assets/lib/sfx-ui-glass-tap/clip.mp3",
  sparkle: "assets/lib/sfx-ui-sparkle-shimmer/clip.mp3",
  chime: "assets/lib/sfx-ui-success-chime/clip.mp3",
  impact: "assets/lib/sfx-ui-soft-impact/clip.mp3",
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const snappy = { damping: 13, stiffness: 170 };
const smooth = { damping: 18, stiffness: 120 };

// A whole Hebrew line entering: full opacity within 2 frames, short rise, small settle. Hidden before `at`.
const shown = (frame: number, at: number, fps: number, H: number, from = 1.08): React.CSSProperties => {
  if (frame < at) return { opacity: 0 };
  const p = spring({ frame: frame - at, fps, config: snappy });
  return { opacity: interpolate(frame - at, [0, 2], [0, 1], clamp), transform: `translateY(${(1 - p) * H * 0.015}px) scale(${from - (from - 1) * p})` };
};

const Line: React.FC<{ size: number; weight?: number; color?: string; children: React.ReactNode }> = ({ size, weight = 900, color = palette.hero, children }) => (
  <div style={{ fontFamily: heebo, fontSize: size, fontWeight: weight, color, direction: "rtl", whiteSpace: "nowrap", lineHeight: 1.12, textAlign: "center" }}>{children}</div>
);

const Heart: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 48 48"><path d="M24 41S6 30 6 17.5A9.5 9.5 0 0 1 24 13a9.5 9.5 0 0 1 18 4.5C42 30 24 41 24 41z" fill={color} /></svg>
);
const Cross: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 48 48"><path d="M12 12L36 36M36 12L12 36" stroke={color} strokeWidth={7} strokeLinecap="round" /></svg>
);

const Stamp: React.FC<{ text: string; color: string; size: number; icon: React.ReactNode }> = ({ text, color, size, icon }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.3, border: `${size * 0.12}px solid ${color}`, color, background: "rgba(255,255,255,0.92)", borderRadius: size * 0.4, padding: `${size * 0.15}px ${size * 0.5}px`, fontFamily: heebo, fontWeight: 900, fontSize: size, direction: "rtl", whiteSpace: "nowrap" }}>
    {icon}
    <span>{text}</span>
  </div>
);

const Chip: React.FC<{ size: number; bg: string; color: string; children: React.ReactNode; ltr?: boolean }> = ({ size, bg, color, children, ltr }) => (
  <div style={{ display: "inline-flex", alignItems: "center", gap: size * 0.35, background: bg, color, padding: `${size * 0.3}px ${size * 0.75}px`, borderRadius: size * 2, fontFamily: heebo, fontWeight: 800, fontSize: size, direction: ltr ? "ltr" : "rtl", whiteSpace: "nowrap", boxShadow: "0 10px 30px rgba(14,42,107,0.18)" }}>{children}</div>
);

export const Video: React.FC<VideoProps> = ({ manifest, urls }) => {
  const frame = useCurrentFrame();
  const real = useVideoConfig();
  const fps = real.fps;
  // Laid out on a 9:16 stage; in a square frame the stage is scaled into the band that holds the content.
  const square = real.height / real.width < 1.2;
  const W = real.width;
  const H = square ? Math.round((W * 16) / 9) : real.height;
  const STAGE = square ? 0.58 : 1;
  const total = real.durationInFrames;

  const hook = sceneById(manifest, "hook");
  const swipe = sceneById(manifest, "swipe");
  const viz = sceneById(manifest, "viz");
  const all = sceneById(manifest, "all");
  const cta = sceneById(manifest, "cta");
  type S = typeof hook;
  const on = (s: S, w: string) => s.startFrame + onWord(s, w);

  // ---------- the deck: every fling lands on a word ----------
  const deck = [IMG.c00, IMG.c14, IMG.c02, IMG.c28, IMG.c10, IMG.c01, IMG.c29, IMG.c00, IMG.c14, IMG.c02, IMG.c28, IMG.c29];
  const flings: Fling[] = [
    { at: 12, dir: 1 },
    { at: on(hook, "נגמר?"), dir: -1 },
    { at: on(swipe, "ימינה"), dir: 1 },
    { at: on(swipe, "שמאלה"), dir: -1 },
    { at: swipe.startFrame + swipe.durationFrames - 6, dir: -1 },
    { at: on(all, "מאות"), dir: 1 }, // the visualised apartment is saved
    { at: on(all, "בעפולה"), dir: -1 },
    { at: on(all, "היועצים,"), dir: 1 },
    { at: on(all, "במקום"), dir: -1 },
    { at: on(cta, "להחליק."), dir: 1 },
    { at: on(cta, "מחכה."), dir: 1 },
  ];
  const saved = flings.filter((f) => f.dir === 1 && frame >= f.at + 4).length;
  const lastSave = flings.filter((f) => f.dir === 1 && frame >= f.at + 4).slice(-1)[0];

  // ---------- the phone ----------
  const SW = W * 0.58;
  const CARD_H = SW * (1710 / 1170);
  const BAR_H = SW * (282 / 1170);
  const SH = CARD_H + BAR_H;
  const PAD = SW * 0.03;
  const PW = SW + PAD * 2, PH = SH + PAD * 2;
  const phoneTop = H * 0.205;
  // the phone steps back for the payoff
  const out = spring({ frame: frame - cta.startFrame, fps, config: smooth });
  const phoneScale = 1 - 0.3 * out;
  const phoneShift = H * 0.16 * out;

  // the AI visualisation sits over the card that is on top during scene 3, and leaves with it
  const tapAt = on(viz, "עצרתם");
  const revealAt = on(viz, "תראו");
  const vizOverlay = (i: number) =>
    i === 5 && frame >= revealAt - 3 ? (
      <div style={{ position: "absolute", inset: 0, opacity: interpolate(frame, [revealAt - 3, revealAt], [0, 1], clamp) }}>
        <BeforeAfter before={urls[IMG.before]} after={urls[IMG.after]} width={SW} height={CARD_H} from={revealAt + 2} frames={Math.round(fps * 1.1)} accent={palette.accent} />
        <div style={{ position: "absolute", top: CARD_H * 0.05, width: "100%", display: "flex", justifyContent: "center", direction: "rtl" }}>
          <Chip size={SW * 0.055} bg={palette.hero} color="#ffffff"><span style={{ color: palette.accent }}>✦</span><span>הדמיית AI</span></Chip>
        </div>
        <div style={{ position: "absolute", bottom: CARD_H * 0.05, left: SW * 0.04, direction: "rtl" }}><Chip size={SW * 0.04} bg="rgba(13,27,61,0.75)" color="#ffffff">לפני</Chip></div>
        <div style={{ position: "absolute", bottom: CARD_H * 0.05, right: SW * 0.04, direction: "rtl" }}><Chip size={SW * 0.04} bg={palette.accent} color={palette.ink}>אחרי</Chip></div>
      </div>
    ) : null;

  // the finger: a soft ring that rides each drag, and a tap to stop on the card in scene 3
  const fingerFor = flings.find((f) => frame >= f.at - 8 && frame < f.at + 2);
  const finger = (() => {
    if (fingerFor) {
      const t = frame - (fingerFor.at - 8);
      const x = SW * 0.5 + fingerFor.dir * SW * interpolate(t, [0, 10], [-0.05, 0.3], clamp);
      const o = interpolate(t, [0, 2, 8, 10], [0, 1, 1, 0], clamp);
      return { x, y: CARD_H * 0.62, o };
    }
    const t = frame - tapAt;
    if (t > -6 && t < 12) return { x: SW * 0.5, y: CARD_H * 0.5, o: interpolate(t, [-6, 0, 6, 12], [0, 1, 1, 0], clamp) };
    return null;
  })();

  // ---------- the countdown and the saved counter ----------
  const left = Math.max(0, Math.ceil((total - frame) / fps));
  const clock = `0:${String(left).padStart(2, "0")}`;
  const bump = lastSave ? spring({ frame: frame - lastSave.at - 4, fps, config: snappy }) : 1;

  const voice = (s: S) => (
    <>
      {square ? null : <Captions words={s.words} group={manifest.captions} rtl face={heebo} highlight={palette.accent} mode="highlight" bottom={0.075} />}
      {s.voiceoverKey ? <Voiceover src={urls[s.voiceoverKey]} /> : null}
    </>
  );

  const headline = (a: string, b: string, at: number, at2: number, until: number) =>
    frame < until ? (
      <div style={{ position: "absolute", top: H * 0.045, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: H * 0.004, opacity: interpolate(frame, [until - 4, until], [1, 0], clamp) }}>
        <div style={shown(frame, at, fps, H)}><Line size={W * 0.072}>{a}</Line></div>
        <div style={shown(frame, at2, fps, H)}><Line size={W * 0.072} color={palette.accent}>{b}</Line></div>
      </div>
    ) : null;

  const stage = (
    <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "50% 0%", transform: square ? `translate(0px, 0px) scale(${STAGE})` : undefined }}>
      {/* headlines */}
      {headline("כמה דירות תספיקו למצוא", "לפני שהסרטון נגמר?", 0, on(hook, "לפני"), swipe.startFrame)}
      {frame >= swipe.startFrame && frame < viz.startFrame ? (
        <div style={{ position: "absolute", top: H * 0.055, width: "100%", display: "flex", justifyContent: "center", gap: W * 0.03, direction: "rtl" }}>
          <div style={shown(frame, on(swipe, "ימינה"), fps, H, 1.15)}><Chip size={W * 0.05} bg={palette.save} color="#ffffff"><Heart size={W * 0.05} color="#ffffff" /><span>ימינה שומרים</span></Chip></div>
          <div style={shown(frame, on(swipe, "שמאלה"), fps, H, 1.15)}><Chip size={W * 0.05} bg={palette.skip} color="#ffffff"><Cross size={W * 0.045} color="#ffffff" /><span>שמאלה מדלגים</span></Chip></div>
        </div>
      ) : null}
      {headline("עצרתם על אחת?", "תראו מה היא יכולה להיות", tapAt, revealAt, all.startFrame)}
      {headline("מאות נכסים", "בעפולה והעמק", on(all, "מאות"), on(all, "בעפולה"), cta.startFrame)}

      {/* timer and saved counter, just above the phone */}
      <div style={{ position: "absolute", top: phoneTop - H * 0.05 + phoneShift, left: (W - PW * phoneScale) / 2, width: PW * phoneScale, display: "flex", justifyContent: "space-between", alignItems: "center", opacity: interpolate(frame, [total - 10, total - 2], [1, 1], clamp) }}>
        <Chip size={W * 0.042} bg="#ffffff" color={palette.heart}>
          <span style={{ display: "inline-block", transform: `scale(${1 + 0.35 * (1 - bump)})` }}><Heart size={W * 0.045} color={palette.heart} /></span>
          <span style={{ color: palette.ink }}>{`נשמרו ${saved}`}</span>
        </Chip>
        <Chip size={W * 0.042} bg={left <= 3 ? palette.heart : palette.hero} color="#ffffff" ltr>
          <span>⏱</span>
          <span>{clock}</span>
        </Chip>
      </div>

      {/* the phone */}
      <div style={{ position: "absolute", left: (W - PW) / 2, top: phoneTop, width: PW, height: PH, borderRadius: SW * 0.09, background: "#0b1530", boxShadow: "0 40px 90px rgba(13,27,61,0.28)", transform: `translateY(${phoneShift}px) scale(${phoneScale})`, transformOrigin: "50% 0%" }}>
        <div style={{ position: "absolute", left: PAD, top: PAD, width: SW, height: SH, borderRadius: SW * 0.07, overflow: "hidden", background: "#13204a" }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: SW, height: CARD_H }}>
            <SwipeDeck
              srcs={deck.map((k) => urls[k])}
              flings={flings}
              width={SW}
              height={CARD_H}
              saveLabel={<Stamp text="שמירה" color={palette.save} size={SW * 0.075} icon={<Heart size={SW * 0.075} color={palette.save} />} />}
              skipLabel={<Stamp text="דילוג" color={palette.skip} size={SW * 0.075} icon={<Cross size={SW * 0.065} color={palette.skip} />} />}
              overlay={vizOverlay}
            />
            {finger ? (
              <div style={{ position: "absolute", left: finger.x - SW * 0.08, top: finger.y - SW * 0.08, width: SW * 0.16, height: SW * 0.16, borderRadius: "50%", background: "rgba(255,255,255,0.35)", border: `${SW * 0.008}px solid rgba(255,255,255,0.95)`, boxShadow: "0 6px 18px rgba(0,0,0,0.25)", opacity: finger.o }} />
            ) : null}
          </div>
          <Img src={urls[IMG.bottom]} style={{ position: "absolute", left: 0, top: CARD_H, width: SW, height: BAR_H }} />
        </div>
      </div>

      {/* the payoff: logo, the line and the address */}
      {frame >= cta.startFrame ? (
        <div style={{ position: "absolute", top: H * 0.035, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: H * 0.01, direction: "rtl" }}>
          <div style={shown(frame, cta.startFrame + 2, fps, H, 1.12)}><Img src={urls[IMG.logo]} style={{ height: H * 0.07 }} /></div>
          <div style={shown(frame, on(cta, "תתחילו"), fps, H)}><Line size={W * 0.068}>תתחילו להחליק</Line></div>
          <div style={shown(frame, on(cta, "הבית"), fps, H, 1.04)}>
            <Chip size={W * 0.045} bg={palette.accent} color={palette.ink} ltr>shuknadlan.co.il/swipe</Chip>
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 80% at 50% 40%, #ffffff 0%, ${palette.bg} 55%, #efe9dc 100%)` }}>
      {stage}

      <SceneFrame from={hook.startFrame} durationInFrames={hook.durationFrames} enter="cut" exit="cut">
        <Sfx src={urls[SFX.whoosh]} at={10} volume={0.22} />
        <Sfx src={urls[SFX.pop]} at={16} volume={0.2} />
        <Sfx src={urls[SFX.whoosh]} at={onWord(hook, "נגמר?")} volume={0.18} />
        {voice(hook)}
      </SceneFrame>
      <SceneFrame from={swipe.startFrame} durationInFrames={swipe.durationFrames} enter="cut" exit="cut">
        <Sfx src={urls[SFX.whoosh]} at={onWord(swipe, "ימינה")} volume={0.2} />
        <Sfx src={urls[SFX.pop]} at={onWord(swipe, "ימינה") + 4} volume={0.22} />
        <Sfx src={urls[SFX.whoosh]} at={onWord(swipe, "שמאלה")} volume={0.18} />
        <Sfx src={urls[SFX.whoosh]} at={swipe.durationFrames - 8} volume={0.16} />
        {voice(swipe)}
      </SceneFrame>
      <SceneFrame from={viz.startFrame} durationInFrames={viz.durationFrames} enter="cut" exit="cut">
        <Sfx src={urls[SFX.tap]} at={onWord(viz, "עצרתם")} volume={0.25} />
        <Sfx src={urls[SFX.sparkle]} at={wordFrame(viz, "תראו")} volume={0.26} />
        {voice(viz)}
      </SceneFrame>
      <SceneFrame from={all.startFrame} durationInFrames={all.durationFrames} enter="cut" exit="cut">
        <Sfx src={urls[SFX.whoosh]} at={onWord(all, "מאות")} volume={0.18} />
        <Sfx src={urls[SFX.pop]} at={onWord(all, "מאות") + 4} volume={0.22} />
        <Sfx src={urls[SFX.whoosh]} at={onWord(all, "בעפולה")} volume={0.16} />
        <Sfx src={urls[SFX.whoosh]} at={onWord(all, "היועצים,")} volume={0.16} />
        <Sfx src={urls[SFX.pop]} at={onWord(all, "היועצים,") + 4} volume={0.2} />
        <Sfx src={urls[SFX.whoosh]} at={onWord(all, "במקום")} volume={0.16} />
        {voice(all)}
      </SceneFrame>
      <SceneFrame from={cta.startFrame} durationInFrames={cta.durationFrames} enter="cut" exit="cut">
        <Sfx src={urls[SFX.impact]} at={2} volume={0.22} />
        <Sfx src={urls[SFX.pop]} at={onWord(cta, "להחליק.") + 4} volume={0.2} />
        <Sfx src={urls[SFX.chime]} at={onWord(cta, "מחכה.") + 4} volume={0.24} />
        {voice(cta)}
      </SceneFrame>

      {square
        ? manifest.scenes.map((s) => (
            <SceneFrame key={s.id} from={s.startFrame} durationInFrames={s.durationFrames} enter="cut" exit="cut">
              <Captions words={s.words} group={manifest.captions} rtl face={heebo} highlight={palette.accent} mode="highlight" bottom={0.03} />
            </SceneFrame>
          ))
        : null}
      {manifest.music ? <Music src={urls[manifest.music.key]} duckTo={0.5} /> : null}
      <Grain blend="multiply" opacity={0.04} />
      <Vignette strength={0.1} />
    </AbsoluteFill>
  );
};
