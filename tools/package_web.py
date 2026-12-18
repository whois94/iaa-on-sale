"""Package the built game with index.html at the root and no source files."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
out = root / 'build' / 'before-opening-web.zip'
out.parent.mkdir(exist_ok=True)
paths = sorted(p for p in dist.rglob('*') if p.is_file())
required = {'index.html', 'store.svg', 'audio/intro.wav', 'THIRD_PARTY_NOTICES.txt'}
names = {p.relative_to(dist).as_posix() for p in paths}
if missing := required - names:
    raise SystemExit(f'Missing Web files: {sorted(missing)}')
html = (dist / 'index.html').read_text()
for bucket in ('fall', 'models', 'photos'):
    files = list((dist / 'assets').glob(bucket + '-*.bin'))
    if len(files) != 1 or './assets/' + files[0].name not in html:
        raise SystemExit(f'Missing or outdated {bucket} preload')
    if sha256(files[0].read_bytes()).hexdigest()[:12] != files[0].stem.split('-')[-1]:
        raise SystemExit(f'Invalid {bucket} content hash')
for path in paths:
    name = path.relative_to(dist)
    if path.is_symlink() or any(part.startswith('.') for part in name.parts):
        raise SystemExit(f'Unexpected private file: {name}')
    if name.as_posix() not in required and (name.parent.as_posix(), path.suffix) not in {
        ('assets', '.js'), ('assets', '.css'), ('assets', '.bin')
    }:
        raise SystemExit(f'Unexpected release file: {name}')
with ZipFile(out, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
    for path in paths:
        archive.write(path, path.relative_to(dist))
with ZipFile(out) as archive:
    if archive.testzip() or set(archive.namelist()) != names:
        raise SystemExit('Web archive verification failed')
print(out, out.stat().st_size, 'bytes')
print('SHA-256', sha256(out.read_bytes()).hexdigest())
