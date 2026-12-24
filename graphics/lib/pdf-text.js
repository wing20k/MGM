// The words on each page of a PDF, a line at a time, with where they are and how big; and a small picture of each page,
// to tell what else is on it. PDFKit through JavaScript for Automation, as pdf-pages.js.
// Usage: osascript -l JavaScript pdf-text.js <pdf> <outdir> <width>
// Writes <outdir>/text.json and <outdir>/<n>.png. Places are parts of the page, from its top left.
ObjC.import("AppKit");
ObjC.import("Quartz");

function run(argv) {
  const [pdf, outDir, widthArg] = argv;
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(pdf));
  if (!doc || doc.isNil()) throw new Error("Couldn't open the PDF");
  if (doc.isLocked) throw new Error("It needs a password");
  const width = Number(widthArg);
  const pages = [];
  for (let i = 0; i < doc.pageCount; i++) {
    const page = doc.pageAtIndex(i);
    const box = page.boundsForBox($.kPDFDisplayBoxMediaBox);
    const [W, H] = [box.size.width, box.size.height];
    const lines = [];
    const all = page.selectionForRect(box);
    const each = all && !all.isNil() ? all.selectionsByLine : null;
    for (let k = 0; each && k < each.count; k++) {
      const line = each.objectAtIndex(k);
      const words = line.attributedString;
      const text = words && !words.isNil() ? ObjC.unwrap(words.string) : "";
      if (!text || !text.trim()) continue;
      const b = line.boundsForPage(page);
      const sizes = [];
      for (let at = 0; at < words.length; at++) {
        const font = words.attributeAtIndexEffectiveRange("NSFont", at, null);
        sizes.push(font && !font.isNil() ? Math.round(font.pointSize * 10) / 10 : 0);
      }
      const most = (list) => {
        const n = {};
        for (const v of list) n[v] = (n[v] || 0) + 1;
        return Number(Object.keys(n).sort((p, q) => n[q] - n[p])[0] || 0);
      };
      const put = (t, size) => t.trim() && lines.push({ text: t, x: (b.origin.x - box.origin.x) / W, y: 1 - (b.origin.y - box.origin.y + b.size.height) / H, w: b.size.width / W, h: b.size.height / H, size: size / H });
      // A chart's small labels, or the page number, can run on from the end of a line level with them: they're a line of their own.
      const first = most(sizes.slice(0, 12));
      let cut = sizes.length;
      while (cut > 0 && sizes[cut - 1] < first * 0.6) cut--;
      if (cut > 0 && sizes.length - cut >= (b.origin.y - box.origin.y < H * 0.12 ? 1 : 4)) {
        put(text.slice(0, cut), most(sizes.slice(0, cut)));
        put(text.slice(cut), most(sizes.slice(cut)));
      } else put(text, most(sizes));
    }
    const label = page.label;
    pages.push({ label: label && !label.isNil() ? ObjC.unwrap(label) : "", lines });

    const height = Math.max(1, Math.round((H * width) / W));
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      null, width, height, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0,
    );
    $.NSGraphicsContext.saveGraphicsState;
    const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
    $.NSGraphicsContext.setCurrentContext(ctx);
    $.NSColor.whiteColor.setFill;
    $.NSRectFill($.NSMakeRect(0, 0, width, height));
    const xf = $.NSAffineTransform.transform;
    xf.scaleBy(width / W);
    xf.concat;
    page.drawWithBoxToContext($.kPDFDisplayBoxMediaBox, ctx.CGContext);
    $.NSGraphicsContext.restoreGraphicsState;
    rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})).writeToFileAtomically(`${outDir}/${i + 1}.png`, true);
  }
  $(JSON.stringify(pages)).writeToFileAtomicallyEncodingError(`${outDir}/text.json`, true, $.NSUTF8StringEncoding, null);
  return String(pages.length);
}
