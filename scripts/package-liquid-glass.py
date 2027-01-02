"""从固定的官方 GitHub 归档打包材质依赖。用法见 src/components/liquid-glass/UPSTREAM.md。"""
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile

ROOT = Path(__file__).resolve().parents[1]
COMMIT = '64e81488d06060c6e5d3a4625a25d8fcf31afc0b'
SHA256 = '6af232cce23af07ed73a7b36c6a11da3413c06b83a43e98fad01c7c206a64d84'
FILES = ('glass-layer.tsx', 'glass-surface.tsx', 'glass-lens.tsx', 'glass-popup.tsx', 'glass-card.tsx', 'engine.ts', 'glass-adapt.ts', 'dom-snapshot.ts',
         'controls/glass/draw.ts', 'controls/glass/physics.ts', 'controls/glass/refractionMap.ts',
         'controls/glass/runtime.ts', 'controls/glass/tokens.ts', 'controls/glass/useGlassCanvas.ts')


def package(archive):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise ValueError('归档与锁定版本不一致')
    with tarfile.open(archive) as source:
        base = source.getnames()[0].split('/')[0]
        files = {'LICENSE': source.extractfile(f'{base}/LICENSE').read()}
        for name in FILES:
            files[name] = source.extractfile(f'{base}/src/components/liquid-glass/{name}').read()
    files['package.json'] = json.dumps({
        'name': '@mftp/liquid-glass', 'version': '0.0.0-' + COMMIT[:8],
        'type': 'module', 'private': True, 'license': 'MIT',
        'repository': 'https://github.com/bilalgursen/liquid-glass', 'gitHead': COMMIT,
        'peerDependencies': {'react': '^19.0.0'},
        'exports': {f'./{name.removesuffix(".tsx").removesuffix(".ts")}': f'./{name}' for name in FILES if name.startswith(('glass-', 'controls/glass/'))},
    }, indent=2).encode() + b'\n'
    target = ROOT / 'vendor' / f'liquid-glass-{COMMIT[:8]}.tgz'
    target.parent.mkdir(exist_ok=True)
    with target.open('wb') as dest, gzip.GzipFile(filename='', mode='wb', fileobj=dest, mtime=0) as zipped:
        with tarfile.open(mode='w', fileobj=zipped, format=tarfile.USTAR_FORMAT) as bundle:
            for name, data in files.items():
                entry = tarfile.TarInfo('package/' + name)
                entry.size = len(data)
                bundle.addfile(entry, io.BytesIO(data))
                print(hashlib.sha256(data).hexdigest(), name)
    # 生产包经过压缩后不会保留源文件注释，单独分发两份许可。
    notice = files['glass-surface.tsx'].decode().split('//   MIT License', 1)[1].split('\n\nimport ', 1)[0]
    credits = 'MIT License' + '\n'.join(line.removeprefix('//').strip() for line in notice.splitlines())
    (ROOT / 'public' / 'liquid-glass-LICENSE.txt').write_text(files['LICENSE'].decode().rstrip() + '\n\n' + credits + '\n')


if __name__ == '__main__':
    package(Path(sys.argv[1]))
