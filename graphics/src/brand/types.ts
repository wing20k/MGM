// Brand Profile schema: every colour, font, background style, watermark, and logo
// that gives a university or media team its own visual identity.

export type BrandColour = {
  id: string;
  name: string;
  hex: string;
  /** "auto" computes dark/light ink from luminance; override if a mid-tone colour prefers one. */
  ink?: "auto" | "light" | "dark";
};

export type BrandFontFile = {
  family: string;
  file: string; // URL path served by the app, e.g. /brands/<id>/assets/<name>.woff2
  weight?: string;
  style?: string;
};

export type BrandWatermark = {
  file: string | null; // URL path served by the app
  corner: "bottomRight" | "bottomLeft" | "topRight" | "topLeft";
  widthPct: number; // fraction of frame width in % (e.g. 12)
  opacity: number; // 0.1 to 1
};

export type BrandLogoSlot = {
  file: string; // URL path served by the app
  width: number;
  height: number;
  /** Non-transparent bounding box in fractions of the image (0..1), measured on upload. */
  box: { l: number; t: number; w: number; h: number };
};

export type BrandProfile = {
  id: string;
  name: string;
  scope?: "builtin" | "local" | "team";
  colours: BrandColour[];
  fonts: {
    sans: string;
    serif: string;
    files: BrandFontFile[];
  };
  backgrounds: {
    defaultStyle: "gradient" | "solid" | "custom";
    watermark?: BrandWatermark | null;
    /** Optional custom background image URLs keyed by colour id, or "_default" for all colours. */
    custom?: Record<string, string>;
  };
  logos: {
    primary?: BrandLogoSlot | null;
    primaryLight?: BrandLogoSlot | null;
    secondary?: BrandLogoSlot | null;
    secondaryLight?: BrandLogoSlot | null;
    bug?: BrandLogoSlot | null;
    bugLight?: BrandLogoSlot | null;
  };
  supportContact?: string;
};
