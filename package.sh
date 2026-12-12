#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 - <<'PY'
import json
import re
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

source = Path('extension')
version = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))['version']
if not re.fullmatch(r'[0-9]+(?:\.[0-9]+){1,3}', version):
    raise SystemExit('Invalid extension version')

release = Path('releases') / f'1RPA-v{version}.zip'
release.parent.mkdir(exist_ok=True)
files = [
    'manifest.json', 'icon.png', 'mark.svg', 'intro.svg', 'zhiqi.svg', 'folder.svg', 'papers.svg',
    'icons.js', 'worker.js', 'archive.html', 'archive.js', 'scan.js', 'ui.css',
    'fflate.min.js', 'fflate-LICENSE.txt',
]
if release.exists():
    with ZipFile(release) as old:
        if set(old.namelist()) != set(files) or any(old.read(name) != (source / name).read_bytes() for name in files):
            raise SystemExit(f'{release} already exists with different contents. Bump the manifest version first.')
else:
    # Fixed entry dates keep packages reproducible across fresh checkouts.
    buffer = BytesIO()
    with ZipFile(buffer, 'w') as archive:
        for name in files:
            entry = ZipInfo(name)
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, (source / name).read_bytes(), compress_type=ZIP_DEFLATED)
    release.write_bytes(buffer.getvalue())
Path('1RPA.zip').write_bytes(release.read_bytes())
for doc in [Path('index.html'), Path('README.md')]:
    text = doc.read_text(encoding='utf-8')
    text = re.sub(r'1RPA-v[0-9.]+\.zip', release.name, text)
    text = re.sub(r'(下载 1RPA v|本地试用版 )[0-9.]+', lambda m: m[1] + version, text)
    doc.write_text(text, encoding='utf-8')
print(release)
PY
