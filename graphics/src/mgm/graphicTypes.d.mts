// Types for graphicTypes.mjs (plain JavaScript, so the server can read it).
type Props = Record<string, any> | undefined;
type Kind = { fileLabel: string; overlay: boolean | ((props: Props) => boolean) };

export declare const layoutIsOverlay: (p: { layout?: string } | undefined) => boolean;
export declare const panelIsOverlay: (p: { layout?: string } | undefined) => boolean;
export declare const framedIsOverlay: (p: { backdrop?: string } | undefined) => boolean;
export declare const footageIsOverlay: (p: { backdrop?: string } | undefined) => boolean;
export declare const panelOrFootageIsOverlay: (p: { layout?: string; backdrop?: string } | undefined) => boolean;
export declare const OLD_FILE_LABELS: Record<string, GraphicType>;
export declare const GRAPHIC_KINDS: {
  sidePanel: Kind;
  popupBox: Kind;
  lowerThird: Kind;
  fullSlide: Kind;
  quote: Kind;
  stats: Kind;
  kinetic: Kind;
  framed: Kind;
  callout: Kind;
  chart: Kind;
  table: Kind;
  timeline: Kind;
  flowchart: Kind;
  eras: Kind;
  carousel: Kind;
  pictures: Kind;
  logo: Kind;
  rebuilt: Kind;
  custom: Kind;
};
export type GraphicType = keyof typeof GRAPHIC_KINDS;
export declare const isOverlay: (type: GraphicType, props: Props) => boolean;
export declare const panelOf: (type: string, p: Props) => { side: "left" | "right"; share: number } | null;
