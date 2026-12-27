"""Read-only reconciliation of the installed rc.5 source against the reviewed rc.4 v2 inventory.

This audit does not create an allowlist by trusting the live tree. It reports every addition,
missing member, identity change, byte/hash drift and link encountered so the release delta can
be reviewed explicitly before the checked-in admission inventory is updated.
"""
import hashlib
import json
import os
import pathlib
import stat
import sys


def sha_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(4 * 1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def scan(root):
    root = pathlib.Path(root)
    root_stat = os.lstat(root)
    if not stat.S_ISDIR(root_stat.st_mode) or root_stat.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError("source-root-not-plain-directory")
    found = []
    links = []
    stack = [root]
    while stack:
        here = stack.pop()
        with os.scandir(here) as it:
            entries = sorted(list(it), key=lambda e: e.name.lower())
        for e in entries:
            st = e.stat(follow_symlinks=False)
            rel = (pathlib.Path(e.path).relative_to(root)).as_posix()
            if e.is_symlink() or st.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                links.append(rel)
                continue
            if stat.S_ISDIR(st.st_mode):
                stack.append(pathlib.Path(e.path))
            elif stat.S_ISREG(st.st_mode):
                found.append((rel, st.st_size, sha_file(e.path)))
            else:
                links.append(rel)
    return sorted(found, key=lambda x: x[0].casefold()), sorted(links)


def main():
    old_path, root, host_node, out_path = map(pathlib.Path, sys.argv[1:5])
    raw = old_path.read_bytes()
    old = json.loads(raw.decode("utf-8"))
    if old.get("schema") != "r15wsb1-runtime-manifest/2" or old.get("totalFiles") != 1892:
        raise ValueError("unexpected historical inventory identity")
    baseline = {}
    host = None
    for item in old["fileManifest"]:
        arc = item["path"]
        if arc == "host-node/node.exe":
            host = item
            continue
        if not arc.startswith("dsh-desktop/"):
            raise ValueError("unexpected historical member root")
        rel = arc[len("dsh-desktop/"):]
        if rel.casefold() in {p.casefold() for p in baseline}:
            raise ValueError("historical duplicate")
        baseline[rel.casefold()] = {"path": rel, "bytes": item["bytes"], "sha256": item["sha256"]}
    actual, links = scan(root)
    by_case = {p.casefold(): p for p, _, _ in actual}
    if len(by_case) != len(actual):
        raise ValueError("actual-source-case-collision")
    missing, changed, same = [], [], []
    for key, exp in sorted(baseline.items()):
        if key not in by_case:
            missing.append(exp)
            continue
        rel = by_case[key]
        got = next(x for x in actual if x[0] == rel)
        if rel != exp["path"] or got[1] != exp["bytes"] or got[2] != exp["sha256"]:
            changed.append({"expected": exp, "actual": {"path": rel, "bytes": got[1], "sha256": got[2]}})
        else:
            same.append(rel)
    added = []
    for rel, size, digest in actual:
        if rel.casefold() not in baseline:
            added.append({"path": rel, "bytes": size, "sha256": digest})
    host_stat = os.lstat(host_node)
    if not stat.S_ISREG(host_stat.st_mode) or host_stat.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError("host-node-not-plain-regular-file")
    host_actual = {"path": "host-node/node.exe", "bytes": host_stat.st_size, "sha256": sha_file(host_node)}
    report = {
        "schema": "r15-tools44-runtime-inventory-review/1",
        "readOnly": True,
        "oldManifest": {"sha256": hashlib.sha256(raw).hexdigest(), "expectedDshVersion": old["expectedVersions"]["dsh"], "totalFiles": old["totalFiles"], "totalBytes": old["totalBytes"]},
        "actualDesktop": {"fileCount": len(actual), "totalBytes": sum(x[1] for x in actual), "reparseOrSpecial": links},
        "comparison": {"same": len(same), "missing": missing, "changed": changed, "added": added},
        "hostNode": {"expected": host, "actual": host_actual, "same": host is not None and host["bytes"] == host_actual["bytes"] and host["sha256"] == host_actual["sha256"]},
    }
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({"same": len(same), "missing": len(missing), "changed": [(x["actual"]["path"], x["actual"]["bytes"], x["actual"]["sha256"]) for x in changed], "added": added, "links": links, "hostNodeSame": report["hostNode"]["same"], "actualTotalBytes": report["actualDesktop"]["totalBytes"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
