// Logo: displays the active Brand Profile's uploaded Primary logo, Secondary logo, both,
// or a semi-transparent Corner Bug over footage. Includes a clean neutral placeholder when
// no logo has been uploaded yet in Settings › Brands.
import React from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "../engine";
import { getActiveBrand, type BrandLogoSlot, useBrand } from "../brand";
import { type Beat, itemAt, itemBeat, itemLeft, outBeat, short, useBeats } from "./beats";
import { logoAspect, logoUrl, pickBrandLogo } from "./logos";
import { type Animation, BrandFill, type CommonProps, EASE_IN_OUT, fontSans, fontSerif, hasIn, hasOut, inkOf, onWhite } from "./shared";

export type LogoProps = CommonProps & {
  logos?: "primary" | "secondary" | "both";
  logoColours?: "full" | "mono";
  webAddress?: string;
  addressDelay?: number;
  fadeSeconds?: number;
  animation?: Animation;
  place?: "centre" | "corner";
  corner?: Corner;
  bugWidth?: number;
  bugOpacity?: number;
  bugInk?: "white" | "black" | "full";
};

export type Corner = "bottomRight" | "bottomLeft" | "topRight" | "topLeft";
export const BUG_MARGIN = 64;

export const isBug = (p: Pick<LogoProps, "place">) => p.place === "corner";

const PRIMARY_H = 340;
const SECONDARY_H = 140;
const PAIRED_TOP_H = 260;
const PAIRED_BOT_H = 96;
const ADDRESS_SIZE = 40;
const ADDRESS_GAP = 50;
const ADDRESS_KEY = "address";

type Placed = { f: BrandLogoSlot; x: number; y: number; w: number; h: number; filter?: string };

const fitInside = (f: BrandLogoSlot, maxW: number, maxH: number) => {
  const aspect = logoAspect(f);
  let h = maxH;
  let w = h * aspect;
  if (w > maxW) {
    w = maxW;
    h = w / aspect;
  }
  return { w, h };
};

export const logoPlan = (p: LogoProps) => {
  const brand = getActiveBrand();
  if (isBug(p)) return bugPlan(p, brand);
  const light = onWhite(p.colour);
  const ink = inkOf(p.colour);
  const mono = p.logoColours === "mono";
  const monoFilter = mono ? (light ? "brightness(0)" : "brightness(0) invert(1)") : undefined;
  const which = p.logos ?? "primary";

  const placed: Placed[] = [];
  let addressTop = 760;

  if (which === "both") {
    const a = pickBrandLogo(brand, "primary", light);
    const b = pickBrandLogo(brand, "secondary", light);
    if (a) {
      const sz = fitInside(a, 1000, PAIRED_TOP_H);
      const top = b ? 270 : (1080 - sz.h) / 2;
      placed.push({ f: a, x: (1920 - sz.w) / 2, y: top, ...sz, filter: monoFilter });
      addressTop = top + sz.h + ADDRESS_GAP;
    }
    if (b) {
      const sz = fitInside(b, 760, PAIRED_BOT_H);
      const top = a ? 860 - sz.h / 2 : (1080 - sz.h) / 2;
      placed.push({ f: b, x: (1920 - sz.w) / 2, y: top, ...sz, filter: monoFilter });
      if (!a) addressTop = top + sz.h + ADDRESS_GAP;
    }
  } else {
    const slot = which === "secondary" ? "secondary" : "primary";
    const f = pickBrandLogo(brand, slot, light) ?? pickBrandLogo(brand, "primary", light);
    if (f) {
      const sz = fitInside(f, 1180, slot === "secondary" ? SECONDARY_H : PRIMARY_H);
      const top = (1080 - sz.h) / 2;
      placed.push({ f, x: (1920 - sz.w) / 2, y: top, ...sz, filter: monoFilter });
      addressTop = top + sz.h + ADDRESS_GAP;
    }
  }
  return { placed, addressTop, ink };
};

const bugPlan = (p: LogoProps, brand: ReturnType<typeof getActiveBrand>) => {
  const ink = p.bugInk ?? "white";
  const f = pickBrandLogo(brand, "bug", ink === "black");
  const filter = ink === "white" ? "brightness(0) invert(1)" : ink === "black" ? "brightness(0)" : undefined;
  if (!f) return { placed: [] as Placed[], addressTop: 0, ink: "#ffffff" };
  const w = p.bugWidth ?? 200;
  const h = w / logoAspect(f);
  const corner = p.corner ?? "bottomRight";
  const x = corner.endsWith("Left") ? BUG_MARGIN : 1920 - BUG_MARGIN - w;
  const y = corner.startsWith("top") ? BUG_MARGIN : 1080 - BUG_MARGIN - h;
  return { placed: [{ f, x, y, w, h, filter }] as Placed[], addressTop: 0, ink: "#ffffff" };
};

const LogoImg: React.FC<{ at: Placed; u: number; assetBase: string }> = ({ at, u, assetBase }) => {
  const { f } = at;
  const w = (at.w * u) / (f.box.w || 1);
  const h = (at.h * u) / (f.box.h || 1);
  return (
    <Img
      src={logoUrl(assetBase, f)}
      style={{
        position: "absolute",
        left: at.x * u - f.box.l * w,
        top: at.y * u - f.box.t * h,
        width: w,
        height: h,
        ...(at.filter ? { filter: at.filter } : {}),
      }}
    />
  );
};

/** Neutral placeholder badge shown until the user uploads a logo in Settings › Brands. */
const PlaceholderLogo: React.FC<{ name: string; ink: string; bug: boolean; corner: Corner; u: number; bugWidth: number }> = ({
  name,
  ink,
  bug,
  corner,
  u,
  bugWidth,
}) => {
  if (bug) {
    const w = bugWidth * u;
    const h = Math.round(w * 0.36);
    const pad = BUG_MARGIN * u;
    return (
      <div
        style={{
          position: "absolute",
          ...(corner.startsWith("top") ? { top: pad } : { bottom: pad }),
          ...(corner.endsWith("Left") ? { left: pad } : { right: pad }),
          width: w,
          height: h,
          border: `${2 * u}px solid ${ink}`,
          borderRadius: 8 * u,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: ink,
          fontFamily: fontSans(),
          fontSize: Math.max(14 * u, h * 0.42),
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        LOGO
      </div>
    );
  }
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        color: ink,
        fontFamily: fontSans(),
        gap: 18 * u,
      }}
    >
      <div
        style={{
          padding: `${26 * u}px ${56 * u}px`,
          border: `${4 * u}px solid ${ink}`,
          borderRadius: 16 * u,
          fontSize: 64 * u,
          fontWeight: 700,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
        }}
      >
        {name || "Your Logo"}
      </div>
      <div style={{ fontSize: 24 * u, opacity: 0.65 }}>Upload your logo in Settings › Brands</div>
    </div>
  );
};

export const Logo: React.FC<LogoProps> = (p) => {
  const brand = useBrand();
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const u = width / 1920;
  const fade = Math.max(0.1, p.fadeSeconds ?? 1);
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_IN_OUT } as const;
  const enter = hasIn(p.animation) ? interpolate(frame, [0, fade * fps], [0, 1], clamp) : 1;
  const exit = hasOut(p.animation) ? interpolate(frame, [durationInFrames - 1 - fade * fps, durationInFrames - 1], [0, 1], clamp) : 0;
  const { placed, addressTop, ink } = logoPlan(p);
  const bug = isBug(p);
  const address = bug ? "" : (p.webAddress ?? "").trim();
  const addressAt = itemAt(p.itemTimes, ADDRESS_KEY, p.addressDelay ?? 0.5);
  const addressIn = interpolate(frame, [addressAt * fps, (addressAt + fade) * fps], [0, 1], clamp);
  const addressLeft = itemLeft(p.itemTimes, ADDRESS_KEY, frame, fps);
  useBeats([
    { at: 0, doneAt: hasIn(p.animation) ? fade : undefined, label: bug ? "Logo bug" : "Logo", kind: "item" },
    ...(address ? [{ at: addressAt, naturalAt: p.addressDelay ?? 0.5, doneAt: addressAt + fade, label: short(`Web address: ${address}`), kind: "note", ...itemBeat(p.itemTimes, ADDRESS_KEY) } as Beat] : []),
    ...outBeat(durationInFrames, fps, p.animation, fade),
  ]);
  const bugPlaceholderInk = p.bugInk === "black" ? "#1C1E21" : "#FFFFFF";
  return (
    <AbsoluteFill>
      {!bug && <BrandFill colour={p.colour} style={p.backgroundStyle} assetBase={p.assetBase} frameWidth={width} frameHeight={height} showWatermark={p.showWatermark} />}
      <AbsoluteFill style={{ opacity: (1 - exit) * (bug ? Math.min(1, Math.max(0.2, p.bugOpacity ?? 0.7)) : 1) }}>
        <AbsoluteFill style={{ opacity: enter }}>
          {placed.length > 0 ? (
            placed.map((at, i) => <LogoImg key={i} at={at} u={u} assetBase={p.assetBase} />)
          ) : (
            <PlaceholderLogo
              name={brand.name === "Default Neutral" ? "Your Logo" : brand.name}
              ink={bug ? bugPlaceholderInk : ink}
              bug={bug}
              corner={p.corner ?? "bottomRight"}
              u={u}
              bugWidth={p.bugWidth ?? 200}
            />
          )}
        </AbsoluteFill>
        {address && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: (placed.length ? addressTop : 740) * u,
              textAlign: "center",
              fontFamily: fontSerif(),
              fontSize: ADDRESS_SIZE * u * p.textScale,
              lineHeight: 1.2,
              color: ink,
              opacity: addressIn * addressLeft,
            }}
          >
            {address}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
