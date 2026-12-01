#!/usr/bin/env python3
"""Install one digest-pinned Ollama library model from a reviewed local cache."""
import argparse
import hashlib
import json
import re
import shutil
from pathlib import Path


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def stage(cache, target, tag, digest):
    match = re.fullmatch(r"([a-z0-9][a-z0-9._-]*):([A-Za-z0-9][A-Za-z0-9._-]*)", tag)
    if not match or not re.fullmatch(r"[a-f0-9]{64}", digest):
        raise ValueError("Supply a local library model:tag and its 64-digit manifest SHA-256")
    manifest = Path("manifests/registry.ollama.ai/library").joinpath(*match.groups())
    if sha256(cache / manifest) != digest:
        raise ValueError("Model manifest differs from the reviewed digest")
    data = json.loads((cache / manifest).read_bytes())
    files = set()
    for layer in [data["config"], *data["layers"]]:
        key = re.fullmatch(r"sha256:([a-f0-9]{64})", layer["digest"])
        if not key:
            raise ValueError("Unsupported layer digest")
        blob = Path("blobs", "sha256-" + key[1])
        if (cache / blob).stat().st_size != layer["size"] or sha256(cache / blob) != key[1]:
            raise ValueError("Model layer failed size or checksum verification")
        files.add(blob)
    target.mkdir(parents=True, exist_ok=False)
    for relative in sorted(files | {manifest}):
        destination = target / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(cache / relative, destination)
        destination.chmod(0o444)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("tag")
    parser.add_argument("manifest_sha256")
    args = parser.parse_args()
    stage(args.cache, args.destination, args.tag, args.manifest_sha256)
