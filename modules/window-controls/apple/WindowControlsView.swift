import ExpoModulesCore
import UIKit

/// Fills a screen, draws nothing, and reports the size of the top leading
/// corner that iPadOS 26 asks content to keep out of. Where the window controls
/// are not drawn that is the rounded corner of the display or the sheet, which
/// is far narrower, and it is for the app to tell the two apart. Zero on iPhone.
public final class WindowControlsView: ExpoView {
  let onControls = EventDispatcher()

  private let probe = UIView()
  private var reported: CGSize?

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    guard #available(iOS 26.0, *), UIDevice.current.userInterfaceIdiom == .pad else {
      return
    }
    // Held to the guide only so that a change to it lays this view out again:
    // the controls come and go without the view changing size.
    probe.isHidden = true
    probe.translatesAutoresizingMaskIntoConstraints = false
    addSubview(probe)
    let guide = layoutGuide(for: .safeArea(cornerAdaptation: .horizontal))
    NSLayoutConstraint.activate([
      probe.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
      probe.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
      probe.topAnchor.constraint(equalTo: guide.topAnchor),
      probe.bottomAnchor.constraint(equalTo: guide.bottomAnchor)
    ])
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    report()
  }

  public override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    report()
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    report()
  }

  private func report() {
    guard let scene = window?.windowScene else {
      return
    }
    var size = CGSize.zero
    if #available(iOS 26.0, *), !scene.isFullScreen {
      let beside = edgeInsets(for: .safeArea(cornerAdaptation: .horizontal))
      let below = edgeInsets(for: .safeArea(cornerAdaptation: .vertical))
      if beside.left > safeAreaInsets.left {
        size = CGSize(width: beside.left, height: below.top)
      }
    }
    if size != reported {
      reported = size
      onControls(["width": size.width, "height": size.height])
    }
  }
}
