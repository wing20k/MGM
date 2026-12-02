// Draws the app icon (2 Dec 2026, "Title safe"): a title and a shorter accent line inside a frame's corner marks, on
// charcoal. Neutral colours, so it suits any brand.
//
//   swift install/make-icon.swift && iconutil -c icns install/AppIcon.iconset -o install/AppIcon.icns
//
// Writes install/AppIcon.iconset (not kept in git) and graphics/ui/public/icon.png (Settings › About);
// install/AppIcon.icns is committed.
import AppKit

let out = URL(fileURLWithPath: "install/AppIcon.iconset")
try? FileManager.default.removeItem(at: out)
try! FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

func colour(_ hex: UInt32, _ alpha: CGFloat = 1) -> NSColor {
  NSColor(srgbRed: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
          blue: CGFloat(hex & 0xff) / 255, alpha: alpha)
}

let CHARCOAL_TOP: UInt32 = 0x34363c
let CHARCOAL_BOTTOM: UInt32 = 0x1c1d21
let ACCENT: UInt32 = 0x3fd0b0

func draw(_ px: Int) -> Data {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                             samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                             colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let s = CGFloat(px) / 1024 // drawn on a 1024 grid, origin bottom-left
  // At the smallest sizes, lines are thickened so they don't fade to nothing.
  let small = px <= 64
  func px1(_ v: CGFloat, least: CGFloat) -> CGFloat { max(v * s, least) }

  // macOS icon shape: 824 square with rounded corners, centred.
  let tile = NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s)
  let shape = NSBezierPath(roundedRect: tile, xRadius: 185 * s, yRadius: 185 * s)
  NSGradient(starting: colour(CHARCOAL_TOP), ending: colour(CHARCOAL_BOTTOM))!.draw(in: shape, angle: -90)
  // A faint light edge, so the tile keeps its shape on a dark Dock or desktop.
  let edge = NSBezierPath(roundedRect: tile.insetBy(dx: 3 * s, dy: 3 * s), xRadius: 182 * s, yRadius: 182 * s)
  edge.lineWidth = max(6 * s, 1)
  colour(0xffffff, 0.14).setStroke()
  edge.stroke()
  shape.addClip()

  // The frame's corner marks: title safe, round the title.
  let frame = NSRect(x: 236 * s, y: 286 * s, width: 552 * s, height: 452 * s)
  let arm = (small ? 150 : 118) * s
  let corners = NSBezierPath()
  corners.lineWidth = px1(small ? 52 : 38, least: 1.6)
  corners.lineCapStyle = .round
  corners.lineJoinStyle = .round
  for (cx, cy, dx, dy) in [(frame.minX, frame.maxY, 1.0, -1.0), (frame.maxX, frame.maxY, -1.0, -1.0),
                           (frame.maxX, frame.minY, -1.0, 1.0), (frame.minX, frame.minY, 1.0, 1.0)] {
    corners.move(to: NSPoint(x: cx, y: cy + CGFloat(dy) * arm))
    corners.line(to: NSPoint(x: cx, y: cy))
    corners.line(to: NSPoint(x: cx + CGFloat(dx) * arm, y: cy))
  }
  colour(0xffffff, 0.92).setStroke()
  corners.stroke()

  // The title and, under it, a shorter accent line, both from the same left edge.
  func bar(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ c: NSColor) {
    c.setFill()
    let r = NSRect(x: x * s, y: y * s, width: w * s, height: max(h * s, 1.5))
    NSBezierPath(roundedRect: r, xRadius: r.height / 2, yRadius: r.height / 2).fill()
  }
  if small {
    bar(330, 520, 364, 96, colour(0xffffff))
    bar(330, 390, 230, 72, colour(ACCENT))
  } else {
    bar(330, 530, 364, 76, colour(0xffffff))
    bar(330, 420, 236, 52, colour(ACCENT))
  }

  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])!
}

for base in [16, 32, 128, 256, 512] {
  try! draw(base).write(to: out.appendingPathComponent("icon_\(base)x\(base).png"))
  try! draw(base * 2).write(to: out.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
// For the page (Settings › About).
try! FileManager.default.createDirectory(at: URL(fileURLWithPath: "graphics/ui/public"), withIntermediateDirectories: true)
try! draw(256).write(to: URL(fileURLWithPath: "graphics/ui/public/icon.png"))
