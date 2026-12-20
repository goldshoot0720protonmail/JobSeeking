#!/bin/bash
# Build a self-contained, locally signed macOS Finder application.
set -euo pipefail
cd "$(dirname "$0")/.."
output="${1:-$PWD/native/JobSeeking.Desktop/bin/JobSeeking.app}"
if [[ -e "$output" || "$output" != *.app ]]; then
  echo "請指定尚不存在的 .app 路徑" >&2
  exit 1
fi
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
app="$stage/JobSeeking.app"
mkdir -p "$app/Contents/Resources" "$stage/JobSeeking.iconset"
case "$(uname -m)" in
  arm64) runtime=osx-arm64 ;;
  x86_64) runtime=osx-x64 ;;
  *) exit 1 ;;
esac
dotnet publish native/JobSeeking.Desktop -c Release -r "$runtime" --self-contained \
  -p:DebugType=None -p:DebugSymbols=false -o "$app/Contents/MacOS"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>JobSeeking.Desktop</string>
  <key>CFBundleName</key><string>JobSeeking</string>
  <key>CFBundleDisplayName</key><string>JobSeeking</string>
  <key>CFBundleIdentifier</key><string>tw.jobseeking.vacancies</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.3.0</string>
  <key>CFBundleVersion</key><string>4</string>
  <key>CFBundleIconFile</key><string>JobSeeking</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
for n in 16 32 128 256 512; do
  for scale in 1 2; do
    suffix=""
    if [[ "$scale" = 2 ]]; then suffix="@2x"; fi
    size=$((n * scale))
    sips -z "$size" "$size" native/JobSeeking.iOS/Assets.xcassets/AppIcon.appiconset/JobSeeking.png \
      --out "$stage/JobSeeking.iconset/icon_${n}x${n}${suffix}.png" >/dev/null
  done
done
iconutil -c icns "$stage/JobSeeking.iconset" -o "$app/Contents/Resources/JobSeeking.icns"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
mkdir -p "$(dirname "$output")"
mv "$app" "$output"
