// Custom: where the code draws, and what the prompt tells the chatbot about it (custom.tsx,
// ui/customPrompt.ts). Straight over footage, the code has the whole frame and no card.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type CodeSetting, customArea, lateTimes, straightOver } from "../src/mgm/custom";
import { isOverlay } from "../src/mgm/graphicTypes.mjs";
import { FULL_AREA } from "../src/mgm/layouts";
import { GRAPHICS, upgradeProps } from "../src/mgm/registry";
import { ASK_FOR_SETTINGS_FREE, buildCustomPrompt, MIN_TEXT } from "../ui/customPrompt";
import { FORGIVE } from "../src/mgm/customSandbox";
import vm from "node:vm";

const AREA = { width: 1920 * FULL_AREA.w, height: 1080 * FULL_AREA.h, u: 1 };
const make = (p: Record<string, unknown>) => upgradeProps("custom", { ...GRAPHICS.custom.defaults, description: "A line drawn on a lightboard", ...p });

describe("straight over footage", () => {
  test("only Free rein over footage with no card", () => {
    assert.equal(straightOver({ freeRein: true, backdrop: "footage", noCard: true }), true);
    assert.equal(straightOver({ freeRein: true, backdrop: "footage" }), false);
    assert.equal(straightOver({ freeRein: true, backdrop: "brand", noCard: true }), false);
    assert.equal(straightOver({ freeRein: false, backdrop: "footage", noCard: true }), false);
  });

  test("the code gets the whole frame, title or not; on a card it gets the area under the title", () => {
    for (const title of ["", "A title"]) {
      const whole = customArea(make({ backdrop: "footage", noCard: true, title }) as never, AREA);
      assert.deepEqual([Math.round(whole.drawW), Math.round(whole.drawH)], [1920, 1080]);
    }
    const card = customArea(make({ backdrop: "footage", title: "A title" }) as never, AREA);
    assert.equal(card.drawW, AREA.width);
    assert.ok(card.drawH < AREA.height);
  });

  test("it exports with alpha, as over footage on a card does", () => {
    assert.equal(isOverlay("custom", make({ backdrop: "footage", noCard: true })), true);
    assert.equal(isOverlay("custom", make({})), false);
  });

  test("the prompt says it plays over video with nothing behind it, on the whole frame", () => {
    const p = buildCustomPrompt(make({ backdrop: "footage", noCard: true, title: "On the glass" }) as never, 0);
    assert.match(p, /straight over video footage, with no background and no card/);
    assert.match(p, /never paint a background/);
    assert.match(p, /At 1080p it's 1920 × 1080/);
    assert.match(p, /at the top of the frame: "On the glass"/);
    assert.doesNotMatch(p, /as a card|Fill the whole canvas|fades the whole card/);
  });

  test("on a card, the prompt is as it was", () => {
    const p = buildCustomPrompt(make({ backdrop: "footage" }) as never, 0);
    assert.match(p, /as a card on our branded background/);
    assert.match(p, /Fill the whole canvas with your own background/);
  });
});

describe("time settings past the end", () => {
  const list: CodeSetting[] = [
    { key: "fadeAt", kind: "seconds", label: "Fade out starts", value: 1.5 },
    { key: "settle", kind: "seconds", label: "Counter settles", value: 10 },
    { key: "count", kind: "number", label: "Speakers", value: 75000 },
  ];
  test("finds times at or after the end, with the editor's changes", () => {
    assert.deepEqual(lateTimes(list, {}, 6), [{ label: "Counter settles", at: 10 }]);
    assert.deepEqual(lateTimes(list, {}, 10), [{ label: "Counter settles", at: 10 }]);
    assert.deepEqual(lateTimes(list, {}, 12), []);
    assert.deepEqual(lateTimes(list, { settle: 4.5 }, 6), []);
    assert.deepEqual(lateTimes(list, { fadeAt: 7 }, 6).map((s) => s.label), ["Fade out starts", "Counter settles"]);
  });
  test("only times count", () => assert.deepEqual(lateTimes(list, {}, 1), [{ label: "Fade out starts", at: 1.5 }, { label: "Counter settles", at: 10 }]));
});

describe("readable words", () => {
  test("every style's prompt gives the smallest text size, and its examples keep to it", () => {
    for (const p of [{ freeRein: false }, { freeRein: true }, { freeRein: true, backdrop: "footage", noCard: true }]) {
      const prompt = buildCustomPrompt(make(p) as never, 0);
      assert.match(prompt, new RegExp(`${MIN_TEXT} × u px at the very least`));
      for (const [, n] of prompt.matchAll(/size: (\d+) \}/g)) assert.ok(Number(n) >= MIN_TEXT, `example size ${n}`);
    }
  });
});

describe("reading settings", () => {
  test("a value read as the object it was written as still works, in the sandbox", () => {
    const ctx = vm.createContext({});
    vm.runInContext(FORGIVE, ctx);
    const got = vm.runInContext(
      `const s = { word: "Alex", box: [0.4, 0.6], scale: 1.2, at: 4.8, glow: "#007dc5", size: 30 };
       [s.word.words, s.box.place, s.scale.number, s.at.seconds, s.glow.colour, s.glow.color, s.size.size, s.word.value, s.box.value,
        (s.word && s.word.words) || "bonjour", typeof s.word.words, "abc".length, [1, 2].length]`,
      ctx,
    );
    assert.deepEqual(JSON.parse(JSON.stringify(got)), ["Alex", [0.4, 0.6], 1.2, 4.8, "#007dc5", "#007dc5", 30, "Alex", [0.4, 0.6], "Alex", "string", 3, 2]);
  });

  test("every style's prompt says a setting is read as its value", () => {
    for (const p of [{ freeRein: false }, { freeRein: true }]) {
      assert.match(buildCustomPrompt(make(p) as never, 0), /the value itself/);
    }
  });
});

describe("places", () => {
  test("Free rein asks for a place for each block of words, and both numbers used", () => {
    const free = buildCustomPrompt(make({ freeRein: true }) as never, 0);
    assert.match(free, /one for each block of words on screen/);
    assert.match(free, /captionPlace: \{ label: "Caption place", place: \[0\.5, 0\.88\] \}/);
    assert.match(free, /use both numbers/);
    assert.match(ASK_FOR_SETTINGS_FREE, /one for each block of words on screen/);
    assert.match(buildCustomPrompt(make({ freeRein: false }) as never, 0), /use both numbers/);
  });
});

describe("photo sets (20 Nov 2026)", () => {
  test("their shapes in words", async () => {
    const { describePhotos } = await import("../ui/customPrompt");
    const wide = { width: 768, height: 432 };
    assert.equal(describePhotos([wide, wide]), "all 16:9 landscape, 768 × 432 pixels");
    assert.equal(describePhotos([wide, wide, { width: 768, height: 486 }]), "mostly 16:9 landscape (2 of 3, 768 × 432 pixels); the other one is 1.58:1 landscape");
    assert.equal(describePhotos([{ width: 500, height: 500 }]), "all square, 500 × 500 pixels");
    assert.equal(describePhotos([]), "");
  });

  test("the prompt says how many, that they're not attached, and to work with any number", () => {
    const p = buildCustomPrompt(make({}) as never, 0, { count: 100, shapes: "all 16:9 landscape, 768 × 432 pixels" });
    assert.match(p, /a set of 100 photos, as info\.photos/);
    assert.match(p, /I haven't attached them/);
    assert.match(p, /any number, from 1 to 200, not exactly 100/);
    assert.match(p, /- `info\.photos`/);
    assert.doesNotMatch(buildCustomPrompt(make({}) as never, 0), /info\.photos/);
  });

  test("a look-only template leaves the photo set out", async () => {
    const { lookOnly } = await import("../src/mgm/registry");
    assert.equal("photos" in lookOnly("custom", make({ photos: ["/uploads/a.jpg"] })), false);
  });

  test("the photo wall is in Show me, keeps the photo set, and with photos added it can export", async () => {
    const { examplesOf, showsExample } = await import("../src/mgm/registry");
    const wall = examplesOf("custom").find((x) => /wall of photos/i.test(x.name));
    assert.ok(wall);
    assert.deepEqual(wall.keep, ["photos"]);
    const props = { ...GRAPHICS.custom.defaults, ...wall.props };
    assert.equal(showsExample("custom", props), true);
    assert.equal(showsExample("custom", { ...props, photos: ["/uploads/a.jpg"] }), false);
  });

  test("every Custom example's code draws at every moment; those with a photo set, with none, a few or many", async () => {
    const { examplesOf } = await import("../src/mgm/registry");
    const random = (seed: number) => {
      const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const ease = { in: (k: number) => clamp(k) ** 3, out: (k: number) => 1 - (1 - clamp(k)) ** 3, inOut: (k: number) => (clamp(k) < 0.5 ? 4 * clamp(k) ** 3 : 1 - (-2 * clamp(k) + 2) ** 3 / 2) };
    const list = examplesOf("custom");
    assert.ok(list.length >= 7);
    for (const ex of list) {
      const code = String(ex.props.code);
      assert.doesNotMatch(code, /Math\.random|Date\.now|performance\.now|setTimeout|requestAnimationFrame/, ex.name);
      const got = new Function("random", "clamp", "lerp", "ease", code + "\n;return { draw, settings };")(random, clamp, lerp, ease);
      const settings = Object.fromEntries(
        Object.entries(got.settings as Record<string, Record<string, unknown>>).map(([k, v]) => [k, Object.entries(v).find(([n]) => n !== "label" && n !== "min" && n !== "max")![1]]),
      );
      const duration = Number(ex.props.durationInSeconds);
      for (const count of ex.keep?.includes("photos") ? [0, 1, 7, 100, 200] : [0]) {
        let images = 0;
        let calls = 0;
        const thing = { width: 100, addColorStop: () => {} };
        const ctx = new Proxy({} as Record<string, unknown>, {
          get: (_, name) => (name === "drawImage" ? () => images++ : name === "lineWidth" ? 2 : () => (calls++, thing)),
          set: () => true,
        });
        const photos = Array.from({ length: count }, (_, i) => ({ bitmap: {}, width: 768, height: i % 5 ? 432 : 500 }));
        for (let t = 0; t <= duration; t += duration / 23) {
          got.draw(ctx, t, {
            width: 1920,
            height: 1080,
            u: 1,
            duration,
            photos,
            settings,
            font: "Arial",
            colours: { background: "#005953", ink: "#ffffff", brand: ["#00853f", "#f5842b"] },
          });
        }
        assert.ok(calls > 0, `${ex.name} draws`);
        if (ex.keep?.includes("photos")) assert.equal(images > 0, count > 0, `${ex.name}: ${count} photos`);
      }
    }
  });
});

describe("copy the prompt with this code (20 Nov 2026)", () => {
  test("the code goes in as the starting point, to change rather than start again", () => {
    const code = "const settings = {};\nfunction draw(ctx, t, info) { ctx.fillRect(0, 0, 10, 10); }";
    const p = buildCustomPrompt(make({}) as never, 0, undefined, code);
    assert.match(p, /## Start from this code/);
    assert.ok(p.includes("```js\n" + code + "\n```"));
    assert.match(p, /it's at the end, under Start from this code/);
    assert.match(p, /keep what the description above doesn't ask to change/);
    // The code comes before the answer line, and plain Copy the prompt has none of it.
    assert.ok(p.indexOf("## Start from this code") < p.indexOf("Answer with the whole code"));
    assert.doesNotMatch(buildCustomPrompt(make({}) as never, 0), /Start from this code/);
  });
});
