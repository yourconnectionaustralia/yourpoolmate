#!/bin/bash
# Builds "Your Pool Mate Admin.app" into mac-admin/build/ and (with --install)
# copies it to /Applications. Needs only the Xcode Command Line Tools.
set -euo pipefail
cd "$(dirname "$0")"

APP_NAME="Your Pool Mate Admin"
BUNDLE_ID="au.com.yourpoolmate.admin"
VERSION="1.0.0"
OUT="build/${APP_NAME}.app"

swift build -c release
BIN="$(swift build -c release --show-bin-path)/YPMAdmin"

rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources"
cp "$BIN" "$OUT/Contents/MacOS/YPMAdmin"
if [ -f Resources/AppIcon.icns ]; then cp Resources/AppIcon.icns "$OUT/Contents/Resources/AppIcon.icns"; fi

cat > "$OUT/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${APP_NAME}</string>
  <key>CFBundleDisplayName</key><string>${APP_NAME}</string>
  <key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
  <key>CFBundleExecutable</key><string>YPMAdmin</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.business</string>
</dict>
</plist>
PLIST

# Ad-hoc signature so macOS treats it as one stable app (Keychain access, Gatekeeper on this Mac).
codesign --force --deep --sign - --identifier "$BUNDLE_ID" "$OUT"
echo "Built: $(pwd)/$OUT"

if [ "${1:-}" = "--install" ]; then
  rm -rf "/Applications/${APP_NAME}.app"
  cp -R "$OUT" "/Applications/"
  echo "Installed: /Applications/${APP_NAME}.app"
fi
