from pathlib import Path
import hashlib
b=Path(__file__).resolve().parent
out=b/'SHA256SUMS.txt'
paths=sorted(p for p in b.rglob('*') if p.is_file() and p!=out)
with out.open('xb') as f:
    for p in paths:
        assert not p.is_symlink() and p.resolve().is_relative_to(b)
        f.write((hashlib.sha256(p.read_bytes()).hexdigest()+' *'+p.relative_to(b).as_posix()+'\n').encode())
print(len(paths),hashlib.sha256(out.read_bytes()).hexdigest())
