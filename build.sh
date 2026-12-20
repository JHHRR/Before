#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
version=1.9.1
mkdir -p dist work
tmp=$(mktemp -d "${TMPDIR:-/tmp}/before-build-XXXXXX")
web="$tmp/Before-Web"
mkdir -p "$web/assets"
cp index.html images.js printing.js word.js workbook.js engine.js navigation.js reports.js rehearsal.js submission.js meeting.js ui.js style.css "$web/"
cp assets/{Before.svg,folder.svg,icons.js,Lucide-LICENSE} "$web/assets/"
cp -R vendor "$web/"
cp README.md LICENSE "$web/"
(cd "$tmp" && zip -qr "Before-Web-v$version.zip" Before-Web)
mv "$tmp/Before-Web-v$version.zip" dist/
if [[ "$(uname -s)" == Darwin ]]; then
  app="$tmp/Before.app"
  mkdir -p "$app/Contents/"{MacOS,Resources}
  cp mac/Info.plist "$app/Contents/"
  cp mac/Before.icns "$app/Contents/Resources/"
  cp -R "$web" "$app/Contents/Resources/Web"
  for arch in arm64 x86_64; do
    swiftc -O -parse-as-library -target "$arch-apple-macosx13.0" -module-cache-path "$PWD/work/modules" mac/Before.swift -o "$tmp/Before-$arch"
  done
  lipo -create "$tmp/Before-arm64" "$tmp/Before-x86_64" -output "$app/Contents/MacOS/Before"
  xattr -cr "$app"
  codesign --force --sign - "$app"
  codesign --verify --deep --strict "$app"
  ditto -c -k --norsrc --keepParent "$app" "dist/Before-macOS-v$version.zip"
  if [[ -e dist/Before.app ]]; then mv dist/Before.app "$tmp/previous.app"; fi
  mv "$app" dist/
  xattr -d com.apple.FinderInfo dist/Before.app 2>/dev/null || true
fi
(cd dist && shasum -a 256 Before-*-v"$version".zip > "SHA256SUMS-v$version.txt")
