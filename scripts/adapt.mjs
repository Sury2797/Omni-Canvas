import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const { rows } = JSON.parse(await readFile("scripts/bits-lock.json", "utf8"));
import { promptBar } from "./prompt-bar.mjs";
import { airBit } from "./air-bits.mjs";
const verify = process.argv.includes("--check");
async function output(path, body) {
  if (
    !verify ||
    (process.argv.includes("--registry") && path === "components/effects.ts")
  )
    return writeFile(path, body);
  const original = await readFile(path, "utf8");
  if (original.replaceAll("\r\n", "\n") !== body.replaceAll("\r\n", "\n")) {
    console.error("Drift:", path);
    process.exitCode = 1;
  }
}
const recipes = {
  text: "ASCIIText BlurText CircularText DecryptedText DepthText EchoText FallingText FoldText ParticleText ShinyText Shuffle SplitFlapText SplitText StrokeText TechText TextType TextLoop WarpText ElasticMesh NeonLogo",
  children:
    "FuzzyText GlitchText GradientText ScrambledText ScrollFloat ScrollReveal AnimatedContent ElectricBorder FadeContent GlareHover Magnet BorderGlow PixelCard SpotlightCard ClickSpark",
  art: "CrystalizedBall Cubes CursorGrid LaserFlow MetaBalls PixelTrail Ribbons ShapeBlur Strands",
  list: "RotatingText ScrollVelocity",
  special: "CurvedLoop TrueFocus PixelSwap PixelTransition",
  input:
    "GlideSelect JellyRadio RubberSegment PeekRating SpringCheck SquishSwitch CometDial ElasticSlider WakeSlider SloshGauge ScrubField PulseHeart CurvedInput CodeSlots",
  host: "AnimatedList Folder Counter PromptBar StatusMark LatticeLoader CallChip ThoughtLine SignalOrb RefineFrame WarmTooltip ContextMeter SwipeToast",
  control:
    "TimeWheel OptionWheel BellToggle AgentRelay MentionDeck GhostComplete ChapterRail TrimRange",
  canvas:
    "BlobCursor Crosshair GhostCursor GlowCursor Noise SplashCursor SwarmCursor TargetCursor TextCursor Antigravity CRTWarp GridScan HoloMosaic ParticleRays ShapeWaves",
  typeface:
    "CountUp VariableProximity TextPressure MetallicPaint StarBorder GlassSurface GradualBlur",
  media:
    "MaskedHeading DitherVeil ElectricLogo HalftoneReveal ImageTrail OrbitImages RippleDistortion ScrollExpand StickerPeel AccordionGallery BounceCards CardSwap ChromaGrid CircularCarousel CircularGallery DecayCard DepthCarousel DomeGallery DriftWall FlexCarousel FluidGlass FlyingPosters HoloCard InfiniteMenu InfiniteSpiral Lanyard LiquidDrag Masonry MorphSlider ProfileCard Stack TiltedCard FocusLens PaperCrumple GridDistortion GridMotion PinCluster",
  deck: "LogoLoop BubbleMenu CardNav Carousel Dock FlowingMenu GlassIcons GooeyNav LineSidebar MagicBento PillNav ReflectiveCard ScrollStack StaggeredMenu Stepper ActivityRibbon BranchedMenu FlipCard FolderFloat KeyReveal RewriteDiff SourceStack TearTicket ModelViewer",
  action:
    "SpecularButton AgentGate DodgeField FoldSend FuseButton HoldButton Shredder SlideCommit SlingButton SwipeRow VoicePill",
};
const out = {},
  loaders = [];
await mkdir("components/bits", { recursive: true });
for (const r of rows) {
  const id = r.id;
  let kind = Object.keys(recipes).find((k) =>
    recipes[k].split(" ").includes(id),
  );
  if (
    r.category === "Backgrounds" &&
    !r.flags.length &&
    !["GridDistortion", "GridMotion", "HoloMosaic", "CRTWarp"].includes(id)
  )
    kind = "art";
  if (!kind || r.error) throw Error("Missing adapter " + id);
  if (kind === "control") kind = "input";
  if (kind === "canvas") kind = "art";
  const bytes = await readFile("../qa/bits/" + id + "-TS-TW.json");
  if (createHash("sha256").update(bytes).digest("hex") !== r.sha256)
    throw Error(id);
  const entry = JSON.parse(bytes),
    original = entry.files[0].content;
  // Never load remote demo data, fonts or tracking models. Card images come from the local document.
  const source = original
    .replace(
      /(?<!\/\/)https:\/\/(?:images\.unsplash\.com|picsum\.photos|reactbits\.dev\/assets|fonts\.googleapis\.com|cdn\.jsdelivr\.net)[^'"`\s]*/g,
      "",
    )
    .replace(/@import url\([^)]+\);/g, "")
    .replace(/Roboto Flex/g, "Geist Variable")
    .replace(
      "<style dangerouslySetInnerHTML={{ __html: cssStyles }} />",
      "<style>{cssStyles}</style>",
    )
    .replace(/else if \(item\?\.link\) window\.open[^\n]+/g, "")
    .replace(
      /navigator.mediaDevices/g,
      id === "VoicePill"
        ? "navigator.mediaDevices"
        : "(undefined as MediaDevices | undefined)",
    )
    .replace(
      /await \(undefined as MediaDevices \| undefined\)\.getUserMedia\(\{[^;]+;/,
      "await Promise.reject<MediaStream>(new Error('Camera disabled'));",
    );
  const adapted =
    id === "ContextMeter"
      ? source.replace(/ tokens(?=[`<]| used)/g, " characters")
      : source;
  if (
    entry.files.length !== 1 ||
    !source.includes("export default") ||
    (source.includes("navigator.mediaDevices") && id !== "VoicePill") ||
    /document.cookie|window.location|window.open|new Function|innerHTML\s*=|from ['"]\./.test(
      source,
    )
  ) {
    console.log("hold", id);
    throw Error("Unsupported import: " + id);
  }
  await output(
    "components/bits/" + id + ".tsx",
    airBit(
      id,
      id === "PromptBar"
        ? promptBar(source)
        : id === "PixelSwap"
          ? source.replace("timer = setTimeout(", "timer = window.setTimeout(")
          : adapted,
    ),
  );
  if (kind === "host") continue;
  out[id] = kind;
  const colors = Array.from(
    source.matchAll(/^\s{2}(\w*(?:[cC]olor|[bB]ackground))\??:\s*string;/gm),
    (m) => m[1],
  );
  loaders.push(
    id +
      ':airBit("' +
      id +
      '",' +
      JSON.stringify([...new Set(colors)]) +
      ',()=>import("./bits/' +
      id +
      '"))',
  );
}
await output(
  "lib/effects.ts",
  "// Generated by scripts/adapt.mjs\nexport const effects=" +
    JSON.stringify(out, null, 2) +
    " as const;\nexport type Effect=keyof typeof effects;\n",
);
await output(
  "components/effects.ts",
  'import {airBit} from "./AirBit";\nexport const loaders={\n' +
    loaders.join(",\n") +
    "\n};\n",
);
console.log(loaders.length);
