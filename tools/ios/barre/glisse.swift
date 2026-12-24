// Vrai glisse dans la fenetre du simulateur : x y0 y1 (rapports de l'ecran), secondes.
import CoreGraphics
import Foundation
let a = CommandLine.arguments.dropFirst().compactMap { Double($0) }
let liste = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
let c = liste.filter { ($0[kCGWindowOwnerName as String] as? String) == "Simulator" }.compactMap { CGRect(dictionaryRepresentation: $0[kCGWindowBounds as String] as! CFDictionary) }.filter { $0.height > 300 }.max(by: { $0.height < $1.height })!
print("fenetre", c)
func p(_ r: Double) -> CGPoint { CGPoint(x: c.minX + c.width * a[0], y: c.minY + 28 + (c.height - 28) * r) }
func envoie(_ t: CGEventType, _ q: CGPoint) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: q, mouseButton: .left)?.post(tap: .cghidEventTap) }
envoie(.mouseMoved, p(a[1])); usleep(300_000); envoie(.leftMouseDown, p(a[1])); usleep(200_000)
let n = Int(a[3] * 60)
for i in 1...n { envoie(.leftMouseDragged, p(a[1] + (a[2] - a[1]) * Double(i) / Double(n))); usleep(16_000) }
usleep(200_000); envoie(.leftMouseUp, p(a[2]))
