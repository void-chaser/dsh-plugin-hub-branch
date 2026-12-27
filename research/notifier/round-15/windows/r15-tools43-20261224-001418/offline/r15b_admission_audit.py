"""Read-only R15B admission audit of the installed DSH desktop directory.

Runs the exact pure classifier used by stage_runtime_zip without creating a zip, copying files, or launching anything.
Usage: python -I -B -X utf8 r15b_admission_audit.py <wsb-env.py> <dshDesktopDir> <output.json>
"""
import collections
import importlib.util
import json
import os
import pathlib
import sys


def main() -> int:
    mod_path, dsh_raw, out_raw = sys.argv[1:4]
    spec = importlib.util.spec_from_file_location("r15b_wsb_env", mod_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    root = pathlib.Path(dsh_raw)
    out = pathlib.Path(out_raw)
    admitted = collections.Counter()
    admitted_bytes = collections.Counter()
    excluded = []
    excluded_counts = collections.Counter()
    reparse_dirs = []
    configured_excludes = {p.lower().strip("/") for p in (sys.argv[4:] or ["resources/runtime/primary-runtime/dependencies/python"])}
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        here = pathlib.Path(dirpath)
        rel_here = here.relative_to(root).as_posix().lower()
        if rel_here != "." and rel_here in configured_excludes:
            dirnames[:] = []
            continue
        kept = []
        for d in sorted(dirnames):
            rel_d = (here / d).relative_to(root).as_posix()
            if mod.is_reparse_or_symlink(here / d):
                reparse_dirs.append(rel_d)
                excluded.append({"path": "dsh-desktop/" + rel_d, "rule": "reparse-or-symlink-directory-not-followed"})
                excluded_counts["reparse-or-symlink-directory-not-followed"] += 1
                continue
            kept.append(d)
        dirnames[:] = kept
        for name in sorted(filenames):
            fpath = here / name
            rel = fpath.relative_to(root).as_posix()
            if mod.is_reparse_or_symlink(fpath):
                rule, ok = "reparse-or-symlink-file-not-followed", False
            else:
                ok, rule = mod.classify_runtime_member(rel)
            if ok:
                admitted[rule] += 1
                admitted_bytes[rule] += fpath.stat().st_size
            else:
                excluded.append({"path": "dsh-desktop/" + rel, "rule": rule})
                excluded_counts[rule] += 1
    report = {
        "schema": "r15b-admission-audit/1",
        "note": "offline read-only classification of installed files; NOT a staged payload and NOT runtime proof",
        "policy": mod.runtime_admission_policy_document(),
        "sourceRootBasename": root.name,
        "totalAdmittedFiles": sum(admitted.values()),
        "totalAdmittedBytes": sum(admitted_bytes.values()),
        "admittedCountsByRule": dict(sorted(admitted.items())),
        "admittedBytesByRule": dict(sorted(admitted_bytes.items())),
        "excludedFileCounts": dict(sorted(excluded_counts.items())),
        "excludedFiles": excluded,
        "configuredExcludedRoots": sorted(configured_excludes),
        "reparseDirectoriesNotFollowed": reparse_dirs,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("totalAdmittedFiles", "totalAdmittedBytes", "admittedCountsByRule", "excludedFileCounts", "reparseDirectoriesNotFollowed")}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
