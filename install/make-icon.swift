// Draws the app icon: a slide-in panel of bullets on deep teal.
//
//   swift install/make-icon.swift && iconutil -c icns install/AppIcon.iconset -o install/AppIcon.icns
//
// Writes install/AppIcon.iconset (not kept in git); install/AppIcon.icns is committed.
import AppKit

let out = URL(fileURLWithPath: "install/AppIcon.iconset")
try? FileManager.default.removeItem(at: out)
try! FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

func colour(_ hex: UInt32, _ alpha: CGFloat = 1) -> NSColor {
  NSColor(srgbRed: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
          blue: CGFloat(hex & 0xff) / 255, alpha: alpha)
}

func draw(_ px: Int) -> Data {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                             samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                             colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let s = CGFloat(px) / 1024 // drawn on a 1024 grid, origin bottom-left

  // macOS icon shape: 824 square with rounded corners, centred.
  let tile = NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s)
  let shape = NSBezierPath(roundedRect: tile, xRadius: 185 * s, yRadius: 185 * s)
  NSGradient(starting: colour(0x00853f), ending: colour(0x005953))!.draw(in: shape, angle: -90)
  shape.addClip()

  // The panel, sliding in from the left, with a soft edge.
  let panel = NSRect(x: 100 * s, y: 100 * s, width: 470 * s, height: 824 * s)
  colour(0x003b37, 0.55).setFill()
  NSBezierPath(rect: panel).fill()
  colour(0xffffff, 0.9).setFill()
  NSBezierPath(rect: NSRect(x: panel.maxX - 10 * s, y: panel.minY, width: 10 * s, height: panel.height)).fill()

  // Heading and three bullets; the last is still arriving.
  func bar(_ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ a: CGFloat, dot: Bool) {
    colour(0xffffff, a).setFill()
    var x: CGFloat = 175
    if dot {
      NSBezierPath(ovalIn: NSRect(x: x * s, y: (y + h / 2 - 17) * s, width: 34 * s, height: 34 * s)).fill()
      x += 62
    }
    NSBezierPath(roundedRect: NSRect(x: x * s, y: y * s, width: w * s, height: h * s),
                 xRadius: h / 2 * s, yRadius: h / 2 * s).fill()
  }
  bar(700, 300, 64, 1, dot: false)
  bar(560, 230, 40, 1, dot: true)
  bar(450, 190, 40, 1, dot: true)
  bar(340, 120, 40, 0.45, dot: true)

  // Motion lines trailing the panel's edge.
  colour(0xffffff, 0.35).setFill()
  for (y, w) in [(610.0, 150.0), (500.0, 220.0), (390.0, 110.0)] {
    NSBezierPath(roundedRect: NSRect(x: 620 * s, y: CGFloat(y) * s, width: CGFloat(w) * s, height: 18 * s),
                 xRadius: 9 * s, yRadius: 9 * s).fill()
  }

  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])!
}

for base in [16, 32, 128, 256, 512] {
  try! draw(base).write(to: out.appendingPathComponent("icon_\(base)x\(base).png"))
  try! draw(base * 2).write(to: out.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
