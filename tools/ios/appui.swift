// Appui long dans la fenetre du simulateur : WebDriver n'y sait faire aucun geste.
//   swift tools/ios/appui.swift <x 0..1> <y 0..1> <secondes>
// Rapports pris dans l'ecran de l'appareil (barre de titre de la fenetre exclue).
import CoreGraphics
import Foundation
let a = CommandLine.arguments.dropFirst().compactMap { Double($0) }
let liste = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
let cadres = liste.filter { ($0[kCGWindowOwnerName as String] as? String) == "Simulator" }
    .compactMap { CGRect(dictionaryRepresentation: $0[kCGWindowBounds as String] as! CFDictionary) }
    .filter { $0.height > 300 }
print("fenetres", cadres)
guard a.count == 3, let c = cadres.max(by: { $0.height < $1.height }) else { exit(1) }
let titre = 28.0
let p = CGPoint(x: c.minX + c.width * a[0], y: c.minY + titre + (c.height - titre) * a[1])
func envoie(_ t: CGEventType) { CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap) }
envoie(.mouseMoved); usleep(300_000)
envoie(.leftMouseDown); usleep(UInt32(a[2] * 1_000_000)); envoie(.leftMouseUp)
print("appui en", p)
