#!/bin/bash
# Motion Graphics Maker — macOS installer (Apple Silicon)
# Installs into ~/Applications/Motion Graphics Maker with no admin password required.
# Supports installing from a release tarball (MGM_RELEASE_DIR / GitHub Release) or a local checkout.
set -euo pipefail

APP_NAME="Motion Graphics Maker"
INSTALL_DIR="${MGM_INSTALL_DIR:-$HOME/Applications/$APP_NAME}"
DATA_DIR="${MGM_DATA_DIR:-$HOME/Library/Application Support/$APP_NAME}"
PORT="${MGM_PORT:-3210}"
RESOLVE_SCRIPTS="${MGM_RESOLVE_SCRIPTS:-$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility}"
NODE_VERSION="22.17.1"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=== Installing $APP_NAME ==="

# 1. Check Chrome and ffmpeg
CHROME_BIN=""
for c in \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/Applications/Chromium.app/Contents/MacOS/Chromium" \
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" \
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"; do
  if [ -x "$c" ]; then
    CHROME_BIN="$c"
    break
  fi
done
if [ -z "$CHROME_BIN" ]; then
  echo "Warning: Google Chrome (or Chromium) was not found in /Applications."
  echo "         Please install Google Chrome before exporting videos."
fi

if ! command -v ffmpeg >/dev/null 2>&1 && [ ! -x /opt/homebrew/bin/ffmpeg ] && [ ! -x /usr/local/bin/ffmpeg ]; then
  echo "Warning: ffmpeg was not found."
  echo "         Install it with Homebrew:  brew install ffmpeg"
fi

# 2. Ensure Node.js 22+ (installs a private copy inside INSTALL_DIR/node if needed)
mkdir -p "$INSTALL_DIR" "$DATA_DIR"
NODE_BIN=""
if [ -x "$INSTALL_DIR/node/bin/node" ]; then
  NODE_BIN="$INSTALL_DIR/node/bin/node"
elif command -v node >/dev/null 2>&1; then
  MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "$MAJOR" -ge 22 ]; then
    NODE_BIN="$(command -v node)"
  fi
fi

if [ -z "$NODE_BIN" ]; then
  ARCH="$(uname -m)"
  NODE_ARCH="arm64"
  [ "$ARCH" = "x86_64" ] && NODE_ARCH="x64"
  echo "Downloading Node.js $NODE_VERSION ($NODE_ARCH)..."
  TMP_NODE="$(mktemp -d)"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-darwin-${NODE_ARCH}.tar.gz" -o "$TMP_NODE/node.tgz"
  rm -rf "$INSTALL_DIR/node"
  mkdir -p "$INSTALL_DIR/node"
  tar -xzf "$TMP_NODE/node.tgz" -C "$INSTALL_DIR/node" --strip-components=1
  rm -rf "$TMP_NODE"
  NODE_BIN="$INSTALL_DIR/node/bin/node"
fi
NPM_BIN="$(dirname "$NODE_BIN")/npm"

# 3. Copy app files (from release tarball if MGM_RELEASE_TAR is set, else from this checkout)
APP_DST="$INSTALL_DIR/app"
STAGE="$INSTALL_DIR/.app-stage"
rm -rf "$STAGE"
mkdir -p "$STAGE"

if [ -n "${MGM_RELEASE_TAR:-}" ] && [ -f "$MGM_RELEASE_TAR" ]; then
  tar -xzf "$MGM_RELEASE_TAR" -C "$STAGE"
elif [ -f "$REPO_ROOT/graphics/server.mjs" ]; then
  rsync -a \
    --exclude node_modules \
    --exclude dev-data \
    --exclude output \
    --exclude .git \
    "$REPO_ROOT/graphics" "$REPO_ROOT/package.json" "$REPO_ROOT/CHANGELOG.md" "$REPO_ROOT/LICENSE" "$STAGE/"
else
  echo "Error: Run this installer from a Motion Graphics Maker release or repository checkout." >&2
  exit 1
fi

# Install production dependencies (and build dist/ if not already prebuilt)
if [ ! -d "$STAGE/graphics/dist" ]; then
  echo "Building frontend bundle..."
  (cd "$STAGE/graphics" && "$NPM_BIN" ci && "$NPM_BIN" run build)
fi
echo "Installing runtime dependencies..."
(cd "$STAGE/graphics" && "$NPM_BIN" ci --omit=dev)

# Keep previous version for one-click rollback
if [ -d "$APP_DST" ]; then
  rm -rf "$INSTALL_DIR/previous"
  mv "$APP_DST" "$INSTALL_DIR/previous"
fi
mv "$STAGE" "$APP_DST"

# 4. Create macOS .app launcher bundle
BUNDLE="$INSTALL_DIR/$APP_NAME.app"
rm -rf "$BUNDLE"
mkdir -p "$BUNDLE/Contents/MacOS" "$BUNDLE/Contents/Resources"
if [ -f "$SCRIPT_DIR/AppIcon.icns" ]; then
  cp "$SCRIPT_DIR/AppIcon.icns" "$BUNDLE/Contents/Resources/AppIcon.icns"
fi

cat > "$BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>org.mgm.motion-graphics-maker</string>
  <key>CFBundleExecutable</key><string>launch</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
</dict>
</plist>
EOF

cat > "$BUNDLE/Contents/MacOS/launch" <<EOF
#!/bin/bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$(dirname "$NODE_BIN"):\$PATH"
export MGM_INSTALLED=1
export MGM_USE_DIST=1
export MGM_PORT="$PORT"
export MGM_DATA_DIR="$DATA_DIR"
export MGM_INSTALL_DIR="$INSTALL_DIR"
cd "$APP_DST/graphics"
exec "$NODE_BIN" server.mjs >> "$INSTALL_DIR/app.log" 2>&1
EOF
chmod +x "$BUNDLE/Contents/MacOS/launch"

# 5. Optional DaVinci Resolve Studio scripts, in Scripts/Utility where version 3 put them (only if Resolve is present)
RESOLVE_APP="/Applications/DaVinci Resolve/DaVinci Resolve.app"
if [ -d "$RESOLVE_APP" ] || [ -n "${MGM_RESOLVE_SCRIPTS:-}" ]; then
  LUA_SRC="$APP_DST/graphics/lib/resolve-edit.lua"
  if [ -f "$LUA_SRC" ]; then
    mkdir -p "$RESOLVE_SCRIPTS"
    sed \
      -e "s|__APP__|$BUNDLE|g" \
      -e "s|__REQUEST__|$DATA_DIR/edit-request.txt|g" \
      "$LUA_SRC" > "$RESOLVE_SCRIPTS/Edit in Motion Graphics Maker.lua"
    cat > "$RESOLVE_SCRIPTS/Motion Graphics Maker.lua" <<LUA
-- Opens the Motion Graphics Maker. Written by its installer (each update replaces it).
local app = [[$BUNDLE]]
-- LuaJIT gives back the exit status (0 is success); newer Luas give true.
local status = os.execute('open "' .. app .. '"')
if status ~= 0 and status ~= true then
  print("Motion Graphics Maker isn't at " .. app .. ". Open it from Applications once, then restart Resolve.")
end
LUA
    echo "Installed DaVinci Resolve scripts in $RESOLVE_SCRIPTS (Workspace › Scripts, after Resolve restarts)"
  fi
fi

echo ""
echo "Installed $APP_NAME to:"
echo "  $BUNDLE"
echo "Drag it to your Dock or double-click to launch."
