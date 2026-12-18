#!/bin/sh

# Builds the app, and publishes it to https://techanvil.github.io/epigraph/,
# from the epigraph/ folder of the techanvil/techanvil.github.io repository.
#
# The old address, https://techanvil.github.io/zenhub-dependency-graph/, is
# the zenhub-dependency-graph/ folder of the same repository, which only
# redirects to the new one. This repository has no Pages site of its own, as
# it would be served at the same address as the app.

set -eu

site_repo=https://github.com/techanvil/techanvil.github.io.git
repo_root=$( cd "$( dirname "$0" )"/.. && pwd )

cd "$repo_root"

if [ -n "$( git status --porcelain --untracked-files=no -- src public index.html vite.config.ts package.json )" ]; then
	echo "There are uncommitted changes to the app. Commit or stash them first." >&2
	exit 1
fi

source_commit=$( git rev-parse --short HEAD )

npm run build

site_dir=$( mktemp -d )
trap 'rm -rf "$site_dir"' EXIT

git clone --quiet --depth 1 "$site_repo" "$site_dir"

rm -rf "$site_dir/epigraph"
cp -R build "$site_dir/epigraph"
# Serve files as they are, without Jekyll.
touch "$site_dir/.nojekyll"

cd "$site_dir"
git add --all

if git diff --cached --quiet; then
	echo "Nothing has changed since it was last published."
	exit 0
fi

git commit --quiet -m "Publish Epigraph from techanvil/epigraph@$source_commit."
git push --quiet origin HEAD:main

echo "Published to https://techanvil.github.io/epigraph/ (it can take a minute to show)."
