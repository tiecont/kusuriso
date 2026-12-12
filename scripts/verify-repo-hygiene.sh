#!/usr/bin/env bash
set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"

max_file_bytes=$((5 * 1024 * 1024))
violations=()

while IFS= read -r -d '' file; do
  case "$file" in
    node_modules/*|*/node_modules/*|\
    dist/*|*/dist/*|\
    build/*|*/build/*|\
    .next/*|*/.next/*|\
    target/*|*/target/*|\
    coverage/*|*/coverage/*|\
    playwright-report/*|*/playwright-report/*|\
    test-results/*|*/test-results/*)
      violations+=("forbidden tracked directory artifact: $file")
      continue
      ;;
  esac

  base="$(basename "$file")"
  case "$base" in
    .env.example)
      ;;
    .env|.env.*)
      violations+=("forbidden tracked env file: $file")
      continue
      ;;
    *.log|*.tsbuildinfo|*.zip|*.tar.gz|*.bak|*.tmp|*.pem|*.key|scratch.*|test-local.*|seed-local.*)
      violations+=("forbidden tracked artifact/secret file: $file")
      continue
      ;;
  esac

  if [[ -f "$file" ]]; then
    size_bytes="$(wc -c < "$file")"
    if (( size_bytes > max_file_bytes )); then
      violations+=("tracked file exceeds 5MB limit (${size_bytes} bytes): $file")
    fi
  fi
done < <(git ls-files -z)

if [[ ! -f ".env.example" ]]; then
  violations+=("missing required .env.example")
fi

# Verify .gitignore covers critical clutter patterns without ignoring .env.example
ignored_samples=(
  "node_modules/pkg/index.js"
  "dist/server.js"
  "coverage/lcov.info"
  ".env"
  ".env.local"
  "app.log"
  "tsconfig.tsbuildinfo"
  "release.zip"
)

for sample in "${ignored_samples[@]}"; do
  if ! git check-ignore -q --no-index "$sample"; then
    violations+=(".gitignore does not exclude required pattern sample: $sample")
  fi
done

if git check-ignore -q --no-index ".env.example"; then
  violations+=(".gitignore must not exclude .env.example")
fi

if (( ${#violations[@]} > 0 )); then
  echo "Repository hygiene check failed:" >&2
  for v in "${violations[@]}"; do
    echo "  - $v" >&2
  done
  exit 1
fi

echo "Repository hygiene check passed."
