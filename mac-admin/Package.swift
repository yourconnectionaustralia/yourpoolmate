// swift-tools-version:5.10
// Your Pool Mate Admin — a native macOS back office for James.
// Build:  ./build-app.sh   (makes "Your Pool Mate Admin.app" in mac-admin/build/)
// Or open this folder in Xcode (File > Open… > mac-admin) and press Run.
import PackageDescription

let package = Package(
    name: "YPMAdmin",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(
            name: "YPMAdmin",
            path: "Sources/YPMAdmin"
        ),
    ]
)
