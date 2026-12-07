require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "WiseTrackReactNative"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => min_ios_version_supported }
  s.source       = { :git => "https://github.com/wisetrack-io/reactnative-sdk.git", :tag => "v#{s.version}" }

  s.source_files = "ios/**/*.{h,m,mm,swift,cpp}"
  # Keeps the C++ spec header out of the module's public umbrella header, which
  # the Swift file in this pod could not import.
  s.private_header_files = "ios/**/*.h"

  s.swift_version = "5.0"
  s.pod_target_xcconfig = { "DEFINES_MODULE" => "YES" }

  spm_dependency(s,
    url: 'https://github.com/wisetrack-io/ios-sdk-spm.git',
    requirement: { kind: 'exactVersion', version: '3.0.0' },
    products: ['WiseTrackLib']
  )

  install_modules_dependencies(s)
end
