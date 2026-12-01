import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  bgStyleForSet,
  brandCustomBackgroundSets,
  brandCustomBgImage,
  brandDarkInk,
  brandDefaultBackgroundStyle,
  brandUsableBackgroundSets,
  DEFAULT_BRAND,
  DEFAULT_DARK_INK,
  normalizeBackgroundStyle,
  setActiveBrand,
  type BrandLogoSlot,
  type BrandProfile,
} from "../src/brand";
import { accentOf, bgImageUrl, brandAccent, brandAccents, brandDarks, darkInk, inkA, inkOf, withBrand } from "../src/mgm/shared";
import { pickBrandBug, pickBrandLogo, pickBrandLogoForMode } from "../src/mgm/logos";
import { logoPlan } from "../src/mgm/logo";
import { textOnBox } from "../src/mgm/colours";

const slot = (file: string): BrandLogoSlot => ({
  file,
  width: 700,
  height: 875,
  box: { l: 0.2, t: 0.2, w: 0.6, h: 0.6 },
});

const makeBrand = (overrides: Partial<BrandProfile> = {}): BrandProfile => ({
  ...DEFAULT_BRAND,
  id: "test-uni",
  name: "Test University",
  scope: "local",
  ...overrides,
});

afterEach(() => {
  setActiveBrand(DEFAULT_BRAND);
});

describe("Brand dark ink colour", () => {
  it("defaults to #1C1E21 and supports custom brand darkInk across ink helpers", () => {
    setActiveBrand(DEFAULT_BRAND);
    assert.equal(brandDarkInk(), DEFAULT_DARK_INK);
    assert.equal(darkInk(), "#1C1E21");
    assert.equal(inkOf("white"), "#1C1E21");
    assert.equal(inkA("white", 0.5), "rgba(28,30,33,0.5)");
    assert.equal(accentOf("white"), "#1C1E21");

    setActiveBrand(makeBrand({ darkInk: "#2a2526" }));
    assert.equal(brandDarkInk(), "#2A2526");
    assert.equal(darkInk(), "#2A2526");
    assert.equal(inkOf("white"), "#2A2526");
    assert.equal(inkA("white", 0.78), "rgba(42,37,38,0.78)");
    assert.equal(accentOf("white"), "#2A2526");
    assert.equal(inkOf("midnight"), "#FFFFFF");
    assert.equal(textOnBox("#FFFFFF", "#F8F8F8"), "#2A2526");
  });

  it("falls back safely when darkInk is invalid", () => {
    setActiveBrand(makeBrand({ darkInk: "not-a-hex" }));
    assert.equal(darkInk(), DEFAULT_DARK_INK);
  });
});

describe("Custom background sets & defaults", () => {
  it("normalises legacy backgrounds.custom into a single set and applies defaultStyle", () => {
    const legacy = makeBrand({
      backgrounds: {
        defaultStyle: "custom",
        custom: {
          midnight: "/brand-assets/local/test-uni/bg-midnight.png",
          white: "/brand-assets/local/test-uni/bg-white.png",
        },
      },
    });
    setActiveBrand(legacy);
    const sets = brandCustomBackgroundSets(legacy);
    assert.equal(sets.length, 1);
    assert.equal(sets[0].id, "custom");
    assert.equal(brandDefaultBackgroundStyle(legacy), "custom");
    assert.equal(bgImageUrl("", "midnight", "custom"), "/brand-assets/local/test-uni/bg-midnight.png");
    assert.equal(bgImageUrl("", "white", "custom"), "/brand-assets/local/test-uni/bg-white.png");
    assert.equal(bgImageUrl("", "midnight", "solid"), "");
    assert.equal(bgImageUrl("", "midnight", "gradient"), "");
  });

  it("supports multiple named custom background sets and selects each per colour", () => {
    const multi = makeBrand({
      backgrounds: {
        defaultStyle: "custom:circles",
        customSets: [
          {
            id: "skyline",
            name: "Skyline",
            images: {
              midnight: "/brand-assets/local/test-uni/skyline-midnight.png",
              _default: "/brand-assets/local/test-uni/skyline-default.png",
            },
          },
          {
            id: "circles",
            name: "Skyline with circles",
            images: {
              midnight: "/brand-assets/local/test-uni/circles-midnight.png",
            },
          },
          {
            id: "empty",
            name: "Empty set",
            images: {},
          },
        ],
      },
    });
    setActiveBrand(multi);
    assert.equal(brandUsableBackgroundSets(multi).length, 2);
    assert.equal(bgStyleForSet({ id: "skyline" }), "custom:skyline");
    assert.equal(bgStyleForSet({ id: "circles" }), "custom:circles");
    assert.equal(brandDefaultBackgroundStyle(multi), "custom:circles");

    assert.equal(brandCustomBgImage(multi, "midnight", "custom:skyline"), "/brand-assets/local/test-uni/skyline-midnight.png");
    assert.equal(brandCustomBgImage(multi, "ocean", "custom:skyline"), "/brand-assets/local/test-uni/skyline-default.png");
    assert.equal(brandCustomBgImage(multi, "midnight", "custom:circles"), "/brand-assets/local/test-uni/circles-midnight.png");
    // "custom" maps to first usable set; legacy "circles" matches set id "circles"
    assert.equal(brandCustomBgImage(multi, "midnight", "custom"), "/brand-assets/local/test-uni/skyline-midnight.png");
    assert.equal(brandCustomBgImage(multi, "midnight", "circles"), "/brand-assets/local/test-uni/circles-midnight.png");
    assert.equal(normalizeBackgroundStyle("custom:missing", multi), "custom:skyline");
    assert.equal(normalizeBackgroundStyle(undefined, multi), "custom:circles");
  });

  it("falls back to gradient when defaultStyle is custom but no custom images exist", () => {
    const empty = makeBrand({
      backgrounds: { defaultStyle: "custom", customSets: [], custom: {} },
    });
    assert.equal(brandDefaultBackgroundStyle(empty), "gradient");
  });
});

describe("Logo slot selection & monochrome handling", () => {
  it("picks primary for light backgrounds and primaryLight for dark backgrounds", () => {
    const brand = makeBrand({
      logos: {
        primary: slot("/brand/primary-black.png"),
        primaryLight: slot("/brand/primary-white.png"),
        secondary: slot("/brand/sec-black.png"),
        secondaryLight: slot("/brand/sec-white.png"),
      },
    });
    assert.equal(pickBrandLogo(brand, "primary", true)?.file, "/brand/primary-black.png");
    assert.equal(pickBrandLogo(brand, "primary", false)?.file, "/brand/primary-white.png");
    assert.equal(pickBrandLogo(brand, "secondary", true)?.file, "/brand/sec-black.png");
    assert.equal(pickBrandLogo(brand, "secondary", false)?.file, "/brand/sec-white.png");
  });

  it("uses grayscale(1) instead of brightness(0) when monochrome has no dedicated mono artwork", () => {
    const brand = makeBrand({
      logos: {
        primary: slot("/brand/crest-black-text.png"),
        primaryLight: slot("/brand/crest-white-text.png"),
      },
    });
    setActiveBrand(brand);

    const onLight = pickBrandLogoForMode(brand, "primary", true, true);
    assert.equal(onLight?.slot.file, "/brand/crest-black-text.png");
    assert.equal(onLight?.filter, "grayscale(1)");

    const onDark = pickBrandLogoForMode(brand, "primary", false, true);
    assert.equal(onDark?.slot.file, "/brand/crest-white-text.png");
    assert.equal(onDark?.filter, "grayscale(1)");

    const plan = logoPlan({
      fps: 30,
      durationInSeconds: 5,
      colour: "midnight",
      backgroundStyle: "solid",
      textScale: 1,
      assetBase: "",
      logos: "primary",
      logoColours: "mono",
    });
    assert.equal(plan.placed.length, 1);
    assert.equal(plan.placed[0].f.file, "/brand/crest-white-text.png");
    assert.equal(plan.placed[0].filter, "grayscale(1)");
  });

  it("uses dedicated primaryMono / primaryMonoLight without destructive filters when provided", () => {
    const brand = makeBrand({
      logos: {
        primary: slot("/brand/crest-black-text.png"),
        primaryLight: slot("/brand/crest-white-text.png"),
        primaryMono: slot("/brand/crest-mono-black.png"),
        primaryMonoLight: slot("/brand/crest-mono-white.png"),
      },
    });
    const onLight = pickBrandLogoForMode(brand, "primary", true, true);
    assert.equal(onLight?.slot.file, "/brand/crest-mono-black.png");
    assert.equal(onLight?.filter, undefined);

    const onDark = pickBrandLogoForMode(brand, "primary", false, true);
    assert.equal(onDark?.slot.file, "/brand/crest-mono-white.png");
    assert.equal(onDark?.filter, undefined);
  });

  it("uses bug / bugLight directly with no filter when primaryMono slots are unset", () => {
    const brand = makeBrand({
      logos: {
        primary: slot("/brand/crest-black-text.png"),
        primaryLight: slot("/brand/crest-white-text.png"),
        bug: slot("/brand/bug-mono-black.png"),
        bugLight: slot("/brand/bug-mono-white.png"),
      },
    });
    const onLight = pickBrandLogoForMode(brand, "primary", true, true);
    assert.equal(onLight?.slot.file, "/brand/bug-mono-black.png");
    assert.equal(onLight?.filter, undefined);

    const onDark = pickBrandLogoForMode(brand, "primary", false, true);
    assert.equal(onDark?.slot.file, "/brand/bug-mono-white.png");
    assert.equal(onDark?.filter, undefined);
  });

  it("picks native corner bugs without destructive filters and full colour primary when bugInk is full", () => {
    const brand = makeBrand({
      logos: {
        primary: slot("/brand/crest-black-text.png"),
        primaryLight: slot("/brand/crest-white-text.png"),
        bug: slot("/brand/bug-black.png"),
        bugLight: slot("/brand/bug-white.png"),
      },
    });
    assert.deepEqual(pickBrandBug(brand, "white"), { slot: brand.logos.bugLight! });
    assert.deepEqual(pickBrandBug(brand, "black"), { slot: brand.logos.bug! });
    assert.deepEqual(pickBrandBug(brand, "full"), { slot: brand.logos.primaryLight! });
  });
});

describe("editor swatches follow the brand", () => {
  afterEach(() => setActiveBrand(null));

  it("offers the brand's colourful colours, not its white, black or greys", () => {
    setActiveBrand(makeBrand({
      colours: [
        { id: "a", name: "A", hex: "#FFFFFF", ink: "auto" },
        { id: "b", name: "B", hex: "#0A7F3C", ink: "auto" },
        { id: "c", name: "C", hex: "#808080", ink: "auto" },
        { id: "d", name: "D", hex: "#000000", ink: "auto" },
        { id: "e", name: "E", hex: "#E0A010", ink: "auto" },
        { id: "f", name: "F", hex: "#0B1A40", ink: "auto" },
      ],
    }));
    assert.deepEqual(brandAccents(), ["#0a7f3c", "#e0a010", "#0b1a40"]);
    assert.equal(brandAccent(), "#0a7f3c");
    assert.deepEqual(brandDarks(), ["#0b1a40", "#0a7f3c"]);
    assert.deepEqual(withBrand(["#ffffff"], ["#FFFFFF", "#0a7f3c"]), ["#ffffff", "#0a7f3c"]);
  });

  it("falls back to a neutral orange when the brand has no colourful colours", () => {
    setActiveBrand(makeBrand({ colours: [{ id: "w", name: "W", hex: "#FFFFFF", ink: "auto" }, { id: "k", name: "K", hex: "#000000", ink: "auto" }] }));
    assert.deepEqual(brandAccents(), []);
    assert.equal(brandAccent(), "#f28c28");
  });
});
