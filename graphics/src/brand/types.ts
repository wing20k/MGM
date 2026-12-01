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

export type BrandBackgroundSet = {
  id: string;
  name: string;
  /** Optional custom background image URLs keyed by colour id, or "_default" for all colours. */
  images: Record<string, string>;
};

export type BrandProfile = {
  id: string;
  name: string;
  scope?: "builtin" | "local" | "team";
  colours: BrandColour[];
  /** Dark text/line colour drawn on White and other light backgrounds (defaults to #1C1E21). */
  darkInk?: string;
  fonts: {
    sans: string;
    serif: string;
    files?: BrandFontFile[];
    /** Favourite fonts pinned to the top of the graphic Font picker alongside the brand defaults. */
    favorites?: string[];
    /** When true, also list all other installed Mac fonts below Defaults & Favourites in the graphic Font picker. */
    includeSystemFonts?: boolean;
    /** Legacy fields kept optional for backwards compatibility. */
    pickerMode?: "off" | "selected" | "all";
    allowedFonts?: string[];
  };
  backgrounds: {
    /** Default background style: "gradient", "solid", "custom", or "custom:<set-id>". */
    defaultStyle: string;
    watermark?: BrandWatermark | null;
    /** Named custom background sets (each with a default image and/or per-colour images). */
    customSets?: BrandBackgroundSet[];
    /** Legacy single custom background image map keyed by colour id or "_default". */
    custom?: Record<string, string>;
  };
  logos: {
    /** Full-colour or dark-text primary logo for light backgrounds (White, Sand, etc.). */
    primary?: BrandLogoSlot | null;
    /** Light/white-text primary logo for dark backgrounds. */
    primaryLight?: BrandLogoSlot | null;
    /** Optional dedicated monochrome dark primary logo for light backgrounds. */
    primaryMono?: BrandLogoSlot | null;
    /** Optional dedicated monochrome white primary logo for dark backgrounds. */
    primaryMonoLight?: BrandLogoSlot | null;
    /** Secondary logo for light backgrounds. */
    secondary?: BrandLogoSlot | null;
    /** Light/white secondary logo for dark backgrounds. */
    secondaryLight?: BrandLogoSlot | null;
    /** Dark corner bug for light backgrounds / black bug mode. */
    bug?: BrandLogoSlot | null;
    /** Light/white corner bug for dark backgrounds / white bug mode. */
    bugLight?: BrandLogoSlot | null;
  };
  supportContact?: string;
};
