#!/bin/sh
set -eu
cd "$(dirname "$0")/extension"
archive_dir=$(mktemp -d)
trap 'rm -rf "$archive_dir"' EXIT
zip -q -X "$archive_dir/1RPA.zip" manifest.json icon.png mark.svg intro.svg icons.js worker.js archive.html archive.js scan.js ui.css fflate.min.js fflate-LICENSE.txt
mv "$archive_dir/1RPA.zip" ../1RPA.zip
