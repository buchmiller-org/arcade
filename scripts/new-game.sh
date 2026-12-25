#!/usr/bin/env bash
set -euo pipefail

# Scaffolds a new arcade game from .templates/arcade-game/

if [ -z "${1:-}" ]; then
  echo "Usage: $0 <game-name>"
  echo "Example: $0 space-runner"
  exit 1
fi

NAME="$1"

if [[ ! "$NAME" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "Error: Game name must be kebab-case (e.g. 'space-runner', 'super-pong-2')."
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

TEMPLATE_DIR="$REPO_ROOT/.templates/arcade-game"
TARGET_DIR="$REPO_ROOT/$NAME"

if [ ! -d "$TEMPLATE_DIR" ]; then
  echo "Error: Template directory not found at $TEMPLATE_DIR"
  exit 1
fi

if [ -e "$TARGET_DIR" ]; then
  echo "Error: Target directory $TARGET_DIR already exists."
  exit 1
fi

TITLE=$(python3 -c "import sys; print(' '.join(w.capitalize() for w in sys.argv[1].split('-')))" "$NAME")

echo "Scaffolding arcade game '$TITLE' into $NAME/ ..."
cp -r "$TEMPLATE_DIR" "$TARGET_DIR"

find "$TARGET_DIR" -type f \( -name "*.html" -o -name "*.css" -o -name "*.js" \) -exec sed -i "s/Game Title/$TITLE/g" {} +
find "$TARGET_DIR" -type f \( -name "*.html" -o -name "*.css" -o -name "*.js" \) -exec sed -i "s/game-title/$NAME/g" {} +

echo "✓ Created $NAME/ from template"
echo ""
echo "Remaining steps:"
echo "1. Customize $NAME/audio.js, $NAME/game.js, $NAME/style.css, and $NAME/index.html"
echo "2. Add a game card to index.html and thumbnail gradient to landing.css"
echo "3. Run: python3 scripts/check.py"
