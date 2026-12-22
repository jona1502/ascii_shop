#!/usr/bin/env bash
# What does a pull request need to be checked?
#
#   changes.sh [base [head]]
#
# Prints "code=true|false" (anything but documentation changed) and
# "image=true|false" (something that shapes the Docker image changed), ready for
# $GITHUB_OUTPUT. Without a base, head must be the merge commit that GitHub
# checks out for a pull request. Whenever the changes cannot be listed, both are
# true: a needless build costs minutes, a skipped one ships something unchecked.
set -euo pipefail

everything() {
  echo "Cannot list the changes ($1): building everything." >&2
  printf 'code=true\nimage=true\n'
  exit 0
}

base=${1:-}
head=${2:-HEAD}
if [ -z "$base" ]; then
  git rev-parse -q --verify "$head^2" >/dev/null || everything "$head is not a merge commit"
  base="$head^1"
fi

# --no-renames also lists the old path, so moving a file out of the image counts.
files=$(git -c core.quotePath=false diff --name-only --no-renames "$base" "$head" --) ||
  everything "git diff failed"
[ -n "$files" ] || everything "empty diff"

code=false
image=false
while IFS= read -r file; do
  # Documentation: the same paths that deploy.yml ignores. "*" matches "/" here,
  # so directories are ruled out before the Markdown files of the root.
  case $file in
    docs/*) continue ;;
    */*) ;;
    *.md) continue ;;
  esac
  code=true

  # Keep in step with the COPY lines of the Dockerfile. deploy/ is not copied.
  case $file in
    Dockerfile | .dockerignore | package.json | package-lock.json) image=true ;;
    next.config.ts | prisma.config.ts | prisma/*) image=true ;;
    scripts/* | lib/backup-rules.ts | lib/backup-status.ts) image=true ;;
    # The image job itself and the versions of its actions.
    .github/workflows/* | .github/scripts/*) image=true ;;
  esac
done <<<"$files"

printf 'code=%s\nimage=%s\n' "$code" "$image"
