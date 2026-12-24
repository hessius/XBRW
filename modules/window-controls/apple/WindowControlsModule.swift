import ExpoModulesCore

public final class WindowControlsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WindowControls")

    View(WindowControlsView.self) {
      Events("onControls")
    }
  }
}
