// Renders every page of a PDF to PNG at a fixed pixel width, using macOS's own
// PDFKit through JavaScript for Automation, so no extra tools are needed.
// Usage: osascript -l JavaScript pdf-pages.js <pdf> <outdir> <prefix> <width>
// Prints the number of pages; files are <outdir>/<prefix>-<n>.png.
ObjC.import("AppKit");
ObjC.import("Quartz");

function run(argv) {
  const [pdf, outDir, prefix, widthArg] = argv;
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(pdf));
  if (!doc || doc.isNil()) throw new Error("Couldn't open the PDF");
  const width = Number(widthArg);
  const count = doc.pageCount;
  for (let i = 0; i < count; i++) {
    const page = doc.pageAtIndex(i);
    const box = page.boundsForBox($.kPDFDisplayBoxMediaBox);
    const height = Math.round((box.size.height * width) / box.size.width);
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      null, width, height, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0,
    );
    $.NSGraphicsContext.saveGraphicsState;
    const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
    $.NSGraphicsContext.setCurrentContext(ctx);
    ctx.imageInterpolation = $.NSImageInterpolationHigh;
    $.NSColor.whiteColor.setFill;
    $.NSRectFill($.NSMakeRect(0, 0, width, height));
    const xf = $.NSAffineTransform.transform;
    xf.scaleBy(width / box.size.width);
    xf.concat;
    page.drawWithBoxToContext($.kPDFDisplayBoxMediaBox, ctx.CGContext);
    $.NSGraphicsContext.restoreGraphicsState;
    const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
    png.writeToFileAtomically(`${outDir}/${prefix}-${i + 1}.png`, true);
  }
  return String(count);
}
