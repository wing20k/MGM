import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FrameProvider } from "../src/engine";
import { Framed, framedSeconds, framedTimes, type FramedProps } from "../src/mgm/framed";
import { hollowStyle } from "../src/mgm/kinetic";
import { examplesOf } from "../src/mgm/registry";

const renderFrame = (props: Partial<FramedProps>, frame: number, durationInSeconds = 8) => {
  const fps = 30;
  const full: FramedProps = {
    fps,
    durationInSeconds,
    colour: "midnight",
    backgroundStyle: "gradient",
    textScale: 1,
    assetBase: "",
    text: "*Demand*\nfor job roles\nof the future",
    style: "stack",
    mark: "outline",
    backdrop: "footage",
    place: "topLeft",
    textEdge: "shadow",
    animation: "inOut",
    ...props,
  };
  return renderToStaticMarkup(
    React.createElement(
      FrameProvider,
      { value: { frame, fps, durationInFrames: Math.round(durationInSeconds * fps), width: 1920, height: 1080, rendering: true } },
      React.createElement(Framed, full),
    ),
  );
};

describe("Hollow mark & Stack style", () => {
  it("hollowStyle sets transparent fill, explicit stroke colour (never currentColor), and no textShadow", () => {
    const css = hollowStyle("#FFAA00");
    assert.equal(css.color, "transparent");
    assert.equal(css.WebkitTextStroke, "max(2px, 0.04em) #FFAA00");
    assert.equal(css.textShadow, "none");
    assert.ok(!String(css.WebkitTextStroke).includes("currentColor"));
  });

  it("computes Stack timing with 0.1s start, 0.6s wordsLen, and 0.25s + 0.6s for subsequent items", () => {
    const t = framedTimes({
      style: "stack",
      text: "*Demand*\nfor job roles\nof the future",
      more: [{ kind: "statement", text: "*Skills*\nthat matter" }],
      between: 1.7,
      animation: "inOut",
    });
    assert.equal(t.wordsIn, 0.1);
    assert.equal(t.wordsLen, 0.6);
    assert.equal(t.list.length, 2);
    assert.ok(Math.abs(t.list[1].at - (0.7 + 1.7)) < 1e-6);
    assert.ok(Math.abs(t.list[1].done - (t.list[1].at + 0.25 + 0.6)) < 1e-6);
    assert.ok(framedSeconds({ style: "stack", text: "*Demand*\nnow", animation: "inOut" }) > 2.5);
  });

  it("renders Stack uppercased at weight 900, line-height 0.92, hollow stroke, drop-shadow edge, and per-line clip masks", () => {
    // Mid-entrance (frame 6 = 0.2s): lines are moving inside their clip-path masks
    const movingHtml = renderFrame({}, 6);
    const plainText = movingHtml.replace(/<[^>]+>/g, "");
    assert.match(plainText, /DEMAND/);
    assert.match(plainText, /FOR JOB ROLES/);
    assert.match(plainText, /OF THE FUTURE/);
    assert.match(movingHtml, /font-weight:900/);
    assert.match(movingHtml, /line-height:0\.92/);
    assert.match(movingHtml, /color:transparent/);
    assert.match(movingHtml, /-webkit-text-stroke:max\(2px, 0\.04em\) #FFFFFF/);
    assert.match(movingHtml, /text-shadow:none/);
    assert.match(movingHtml, /filter:drop-shadow\(/);
    assert.match(movingHtml, /clip-path:inset\(-0\.1em -/);

    // Resting (frame 60 = 2.0s): lines have settled, clip-path removed
    const restingHtml = renderFrame({}, 60);
    assert.doesNotMatch(restingHtml, /clip-path:inset\(-0\.1em/);

    // Colour fallback: markColour -> textColour -> ink
    const textColHtml = renderFrame({ textColour: "#FFE14D", markColour: null }, 60);
    assert.match(textColHtml, /-webkit-text-stroke:max\(2px, 0\.04em\) #FFE14D/);
    const markColHtml = renderFrame({ textColour: "#FFE14D", markColour: "#3BA3D8" }, 60);
    assert.match(markColHtml, /-webkit-text-stroke:max\(2px, 0\.04em\) #3BA3D8/);
  });

  it("supports Hollow mark on few-words-at-a-time subtitles with drop-shadow filter", () => {
    // Frame 24 = 0.8s: run 1 ("Every great *story* starts") is on screen
    const html = renderFrame(
      {
        style: "words",
        wordsAtOnce: 4,
        mark: "outline",
        textEdge: "shadow",
        text: "Every great *story* starts now",
      } as Partial<FramedProps>,
      24,
    );
    assert.match(html, /story/);
    assert.match(html, /color:transparent/);
    assert.match(html, /-webkit-text-stroke:max\(2px, 0\.04em\) #FFFFFF/);
    assert.match(html, /filter:drop-shadow\(/);
  });

  it("includes the Show me example 'A stack of capitals' with explicit Stack and Hollow props", () => {
    const ex = examplesOf("framed").find((e) => e.name === "A stack of capitals");
    assert.ok(ex);
    assert.equal(ex.props.style, "stack");
    assert.equal(ex.props.mark, "outline");
  });

  it("respects custom pace between Stack lines and updates total framedTimes accordingly", () => {
    const t = framedTimes({
      style: "stack",
      text: "*Demand*\nfor job roles\nof the future",
      pace: 0.6,
      animation: "inOut",
    });
    // 3 lines: 0.5s rise + 2 * 0.6s gaps = 1.7s
    assert.ok(Math.abs(t.wordsLen - 1.7) < 1e-6);

    // At 0.4s (frame 12) with pace 0.6s: line 1 (starts 0.1s) is moving in; line 2 (starts 0.7s) is still hidden
    const html = renderFrame({ pace: 0.6 }, 12);
    assert.match(html, /visibility:hidden/);
  });

  it("supports Draw from left and Draw from right reveals on Stack", () => {
    // At 0.2s (frame 6): line 1 is partially wiped on horizontally
    const leftHtml = renderFrame({ stackMove: "left" }, 6);
    assert.match(leftHtml, /display:inline-block/);
    assert.match(leftHtml, /clip-path:inset\(-0\.25em [0-9.]+% -0\.25em -/);

    const rightHtml = renderFrame({ stackMove: "right" }, 6);
    assert.match(rightHtml, /display:inline-block/);
    assert.match(rightHtml, /clip-path:inset\(-0\.25em -[0-9.]+px -0\.25em [0-9.]+%\)/);

    // At 2.0s (frame 60): resting, clip-path removed
    const restingLeft = renderFrame({ stackMove: "left" }, 60);
    assert.doesNotMatch(restingLeft, /clip-path:inset\(-0\.25em/);
  });
});
