"""Read-only Electron ASAR member inspection; never executes archive contents."""
import argparse
import json
import struct
from pathlib import Path, PurePosixPath


def read_header(archive):
    with archive.open("rb") as f:
        prefix = f.read(16)
        if len(prefix) != 16:
            raise ValueError("short-asar-prefix")
        first, header_size, payload_size, json_size = struct.unpack("<4I", prefix)
        if first != 4 or json_size > payload_size or json_size > 64 * 1024 * 1024:
            raise ValueError("invalid-asar-pickle")
        raw = f.read(json_size)
        if len(raw) != json_size:
            raise ValueError("short-asar-header")
        header = json.loads(raw.decode("utf-8"))
        base = 8 + header_size
        return header, base


def resolve(header, member):
    node = header
    for part in PurePosixPath(member).parts:
        if part in ("", "."):
            continue
        if "files" not in node or part not in node["files"]:
            raise KeyError(member)
        node = node["files"][part]
    return node


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("--list", default=None)
    parser.add_argument("--read", default=None)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    header, base = read_header(args.archive)
    if args.list is not None:
        needle = args.list.casefold()
        entries = []
        stack = [("", header)]
        while stack:
            prefix, node = stack.pop()
            for name, child in node.get("files", {}).items():
                path = prefix + name
                if "files" in child:
                    stack.append((path + "/", child))
                elif needle in path.casefold():
                    entries.append({"path": path, "size": child.get("size"), "offset": child.get("offset"), "unpacked": child.get("unpacked", False)})
        args.output.write_text(json.dumps({"archive": str(args.archive), "base": base, "entries": sorted(entries, key=lambda x: x["path"])}, indent=2) + "\n", encoding="utf-8")
        print(f"listed={len(entries)}")
        return
    node = resolve(header, args.read)
    if "files" in node or node.get("unpacked") or "offset" not in node:
        raise ValueError("not-packed-regular-file")
    size = node["size"]
    offset = base + int(node["offset"])
    if size > 32 * 1024 * 1024:
        raise ValueError("member-too-large-for-diagnostic")
    with args.archive.open("rb") as f:
        f.seek(offset)
        data = f.read(size)
    if len(data) != size:
        raise ValueError("short-member")
    args.output.write_bytes(data)
    print(f"extracted={size}")


if __name__ == "__main__":
    main()
