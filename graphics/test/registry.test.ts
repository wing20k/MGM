// Older saved graphics must still open (upgradeProps, asText), a graphic starts empty, and a
// look-only template keeps the words and pictures that are there (registry.ts).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isOverlay } from "../src/mgm/graphicTypes.mjs";
import { DEFAULT_BRAND, setActiveBrand } from "../src/brand";
import { applyLook, asText, durationInFrames, GRAPHIC_TYPES, GRAPHICS, hasContent, lookOnly, PAGE_RULES, showsTextSize, suggestedName, upgradeProps } from "../src/mgm/registry";
import { ITEMS, moveItem } from "../ui/pictureLists";
import { pieAsPercent } from "../src/mgm/chart";
import { paletteById } from "../src/mgm/colours";
import { placeable, placedOf } from "../src/mgm/placed";
import { asCallout, asCalloutDrawn, fitWords, handCirclePath, handCirclePoints, handHighlightPath, pinnedCallouts, strandsOf, upgradeCallouts } from "../src/mgm/extras";
import { slidePlan } from "../src/mgm/templates";
import { BUILD_FIRST, BUILD_GAP, BUILD_LENGTH, buildReveals, buildSeconds } from "../ui/builds";
import { withPickedSlides } from "../ui/deck";
import { carouselPlan } from "../src/mgm/carousel";
import { FIXTURES } from "../check/fixtures.mjs";

describe("older saved graphics open", () => {
  test("a full-screen slide from before several slides", () => {
    const next = upgradeProps("fullSlide", { slideImage: "/uploads/a.png", durationInSeconds: 7, fadeOut: false });
    assert.deepEqual(next.slides, ["/uploads/a.png"]);
    assert.equal(next.slideSeconds, 7);
    assert.equal(next.animation, "in");
    assert.equal("slideImage" in next, false);
    assert.equal(upgradeProps("fullSlide", { durationInSeconds: 5 }).animation, "inOut");
  });

  test("a full-screen slide that has slides is left as it is", () => {
    const p = { slides: ["a"], slideSeconds: 3 };
    assert.equal(upgradeProps("fullSlide", p), p);
  });

  test("a chart from before several charts keeps its one chart", () => {
    const next = upgradeProps("chart", { chartType: "pie", dataText: "A, 1\nB, 2", prefix: "£" });
    assert.equal(next.charts.length, 1);
    assert.equal(next.charts[0].chartType, "pie");
    assert.equal(next.charts[0].dataText, "A, 1\nB, 2");
    assert.equal(next.charts[0].prefix, "£");
  });

  test("a timeline whose points were lines of text", () => {
    const next = upgradeProps("timeline", { pointsText: "2019 | Started\n2021 | Grew | Twice the size" });
    assert.deepEqual(next.points, [
      { date: "2019", label: "Started" },
      { date: "2021", label: "Grew", detail: "Twice the size" },
    ]);
    assert.equal("pointsText" in next, false);
  });

  test("a Custom graphic from before Free rein stays on Brand", () => {
    assert.equal(upgradeProps("custom", { code: "x" }).freeRein, false);
    assert.equal(upgradeProps("custom", { freeRein: true }).freeRein, true);
  });

  test("a Lower third from before styles keeps the classic solid block", () => {
    assert.equal(upgradeProps("lowerThird", { name: "Alex" }).style, "classic");
    assert.equal(upgradeProps("lowerThird", { name: "Alex", style: "split" }).style, "split");
    assert.equal(GRAPHICS.lowerThird.defaults.style, "bar");
  });

  test("Side panel over footage has no background to pick", () => {
    assert.equal(PAGE_RULES.sidePanel.background({}), true);
    assert.equal(PAGE_RULES.sidePanel.background({ backdrop: "panel" }), true);
    assert.equal(PAGE_RULES.sidePanel.background({ backdrop: "footage" }), false);
  });

  test("Default brand uses the fresh neutral studio palette", () => {
    const ids = DEFAULT_BRAND.colours.map((c) => c.id);
    assert.ok(ids.includes("midnight") && ids.includes("ocean") && ids.includes("sand") && ids.includes("white"));
  });

  test("a Kinetic graphic opens as Text, in the same style, on the background", () => {
    const { type, props } = asText("kinetic", { text: "Hello", style: "pop" });
    assert.equal(type, "framed");
    assert.equal(props.style, "pop");
    assert.equal(props.backdrop, "brand");
    assert.equal(props.mark, "highlight");
    assert.equal(asText("kinetic", { text: "Hi" }).props.style, "words");
    assert.deepEqual(asText("quote", { quote: "x" }), { type: "quote", props: { quote: "x" } });
  });
});

describe("every graphic type", () => {
  for (const type of GRAPHIC_TYPES) {
    const g = GRAPHICS[type];
    test(`${type}: starts empty, and its example has content`, () => {
      assert.equal(hasContent(type, upgradeProps(type, { ...g.defaults })), false, "defaults should hold settings only");
      if (g.example && type !== "kinetic") assert.equal(hasContent(type, upgradeProps(type, { ...g.defaults, ...g.example })), true, "the example should count as content");
    });
    if (g.example)
      test(`${type}: a look-only template leaves out the example's words and pictures`, () => {
        const look = lookOnly(type, { ...g.defaults, ...g.example });
        for (const k of Object.keys(g.example!)) assert.equal(k in look, false, `${k} is content: it belongs in CONTENT_KEYS`);
      });
  }
});

test("a look-only template laid over a graphic keeps its words", () => {
  const current = { ...GRAPHICS.sidePanel.defaults, heading: "Mine", bullets: ["One"], colour: "green" };
  const look = lookOnly("sidePanel", { ...GRAPHICS.sidePanel.defaults, heading: "Theirs", bullets: ["Two"], colour: "blue", side: "right" });
  const next = applyLook("sidePanel", current, look);
  assert.equal(next.heading, "Mine");
  assert.deepEqual(next.bullets, ["One"]);
  assert.equal(next.colour, "blue");
  assert.equal(next.side, "right");
});

describe("slide and carousel plans", () => {
  test("each slide's own time, or the default; never under half a second", () => {
    const plan = slidePlan({ slides: ["a", "b", "c"], slideSeconds: 4, slideTimes: [2, null, 0.2] } as never);
    assert.deepEqual(plan.times, [2, 4, 0.5]);
    assert.deepEqual(plan.starts, [0, 2, 6, 6.5]);
    assert.equal(durationInFrames({ slides: ["a", "b", "c"], slideSeconds: 4, slideTimes: [2, null, 0.2], durationInSeconds: 99, fps: 25 }), Math.round(6.5 * 25));
  });

  test("no slides is one empty slide, so the graphic still has a length", () => {
    assert.deepEqual(slidePlan({ slideSeconds: 5 } as never).slides, [""]);
  });

  test("a carousel's images arrive one after another, and round again ends on the first", () => {
    const plan = carouselPlan({ images: ["a", "b", "c"], hold: 2, turn: 1, imageTimes: [null, 3], animation: "inOut" } as never);
    assert.deepEqual(plan.stops, [0, 1, 2]);
    assert.deepEqual(plan.arrive, [0.3, 3.3, 7.3]);
    assert.equal(plan.total, 9.3);
    const round = carouselPlan({ images: ["a", "b"], hold: 2, turn: 1, ending: "round", animation: "none" } as never);
    assert.deepEqual(round.stops, [0, 1, 0]);
    assert.equal(round.total, 8);
  });
});

describe("what the page knows about each type (PAGE_RULES)", () => {
  test("names are suggested from a graphic's own words, first four", () => {
    assert.equal(suggestedName("sidePanel", { heading: "  ", bullets: ["", "Plan the shoot early and often"] }), "Plan the shoot early");
    assert.equal(suggestedName("quote", { quote: "Be bold", attribution: "Ada" }), "Ada Be bold");
    assert.equal(suggestedName("callout", { callouts: [{ text: "" }, { text: "Look here" }] }), "Look here");
    assert.equal(suggestedName("chart", {}), "chart");
    assert.equal(suggestedName("fullSlide", {}), "slide");
    assert.equal(suggestedName("framed", { text: "A *marked* word" }), "A marked word");
  });

  test("a picture list is one ITEMS moves and removes, with its crops", () => {
    const lists = Object.values(ITEMS).map((s) => s.list);
    for (const t of GRAPHIC_TYPES) {
      const p = PAGE_RULES[t].pictures;
      if (!p) continue;
      assert.ok(lists.includes(p.list), `${t}: ${p.list}`);
      const spec = Object.values(ITEMS).find((s) => s.list === p.list)!;
      assert.ok((spec as { withIt?: string[] }).withIt?.includes(p.crops), `${t}: ${p.crops} moves with it`);
    }
  });

  test("Background and Text size show where they mean something", () => {
    assert.equal(PAGE_RULES.lowerThird.background({}), false);
    assert.equal(PAGE_RULES.framed.background({ backdrop: "brand" }), true);
    assert.equal(PAGE_RULES.framed.background({}), false);
    assert.equal(PAGE_RULES.custom.background({ backdrop: "footage" }), false);
    assert.equal(PAGE_RULES.custom.background({}), true);
    assert.equal(showsTextSize("fullSlide", { slides: ["a.png"] }), false);
    assert.equal(showsTextSize("fullSlide", { slides: ["a.png"], slideText: [{ on: false }] }), false);
    // Once a slide is remade from its words, it has words to size.
    assert.equal(showsTextSize("fullSlide", { slides: ["a.png"], slideText: [{ on: true, bullets: ["x"] }] }), true);
    assert.equal(showsTextSize("sidePanel", {}), true);
  });
});

describe("MGM 3.x's brand palette", () => {
  test("opens as the Brand palette, on a chart, each of its charts and stats", () => {
    const chart = upgradeProps("chart", { charts: [{ chartType: "bar", palette: "standrews" }, { chartType: "pie", palette: "soft" }] });
    assert.deepEqual(chart.charts.map((c: { palette: string }) => c.palette), ["brand", "soft"]);
    // An old single chart keeps its look at the top, which its chart is drawn over.
    assert.equal(upgradeProps("chart", { palette: "standrews", dataText: "a, 1" }).palette, "brand");
    assert.equal(upgradeProps("stats", { palette: "standrews" }).palette, "brand");
    const already = { charts: [{ chartType: "bar", palette: "brand" }] };
    assert.equal(upgradeProps("chart", already), already, "nothing to change leaves it as it was");
    assert.equal(paletteById("standrews").id, "brand");
  });

  test("Brand leaves out light colours and near-blacks, keeping the brand's order", () => {
    setActiveBrand({
      ...DEFAULT_BRAND,
      colours: [
        { id: "a", name: "A", hex: "#0A5A50", ink: "auto" },
        { id: "b", name: "B", hex: "#1060A0", ink: "auto" },
        { id: "navy", name: "Navy", hex: "#000033", ink: "auto" },
        { id: "c", name: "C", hex: "#B01040", ink: "auto" },
        { id: "ink", name: "Ink", hex: "#201E1F", ink: "auto" },
        { id: "k", name: "K", hex: "#000000", ink: "auto" },
        { id: "w", name: "W", hex: "#FFFFFF", ink: "auto" },
      ],
    });
    try {
      assert.deepEqual(paletteById("brand").colours, ["#0A5A50", "#1060A0", "#B01040"]);
    } finally {
      setActiveBrand(DEFAULT_BRAND);
    }
  });
});

describe("pies of percentages (14 Nov)", () => {
  test("numbers after % that add up to 100 or less are parts of one whole", () => {
    assert.equal(pieAsPercent({ suffix: "%", dataText: "a, 25\nb, 45\nc, 5" }), true);
    assert.equal(pieAsPercent({ suffix: "%", dataText: "a, 60\nb, 40" }), true);
    assert.equal(pieAsPercent({ suffix: "%", dataText: "a, 60\nb, 50" }), false);
    assert.equal(pieAsPercent({ suffix: "", dataText: "a, 25\nb, 45" }), false);
  });
});

describe("Place it (14 Nov)", () => {
  test("only graphics floating over footage can be moved", () => {
    assert.equal(placeable("framed", { backdrop: "footage" }), true);
    assert.equal(placeable("framed", { backdrop: "brand" }), false);
    assert.equal(placeable("lowerThird", {}), true);
    assert.equal(placeable("quote", { layout: "box" }), true);
    assert.equal(placeable("quote", { layout: "panel" }), false);
    assert.equal(placeable("sidePanel", {}), false);
    assert.equal(placeable("custom", { freeRein: true, backdrop: "footage" }), true);
    assert.equal(placeable("custom", { freeRein: true, backdrop: "footage", noCard: true }), false);
  });

  test("a placement only applies where it can, and not when it's back in place", () => {
    const placed = { x: 0.1, y: 0, scale: 1, ox: 0.5, oy: 0.5 };
    assert.deepEqual(placedOf("lowerThird", { placed }), placed);
    assert.equal(placedOf("framed", { backdrop: "brand", placed }), null);
    assert.equal(placedOf("lowerThird", { placed: { ...placed, x: 0 } }), null);
  });
});

describe("turning and hand-drawn extras (14 Nov)", () => {
  test("a turn alone counts as placed", () => {
    assert.ok(placedOf("lowerThird", { placed: { x: 0, y: 0, scale: 1, ox: 0.5, oy: 0.5, rot: 10 } }));
  });

  test("a hand-drawn one keeps its own wobble: the same every time for one, different for another", () => {
    assert.equal(handCirclePath("a", 400, 300), handCirclePath("a", 400, 300));
    assert.notEqual(handCirclePath("a", 400, 300), handCirclePath("b", 400, 300));
    assert.equal(handHighlightPath("a", 400, 60), handHighlightPath("a", 400, 60));
  });

  test("twice round is a longer path, and rougher has longer tails past the loop", () => {
    assert.ok(handCirclePath("a", 400, 300, 0.5, 2).length > handCirclePath("a", 400, 300, 0.5, 1).length);
    const reach = (rough: number) => {
      const pts = handCirclePoints("n", 400, 300, rough);
      return Math.max(...pts.map(([x, y]) => Math.hypot(x - 200, (y - 150) * (4 / 3))));
    };
    assert.ok(reach(1) > reach(0));
  });

  test("a hand-drawn stroke is strands, each shown from its own start to its own end", () => {
    const st = strandsOf("a", handCirclePoints("a", 400, 300), 12, 9);
    assert.equal(st.length, 9);
    assert.ok(st.every((x) => x.from >= 0 && x.to <= 1 && x.from < x.to));
  });
});

describe("words fill their box (15 Nov)", () => {
  test("a bigger box makes bigger words, and they always fit its height", () => {
    const small = fitWords("Hello there", 300, 60);
    const big = fitWords("Hello there", 900, 200);
    assert.ok(big.size > small.size);
    for (const f of [small, big]) assert.ok(f.lines.length * f.size * 1.15 <= (f === small ? 60 : 200) + 0.01);
  });
  test("a narrow box wraps the words onto more lines", () => {
    assert.ok(fitWords("One two three four five six", 200, 400).lines.length > 1);
  });
});


describe("callouts become extras (15 Nov)", () => {
  const old = [
    { id: "r", slide: 1, kind: "box", x: 0.1, y: 0.1, w: 0.2, h: 0.2, start: 0.5, length: 2.5 },
    { id: "l", slide: 0, kind: "label", x: 0.5, y: 0.6, w: 0.3, h: 0.1, start: 1, length: 3, text: "A label", pointer: { x: 0.4, y: 0.4 }, look: "accent", white: true },
    { id: "v", slide: 0, kind: "reveal", x: 0.2, y: 0.2, w: 0.3, h: 0.3, start: 2, length: 1.5, cover: "#eeeeee" },
    { id: "z", slide: 1, kind: "zoom", x: 0.5, y: 0.5, w: 0.3, h: 0.3, start: 2.5, length: 2, untilEnd: true },
    { id: "w", slide: 0, kind: "box", shape: "ellipse", x: 0.6, y: 0.1, w: 0.2, h: 0.3, start: 0.3, length: 3, text: "Here", fill: true },
  ];
  test("on a full-screen slide, pinned to their slides, reveals first", () => {
    const next = upgradeProps("fullSlide", { slides: ["/a.png", "/b.png"], callouts: old, extras: [{ id: "x", kind: "words", x: 0, y: 0, w: 0.2, h: 0.1, text: "Hi" }] });
    assert.deepEqual(next.callouts, []);
    assert.deepEqual(next.extras.map((e: { id: string }) => e.id), ["v", "r", "l", "z", "w", "x"]);
    const byId = Object.fromEntries(next.extras.map((e: { id: string }) => [e.id, e]));
    // A plain highlight box draws round as an outline box, in the brand colour, gone when it was.
    assert.equal(byId.r.kind, "box");
    assert.equal(byId.r.fill, "outline");
    assert.equal(byId.r.draw, true);
    assert.equal(byId.r.slide, 1);
    assert.equal(byId.r.at, 0.5);
    assert.equal(byId.r.until, 3);
    assert.match(byId.r.colour, /^#/);
    assert.equal(asCalloutDrawn(byId.r), false);
    // A label keeps its look and line; white becomes its colour.
    assert.equal(byId.l.kind, "label");
    assert.equal(byId.l.colour, "#FFFFFF");
    assert.deepEqual(byId.l.pointer, { x: 0.4, y: 0.4 });
    assert.equal(byId.l.until, 4);
    // A reveal's length is how long it takes; it has no end.
    assert.equal(byId.v.drawSeconds, 1.5);
    assert.equal(byId.v.until, undefined);
    // Staying until the slide changes: no end of its own.
    assert.equal(byId.z.until, undefined);
    // A circle with words is drawn as the callout was, filled.
    assert.equal(byId.w.kind, "circle");
    assert.equal(asCalloutDrawn(byId.w), true);
    const c = asCallout(byId.w, byId.w.at, byId.w.until);
    assert.equal(c.shape, "ellipse");
    assert.equal(c.fill, true);
    assert.equal(c.length, 3);
    // Opening it again changes nothing.
    assert.deepEqual(upgradeProps("fullSlide", next), next);
  });
  test("as callouts again, they're timed as they were", () => {
    const next = upgradeCallouts("fullSlide", { slides: ["/a.png", "/b.png"], callouts: old });
    const calls = pinnedCallouts(next.extras);
    const l = calls.find((c) => c.id === "l")!;
    assert.equal(l.start, 1);
    assert.equal(l.length, 3);
    assert.equal(l.untilEnd, undefined);
    const z = calls.find((c) => c.id === "z")!;
    assert.equal(z.untilEnd, true);
    const v = calls.find((c) => c.id === "v")!;
    assert.equal(v.length, 1.5);
    assert.equal(v.cover, "#eeeeee");
  });
  test("on the Callout graphic, on the frame with their times in itemTimes", () => {
    const next = upgradeProps("callout", { callouts: [old[1], old[3]] });
    assert.equal(next.extras.length, 2);
    assert.equal(next.extras[0].slide, undefined);
    assert.deepEqual(next.itemTimes["extra:l"], { at: 1, until: 4 });
    assert.deepEqual(next.itemTimes["extra:z"], { at: 2.5 });
    assert.equal(hasContent("callout", next), true);
  });
  test("a carousel image is held long enough for its extras", () => {
    const withCallout = carouselPlan({ images: ["/a.png", "/b.png"], hold: 2, callouts: [{ ...old[1], slide: 0, start: 1, length: 3 }] } as never);
    const asExtra = carouselPlan(upgradeCallouts("carousel", { images: ["/a.png", "/b.png"], hold: 2, callouts: [{ ...old[1], slide: 0, start: 1, length: 3 }] }) as never);
    assert.equal(asExtra.hold(0), withCallout.hold(0));
    assert.ok(asExtra.hold(0) > 2);
  });
});

describe("the callout editor's jobs elsewhere (16 Nov)", () => {
  test("a slide's builds come in as reveal extras pinned to it, one step after another", () => {
    let n = 0;
    const made = buildReveals({ reveals: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.1, cover: "#ffffff", step: 1 }, { x: 0.1, y: 0.4, w: 0.5, h: 0.1, cover: "#ffffff", step: 2 }] }, 3, () => `r${n++}`);
    assert.deepEqual(made.map((e) => [e.kind, e.slide, e.at, e.drawSeconds]), [["reveal", 3, BUILD_FIRST, BUILD_LENGTH], ["reveal", 3, BUILD_FIRST + BUILD_GAP, BUILD_LENGTH]]);
    assert.equal(asCalloutDrawn(made[0]), true);
  });
});

describe("a deck's builds as reveal extras (16 Nov)", () => {
  test("picked slides with builds come in with reveals pinned to them, after slides already there, and long enough", () => {
    const reveals = [1, 2, 3].map((step) => ({ x: 0.1, y: 0.2 * step, w: 0.5, h: 0.1, cover: "#ffffff", step }));
    const deck = {
      slides: [{ url: "/d/1.png" }, { url: "/d/2.png" }],
      picked: [2, 1],
      builds: { 2: { kind: "reveals", steps: ["/d/2a.png", "/d/2b.png", "/d/2c.png", "/d/2.png"], reveals } },
      as: "reveals",
      fallback: "final",
      text: {},
      textAs: "none",
      zoomed: [],
    };
    const next = withPickedSlides({ slides: ["/mine.png"], extras: [{ id: "w", kind: "words", x: 0, y: 0, w: 0.2, h: 0.1 }], slideSeconds: 4 }, deck as never);
    assert.deepEqual(next.slides, ["/mine.png", "/d/1.png", "/d/2.png"]);
    const made = next.extras.filter((e: { kind: string }) => e.kind === "reveal");
    assert.equal(made.length, 3);
    assert.ok(made.every((e: { slide: number }) => e.slide === 2));
    assert.deepEqual(made.map((e: { at: number }) => e.at), [BUILD_FIRST, BUILD_FIRST + BUILD_GAP, BUILD_FIRST + 2 * BUILD_GAP]);
    // Held long enough to show them all.
    assert.ok(next.slideTimes[2] >= buildSeconds(4));
    assert.equal(next.callouts, undefined);
  });
});

describe("stat figures", () => {
  test("thousands commas by default, none when turned off (a year)", async () => {
    const { formatStat } = await import("../src/mgm/stats");
    assert.equal(formatStat({ value: 2026, label: "" }, 2026), "2,026");
    assert.equal(formatStat({ value: 2026, commas: false, label: "" }, 2026), "2026");
    assert.equal(formatStat({ value: 12500.5, decimals: 1, commas: false, prefix: "£", label: "" }, 12500.5), "£12500.5");
    // Counting up: part way, still no comma.
    assert.equal(formatStat({ value: 2026, commas: false, label: "" }, 1013), "1013");
  });
});

describe("quote, stats and charts over footage", () => {
  test("full screen over footage is an overlay with no Background choice, and can be placed", async () => {
    const { placeable } = await import("../src/mgm/placed");
    for (const type of ["quote", "stats", "chart"] as const) {
      assert.equal(isOverlay(type, {}), false, `${type} full screen`);
      assert.equal(isOverlay(type, { backdrop: "footage" }), true, `${type} over footage`);
      assert.equal(PAGE_RULES[type].background({}), true);
      assert.equal(PAGE_RULES[type].background({ backdrop: "footage" }), false);
      assert.equal(placeable(type, { backdrop: "footage" }), true);
      assert.equal(placeable(type, {}), false);
    }
    // A side panel is an overlay anyway and keeps its background.
    assert.equal(isOverlay("chart", { layout: "panel", backdrop: "footage" }), true);
    assert.equal(PAGE_RULES.chart.background({ layout: "panel", backdrop: "footage" }), true);
    assert.equal(placeable("chart", { layout: "panel", backdrop: "footage" }), false);
  });
  test("every full-screen graphic can go over footage (27 Nov 2026)", () => {
    for (const type of ["table", "timeline", "flowchart", "eras", "carousel", "pictures", "fullSlide"] as const) {
      assert.equal(isOverlay(type, {}), false, `${type} on the brand background`);
      assert.equal(isOverlay(type, { backdrop: "footage" }), true, `${type} over footage`);
      assert.equal(PAGE_RULES[type].background({}), true, `${type} background choice`);
      assert.equal(PAGE_RULES[type].background({ backdrop: "footage" }), false, `${type} no background over footage`);
    }
    // Those with a layout can be placed full screen over footage, as charts; a panel can't.
    for (const type of ["table", "timeline", "flowchart", "eras"] as const) assert.equal(placeable(type, { backdrop: "footage" }), true, type);
    assert.equal(placeable("table", { layout: "panel", backdrop: "footage" }), false);
    assert.equal(isOverlay("table", { layout: "panel" }), true);
    assert.equal(PAGE_RULES.table.background({ layout: "panel", backdrop: "footage" }), true);
  });
  test("a look-only template keeps it", () => {
    const p = lookOnly("stats", { backdrop: "footage", textEdge: "outline", stats: [{ value: 3, label: "x" }] });
    assert.equal(p.backdrop, "footage");
    assert.equal(p.textEdge, "outline");
  });
});

describe("pictures as extras", () => {
  test("a picture's box keeps its shape on the frame and on a slide", async () => {
    const { pictureBox } = await import("../src/mgm/extras");
    // A square picture on the 16:9 frame: a third of its height, as wide in pixels.
    const sq = pictureBox(1);
    assert.ok(Math.abs((sq.w * 1920) / (sq.h * 1080) - 1) < 0.001);
    assert.ok(Math.abs(sq.x + sq.w / 2 - 0.5) < 0.001);
    // A very wide one stops at 60% of the width, still its shape.
    const wide = pictureBox(5);
    assert.equal(wide.w, 0.6);
    assert.ok(Math.abs((wide.w * 1920) / (wide.h * 1080) - 5) < 0.01);
    // On a 4:3 slide's picture, fractions of that picture.
    const onSlide = pictureBox(1, undefined, undefined, 4 / 3);
    assert.ok(Math.abs((onSlide.w * 4) / (onSlide.h * 3) - 1) < 0.001);
    // Kept on the area near an edge.
    const edge = pictureBox(1, { x: 0.99, y: 0.01 });
    assert.ok(edge.x + edge.w <= 1 && edge.y >= 0);
  });
  test("a pinned picture moves with its slide, and a look-only template leaves it out", () => {
    const props = { slides: ["/a.png", "/b.png"], extras: [{ id: "p", kind: "picture", src: "/uploads/abcabcabcabc.png", slide: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }] };
    const moved = moveItem(props, ITEMS.slides, 1, -1);
    assert.equal(moved.extras[0].slide, 0);
    assert.equal(lookOnly("fullSlide", props).extras, undefined);
  });
});

describe("charts with several series (16 Nov 2026)", () => {
  test("a first line naming them makes several series; a gap is null", async () => {
    const { parseChartSeries, parseChartData } = await import("../src/mgm/chart");
    const s = parseChartSeries("Year, Home, Overseas\n2023, 120, 80\n2024, 1,300, \n2025, 140, 95");
    assert.deepEqual(s?.names, ["Home", "Overseas"]);
    assert.deepEqual(s?.rows.map((r) => r.values), [[120, 80], [1300, null], [140, 95]]);
    // From a spreadsheet, tabs, with years naming the series and £ and %.
    const t = parseChartSeries("\t2023\t2024\nHome region\t£38\t40%\nEurope\t12\t11");
    assert.deepEqual(t?.names, ["2023", "2024"]);
    assert.deepEqual(t?.rows.map((r) => [r.label, ...r.values]), [["Home region", 38, 40], ["Europe", 12, 11]]);
    // The first series is what a pie (and anything else reading one) gets.
    assert.deepEqual(parseChartData("Year, Home, Overseas\n2023, 120, 80"), [{ label: "2023", value: 120 }]);
  });

  test("one series reads as it always has", async () => {
    const { parseChartSeries, parseChartData } = await import("../src/mgm/chart");
    for (const text of ["Home region, 38\nRest of country, 27", "Home region\t38\nEurope\t12", "Year, Students\n2023, 1,200\n2024, 1,350", "A: 3\nB: 5", "North America 14"]) {
      assert.equal(parseChartSeries(text), null, text);
    }
    assert.deepEqual(parseChartData("Year, Students\n2023, 1,200\n2024, 1,350"), [{ label: "2023", value: 1200 }, { label: "2024", value: 1350 }]);
    // Every chart in the export check reads the same through both.
    // Those from before several series (not the series tests or Show me's examples, which use them on purpose).
    for (const f of FIXTURES.filter((x) => x.type === "chart" && !x.name.startsWith("chart-series") && !x.name.startsWith("example-"))) {
      // A range chart reads its rows its own way (parseRanges), so it's not one of these.
      for (const c of (f.props as { charts?: { dataText?: string; chartType?: string }[] }).charts ?? []) if (c.dataText && c.chartType !== "range") assert.equal(parseChartSeries(c.dataText), null, f.name);
    }
  });

  test("a deck chart with several series comes in as a table with their names", async () => {
    const { chartFromDeck } = await import("../ui/deck");
    const out = chartFromDeck({ charts: [{ chartType: "bar" }] } as never, 0, { slide: 1, kind: "bar", horizontal: false, title: "Intake", series: "Home", seriesCount: 2, percent: false, points: [{ label: "2023", value: 120 }], names: ["Home", "Overseas"], rows: [{ label: "2023", values: [120, 80] }, { label: "2024", values: [130, null] }] });
    assert.equal(out.charts[0].dataText, "\tHome\tOverseas\n2023\t120\t80\n2024\t130\t");
    const { parseChartSeries } = await import("../src/mgm/chart");
    assert.deepEqual(parseChartSeries(out.charts[0].dataText)?.rows[1].values, [130, null]);
  });
});

describe("Show me's examples (16 Nov 2026)", () => {
  test("every example opens as it is, can export, and counts as an example", async () => {
    const { examplesOf, showsExample } = await import("../src/mgm/registry");
    let n = 0;
    for (const type of GRAPHIC_TYPES) {
      for (const ex of examplesOf(type)) {
        n++;
        const props = { ...GRAPHICS[type].defaults, ...ex.props };
        assert.ok(hasContent(type, props), `${type}: ${ex.name} has content`);
        assert.ok(showsExample(type, props), `${type}: ${ex.name} counts as an example`);
        assert.ok(ex.name && ex.about, `${type}: named and described`);
        assert.ok(Number.isFinite(durationInFrames(props as never)), `${type}: ${ex.name} has a length`);
        // It needs nothing upgrading: examples are written in today's shapes.
        assert.deepEqual(upgradeProps(type, props), props, `${type}: ${ex.name} is in today's shape`);
      }
    }
    assert.ok(n >= 30);
  });
  test("an example with words changed is work, not the example", async () => {
    const { examplesOf, showsExample } = await import("../src/mgm/registry");
    const ex = examplesOf("chart")[1];
    const props = { ...GRAPHICS.chart.defaults, ...ex.props, title: "Our own title" };
    assert.equal(showsExample("chart", props), false);
  });
});
