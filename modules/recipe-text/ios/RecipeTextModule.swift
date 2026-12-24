import ExpoModulesCore
import ImageIO
import PDFKit
import UIKit
import Vision

/// Reads the text in a picture or a PDF with Apple's own recogniser. Nothing is sent anywhere.
public class RecipeTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RecipeText")

    // Expo runs async functions off the main thread, which this needs: accurate
    // recognition of a camera photo takes a noticeable part of a second.
    AsyncFunction("recognise") { (url: URL) -> [[String: Any]] in
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw UnreadablePictureException()
      }

      // A camera photo is stored sideways with a note saying so. Without it the
      // text is read rotated, or not at all.
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
      let stored = (properties?[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value ?? 1
      let orientation = CGImagePropertyOrientation(rawValue: stored) ?? .up

      return try readText(in: image, orientation: orientation)
    }

    // Every page is drawn and read as a picture. A PDF's own text would be exact,
    // but a scanned one has none, and its order on the page is not to be trusted.
    AsyncFunction("recogniseDocument") { (url: URL, mostPages: Int) -> [String: Any] in
      guard let document = PDFDocument(url: url), !document.isLocked, document.pageCount > 0 else {
        throw UnreadablePictureException()
      }
      var pages: [[[String: Any]]] = []
      for index in 0..<min(document.pageCount, mostPages) {
        try autoreleasepool {
          guard let page = document.page(at: index) else { return }
          guard let image = draw(page) else { throw UnreadablePictureException() }
          pages.append(try readText(in: image, orientation: .up))
        }
      }
      return ["pages": pages, "pageCount": document.pageCount]
    }
  }
}

/// The page as it is shown, 2400 pixels along its longer side, on white.
private func draw(_ page: PDFPage) -> CGImage? {
  let bounds = page.bounds(for: .cropBox)
  let turned = page.rotation % 180 != 0
  let shown = turned ? CGSize(width: bounds.height, height: bounds.width) : bounds.size
  let longest = max(shown.width, shown.height)
  guard longest > 0 else { return nil }
  let scale = 2400 / longest
  let size = CGSize(width: max(1, shown.width * scale), height: max(1, shown.height * scale))
  let format = UIGraphicsImageRendererFormat()
  format.scale = 1
  format.opaque = true
  return UIGraphicsImageRenderer(size: size, format: format).image { renderer in
    UIColor.white.setFill()
    renderer.fill(CGRect(origin: .zero, size: size))
    // A PDF counts from the bottom left.
    renderer.cgContext.translateBy(x: 0, y: size.height)
    renderer.cgContext.scaleBy(x: scale, y: -scale)
    page.draw(with: .cropBox, to: renderer.cgContext)
  }.cgImage
}

private func readText(in image: CGImage, orientation: CGImagePropertyOrientation) throws -> [[String: Any]] {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  // Correction turns figures and coffee names into dictionary words.
  request.usesLanguageCorrection = false
  try VNImageRequestHandler(cgImage: image, orientation: orientation).perform([request])

  return (request.results ?? []).compactMap { observation -> [String: Any]? in
    guard let text = observation.topCandidates(1).first?.string else { return nil }
    let box = observation.boundingBox
    // Vision measures from the bottom left, in fractions of the picture.
    return [
      "text": text,
      "x": Double(box.minX),
      "y": Double(1 - box.maxY),
      "width": Double(box.width),
      "height": Double(box.height)
    ]
  }
}

internal final class UnreadablePictureException: Exception, @unchecked Sendable {
  override var reason: String {
    "The picture could not be opened"
  }
}
