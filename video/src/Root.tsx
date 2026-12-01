import React from "react";
import { AbsoluteFill, Audio, Composition, Sequence, staticFile } from "remotion";
import meta from "../public/shots/meta.json";
import { Captions } from "./components/paper";
import { Drawer, Flow, Hero, Stock } from "./scenes/Product";
import { Brand, Hook, Problem } from "./scenes/Opening";
import { Outro, PointInTime, Research, Speed } from "./scenes/Closing";
import { f, FPS, P, TL, TOTAL, type SceneT } from "./theme";

const SCENES: Record<string, React.FC<{ sc: SceneT; dur: number; symbol: string }>> = {
  hook: Hook,
  problem: Problem,
  brand: Brand,
  hero: Hero,
  flow: Flow,
  stock: Stock,
  drawer: Drawer,
  pit: PointInTime,
  research: Research,
  speed: Speed,
  outro: Outro,
};
const DARK_CAPTIONS = new Set(["brand"]);

const Film: React.FC = () => (
  <AbsoluteFill style={{ background: P.paper }}>
    {TL.scenes.map((sc) => {
      const S = SCENES[sc.id];
      const dur = f(sc.dur);
      return (
        <Sequence key={sc.id} from={f(sc.start)} durationInFrames={dur} name={sc.id}>
          <S sc={sc} dur={dur} symbol={meta.stock} />
          {sc.id !== "brand" && <Captions sc={sc} dark={DARK_CAPTIONS.has(sc.id)} />}
          {sc.lines.map((ln, i) => (
            <Sequence key={i} from={f(ln.start)} name={`vo ${sc.id} ${i}`}>
              <Audio src={staticFile(ln.file)} volume={1} />
            </Sequence>
          ))}
        </Sequence>
      );
    })}
    <Audio src={staticFile("audio/score.wav")} volume={0.55} />
  </AbsoluteFill>
);

export const Root: React.FC = () => <Composition id="TrikaalDemo" component={Film} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />;
