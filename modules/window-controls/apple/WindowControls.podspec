Pod::Spec.new do |s|
  s.name           = 'WindowControls'
  s.version        = '1.0.0'
  s.summary        = 'Where iPadOS draws the buttons that control a window'
  s.description    = 'Reports the corner of a view that the window controls of iPadOS cover.'
  s.license        = 'See the LICENSE file of the app'
  s.author         = 'XBRW++'
  s.homepage       = 'https://github.com/hessius/xbrw'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
