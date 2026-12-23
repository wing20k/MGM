// The test graphics the export check renders: every type, and the looks most likely to
// break. Each is only the props that differ from the type's defaults (Remotion adds
// those), so a changed default shows up as a difference, as it would in a real export.
// Pictures are made by the check itself (see PICTURES in run.mjs) and served at /check/.
//
// Adding one here changes the check's cache key, so the "before" side is rendered again.

import { MORE_EXAMPLES } from "../src/mgm/examples.mjs";
import { packLevels } from "../src/mgm/meter.mjs";

const P = (name) => `/check/${name}.png`;
const SVG = (name) => `/check/${name}.svg`;
const MAP = `map:${JSON.stringify({ shots: [{ frame: "world", at: 0, name: "World" }], groups: [], marks: [] })}`;
// A brand with logos (the Logo graphic went in 4.0; the logo is now a picture): the made-up logo for light
// backgrounds, measured as the app measures it, and the square picture for dark ones, so which is drawn shows.
const LOGO_BRAND = {
  id: "check", name: "Check", scope: "builtin", darkInk: "#1C1E21",
  colours: [
    { id: "midnight", name: "Midnight", hex: "#162032", ink: "auto" },
    { id: "ocean", name: "Ocean", hex: "#1B6B93", ink: "auto" },
    { id: "sand", name: "Sand", hex: "#EFECE6", ink: "auto" },
    { id: "white", name: "White", hex: "#FFFFFF", ink: "auto" },
  ],
  fonts: { sans: '"Source Sans 3", Arial, sans-serif', serif: '"Source Serif 4", Georgia, serif', files: [] },
  backgrounds: { defaultStyle: "gradient", customSets: [] },
  logos: {
    primary: { file: P("logo"), width: 1200, height: 400, box: { l: 40 / 1200, t: 40 / 400, w: 1120 / 1200, h: 320 / 400 } },
    primaryLight: { file: P("square"), width: 1000, height: 1000, box: { l: 0, t: 0, w: 1, h: 1 } },
  },
};

const bullets = [
  "Use the model for brainstorming formats, questions or alternative explanations",
  "Ask it for several versions of an answer to compare",
  "Translate expert knowledge into clearer language",
];

const callouts = [
  { id: "a", slide: 0, kind: "box", x: 0.1, y: 0.15, w: 0.3, h: 0.25, start: 0.5, length: 2.5 },
  { id: "b", slide: 0, kind: "label", x: 0.55, y: 0.6, w: 0.3, h: 0.1, start: 1, length: 3, text: "A label", pointer: { x: 0.4, y: 0.4 } },
  { id: "c", slide: 1, kind: "spotlight", shape: "ellipse", x: 0.3, y: 0.3, w: 0.35, h: 0.4, start: 0.3, length: 2 },
  { id: "d", slide: 1, kind: "zoom", x: 0.5, y: 0.5, w: 0.3, h: 0.3, start: 2.5, length: 2 },
];

const text = (style, extra = {}) => {
  const { name, ...props } = extra;
  const close = props.closePicture ? `-close-${props.backdrop ?? props.place ?? "code"}` : "";
  return {
    name: `text-${style}${props.kind ? `-${props.kind}` : ""}${close}`,
    type: "framed",
    props: { text: "Every great story\nstarts with a *question*", style, ...props },
  };
};

// The boat scene's code, as Gemini wrote it from the free-rein prompt (comments taken out).
const BOAT = "const settings = {\n  strikeAt: { label: \"First lightning\", seconds: 4.2 },\n  rainCount: { label: \"Rain intensity\", number: 420, min: 100, max: 700 }\n};\n\nfunction draw(ctx, t, info) {\n  const w = info.width;\n  const h = info.height;\n  const u = info.u;\n  const dur = info.duration || 12;\n\n  const strikeTime = (info.settings && info.settings.strikeAt !== undefined) ? info.settings.strikeAt : 4.2;\n  const numRain = (info.settings && info.settings.rainCount !== undefined) ? info.settings.rainCount : 420;\n\n  const dtFlash = t - strikeTime;\n  let flashIntensity = 0;\n  if (dtFlash >= 0 && dtFlash < 0.6) {\n    if (dtFlash < 0.08) {\n      flashIntensity = dtFlash / 0.08;\n    } else if (dtFlash < 0.18) {\n      flashIntensity = 1 - (dtFlash - 0.08) / 0.1;\n    } else if (dtFlash < 0.22) {\n      flashIntensity = 0.2;\n    } else if (dtFlash < 0.32) {\n      flashIntensity = 0.85 * (1 - (dtFlash - 0.22) / 0.1);\n    } else {\n      flashIntensity = 0.25 * (1 - (dtFlash - 0.32) / 0.28);\n    }\n  }\n\n  const camZoom = lerp(1.0, 1.08, ease.inOut(clamp(t / dur, 0, 1)));\n  const shakeDecay = Math.max(0, 1 - Math.abs(t - (strikeTime + 0.12)) / 1.5);\n  const shakeX = shakeDecay > 0 ? Math.sin((t - strikeTime) * 38) * 8 * u * shakeDecay : 0;\n  const shakeY = shakeDecay > 0 ? Math.cos((t - strikeTime) * 31) * 6 * u * shakeDecay : 0;\n\n  ctx.save();\n  ctx.translate(w * 0.5 + shakeX, h * 0.5 + shakeY);\n  ctx.scale(camZoom, camZoom);\n  ctx.translate(-w * 0.5, -h * 0.5);\n\n  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.75);\n  if (flashIntensity > 0) {\n    const rBase = Math.floor(lerp(10, 150, flashIntensity));\n    const gBase = Math.floor(lerp(18, 175, flashIntensity));\n    const bBase = Math.floor(lerp(32, 215, flashIntensity));\n    skyGrad.addColorStop(0, `rgb(${rBase}, ${gBase}, ${bBase})`);\n    skyGrad.addColorStop(0.55, `rgb(${Math.floor(rBase * 0.7)}, ${Math.floor(gBase * 0.75)}, ${Math.floor(bBase * 0.85)})`);\n    skyGrad.addColorStop(1, `rgb(${Math.floor(rBase * 0.4)}, ${Math.floor(gBase * 0.45)}, ${Math.floor(bBase * 0.55)})`);\n  } else {\n    skyGrad.addColorStop(0, \"#080d1a\");\n    skyGrad.addColorStop(0.5, \"#101b2b\");\n    skyGrad.addColorStop(1, \"#182a36\");\n  }\n  ctx.fillStyle = skyGrad;\n  ctx.fillRect(0, 0, w, h);\n\n  const drawCloudLayer = (yBase, amp, speed, alpha, color) => {\n    ctx.fillStyle = color;\n    ctx.beginPath();\n    ctx.moveTo(0, h);\n    for (let x = 0; x <= w + 40 * u; x += 30 * u) {\n      const nx = x * 0.002 + t * speed;\n      const cy = yBase + Math.sin(nx) * amp + Math.cos(nx * 2.3) * (amp * 0.45);\n      ctx.lineTo(x, cy);\n    }\n    ctx.lineTo(w, h);\n    ctx.closePath();\n    ctx.globalAlpha = alpha;\n    ctx.fill();\n    ctx.globalAlpha = 1.0;\n  };\n\n  drawCloudLayer(h * 0.32, 35 * u, 0.015, 0.45, \"#0b121c\");\n  drawCloudLayer(h * 0.42, 45 * u, 0.025, 0.6, \"#0e1824\");\n\n  if (flashIntensity > 0.15) {\n    ctx.save();\n    ctx.globalAlpha = clamp(flashIntensity * 1.2, 0, 1);\n    ctx.strokeStyle = \"#ffffff\";\n    ctx.lineWidth = 3.5 * u;\n    ctx.shadowColor = \"#88d5ff\";\n    ctx.shadowBlur = 18 * u;\n    const startX = w * 0.62;\n    const startY = h * 0.02;\n    let cx = startX;\n    let cy = startY;\n    ctx.beginPath();\n    ctx.moveTo(cx, cy);\n    for (let i = 0; i < 9; i++) {\n      const stepY = (h * 0.48) / 9;\n      const seedVal = random(i * 17 + 3);\n      const stepX = (seedVal - 0.48) * 55 * u;\n      cx += stepX;\n      cy += stepY;\n      ctx.lineTo(cx, cy);\n      if (i === 3 || i === 6) {\n        let bx = cx;\n        let by = cy;\n        ctx.moveTo(bx, by);\n        bx += (random(i * 7) - 0.25) * 45 * u;\n        by += stepY * 0.8;\n        ctx.lineTo(bx, by);\n        ctx.moveTo(cx, cy);\n      }\n    }\n    ctx.stroke();\n    ctx.restore();\n  }\n\n  const drawRidge = (baseY, seedOffset, color, speed) => {\n    ctx.fillStyle = color;\n    ctx.beginPath();\n    ctx.moveTo(0, h);\n    const step = 25 * u;\n    for (let x = 0; x <= w + step; x += step) {\n      const k = x * 0.003 + seedOffset;\n      const rh = (Math.sin(k) * 0.6 + Math.sin(k * 2.8) * 0.25 + Math.cos(k * 0.7) * 0.15) * 45 * u;\n      ctx.lineTo(x, baseY + rh);\n    }\n    ctx.lineTo(w, h);\n    ctx.closePath();\n    ctx.fill();\n  };\n\n  drawRidge(h * 0.46, 12.4, \"#0c151e\", 0);\n  drawRidge(h * 0.52, 2.1, \"#070d14\", 0);\n\n  const waterGrad = ctx.createLinearGradient(0, h * 0.52, 0, h);\n  if (flashIntensity > 0) {\n    waterGrad.addColorStop(0, \"#192c3a\");\n    waterGrad.addColorStop(0.4, \"#0f1f2d\");\n    waterGrad.addColorStop(1, \"#060c14\");\n  } else {\n    waterGrad.addColorStop(0, \"#101d27\");\n    waterGrad.addColorStop(0.4, \"#0a131b\");\n    waterGrad.addColorStop(1, \"#03060a\");\n  }\n  ctx.fillStyle = waterGrad;\n  ctx.fillRect(0, h * 0.52, w, h * 0.48);\n\n  ctx.fillStyle = \"rgba(22, 40, 56, 0.4)\";\n  ctx.beginPath();\n  ctx.moveTo(0, h);\n  for (let x = 0; x <= w + 30 * u; x += 30 * u) {\n    const wy = h * 0.54 + Math.sin(x * 0.008 + t * 2.8) * 6 * u;\n    ctx.lineTo(x, wy);\n  }\n  ctx.lineTo(w, h);\n  ctx.fill();\n\n  const progress = clamp(t / dur, 0, 1);\n  const boatX = lerp(w * 0.28, w * 0.68, ease.inOut(progress));\n  const primaryWave = Math.sin(t * 3.2 + boatX * 0.01);\n  const secondaryWave = Math.cos(t * 5.1);\n  const boatY = h * 0.62 + primaryWave * 14 * u + secondaryWave * 5 * u;\n  const boatPitch = primaryWave * 0.12 + Math.sin(t * 4.6) * 0.06;\n\n  ctx.save();\n  ctx.translate(boatX, boatY);\n  ctx.rotate(boatPitch);\n\n  const hullGrad = ctx.createLinearGradient(0, -10 * u, 0, 30 * u);\n  hullGrad.addColorStop(0, \"#3e271c\");\n  hullGrad.addColorStop(0.5, \"#271810\");\n  hullGrad.addColorStop(1, \"#120a06\");\n  ctx.fillStyle = hullGrad;\n  ctx.beginPath();\n  ctx.moveTo(-75 * u, -6 * u);\n  ctx.quadraticCurveTo(-25 * u, 28 * u, 70 * u, -4 * u);\n  ctx.lineTo(82 * u, -10 * u);\n  ctx.quadraticCurveTo(15 * u, 22 * u, -68 * u, -12 * u);\n  ctx.closePath();\n  ctx.fill();\n\n  ctx.strokeStyle = flashIntensity > 0 ? \"rgba(180, 210, 230, 0.6)\" : \"rgba(80, 60, 48, 0.8)\";\n  ctx.lineWidth = 2.5 * u;\n  ctx.beginPath();\n  ctx.moveTo(-74 * u, -8 * u);\n  ctx.quadraticCurveTo(0, -3 * u, 80 * u, -10 * u);\n  ctx.stroke();\n\n  ctx.fillStyle = \"#1a0f0a\";\n  ctx.fillRect(-35 * u, -7 * u, 22 * u, 3 * u);\n  ctx.fillRect(15 * u, -7 * u, 20 * u, 3 * u);\n\n  const lanternX = 66 * u;\n  const lanternY = -12 * u;\n  const lanternFlicker = Math.sin(t * 18.0) * 0.08 + Math.cos(t * 31.0) * 0.06 + 0.86;\n  const lanternGlow = ctx.createRadialGradient(lanternX, lanternY, 2 * u, lanternX, lanternY, 38 * u);\n  lanternGlow.addColorStop(0, `rgba(255, 180, 70, ${0.9 * lanternFlicker})`);\n  lanternGlow.addColorStop(0.35, `rgba(255, 120, 20, ${0.35 * lanternFlicker})`);\n  lanternGlow.addColorStop(1, \"rgba(255, 100, 0, 0)\");\n  ctx.fillStyle = lanternGlow;\n  ctx.beginPath();\n  ctx.arc(lanternX, lanternY, 38 * u, 0, Math.PI * 2);\n  ctx.fill();\n\n  ctx.strokeStyle = \"#1b140e\";\n  ctx.lineWidth = 2 * u;\n  ctx.beginPath();\n  ctx.moveTo(66 * u, -5 * u);\n  ctx.lineTo(66 * u, -15 * u);\n  ctx.stroke();\n  ctx.fillStyle = \"#ffe29a\";\n  ctx.fillRect(63 * u, -18 * u, 6 * u, 7 * u);\n\n  const rowPhase = t * 3.4;\n  const rowReach = Math.sin(rowPhase);\n  const rowerTorsoAngle = rowReach * 0.22 - 0.15;\n  ctx.save();\n  ctx.translate(-6 * u, -5 * u);\n  ctx.rotate(rowerTorsoAngle);\n  ctx.fillStyle = flashIntensity > 0 ? \"#bba020\" : \"#7d620e\";\n  ctx.beginPath();\n  ctx.ellipse(0, -18 * u, 10 * u, 15 * u, 0.1, 0, Math.PI * 2);\n  ctx.fill();\n  ctx.fillStyle = \"#1e130c\";\n  ctx.beginPath();\n  ctx.arc(3 * u, -34 * u, 7 * u, 0, Math.PI * 2);\n  ctx.fill();\n  ctx.fillStyle = flashIntensity > 0 ? \"#a88e14\" : \"#634d08\";\n  ctx.beginPath();\n  ctx.moveTo(-8 * u, -35 * u);\n  ctx.lineTo(12 * u, -33 * u);\n  ctx.lineTo(15 * u, -30 * u);\n  ctx.lineTo(-12 * u, -28 * u);\n  ctx.closePath();\n  ctx.fill();\n  const armHandX = 14 * u - rowReach * 12 * u;\n  const armHandY = -12 * u + rowReach * 4 * u;\n  ctx.strokeStyle = flashIntensity > 0 ? \"#bba020\" : \"#7d620e\";\n  ctx.lineWidth = 4.5 * u;\n  ctx.beginPath();\n  ctx.moveTo(0, -22 * u);\n  ctx.lineTo(armHandX, armHandY);\n  ctx.stroke();\n  const oarPivotX = 4 * u;\n  const oarPivotY = -4 * u;\n  const oarTipX = armHandX + (armHandX - oarPivotX) * 2.8;\n  const oarTipY = armHandY + (armHandY - oarPivotY) * 2.8 + 22 * u;\n  ctx.strokeStyle = \"#402613\";\n  ctx.lineWidth = 3.5 * u;\n  ctx.beginPath();\n  ctx.moveTo(armHandX - 8 * u, armHandY - 6 * u);\n  ctx.lineTo(oarTipX, oarTipY);\n  ctx.stroke();\n  ctx.lineWidth = 6.5 * u;\n  ctx.beginPath();\n  ctx.moveTo(oarTipX - 8 * u, oarTipY - 8 * u);\n  ctx.lineTo(oarTipX, oarTipY);\n  ctx.stroke();\n  ctx.restore();\n\n  ctx.save();\n  ctx.translate(40 * u, -6 * u);\n  const lookSway = Math.sin(t * 3.2 + 1.2) * 0.1;\n  ctx.rotate(0.25 + lookSway);\n  ctx.fillStyle = flashIntensity > 0 ? \"#33616f\" : \"#173640\";\n  ctx.beginPath();\n  ctx.ellipse(0, -16 * u, 9 * u, 14 * u, 0.35, 0, Math.PI * 2);\n  ctx.fill();\n  ctx.fillStyle = \"#121d22\";\n  ctx.beginPath();\n  ctx.arc(8 * u, -30 * u, 6.5 * u, 0, Math.PI * 2);\n  ctx.fill();\n  ctx.strokeStyle = flashIntensity > 0 ? \"#33616f\" : \"#173640\";\n  ctx.lineWidth = 4 * u;\n  ctx.beginPath();\n  ctx.moveTo(2 * u, -19 * u);\n  ctx.lineTo(18 * u, -12 * u);\n  ctx.lineTo(24 * u, -4 * u);\n  ctx.stroke();\n  ctx.restore();\n\n  const bowSplash = Math.max(0, primaryWave);\n  ctx.fillStyle = \"rgba(200, 230, 255, 0.7)\";\n  ctx.beginPath();\n  ctx.ellipse(72 * u, 4 * u, (10 + bowSplash * 14) * u, (4 + bowSplash * 5) * u, 0.1, 0, Math.PI * 2);\n  ctx.fill();\n\n  ctx.restore();\n\n  const drawWaveLayer = (yOffset, freq, speed, heightAmp, color, alpha) => {\n    ctx.fillStyle = color;\n    ctx.globalAlpha = alpha;\n    ctx.beginPath();\n    ctx.moveTo(0, h);\n    for (let x = 0; x <= w + 40 * u; x += 20 * u) {\n      const crest = Math.sin(x * freq + t * speed) * heightAmp + Math.cos(x * freq * 2.1 - t * (speed * 0.8)) * (heightAmp * 0.35);\n      ctx.lineTo(x, yOffset + crest);\n    }\n    ctx.lineTo(w, h);\n    ctx.closePath();\n    ctx.fill();\n    ctx.globalAlpha = 1.0;\n  };\n\n  drawWaveLayer(h * 0.68, 0.0055, 4.2, 16 * u, \"#0c1a25\", 0.8);\n  drawWaveLayer(h * 0.77, 0.0042, 3.5, 22 * u, \"#07121b\", 0.9);\n\n  ctx.strokeStyle = flashIntensity > 0 ? \"rgba(220, 245, 255, 0.75)\" : \"rgba(140, 185, 210, 0.4)\";\n  ctx.lineWidth = 2.5 * u;\n  ctx.beginPath();\n  for (let x = 0; x < w; x += 90 * u) {\n    const foamX = (x + t * 45 * u) % (w + 100 * u) - 50 * u;\n    const foamY = h * 0.75 + Math.sin(foamX * 0.006 + t * 3.5) * 18 * u;\n    ctx.moveTo(foamX, foamY);\n    ctx.quadraticCurveTo(foamX + 18 * u, foamY - 4 * u, foamX + 36 * u, foamY + 2 * u);\n  }\n  ctx.stroke();\n\n  ctx.save();\n  const rainAngle = 0.28;\n  const rainCos = Math.cos(rainAngle);\n  const rainSin = Math.sin(rainAngle);\n  const rainSpeed = 1400 * u;\n  ctx.lineWidth = 1.4 * u;\n  ctx.strokeStyle = flashIntensity > 0 ? \"rgba(200, 225, 255, 0.45)\" : \"rgba(125, 160, 190, 0.28)\";\n  ctx.beginPath();\n  for (let i = 0; i < numRain; i++) {\n    const seedX = random(i * 13 + 7);\n    const seedY = random(i * 29 + 11);\n    const seedLen = random(i * 47 + 5);\n    const totalFall = t * rainSpeed + seedY * h * 2.5;\n    const curY = (totalFall % (h * 1.3)) - h * 0.15;\n    const curX = ((seedX * w + totalFall * rainSin) % (w * 1.3)) - w * 0.15;\n    const dropLen = (18 + seedLen * 24) * u;\n    ctx.moveTo(curX, curY);\n    ctx.lineTo(curX + dropLen * rainSin, curY + dropLen * rainCos);\n  }\n  ctx.stroke();\n\n  ctx.strokeStyle = \"rgba(180, 215, 240, 0.35)\";\n  ctx.lineWidth = 1.2 * u;\n  for (let j = 0; j < 35; j++) {\n    const dropPeriod = 1.1;\n    const dropTimer = (t + random(j * 31) * dropPeriod) % dropPeriod;\n    const ringRadius = dropTimer * 24 * u;\n    const ringAlpha = (1 - dropTimer / dropPeriod) * 0.45;\n    const rx = random(j * 67 + 3) * w;\n    const ry = h * 0.65 + random(j * 89 + 19) * (h * 0.32);\n    ctx.globalAlpha = ringAlpha;\n    ctx.beginPath();\n    ctx.ellipse(rx, ry, ringRadius, ringRadius * 0.35, 0, 0, Math.PI * 2);\n    ctx.stroke();\n  }\n  ctx.restore();\n\n  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.35, w * 0.5, h * 0.5, w * 0.72);\n  vignette.addColorStop(0, \"rgba(0,0,0,0)\");\n  vignette.addColorStop(0.7, \"rgba(3, 7, 12, 0.35)\");\n  vignette.addColorStop(1, \"rgba(1, 3, 6, 0.75)\");\n  ctx.fillStyle = vignette;\n  ctx.fillRect(0, 0, w, h);\n\n  ctx.restore();\n}";

export const FIXTURES = [
  { name: "sidePanel", type: "sidePanel", props: { bullets } },
  { name: "sidePanel-numbers", type: "sidePanel", props: { heading: "Three steps", bullets, bulletStyle: "number" } },
  { name: "sidePanel-diamond", type: "sidePanel", props: { side: "right", bullets, bulletStyle: "diamond", colour: "white" } },
  { name: "sidePanel-right-heading", type: "sidePanel", props: { side: "right", heading: "Three ways to use it", bullets, colour: "blue" } },
  { name: "sidePanel-images", type: "sidePanel", props: { heading: "Pictures", panelImages: [P("landscape"), P("portrait")], panelCaptions: ["First", "Second"] } },
  { name: "sidePanel-images-grow-shrink", type: "sidePanel", props: { heading: "Pictures", bullets: [bullets[0]], panelImages: [SVG("icon"), P("portrait"), P("square")], panelCaptions: ["First", "", "Third"], imageTransition: "move", imageGap: 2 } },
  { name: "sidePanel-images-fly-fall", type: "sidePanel", props: { side: "right", panelImages: [P("landscape"), P("square")], imageTransition: "move", imageMoves: { in: "fly-in", from: "left", out: "fall-out" }, imageGap: 2.5 } },
  { name: "sidePanel-images-crop", type: "sidePanel", props: { panelImages: [P("landscape")], panelCrops: [{ t: 0.1, r: 0.2, b: 0, l: 0.05 }] } },
  { name: "sidePanel-bullets-move", type: "sidePanel", props: { side: "right", heading: "Moves", bullets, bulletReveal: "move", bulletMoves: { in: "fly-in", from: "left" } } },
  { name: "popupBox", type: "popupBox", props: { text: "1. Think of AI as a Collaborator" } },
  // Times from Resolve markers and from the timeline, saved before they shared itemTimes (12 Nov):
  // these must keep looking the same.
  { name: "times-sidePanel-bullets", type: "sidePanel", props: { bullets: [...bullets, "A fourth bullet"], bulletTimes: [0.8, 2.9], itemTimes: { "bullet:3": { at: 6.8 }, "bullet:0": { until: 8 } } } },
  { name: "times-sidePanel-images", type: "sidePanel", props: { panelImages: [P("landscape"), P("portrait"), P("square")], panelImageTimes: [0.5, null, 6.2], imageGap: 2 } },
  { name: "times-popupBox", type: "popupBox", props: { text: "Plan the shoot\nFilm the talk\nEdit and share", stagger: 1, revealTimes: [0.9, 2.8] } },
  { name: "times-stats", type: "stats", props: { stats: [{ value: 18, suffix: "%", label: "less energy", visual: "ring" }, { value: 7, label: "new labs", visual: "tiles" }, { value: 24, label: "students", visual: "columns" }], revealTimes: [1.5, null, 4], itemTimes: { "stat:1": { until: 5.5 } } } },
  { name: "times-table", type: "table", props: { dataText: "Method\tWhat it shows\nSurvey\tHow common\nInterviews\tWhy\nObservation\tWhat people do", revealTimes: [0.8, 3.5], itemTimes: { "table:0:step:3": { at: 6.5 } } } },
  { name: "times-chart-bars", type: "chart", props: { grow: "oneByOne", charts: [{ chartType: "bar", dataText: "A, 3\nB, 5\nC, 2\nD, 4" }], revealTimes: [1, 2.5] } },
  { name: "times-chart-whole", type: "chart", props: { charts: [{ chartType: "line", dataText: "2019, 3\n2020, 5\n2021, 4" }], revealTimes: [2.4] } },
  { name: "times-quote", type: "quote", props: { quote: "A short quote goes here, in the speaker's own words.", attribution: "Name", revealTimes: [2.2] } },
  // A long statement typed on one line wraps to a readable size, in every style (22 Dec 2026).
  ...["corners", "box", "side", "split", "underline", "block", "plain", "focus", "typewriter", "stack"].map((style) => ({
    name: `text-long-${style}`,
    type: "framed",
    props: { text: 'What does it mean for a river to "remember its course"? What kinds of change can water make which ordinary weather (or even a great storm) often fails to leave?', style, backdrop: "brand", durationInSeconds: 14 },
  })),
  { name: "text-long-footage", type: "framed", props: { text: "A river takes the easiest way down, and over a very long time it makes that way *easier still* for all the water that follows", style: "side", place: "lowerLeft" } },
  { name: "times-text", type: "framed", props: { text: "Every great story starts with a question", revealTimes: [1.8] } },
  { name: "times-kinetic", type: "kinetic", props: { text: "Every great story\nstarts with a *question*", revealTimes: [1.6] } },
  { name: "popupBox-lines-move", type: "popupBox", props: { heading: "Three things", text: "Plan the shoot\nFilm the talk\nEdit and share", stagger: 0.6, lineReveal: "move", lineMoves: { in: "grow-in", from: "left" } } },
  { name: "lowerThird", type: "lowerThird", props: { name: "Dr Jane Smith", line1: "Senior Lecturer", line2: "School of History" } },
  {
    name: "fullSlide",
    type: "fullSlide",
    props: { slides: [P("landscape"), P("wide")], crops: [null, { t: 0.05, r: 0.1, b: 0.05, l: 0.1 }], slideSeconds: 4, durationInSeconds: 8, callouts, captions: ["A caption", null] },
  },
  // Extras pinned to slides (15 Nov): a marker circle on a cropped, zooming first slide; a label on the second.
  {
    name: "fullSlide-pinned",
    type: "fullSlide",
    props: {
      slides: [P("landscape"), P("portrait")], crops: [{ t: 0.1, r: 0.2, b: 0.1, l: 0 }, null], slideZooms: ["in", "off"], slideSeconds: 3, durationInSeconds: 6, transition: "fade",
      extras: [
        { id: "c", kind: "scribble", slide: 0, x: 0.3, y: 0.3, w: 0.3, h: 0.35, pen: "marker", colour: "#E5332A", rough: 0.7, thickness: 16, draw: true, at: 0.3 },
        { id: "w", kind: "words", slide: 1, x: 0.1, y: 0.75, w: 0.8, h: 0.12, text: "On slide two", textSize: 48, at: 0.4 },
        { id: "f", kind: "box", x: 0.02, y: 0.02, w: 0.1, h: 0.06, colour: "#FFFFFF", alpha: 0.6 },
      ],
    },
  },
  // A slide remade from its words between two pictures (25 Nov): its picture's reveal isn't drawn, a label pinned to it
  // is; fading, the picture before fades out under it. And one on White, sliding across, with numbers.
  {
    name: "fullSlide-remade",
    type: "fullSlide",
    props: {
      slides: [P("landscape"), P("wide"), P("portrait")], slideSeconds: 3, durationInSeconds: 9, transition: "fade",
      slideText: [null, { on: true, heading: "Generative AI is not a database", bullets, at: [0.4, null, 1.6] }, null],
      extras: [
        { id: "r", kind: "reveal", slide: 1, x: 0.05, y: 0.3, w: 0.9, h: 0.2, at: 0.5, cover: "#ffffff" },
        { id: "w", kind: "words", slide: 1, x: 0.6, y: 0.85, w: 0.35, h: 0.1, text: "Pinned label", textSize: 40, at: 1 },
      ],
    },
  },
  {
    name: "fullSlide-remade-white",
    type: "fullSlide",
    props: { colour: "white", slides: [P("landscape"), P("wide")], slideSeconds: 3, durationInSeconds: 6, transition: "slide", bulletStyle: "number", textScale: 1.2, slideText: [{ on: true, heading: "", bullets: bullets.slice(0, 2) }, { on: false, heading: "Kept", bullets: ["not drawn"] }] },
  },
  // A remade slide with a picture beside its words (25 Nov): cropped, on the left.
  {
    name: "fullSlide-remade-picture",
    type: "fullSlide",
    props: { slides: [P("wide")], slideSeconds: 5, durationInSeconds: 5, slideText: [{ on: true, heading: "Plant protein sources", bullets, at: [0.4, 1, 1.6], picture: { src: P("landscape"), crop: { t: 0, r: 0.15, b: 0, l: 0.15 }, side: "left" } }] },
  },
  // Several pictures beside the words, and sub-bullets (26 Nov): three fitted together on the right, numbers for bullets.
  {
    name: "fullSlide-remade-pictures-levels",
    type: "fullSlide",
    props: {
      slides: [P("wide")], slideSeconds: 5, durationInSeconds: 5, bulletStyle: "number",
      slideText: [{ on: true, heading: "What is a low-resource language?", bullets: ["More than lack of data", "Political, social and technical neglect", "Examples: Hausa, Tibetan, Tulu", "Other names for it"], levels: [0, 1, 1, 0], at: [0.4, 0.9, 1.4, 2], pictures: [{ src: P("landscape") }, { src: P("portrait") }, { src: P("square") }], side: "right" }],
    },
  },
  { name: "fullSlide-zoom-slide", type: "fullSlide", props: { slides: [P("square"), P("portrait")], slideSeconds: 3, durationInSeconds: 6, slowZoom: "in", transition: "slide" } },
  { name: "fullSlide-move-pop-fly", type: "fullSlide", props: { slides: [P("landscape"), P("portrait")], captions: ["", "Second"], slideSeconds: 2.5, durationInSeconds: 5, transition: "move", itemMoves: { in: "pop-in", out: "fly-out", to: "left" } } },
  // Captions sized and aligned for the whole graphic (2 Dec 2026).
  { name: "fullSlide-captions-left-big", type: "fullSlide", props: { slides: [P("landscape")], captions: ["A caption that sits on the left"], captionSize: 1.4, captionAlign: "left", slideSeconds: 4, durationInSeconds: 4 } },
  // Extras' words aligned in their boxes (2 Dec 2026): words left, a label right, a box's words left.
  {
    name: "extras-text-align",
    type: "framed",
    props: {
      text: "Aligned",
      extras: [
        { id: "a", kind: "words", x: 0.05, y: 0.05, w: 0.5, h: 0.2, text: "Left words\nsecond line", textAlign: "left" },
        { id: "b", kind: "label", x: 0.55, y: 0.7, w: 0.4, h: 0.1, text: "Right label", textAlign: "right" },
        { id: "c", kind: "box", x: 0.05, y: 0.6, w: 0.4, h: 0.3, text: "Box words\non the left", textAlign: "left" },
      ],
    },
  },
  { name: "pictures-move-drop", type: "pictures", props: { title: "Three", pictures: [P("landscape"), P("portrait"), P("square")], captions: ["One", "Two", "Three"], comeIn: "turn", reveal: "move", itemMoves: { in: "drop-in" } } },
  { name: "quote-full", type: "quote", props: { quote: "A short quote goes here, in the speaker's own words.", attribution: "Name", role: "Role" } },
  // Straight over footage (16 Nov 2026): no background, Text's edge round everything.
  { name: "quote-footage", type: "quote", props: { backdrop: "footage", textEdge: "shadow", quote: "A short quote goes here, in the speaker's own words.", attribution: "Name", role: "Role" } },
  { name: "stats-footage", type: "stats", props: { backdrop: "footage", textEdge: "outline", stats: [{ value: 18, suffix: "%", label: "less energy used", visual: "ring" }, { value: 2400, label: "students", visual: "columns" }] } },
  { name: "stats-from-to", type: "stats", props: { stats: [{ from: 12, value: 18, suffix: "%", label: "of videos captioned", visual: "ring" }, { from: 340, value: 210, label: "hours of editing", visual: "none" }] } },
  { name: "chart-series-in-turn", type: "chart", props: { durationInSeconds: 8, title: "Students by school", charts: [{ chartType: "bar", setsInTurn: true, dataText: "School, 2023, 2024, 2025\nHistory, 120, 150, 210\nPhysics, 200, 180, 190\nArt, 60, 110, 90" }] } },
  { name: "chart-short-numbers", type: "chart", props: { title: "Views", charts: [{ chartType: "bar", dataText: "2022, 412000\n2023, 1240000\n2024, 3100000", prefix: "", valueFormat: "short" }] } },
  { name: "chart-footage", type: "chart", props: { backdrop: "footage", textEdge: "shadow", title: "Two charts", charts: [{ chartType: "bar", dataText: "Home region, 38\nRest of country, 27\nEurope, 12", suffix: "%" }, { chartType: "line", dataText: "2019, 10\n2020, 14\n2021, 13\n2022, 20" }] } },
  // Over footage (27 Nov): the rest of the full-screen graphics, straight over the shot with Text's edge; a chart over
  // footage moved and sized (Place it had no wrapper on charts until then).
  { name: "footage-table", type: "table", props: { backdrop: "footage", textEdge: "shadow", title: "Over footage", dataText: "Method\tWhat it shows\nSurvey\tHow common\nInterviews\tWhy" } },
  { name: "footage-timeline", type: "timeline", props: { backdrop: "footage", textEdge: "shadow", points: [{ date: "1990", label: "One" }, { date: "2000", label: "Two" }, { date: "2010", label: "Three" }] } },
  { name: "footage-flowchart", type: "flowchart", props: { backdrop: "footage", textEdge: "outline", steps: [{ text: "Plan" }, { text: "Do" }, { text: "Check" }], durationInSeconds: 5 } },
  { name: "footage-eras-placed", type: "eras", props: { backdrop: "footage", textEdge: "shadow", placed: { x: 0.1, y: -0.1, scale: 0.7, ox: 0.5, oy: 0.5 }, eras: [{ range: "1100 > 1500", name: "Medieval", events: [{ date: "1413", label: "University founded" }] }, { range: "1500 > 1800", name: "Early modern", events: [] }] } },
  { name: "footage-carousel", type: "carousel", props: { backdrop: "footage", textEdge: "shadow", title: "Carousel", images: [P("landscape"), P("portrait"), P("square")], captions: ["One", "Two", "Three"], hold: 1.5 } },
  { name: "footage-pictures", type: "pictures", props: { backdrop: "footage", textEdge: "shadow", title: "Three", pictures: [P("landscape"), P("portrait"), P("square")], captions: ["One", "Two", "Three"] } },
  { name: "footage-slides", type: "fullSlide", props: { backdrop: "footage", textEdge: "shadow", slides: [P("landscape"), P("wide")], captions: ["A caption", null], slideSeconds: 3, durationInSeconds: 6, slideText: [null, { on: true, heading: "Remade over footage", bullets: ["One point", "Another"] }] } },
  { name: "footage-chart-placed", type: "chart", props: { backdrop: "footage", textEdge: "shadow", placed: { x: 0.2, y: 0.1, scale: 0.5, ox: 0.5, oy: 0.5 }, charts: [{ chartType: "bar", dataText: "A, 3\nB, 5" }] } },
  { name: "chart-footage-pie-white", type: "chart", props: { backdrop: "footage", colour: "white", textEdge: "shadow", edgeColour: "#FFFFFF", charts: [{ chartType: "pie", dataText: "Yes, 60\nNo, 30\nUnsure, 10", suffix: "%" }] } },
  { name: "quote-panel-lines", type: "quote", props: { layout: "panel", reveal: "lines", quote: "A longer quote that runs onto a few lines so the reveal shows.", attribution: "Name" } },
  { name: "quote-box", type: "quote", props: { layout: "box", quote: "Short and sharp.", attribution: "Name" } },
  {
    name: "stats-full",
    type: "stats",
    props: {
      stats: [
        { value: 18, suffix: "%", label: "less energy used", visual: "ring" },
        { value: 7, label: "new labs", visual: "tiles" },
        { value: 2400, label: "students", visual: "columns" },
      ],
    },
  },
  // A year without the thousands comma beside a count with it (16 Nov 2026).
  { name: "stats-year", type: "stats", props: { stats: [{ value: 2026, commas: false, label: "the year it opens", visual: "none" }, { value: 12500, label: "students", visual: "none" }] } },
  { name: "stats-panel", type: "stats", props: { layout: "panel", stats: [{ value: 42, suffix: "%", label: "agree", visual: "none" }] } },
  // One after another (14 Nov): each takes the whole space in turn, at one size.
  {
    name: "stats-inturn-full",
    type: "stats",
    props: {
      arrange: "inTurn",
      durationInSeconds: 9,
      stats: [
        { value: 18, suffix: "%", label: "less energy used", visual: "ring" },
        { value: 7, label: "new labs", visual: "tiles" },
        { value: 2400, label: "students", visual: "columns" },
      ],
    },
  },
  { name: "stats-inturn-panel", type: "stats", props: { layout: "panel", arrange: "inTurn", stats: [{ value: 42, suffix: "%", label: "agree", visual: "ring" }, { value: 3, label: "in five say yes", visual: "none" }] } },
  {
    name: "stats-stacked-full",
    type: "stats",
    props: {
      arrange: "stacked",
      stats: [
        { value: 18, suffix: "%", label: "less energy used", visual: "ring" },
        { value: 7, label: "new labs", visual: "tiles" },
        { value: 2400, label: "students", visual: "columns" },
      ],
    },
  },
  // Stacked over footage, with figures that grow as they count (5 Dec 2026: the block moved left as they did).
  {
    name: "stats-stacked-growing",
    type: "stats",
    props: {
      arrange: "stacked",
      backdrop: "footage",
      textEdge: "shadow",
      colours: "multi",
      stats: [
        { value: 400, label: "Recorded videos", visual: "columns" },
        { value: 70, suffix: " Hrs", label: "of finished video", visual: "columns" },
        { value: 395, suffix: " Hrs", label: "spent editing", visual: "columns" },
      ],
    },
  },
  {
    name: "quote-stacked-full",
    type: "quote",
    props: { arrange: "stacked", quote: "What would you do differently next time?", attribution: "", more: [{ quote: "And what would you keep the same, and why?", attribution: "" }, { quote: "Who else should you ask?", attribution: "" }] },
  },
  {
    name: "quote-inturn-panel",
    type: "quote",
    props: { layout: "panel", arrange: "inTurn", reveal: "lines", quote: "What would you do differently next time?", attribution: "", more: [{ quote: "And what would you keep the same?", attribution: "" }] },
  },
  {
    name: "quote-inturn-full",
    type: "quote",
    props: { arrange: "inTurn", quote: "A short quote goes here, in the speaker's own words.", attribution: "Name", more: [{ quote: "A second quote, a little longer, so the two share one text size.", attribution: "Another name", role: "Role" }] },
  },
  text("corners"),
  // Extras (14 Nov): over footage, a dark box behind the words, an arrow drawing on and a label; on the
  // brand background, a box behind the quote (over the background, under the words) and an outline drawing on.
  // Pictures as extras (16 Nov 2026): over footage, a photo turned with its shadow, a logo cut-out in white behind
  // the words, and a map flying in; on a full-screen slide, a picture pinned to the slide, cropped.
  {
    name: "extras-pictures",
    type: "framed",
    props: {
      text: "Look at this", style: "plain",
      extras: [
        { id: "ph", kind: "picture", src: P("landscape"), x: 0.06, y: 0.08, w: 0.28, h: 0.33, rot: -6 },
        { id: "lg", kind: "picture", src: P("logo"), x: 0.4, y: 0.62, w: 0.2, h: 0.2, behind: true, pictureLook: { of: P("logo"), cutout: true, tint: "ink", shadow: false } },
        { id: "mp", kind: "picture", src: MAP, x: 0.64, y: 0.08, w: 0.3, h: 0.3, moves: { in: "fly-in", from: "right", out: "fade-out" } },
      ],
      itemTimes: { "extra:mp": { at: 1.2 } },
    },
  },
  {
    name: "extras-picture-slide",
    type: "fullSlide",
    props: { slides: [P("wide")], extras: [{ id: "pp", kind: "picture", src: P("portrait"), slide: 0, x: 0.6, y: 0.1, w: 0.2, h: 0.5, crop: { t: 0.1, r: 0, b: 0.1, l: 0 }, at: 0.3 }] },
  },
  {
    name: "extras-footage",
    type: "framed",
    props: {
      text: "Look at this", style: "plain",
      extras: [
        { id: "b", kind: "rounded", x: 0.3, y: 0.38, w: 0.4, h: 0.24, colour: "#000000", alpha: 0.5, behind: true },
        { id: "a", kind: "arrow", x: 0.72, y: 0.75, w: -0.1, h: -0.12, draw: true },
        { id: "w", kind: "words", x: 0.68, y: 0.76, w: 0.25, h: 0.08, text: "Here", textSize: 54, moves: { in: "pop-in", out: "fade-out" } },
      ],
      itemTimes: { "extra:a": { at: 1 }, "extra:w": { at: 1.4 } },
    },
  },
  // The clean circle (27 Nov): turned, with an arrow and words at its tail, and one pinned to a cropped slide; a drawn
  // arrow, and a drawn line without its dark edge.
  {
    name: "extras-clean",
    type: "framed",
    props: {
      text: "Look at this", style: "plain",
      extras: [
        { id: "c", kind: "scribble", pen: "clean", x: 0.6, y: 0.15, w: 0.22, h: 0.3, rot: 10, draw: true, pointer: { x: 0.35, y: 0.75 }, text: "The new lab", curve: 0.45 },
        { id: "c2", kind: "scribble", pen: "clean", x: 0.1, y: 0.1, w: 0.12, h: 0.18, loops: 2, rough: 1, colour: "#FFD100", thickness: 14, pointer: { x: 0.3, y: 0.2 } },
        { id: "a", kind: "arrow", lineStyle: "drawn", x: 0.15, y: 0.8, w: 0.15, h: -0.15, draw: true },
        { id: "l", kind: "line", lineStyle: "drawn", noShade: true, curve: -0.8, thickness: 5, x: 0.7, y: 0.85, w: 0.2, h: 0 },
      ],
      itemTimes: { "extra:c": { at: 0.3 }, "extra:a": { at: 1 } },
    },
  },
  {
    name: "extras-clean-slide",
    type: "fullSlide",
    props: {
      slides: [P("landscape")], crops: [{ t: 0.1, r: 0.2, b: 0.1, l: 0 }], slideZooms: ["in"], durationInSeconds: 4,
      extras: [{ id: "c", kind: "scribble", pen: "clean", slide: 0, x: 0.4, y: 0.3, w: 0.2, h: 0.3, draw: true, pointer: { x: 0.2, y: 0.8 }, text: "Here", at: 0.3 }],
    },
  },
  {
    name: "extras-brand",
    type: "quote",
    props: {
      quote: "A short quote goes here, in the speaker's own words.", attribution: "Name",
      extras: [
        { id: "b", kind: "box", x: 0.12, y: 0.3, w: 0.76, h: 0.4, colour: "#FFFFFF", alpha: 0.15, behind: true },
        { id: "c", kind: "circle", x: 0.8, y: 0.1, w: 0.12, h: 0.2, fill: "outline", draw: true, colour: "#FFD100" },
      ],
    },
  },
  // Place it (14 Nov): moved up and right and made bigger, as the preview's box sets it; and Text moved down.
  { name: "placed-lower-third", type: "lowerThird", props: { name: "A Name", line1: "Their role", line2: "", placed: { x: 0.22, y: -0.42, scale: 1.4, ox: 0.28, oy: 0.89 } } },
  // Outlines and words filling their box (15 Nov): a small box and a big one, white with a black outline; an arrow outlined.
  {
    name: "extras-outline-fit",
    type: "framed",
    props: {
      text: "", style: "plain",
      extras: [
        { id: "s", kind: "words", x: 0.08, y: 0.1, w: 0.18, h: 0.08, text: "Small box", edge: "#000000", edgeW: 3 },
        { id: "b", kind: "words", x: 0.3, y: 0.35, w: 0.6, h: 0.35, text: "A big box,\non two lines", edge: "#000000", edgeW: 5 },
        { id: "a", kind: "arrow", x: 0.25, y: 0.85, w: 0.2, h: -0.12, colour: "#FFD100", edge: "#000000", edgeW: 4 },
      ],
    },
  },
  { name: "placed-turned", type: "lowerThird", props: { name: "Turned", line1: "Twelve degrees", placed: { x: 0.2, y: -0.3, scale: 1.1, ox: 0.28, oy: 0.89, rot: -12, bw: 0.56, bh: 0.11 } } },
  // Hand-drawn (14 Nov): a pencil circle twice round, a marker circle, a highlighter behind words, and a turned box.
  {
    name: "extras-hand",
    type: "framed",
    props: {
      text: "Circle the *key* idea", style: "plain",
      extras: [
        { id: "p1", kind: "scribble", x: 0.15, y: 0.15, w: 0.22, h: 0.3, pen: "pencil", loops: 2, colour: "#FFFFFF", draw: true },
        { id: "m1", kind: "scribble", x: 0.55, y: 0.1, w: 0.36, h: 0.28, pen: "marker", colour: "#E5332A", draw: true, rough: 0.7, thickness: 16 },
        { id: "h1", kind: "highlight", x: 0.36, y: 0.47, w: 0.3, h: 0.07, pen: "marker", colour: "#FFE14D", alpha: 0.5, behind: true, draw: true },
        { id: "t1", kind: "rounded", x: 0.4, y: 0.7, w: 0.2, h: 0.12, colour: "#FFFFFF", alpha: 0.6, rot: 20 },
      ],
    },
  },
  { name: "placed-text", type: "framed", props: { text: "Moved and smaller", style: "box", placed: { x: 0.25, y: 0.3, scale: 0.6, ox: 0.5, oy: 0.5 } } },
  // Several lines of any kind (14 Nov): two questions replacing each other under one small line, and stacked.
  {
    name: "text-lines-replace",
    type: "framed",
    props: { durationInSeconds: 10, style: "box", kind: "question", eyebrow: "Discussion question", text: "What would you do differently next time?", more: [{ kind: "question", text: "And what would you keep the same?" }] },
  },
  {
    name: "text-items-stacked",
    type: "framed",
    props: { durationInSeconds: 10, style: "corners", kind: "question", eyebrow: "Before next week", text: "What would you do differently next time?", arrange: "stacked", more: [{ kind: "question", text: "And what would you keep the same?" }] },
  },
  // Long questions on the background (12 Dec 2026): wrapped at the size they're drawn, across the room, not in a narrow column.
  {
    name: "text-long-questions",
    type: "framed",
    props: {
      durationInSeconds: 8,
      style: "plain",
      kind: "question",
      backdrop: "brand",
      arrange: "stacked",
      text: "What would make a lecture video worth watching twice?",
      more: [{ kind: "question", text: "Which parts of a talk are clearer with pictures or movement on screen, and which are better left to the speaker's own words?" }],
    },
  },
  text("box"),
  text("side"),
  text("split"),
  text("underline"),
  text("block", { tag: "New", bar: "research across the university" }),
  text("plain", { textEdge: "outline", place: "lowerLeft" }),
  text("focus"),
  text("typewriter", { textEdge: "shadow" }),
  { name: "text-stack-footage", type: "framed", props: { style: "stack", mark: "outline", place: "topLeft", textEdge: "shadow", text: "*Demand*\nfor job roles\nof the future" } },
  {
    name: "text-stack-brand-next",
    type: "framed",
    props: {
      style: "stack",
      mark: "outline",
      backdrop: "brand",
      durationInSeconds: 10,
      text: "*Demand*\nfor job roles\nof the future",
      more: [{ kind: "statement", text: "*Skills*\nthat matter\nmost today" }],
    },
  },
  {
    name: "text-few-hollow",
    type: "framed",
    props: {
      style: "words",
      wordsAtOnce: 4,
      mark: "outline",
      textEdge: "shadow",
      text: "Every great *story* starts with a *question* worth asking",
    },
  },
  text("words", { backdrop: "brand" }),
  text("slam", { backdrop: "brand" }),
  text("highlight", { backdrop: "brand" }),
  text("corners", { kind: "keyTerm", text: "Photosynthesis", detail: "How plants turn light into food" }),
  text("box", { kind: "question", eyebrow: "Think about", text: "What makes a *good* question?", detail: "One you can test" }),
  text("side", { kind: "section", eyebrow: "Part 2", text: "Methods", backdrop: "brand" }),
  text("corners", { closePicture: P("code"), closeLine: "Scan to *find out more*" }),
  text("corners", { backdrop: "brand", closePicture: P("logo"), closeCard: false, closeLine: "research across the university" }),
  text("corners", { place: "lowerRight", textEdge: "shadow", closePicture: P("code"), closeSize: 0.8 }),
  { name: "text-statements-at", type: "framed", props: { text: "First statement", more: [{ text: "Second, at 5s", at: 5 }, { text: "Third, after a wait" }], durationInSeconds: 8 } },
  { name: "kinetic-old", type: "kinetic", props: { text: "Every great story\nstarts with a *question*" } },
  {
    name: "callout",
    type: "callout",
    props: {
      callouts: [
        { id: "a", slide: 0, kind: "box", shape: "ellipse", x: 0.2, y: 0.2, w: 0.2, h: 0.3, start: 0.3, length: 3, text: "Here" },
        { id: "b", slide: 0, kind: "label", look: "accent", enter: "draw", x: 0.6, y: 0.65, w: 0.25, h: 0.1, start: 1, length: 4, text: "Drawn label", pointer: { x: 0.45, y: 0.4 } },
      ],
    },
  },
  {
    name: "chart-bar",
    type: "chart",
    props: { title: "Where our students come from", charts: [{ chartType: "bar", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nNorth America, 14\nRest of world, 9", suffix: "%" }] },
  },
  {
    name: "chart-pie-line",
    type: "chart",
    props: {
      title: "Two charts",
      charts: [
        { chartType: "pie", dataText: "Yes, 60\nNo, 30\nUnsure, 10", suffix: "%" },
        { chartType: "line", dataText: "2019, 10\n2020, 14\n2021, 13\n2022, 20\n2023, 26" },
      ],
    },
  },
  // Several series (16 Nov 2026): grouped bars upright and sideways, several lines, one by one, on a panel and on White.
  { name: "chart-series-bars", type: "chart", props: { title: "Intake by year", charts: [{ chartType: "bar", dataText: "Year, Home, Overseas, Online\n2022, 120, 80, 40\n2023, 130, 95, 60\n2024, 140, 90, 85\n2025, 150, 110" }] } },
  { name: "chart-series-sideways", type: "chart", props: { charts: [{ chartType: "bar", horizontal: true, suffix: "%", dataText: "\t2023\t2024\nHome region\t38\t40\nRest of country\t27\t25\nEurope\t12\t11\nWorld\t23\t24" }] } },
  // Range, highlight, a line across and people (21 Nov 2026).
  { name: "chart-range-counts-white", type: "chart", props: { colour: "white", title: "One to five numbers", grow: "together", charts: [{ chartType: "range", suffix: "%", dataText: "One, 55\nTwo, 20, 45\nThree, 10, 30, 60\nFour, 5, 20, 40, 70\nFive, 2, 15, 35, 50, 95" }] } },
  { name: "chart-range-panel", type: "chart", props: { layout: "panel", charts: [{ chartType: "range", valueFormat: "minutes", axisMax: 20, note: "Middle half and middle value.", highlight: "B", dataText: "A, 2:30, 4, 6:15, 9, 25\nB, note, 1, 3, 5, 7, 12" }] } },
  { name: "chart-highlight-pie", type: "chart", props: { charts: [{ chartType: "pie", doughnut: true, suffix: "%", dataText: "Yes, 60\nNo, 30\nUnsure, 10", highlight: "No", highlightColour: "#F5B335" }] } },
  { name: "chart-line-target", type: "chart", props: { charts: [{ chartType: "line", dataText: "2019, 10\n2020, 14\n2021, 13\n2022, 20\n2023, 26", highlight: "2022", highlightAt: "time", across: { kind: "target", value: 18, label: "Goal" } }] } },
  { name: "chart-series-highlight-average", type: "chart", props: { charts: [{ chartType: "bar", dataText: "Year, Home, Overseas\n2022, 30, 12\n2023, 34, 15\n2024, 38, 21", highlight: "2023", across: { kind: "average" } }] } },
  { name: "stats-people-panel", type: "stats", props: { layout: "panel", stats: [{ value: 3, label: "in 10", visual: "people", outOf: 10 }, { value: 42.5, decimals: 1, suffix: "%", label: "of 100", visual: "people", outOf: 100 }] } },
  { name: "chart-series-lines", type: "chart", props: { title: "Two lines", charts: [{ chartType: "line", dataText: "Year, Applications, Offers\n2019, 10, 6\n2020, 14, 8\n2021, 13, \n2022, 20, 12\n2023, 26, 15" }] } },
  { name: "chart-series-onebyone-panel", type: "chart", props: { layout: "panel", grow: "oneByOne", charts: [{ chartType: "bar", dataText: "Term, Lectures, Labs\nAutumn, 24, 10\nSpring, 20, 14" }] } },
  { name: "chart-series-white", type: "chart", props: { colour: "white", charts: [{ chartType: "bar", palette: "brand", dataText: "Year, Home, Overseas\n2023, 120, 80\n2024, 130, 95" }] } },
  { name: "chart-picture", type: "chart", props: { title: "A picture panel", charts: [{ chartType: "bar", dataText: "A, 3\nB, 5" }, { chartType: "picture", image: P("square") }] } },
  {
    name: "chart-picture-icons",
    type: "chart",
    props: {
      charts: [
        { chartType: "picture", image: SVG("icon"), imageLook: { of: SVG("icon"), cutout: true, tint: "ink" }, noShadow: true },
        { chartType: "picture", image: SVG("apple"), imageLook: { of: SVG("apple"), cutout: true }, imageScale: 0.7 },
      ],
    },
  },
  { name: "chart-picture-crop", type: "chart", props: { charts: [{ chartType: "picture", image: P("landscape"), crop: { t: 0.1, r: 0.2, b: 0, l: 0.05 } }] } },
  { name: "chart-panel", type: "chart", props: { layout: "panel", title: "Where our students come from", charts: [{ chartType: "bar", dataText: "Home region, 38\nRest of country, 27\nEurope, 12\nWorld, 23", suffix: "%" }] } },
  // Percentages under 100 (14 Nov): each slice is that much of the circle, the rest faint.
  { name: "chart-pie-percent-part", type: "chart", props: { title: "Where our students come from", charts: [{ chartType: "pie", dataText: "first, 25\nsecond, 45\nthird, 5", suffix: "%" }] } },
  { name: "chart-panel-three", type: "chart", props: { layout: "panel", side: "right", title: "Three", charts: [{ chartType: "bar", horizontal: true, dataText: "A, 3\nB, 5" }, { chartType: "pie", dataText: "X, 1\nY, 2" }, { chartType: "stat", value: 42, suffix: "%", label: "agree" }] } },
  { name: "chart-panel-in-turn", type: "chart", props: { layout: "panel", title: "One after another", arrange: "inTurn", charts: [{ chartType: "bar", title: "First", dataText: "A, 3\nB, 5\nC, 4" }, { chartType: "pie", title: "Second", dataText: "X, 1\nY, 2" }, { chartType: "stat", value: 42, suffix: "%", label: "agree" }] } },
  { name: "chart-stacked", type: "chart", props: { title: "Stacked", arrange: "stacked", charts: [{ chartType: "bar", horizontal: true, title: "Sideways bars", dataText: "A, 3\nB, 5\nC, 4" }, { chartType: "line", title: "A line", dataText: "2019, 10\n2020, 14\n2021, 13" }] } },
  { name: "chart-in-turn", type: "chart", props: { title: "One after another", arrange: "inTurn", charts: [{ chartType: "line", dataText: "2019, 10\n2020, 14\n2021, 13" }, { chartType: "bar", dataText: "A, 3\nB, 5", at: 3 }] } },
  {
    name: "chart-picture-boxes",
    type: "chart",
    props: { charts: [{ chartType: "picture", image: P("landscape"), slowZoom: "boxes", move: { from: { x: 0.5, y: 0.5, s: 1 }, to: { x: 0.62, y: 0.4, s: 0.4 } } }], durationInSeconds: 6 },
  },
  {
    name: "table-rows",
    type: "table",
    props: {
      title: "Three ways to collect the data",
      dataText: "Method\tWhat it shows\tWatch out for\nSurvey\tHow common something is\tLeading questions\nInterviews\tWhy people act as they do\tA small sample\nObservation\tWhat people actually do\tYour presence",
    },
  },
  { name: "table-two-at", type: "table", props: { dataText: "A\tB\n1\t2", more: [{ dataText: "C\tD\n3\t4", at: 4 }] } },
  { name: "table-columns-bands", type: "table", props: { dataText: "Year\t2023\t2024\nStudents\t100\t120\nStaff\t20\t22", reveal: "columns", tableStyle: "bands" } },
  { name: "table-panel", type: "table", props: { layout: "panel", title: "Three ways to collect the data", dataText: "Method\tShows\nSurvey\tHow common it is\nInterviews\tWhy people act\nObservation\tWhat they do" } },
  { name: "table-panel-two-right", type: "table", props: { layout: "panel", side: "right", panelWidthPct: 42, dataText: "A\tB\n1\t2", more: [{ heading: "Second", dataText: "C\tD\n3\t4" }] } },
  {
    name: "timeline-across",
    type: "timeline",
    props: { title: "How the project grew", points: [{ date: "2019", label: "Begins" }, { date: "2021", label: "First results" }, { date: "2023", label: "Tested" }, { date: "2025", label: "Policy changes" }] },
  },
  { name: "timeline-down", type: "timeline", props: { direction: "down", note: "A note", colours: "multi", points: [{ date: "1990", label: "One" }, { date: "2000", label: "Two" }, { date: "2010", label: "Three" }] } },
  { name: "timeline-panel", type: "timeline", props: { layout: "panel", title: "How the project grew over the years", note: "And it carries on", points: [{ date: "2019", label: "The project begins" }, { date: "2021", label: "First results" }, { date: "2023", label: "Tested" }, { date: "2025", label: "The policy changes" }] } },
  { name: "flowchart-across", type: "flowchart", props: { title: "How a study comes together", steps: [{ text: "Question", note: "What am I asking?" }, { text: "Design", note: "How will I find out?" }, { text: "Data and sampling", note: "What will I use?" }, { text: "Analysis and inference", note: "What may I conclude?" }], durationInSeconds: 7 } },
  { name: "flowchart-across-outline-arrows", type: "flowchart", props: { boxStyle: "outline", steps: [{ text: "Plan", arrow: "then" }, { text: "Do" }, { text: "Check", arrow: "and finally" }, { text: "Act" }], durationInSeconds: 6 } },
  { name: "flowchart-down-highlight-card", type: "flowchart", props: { direction: "down", play: "highlight", highlight: "moves", card: "#ffffff", boxColour: "#bdbdbd", arrowColour: "#bdbdbd", steps: [{ text: "Raw data", arrow: "data transformation" }, { text: "Data representation", arrow: "visual mapping" }, { text: "Visual representation", arrow: "presentation transformation" }, { text: "Visual presentation", arrow: "view transformation" }, { text: "View" }], stagger: 1, durationInSeconds: 7 } },
  { name: "flowchart-panel-stays", type: "flowchart", props: { layout: "panel", side: "right", play: "highlight", highlight: "stays", title: "Steps", steps: [{ text: "One", note: "first" }, { text: "Two", arrow: "next" }, { text: "Three" }], durationInSeconds: 5 } },
  {
    name: "eras",
    type: "eras",
    props: {
      title: "How the field developed",
      eras: [
        { range: "1950 > 1980", name: "Early ideas", events: [{ date: "1957", label: "First theory" }, { date: "1966", label: "Funding cut" }] },
        { range: "1980 > 2000", name: "New methods", events: [{ date: "1985", label: "Networks" }] },
        { range: "2000 > Today", name: "Modern era", events: [{ date: "2013", label: "Big data" }, { date: "2023", label: "Everyday use" }] },
      ],
    },
  },
  // A dark one-colour icon (as from a deck) and a coloured cut-out, with their looks.
  {
    name: "sidePanel-icons",
    type: "sidePanel",
    props: {
      heading: "Icons",
      durationInSeconds: 6,
      panelImages: [SVG("icon"), SVG("apple")],
      panelImageTimes: [0.3, 3],
      panelCaptions: ["In white", null],
      panelLooks: [{ of: SVG("icon"), cutout: true, tint: "ink", shadow: false }, { of: SVG("apple"), cutout: true, tint: null, shadow: true, size: 0.6 }],
    },
  },
  {
    name: "fullSlide-icons",
    type: "fullSlide",
    props: {
      slides: [SVG("icon"), SVG("apple"), P("landscape")],
      slideSeconds: 2,
      durationInSeconds: 6,
      transition: "fade",
      captions: ["In white", null, null],
      looks: [{ of: SVG("icon"), cutout: true, tint: "ink" }, { of: SVG("apple"), cutout: true, shadow: true, size: 0.6 }, { size: 0.8 }],
    },
  },
  // Custom (a trial): pasted drawing code, on the background and over footage.
  {
    name: "custom-drawn",
    type: "custom",
    props: {
      freeRein: false,
      title: "Drawn by code",
      durationInSeconds: 4,
      code: [
        "function draw(ctx, t, info) {",
        "  const { width: W, height: H, u, colours } = info;",
        "  const k = ramp(t, 0.3, 1.2, 'inOut');",
        "  ctx.strokeStyle = colours.ink;",
        "  ctx.lineWidth = 8 * u;",
        "  ctx.beginPath();",
        "  for (let i = 0; i <= 100 * k; i++) { const x = W * (0.1 + 0.8 * i / 100); const y = H * (0.6 - 0.3 * Math.sin(i / 100 * Math.PI)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }",
        "  ctx.stroke();",
        "  for (let i = 0; i < 12; i++) { ctx.globalAlpha = ramp(t, 1 + i * 0.1, 0.4); ctx.fillStyle = colours.brand[i % colours.brand.length]; ctx.beginPath(); ctx.arc(W * (0.1 + 0.8 * random(i)), H * (0.75 + 0.15 * random(i + 9)), 18 * u, 0, Math.PI * 2); ctx.fill(); }",
        "  ctx.globalAlpha = 1;",
        "  ctx.font = `${40 * u}px ${info.font}`; ctx.fillStyle = colours.ink; ctx.textAlign = 'center';",
        "  ctx.fillText('A label', W / 2, H * 0.2);",
        "}",
      ].join("\n"),
    },
  },
  // Custom with its own settings, two of them changed by the editor.
  {
    name: "custom-settings",
    type: "custom",
    props: {
      freeRein: false,
      durationInSeconds: 3,
      textScale: 1.3,
      code: [
        "const settings = {",
        "  size: { label: 'Circle size', size: 80 },",
        "  circle: { label: 'Circle', place: [0.3, 0.5] },",
        "  word: { label: 'Label', words: 'Before' },",
        "  fill: { label: 'Colour', colour: '#f28c28' },",
        "};",
        "function draw(ctx, t, info) {",
        "  const { width: W, height: H, u, settings: s } = info;",
        "  const k = ramp(t, 0.2, 0.8);",
        "  ctx.fillStyle = s.fill;",
        "  ctx.beginPath(); ctx.arc(W * s.circle[0], H * s.circle[1], s.size * u * k, 0, Math.PI * 2); ctx.fill();",
        "  ctx.fillStyle = info.colours.ink; ctx.textAlign = 'center';",
        "  ctx.font = `${36 * u}px ${info.font}`;",
        "  ctx.fillText(settings.word.words, W * s.circle[0], H * s.circle[1] + 140 * u);",
        "}",
      ].join("\n"),
      codeSettings: { circle: [0.65, 0.4], word: "After" },
    },
  },
  // Custom on free rein: a whole painted scene (Gemini's boat in a storm, from the
  // free-rein prompt) on a card with rounded corners, under a title and over footage.
  { name: "custom-free-rein", type: "custom", props: { freeRein: true, title: "Crossing in the storm", durationInSeconds: 12, code: BOAT } },
  { name: "custom-free-rein-footage", type: "custom", props: { freeRein: true, backdrop: "footage", durationInSeconds: 12, code: BOAT, codeSettings: { strikeAt: 6 } } },
  // Free rein straight over footage: no card, the whole frame, see-through where it doesn't
  // draw (marker strokes as on a lightboard, out to the frame's corners), with a title.
  {
    name: "custom-straight-footage",
    type: "custom",
    props: {
      freeRein: true,
      backdrop: "footage",
      noCard: true,
      title: "Drawn on the glass",
      durationInSeconds: 4,
      code: [
        "function draw(ctx, t, info) {",
        "  const { width: W, height: H, u } = info;",
        "  const k = ramp(t, 0.2, 2, 'inOut');",
        "  ctx.lineCap = 'round'; ctx.lineWidth = 10 * u;",
        "  ctx.shadowColor = '#7ff'; ctx.shadowBlur = 24 * u; ctx.strokeStyle = '#bff';",
        "  ctx.beginPath();",
        "  for (let i = 0; i <= 200 * k; i++) { const x = W * i / 200; const y = H * (0.5 + 0.3 * Math.sin(i / 200 * Math.PI * 2)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }",
        "  ctx.stroke();",
        "  ctx.shadowBlur = 0; ctx.fillStyle = '#ff5ad1';",
        "  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { ctx.beginPath(); ctx.arc(W * x, H * y, 60 * u * ramp(t, 1, 0.5), 0, Math.PI * 2); ctx.fill(); }",
        "}",
      ].join("\n"),
    },
  },
  { name: "carousel-row", type: "carousel", props: { title: "Carousel", images: [P("landscape"), P("portrait"), P("square"), P("wide")], captions: ["One", "Two", "Three", "Four"], hold: 1.5, turn: 0.6 } },
  { name: "carousel-pinned", type: "carousel", props: { images: [P("landscape"), P("portrait"), P("square")], hold: 1.5, extras: [{ id: "a", kind: "arrow", slide: 0, x: 0.8, y: 0.2, w: -0.3, h: 0.3, colour: "#FFD100", draw: true, at: 0.2 }] } },
  { name: "carousel-ring-zoom", type: "carousel", props: { carousel: "ring", slowZoom: true, ending: "round", images: [P("square"), P("landscape"), P("portrait")], hold: 1.5 } },
  { name: "carousel-crops", type: "carousel", props: { images: [P("landscape"), P("portrait"), P("square")], crops: [{ t: 0.1, r: 0.2, b: 0, l: 0.05 }, null, { t: 0.1, r: 0.2, b: 0, l: 0.05 }], hold: 1.5 } },
  {
    name: "pictures-icons",
    type: "pictures",
    props: {
      title: "Icons",
      pictures: [SVG("icon"), SVG("apple"), P("square")],
      captions: ["One colour", "Shadow, smaller", "Photo, smaller"],
      looks: [{ of: SVG("icon"), cutout: true, tint: "#FDC82F", shadow: false }, { of: SVG("apple"), cutout: true, shadow: true, size: 0.7 }, { size: 0.8 }],
    },
  },
  {
    name: "carousel-icons",
    type: "carousel",
    props: {
      images: [SVG("icon"), SVG("apple"), P("square")],
      looks: [{ of: SVG("icon"), cutout: true, tint: "ink" }, { of: SVG("apple"), cutout: true, shadow: true }, { size: 0.7 }],
      hold: 1.2,
      turn: 0.6,
    },
  },
  { name: "pictures-three", type: "pictures", props: { title: "Side by side", pictures: [P("landscape"), P("portrait"), P("square")], captions: ["One", "Two", "Three"], comeIn: "turn", reveal: "up" } },
  { name: "pictures-four", type: "pictures", props: { title: "Four", pictures: [P("landscape"), P("portrait"), P("square"), P("landscape")], captions: ["One", "Two", "Three", "Four"] } },
  { name: "pictures-grid-4", type: "pictures", props: { title: "Two by two", arrange: "grid", pictures: [P("landscape"), P("landscape"), P("landscape"), P("landscape")], captions: ["One", "Two", "Three", "Four"] } },
  { name: "pictures-grid-5", type: "pictures", props: { arrange: "grid", pictures: [P("landscape"), P("portrait"), P("square"), P("landscape"), P("portrait")], comeIn: "turn", between: 0.3, reveal: "move" } },
  { name: "pictures-grid-9-fill", type: "pictures", props: { title: "Three by three", arrange: "grid", gridFit: "fill", pictures: Array.from({ length: 9 }, (_, i) => P(["landscape", "portrait", "square"][i % 3])) } },
  { name: "pictures-map", type: "pictures", props: { pictures: [MAP, P("portrait")] } },
  // Routes on a map zooming from the World to Europe: one sets off during the zoom, so it has to stay on its places.
  {
    name: "fullSlide-map-routes",
    type: "fullSlide",
    props: {
      slideSeconds: 10,
      durationInSeconds: 10,
      slides: [
        `map:${JSON.stringify({
          shots: [{ frame: "world", at: 0, name: "World" }, { frame: [-12, 35, 33, 62], at: 3, move: 2.5, name: "Europe" }],
          groups: [],
          marks: [{ lon: -0.13, lat: 51.51, text: "London", at: 3, style: "pin", look: "accent", colour: "#f28c28" }],
          routes: [
            { from: { lon: -9.14, lat: 38.72, name: "Lisbon" }, to: { lon: 23.73, lat: 37.98, name: "Athens" }, at: 1, seconds: 5, path: "great", traveller: "ship", line: "dotted", colour: "#1b6b93" },
            { from: { lon: -0.13, lat: 51.51, name: "London" }, to: { lon: 12.5, lat: 41.9, name: "Rome" }, at: 3.5, seconds: 3, colour: "#f28c28", travellerColour: "#ffffff", parks: true },
            { from: { lon: 2.35, lat: 48.86, name: "Paris" }, to: { lon: 13.4, lat: 52.52, name: "Berlin" }, at: 5, seconds: 3, path: "straight", traveller: "train", line: "solid", colour: "#8f2d56", ease: false },
            { from: { lon: -3.7, lat: 40.42, name: "Madrid" }, to: { lon: 2.17, lat: 41.39, name: "Barcelona" }, at: 6, seconds: 3, traveller: "car", line: "none", travellerColour: "#146c53", bend: -0.15, until: 9.5 },
          ],
        })}`,
      ],
    },
  },
  { name: "pictures-crops", type: "pictures", props: { pictures: [P("landscape"), P("portrait")], crops: [{ t: 0.1, r: 0.2, b: 0, l: 0.05 }, { t: 0.1, r: 0.2, b: 0, l: 0.05 }] } },
  {
    name: "rebuilt-fall",
    type: "rebuilt",
    props: {
      pieces: [
        { id: "t", name: "title", kind: "text", role: "title", bold: true, text: "But what is a theory?", x: 0.05, y: 0.1, w: 0.45, h: 0.2 },
        { id: "head", name: "head", kind: "picture", src: P("square"), x: 0.4, y: 0.62, w: 0.169, h: 0.3 },
        { id: "a1", name: "apple-1", kind: "picture", src: SVG("apple"), x: 0.45, y: 0.1, w: 0.06, h: 0.107 },
        { id: "a2", name: "apple-2", kind: "picture", src: SVG("apple"), x: 0.7, y: 0.15, w: 0.06, h: 0.107 },
        { id: "bulb", name: "bulb", kind: "picture", src: SVG("bulb"), x: 0.46, y: 0.35, w: 0.08, h: 0.142 },
      ],
      steps: [
        { id: "1", piece: "t", move: "fly-in", from: "left", at: 0.5, seconds: 0.8 },
        { id: "2", piece: "a1", move: "wobble", at: 1.6 },
        { id: "3", piece: "a1", move: "fall", to: { piece: "head", where: "onto" }, at: 2.2 },
        { id: "4", piece: "bulb", move: "pop-in", from: { piece: "head", where: "above" }, at: 3.6 },
        { id: "5", piece: "bulb", move: "glow", at: 5.2 },
        { id: "7", piece: "a2", move: "fly-in", from: { x: 0.95, y: 0.02 }, at: 0.4, seconds: 0.8 },
        { id: "6", piece: "a2", move: "fly-out", to: "right", at: 7.3 },
      ],
    },
  },
  // A list typed into one text box (10 Dec 2026): its lines fly in one at a time, a picture fades in.
  {
    name: "rebuilt-by-line",
    type: "rebuilt",
    props: {
      durationInSeconds: 8,
      pieces: [
        { id: "pic", name: "picture", kind: "picture", src: P("portrait"), x: 0.62, y: 0.15, w: 0.3, h: 0.7 },
        { id: "t", name: "title", kind: "text", role: "title", bold: true, text: "Good motion is", x: 0.05, y: 0.08, w: 0.5, h: 0.15 },
        {
          id: "w",
          name: "list",
          kind: "text",
          text: "clear – short words, one idea a line;\nsteady – nothing moves without a reason;\ntimed – each line arrives as the speaker reaches it, not before and not long after;\ncalm – fades and small moves suit a lecture better than big effects.\n",
          x: 0.05,
          y: 0.27,
          w: 0.52,
          h: 0.6,
        },
      ],
      steps: [
        { id: "1", piece: "pic", move: "fade-in", at: 0.3 },
        { id: "2", piece: "w", move: "fly-in", from: "left", at: 1, byLine: true, lineGap: 1.2 },
        { id: "3", piece: "w", move: "pulse", at: 6, byLine: true, lineGap: 0.3 },
      ],
    },
  },
  // Drawn shapes from a deck (as SmartArt gives them): boxes with words, arrows, an outline.
  {
    name: "rebuilt-shapes",
    type: "rebuilt",
    props: {
      durationInSeconds: 4,
      pieces: [
        { id: "p0", name: "panel", kind: "shape", shape: "roundRect", fill: "#FFFFFF", line: null, shadow: true, x: 0.05, y: 0.08, w: 0.9, h: 0.8 },
        { id: "i1", name: "icon", kind: "picture", src: SVG("icon"), tint: "#1C1E21", shadow: true, x: 0.62, y: 0.5, w: 0.08, h: 0.142 },
        { id: "b1", name: "step-one", kind: "shape", shape: "roundRect", adj: [0.1], fill: "#E97132", line: "#FFFFFF", lineW: 3, textColour: "#FFFFFF", text: "Nomenclature standardizes ingredient identity.", anchor: "middle", x: 0.08, y: 0.15, w: 0.55, h: 0.13 },
        { id: "a1", name: "arrow-1", kind: "shape", shape: "downArrow", adj: [0.55, 0.45], fill: "rgba(246,198,173,0.9)", line: null, x: 0.58, y: 0.25, w: 0.04, h: 0.075 },
        { id: "b2", name: "step-two", kind: "shape", shape: "roundRect", adj: [0.1], fill: "#E97132", line: "#FFFFFF", lineW: 3, textColour: "#FFFFFF", text: "Modern system: International Feed Vocabulary", anchor: "middle", x: 0.14, y: 0.31, w: 0.55, h: 0.13 },
        { id: "c1", name: "circle", kind: "shape", shape: "ellipse", fill: null, line: "#FFFFFF", lineW: 4, x: 0.72, y: 0.5, w: 0.15, h: 0.27 },
        { id: "v1", name: "chevron", kind: "shape", shape: "chevron", fill: "#433878", line: null, text: "Next", textColour: "#FFFFFF", anchor: "middle", x: 0.1, y: 0.6, w: 0.2, h: 0.12 },
        { id: "h1", name: "home", kind: "shape", shape: "homePlate", fill: "#1b6b93", line: null, flip: true, x: 0.35, y: 0.6, w: 0.2, h: 0.12 },
      ],
      steps: [
        { id: "s1", piece: "b1", move: "glide-in", at: 0.3, from: "left" },
        { id: "s2", piece: "a1", move: "pop-in", at: 0.9 },
        { id: "s3", piece: "b2", move: "glide-in", at: 1.2, from: "left" },
      ],
    },
  },
  // On a side panel at the right: pieces laid out in the panel's own frame, the panel sliding
  // in and out with them, moves cut off at its sides.
  {
    name: "rebuilt-panel",
    type: "rebuilt",
    props: {
      durationInSeconds: 5,
      layout: "panel",
      side: "right",
      panelWidthPct: 36,
      backgroundStyle: "circles",
      pieces: [
        { id: "t", name: "title", kind: "text", role: "title", bold: true, text: "How feed is named", x: 0.08, y: 0.07, w: 0.84, h: 0.1 },
        { id: "i1", name: "icon", kind: "picture", src: SVG("icon"), ink: true, x: 0.3, y: 0.21, w: 0.4, h: 0.256 },
        { id: "b1", name: "step-one", kind: "shape", shape: "roundRect", adj: [0.1], fill: "#E97132", line: "#FFFFFF", lineW: 3, textColour: "#FFFFFF", text: "Nomenclature standardizes ingredient identity.", anchor: "middle", x: 0.08, y: 0.52, w: 0.84, h: 0.14 },
        { id: "a1", name: "arrow-1", kind: "shape", shape: "downArrow", adj: [0.55, 0.45], fill: "rgba(246,198,173,0.9)", line: null, x: 0.45, y: 0.675, w: 0.1, h: 0.065 },
        { id: "b2", name: "step-two", kind: "shape", shape: "roundRect", adj: [0.1], fill: "#E97132", line: "#FFFFFF", lineW: 3, textColour: "#FFFFFF", text: "Modern system: International Feed Vocabulary", anchor: "middle", x: 0.08, y: 0.76, w: 0.84, h: 0.14 },
      ],
      steps: [
        { id: "s0", piece: "i1", move: "pop-in", at: 0.8 },
        { id: "s1", piece: "b1", move: "fly-in", at: 1.2, from: "left" },
        { id: "s2", piece: "a1", move: "pop-in", at: 1.9 },
        { id: "s3", piece: "b2", move: "glide-in", at: 2.2, from: "right" },
      ],
    },
  },
  {
    name: "rebuilt-moves-white",
    type: "rebuilt",
    props: {
      colour: "white",
      backgroundStyle: "solid",
      pieces: [
        { id: "x", name: "text", kind: "text", text: "First line of words\nA second, longer line of words", x: 0.08, y: 0.7, w: 0.4, h: 0.2 },
        { id: "l", name: "landscape", kind: "picture", src: P("landscape"), x: 0.06, y: 0.1, w: 0.4, h: 0.4 },
        { id: "p", name: "portrait", kind: "picture", src: P("portrait"), x: 0.6, y: 0.4, w: 0.2, h: 0.47 },
        { id: "a", name: "apple", kind: "picture", src: SVG("apple"), x: 0.55, y: 0.1, w: 0.06, h: 0.107 },
      ],
      steps: [
        { id: "1", piece: "l", move: "grow-in", from: "bottom", at: 0.4, seconds: 1 },
        { id: "2", piece: "p", move: "drop-in", from: { x: 0.8, y: 0.1 }, bounce: "big", at: 2 },
        { id: "3", piece: "a", move: "move", to: { x: 0.85, y: 0.25 }, path: "arc", scale: 1.5, turns: 0.5, at: 3.5 },
        { id: "4", piece: "x", move: "glide-in", at: 5.3 },
        { id: "5", piece: "p", move: "spin", at: 5.2, seconds: 1 },
        { id: "6", piece: "l", move: "fade-out", at: 7.2, seconds: 0.8 },
        { id: "7", piece: "a", move: "pulse", at: 7.4 },
      ],
    },
  },
  // Over footage: no background, exported with alpha.
  {
    name: "rebuilt-footage",
    type: "rebuilt",
    props: {
      backdrop: "footage",
      durationInSeconds: 4,
      pieces: [
        { id: "p0", name: "panel", kind: "shape", shape: "roundRect", fill: "#FFFFFF", line: null, shadow: true, x: 0.6, y: 0.15, w: 0.35, h: 0.7 },
        { id: "i1", name: "icon", kind: "picture", src: SVG("icon"), tint: "#1C1E21", x: 0.72, y: 0.25, w: 0.1, h: 0.178 },
        { id: "x", name: "words", kind: "text", text: "Words over the video", textColour: "#1C1E21", x: 0.63, y: 0.55, w: 0.29, h: 0.15 },
        { id: "a", name: "apple", kind: "picture", src: SVG("apple"), x: 0.1, y: 0.6, w: 0.08, h: 0.142 },
      ],
      steps: [
        { id: "1", piece: "p0", move: "grow-in", from: "right", at: 0.3, seconds: 0.6 },
        { id: "2", piece: "i1", move: "pop-in", at: 1 },
        { id: "3", piece: "x", move: "fade-in", at: 1.4 },
        { id: "4", piece: "a", move: "fly-in", from: "left", at: 0.3, seconds: 0.8 },
      ],
    },
  },
  // The brand's logo as a picture: as an extra on a dark colour (its dark-background file), the light one chosen
  // over footage, and a brand with no logo (an outline); and as a Slide Rebuilder piece on White, popping in.
  {
    name: "extras-logo",
    type: "quote",
    props: {
      __brand: LOGO_BRAND, colour: "ocean", quote: "A quote with the logo under it", attribution: "Someone",
      extras: [
        { id: "l1", kind: "picture", src: "brand-logo:primary", noShadow: true, x: 0.44, y: 0.78, w: 0.12, h: 0.12 * (16 / 9) },
        { id: "l2", kind: "picture", src: "brand-logo:primary:light", x: 0.05, y: 0.05, w: 0.2, h: 0.2 * (16 / 9) * (320 / 1120) },
      ],
    },
  },
  { name: "extras-logo-none", type: "framed", props: { text: "No logo yet", backdrop: "brand", extras: [{ id: "l", kind: "picture", src: "brand-logo:primary", noShadow: true, x: 0.4, y: 0.7, w: 0.2, h: 0.1 }] } },
  {
    name: "rebuilt-logo",
    type: "rebuilt",
    props: {
      __brand: LOGO_BRAND, colour: "white", durationInSeconds: 4,
      pieces: [
        { id: "t", name: "title", kind: "text", role: "title", bold: true, text: "Thanks for watching", x: 0.2, y: 0.25, w: 0.6, h: 0.15 },
        { id: "l", name: "logo", kind: "picture", src: "brand-logo:primary", x: 0.35, y: 0.5, w: 0.3, h: 0.3 * (16 / 9) * (320 / 1120) },
      ],
      steps: [{ id: "1", piece: "l", move: "pop-in", at: 1 }],
    },
  },
  // Words timed to what's said (22 Nov 2026), with the word times of a real test clip.
  ...[
    ["said-appear", {}],
    ["said-light", { said: "light" }],
    ["said-light-pop-brand", { said: "light", popStars: true, backdrop: "brand" }],
    ["said-few-light", { said: "light", wordsAtOnce: 5, textEdge: "shadow" }],
  ].map(([name, extra]) => ({
    name,
    type: "framed",
    props: {
      text: "If you are lucky enough to have *musicians* to conduct,",
      style: "words",
      durationInSeconds: 4.8,
      itemTimes: Object.fromEntries([0, 0.1, 0.2, 0.3, 0.57, 0.87, 0.94, 1.17, 1.67, 1.8].map((t, k) => [`kin:0:word:${k}`, { at: 0.5 + t }])),
      ...extra,
    },
  })),
];

/** The moments looked at in each graphic, as fractions of its length. */
export const MOMENTS = [0.1, 0.3, 0.5, 0.7, 0.95];

// On White: copies of the main ones, to check that words, lines and edges go black and
// that colours close to white get an edge.
const ON_WHITE = [
  "sidePanel-right-heading", "popupBox", "lowerThird", "fullSlide", "quote-full", "quote-box", "stats-full", "stats-panel",
  "text-words", "text-highlight", "text-side-section", "chart-bar", "chart-pie-line", "chart-panel-three", "table-rows",
  "table-columns-bands", "timeline-across", "timeline-down", "flowchart-across", "flowchart-across-outline-arrows", "eras",
  "carousel-row", "pictures-three", "sidePanel-icons", "pictures-icons", "fullSlide-icons", "chart-picture-icons", "custom-drawn", "custom-free-rein", "rebuilt-shapes",
];
FIXTURES.push(
  ...ON_WHITE.map((name) => {
    const f = FIXTURES.find((x) => x.name === name);
    if (!f) throw new Error(`No test graphic called ${name}`);
    return { ...f, name: `${name}-white`, props: { ...f.props, colour: "white" } };
  }),
  { name: "stats-soft-white", type: "stats", props: { colour: "white", colours: "multi", palette: "soft", stats: [{ value: 18, suffix: "%", label: "ring", visual: "ring" }, { value: 7, label: "tiles", visual: "tiles" }, { value: 40, label: "columns", visual: "columns" }] } },
  { ...text("block", { backdrop: "brand", colour: "white", tag: "New", bar: "research across the university" }), name: "text-block-brand-white" },
);

// Clip cards (23 Dec 2026): a clip's title, its picture and a meter of made-up levels.
const CLIP_SOUND = { url: "/uploads/none.wav", seconds: 7, levels: packLevels(Array.from({ length: 210 }, (_, i) => Math.abs(Math.sin(i / 5) * Math.sin(i / 23)))) };
FIXTURES.push(
  { name: "clip-beside", type: "clip", props: { sound: CLIP_SOUND, title: "Song of the harbour", detail: "The Keepers, 1951", pictures: [P("square")] } },
  { name: "clip-under", type: "clip", props: { sound: CLIP_SOUND, arrange: "under", title: "Song of the harbour", detail: "The Keepers, 1951", pictures: [P("landscape")] } },
  { name: "clip-words", type: "clip", props: { sound: CLIP_SOUND, colour: "white", title: "A longer title, for a recording of the sea at night" } },
  { name: "clip-no-meter", type: "clip", props: { sound: CLIP_SOUND, colour: "sand", meter: false, title: "Song of the harbour", pictures: [P("portrait")] } },
);
// The podcast video's own parts (18 Dec 2026): the background loop, the intro with an episode picture and with
// the brand's logo, and the end card with and without its QR code.
FIXTURES.push(
  { name: "podcast-background", type: "podcastBackground", props: { colour: "midnight", durationInSeconds: 20 } },
  // Each background motion (18 Dec 2026), on dark and light colours.
  ...["shapes", "lines", "waves", "dots"].map((motion, i) => ({ name: `podcast-background-${motion}`, type: "podcastBackground", props: { colour: ["midnight", "sand", "ocean", "white"][i], motion, durationInSeconds: 20 } })),
  { name: "podcast-intro-picture", type: "podcastIntro", props: { colour: "ocean", durationInSeconds: 6, artwork: P("square"), title: "Episode one: getting started", textScale: 1.15 } },
  { name: "podcast-intro-logo", type: "podcastIntro", props: { __brand: LOGO_BRAND, colour: "white", durationInSeconds: 6, title: "Episode one" } },
  { name: "podcast-end-qr", type: "podcastEnd", props: { colour: "midnight", durationInSeconds: 10, artwork: P("square"), headline: "Book an appointment", url: "https://example.org/book", qr: true, textScale: 1.15 } },
  { name: "podcast-end-words", type: "podcastEnd", props: { colour: "sand", durationInSeconds: 10, headline: "Find out more", url: "https://example.org", qr: false } },
);

// Show me's examples (16 Nov 2026), so a change that breaks one shows here: example-<type>-<n>, from 1 (0 is the
// graphic's own `example`, which the fixtures above cover).
for (const [type, list] of Object.entries(MORE_EXAMPLES)) list.forEach((ex, i) => FIXTURES.push({ name: `example-${type}-${i + 1}`, type, props: ex.props }));
