#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
BUILD="$HERE/build"
APP_NAME="ESPlus"
APP="$BUILD/$APP_NAME.app"
EXT="$APP/Contents/PlugIns/ESPlus Extension.appex"
TMP="$BUILD/.tmp"

VERSION="$(/usr/bin/python3 -c 'import json, sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["version"])' "$ROOT/manifest.json")"
SDK="$(xcrun --show-sdk-path)"
SIGN_IDENTITY="${SIGN_IDENTITY:--}"
ARCHS="${ARCHS:-arm64 x86_64}"

rm -rf "$BUILD"
mkdir -p "$TMP" "$APP/Contents/MacOS" "$APP/Contents/Resources" "$EXT/Contents/MacOS" "$EXT/Contents/Resources"

if [[ "$SIGN_IDENTITY" == "-" ]]; then
  echo "==> Signing: local ad-hoc (Safari will require Allow Unsigned Extensions after each restart)"
else
  echo "==> Signing: $SIGN_IDENTITY"
fi
echo "==> Building ESPlus $VERSION for $ARCHS"

# --- Extension executable ------------------------------------------------
handler_bins=()
for arch in $ARCHS; do
  obj="$TMP/handler-$arch.o"
  bin="$TMP/handler-$arch"
  swiftc -c \
    -target "${arch}-apple-macos13.0" \
    -sdk "$SDK" \
    -O \
    -module-name ESPlusExtension \
    -parse-as-library \
    -application-extension \
    "$HERE/ESPlus Extension/SafariWebExtensionHandler.swift" \
    -o "$obj"
  clang \
    -isysroot "$SDK" \
    -target "${arch}-apple-macos13.0" \
    -e _NSExtensionMain \
    -framework Foundation \
    -framework SafariServices \
    "$obj" \
    -o "$bin"
  handler_bins+=("$bin")
done
lipo -create "${handler_bins[@]}" -output "$EXT/Contents/MacOS/ESPlus Extension"

# --- Host app executable -------------------------------------------------
host_bins=()
for arch in $ARCHS; do
  bin="$TMP/host-$arch"
  swiftc \
    -target "${arch}-apple-macos13.0" \
    -sdk "$SDK" \
    -O \
    "$HERE/ESPlus/AppDelegate.swift" \
    -framework AppKit \
    -framework SafariServices \
    -o "$bin"
  host_bins+=("$bin")
done
lipo -create "${host_bins[@]}" -output "$APP/Contents/MacOS/ESPlus"

# --- Info.plist files ----------------------------------------------------
sed "s/__VERSION__/$VERSION/g" "$HERE/ESPlus/Info.plist" > "$APP/Contents/Info.plist"
sed "s/__VERSION__/$VERSION/g" "$HERE/ESPlus Extension/Info.plist" > "$EXT/Contents/Info.plist"
if [[ "$SIGN_IDENTITY" == "-" ]]; then
  /usr/libexec/PlistBuddy -c "Add :ESPlusUnsignedBuild bool true" "$APP/Contents/Info.plist"
else
  /usr/libexec/PlistBuddy -c "Add :ESPlusUnsignedBuild bool false" "$APP/Contents/Info.plist"
fi
plutil -lint "$APP/Contents/Info.plist" >/dev/null
plutil -lint "$EXT/Contents/Info.plist" >/dev/null

# --- App icon ------------------------------------------------------------
ICONSET="$TMP/AppIcon.iconset"
mkdir -p "$ICONSET"
make_icon() {
  local px="$1" name="$2" src="$3"
  sips -z "$px" "$px" "$src" --out "$ICONSET/$name" >/dev/null
}
make_icon 16   icon_16x16.png       "$ROOT/icons/icon16.png"
make_icon 32   icon_16x16@2x.png    "$ROOT/icons/icon16.png"
make_icon 32   icon_32x32.png       "$ROOT/icons/icon16.png"
make_icon 64   icon_32x32@2x.png    "$ROOT/icons/icon32.png"
make_icon 128  icon_128x128.png     "$ROOT/icons/icon128.png"
make_icon 256  icon_128x128@2x.png  "$ROOT/icons/icon128.png"
make_icon 256  icon_256x256.png     "$ROOT/icons/icon128.png"
make_icon 512  icon_256x256@2x.png  "$ROOT/icons/icon128.png"
make_icon 512  icon_512x512.png     "$ROOT/icons/icon128.png"
make_icon 1024 icon_512x512@2x.png  "$ROOT/icons/icon128.png"
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

# --- Web extension resources --------------------------------------------
cp "$ROOT/manifest.json" "$ROOT/content.js" "$ROOT/login.js" "$ROOT/popup.html" "$ROOT/popup.js" "$EXT/Contents/Resources/"
cp -R "$ROOT/icons" "$EXT/Contents/Resources/icons"
rm -f "$EXT/Contents/Resources/icons/.DS_Store"

# --- Code signing --------------------------------------------------------
sign_args=(--force --sign "$SIGN_IDENTITY" --options runtime)
if [[ -n "${SIGN_KEYCHAIN:-}" ]]; then
  sign_args+=(--keychain "$SIGN_KEYCHAIN")
fi

codesign "${sign_args[@]}" --entitlements "$HERE/ESPlus Extension/ESPlus Extension.entitlements" "$EXT"
codesign "${sign_args[@]}" --entitlements "$HERE/ESPlus/ESPlus.entitlements" "$APP"
codesign --verify --deep --strict "$APP"

# --- Package -------------------------------------------------------------
ZIP="$BUILD/ESPlus-$VERSION-safari.zip"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$ZIP"
rm -rf "$TMP"

lsregister='/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/LaunchServices.framework/Versions/A/Support/lsregister'
if [[ -x "$lsregister" ]]; then
  "$lsregister" -f -R -trusted "$APP" >/dev/null 2>&1 || true
fi

echo "==> Built:  $APP"
echo "==> Packed: $ZIP"
