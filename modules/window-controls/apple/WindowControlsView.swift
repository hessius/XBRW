import ExpoModulesCore
import UIKit

/// Fills a screen, draws nothing, and reports the size of the top leading
/// corner that the window controls of iPadOS 26 cover. Zero when they cover
/// none of it: on an iPhone, in full screen, or in a sheet that starts lower.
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
