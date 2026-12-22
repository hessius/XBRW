import ExpoModulesCore
import ImageIO
import Vision

/// Reads the text in a picture with Apple's own recogniser. Nothing is sent anywhere.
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
  }
}

internal final class UnreadablePictureException: Exception, @unchecked Sendable {
  override var reason: String {
    "The picture could not be opened"
  }
}
