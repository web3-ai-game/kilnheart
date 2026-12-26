#!/usr/bin/env python3
"""Download the game assets from the GitHub release into assets/.

Usage: python3 tools/fetch_assets.py [path/to/already-downloaded.tar.gz]
Falls back to the GitHub CLI (gh) while the repository is private. Standard library only."""
import hashlib, os, pathlib, shutil, subprocess, sys, tarfile, tempfile, urllib.error, urllib.request

REPO, TAG = "web3-ai-game/kilnheart", "assets-v1"
NAME = "kilnheart-assets-v1.tar.gz"
SHA256 = "ea04ca1dc3fa47baf15f1adb959f147d6b9f66dc36b964a819d806b2e5938a48"
ROOT = pathlib.Path(__file__).resolve().parents[1]


def download(out):
    url = f"https://github.com/{REPO}/releases/download/{TAG}/{NAME}"
    try:
        with urllib.request.urlopen(url, timeout=60) as r, open(out, "wb") as f:
            total, done = int(r.headers.get("Content-Length") or 0), 0
            while chunk := r.read(1 << 20):
                f.write(chunk); done += len(chunk)
                if sys.stdout.isatty() and total: print(f"\r{done >> 20} / {total >> 20} MB", end="", flush=True)
        print()
        return
    except urllib.error.HTTPError as e:
        if e.code != 404: sys.exit(f"Download failed: HTTP {e.code}")
    except OSError as e:
        sys.exit(f"Download failed: {e}")
    if not shutil.which("gh"): sys.exit("The release is not public. Install the GitHub CLI, run `gh auth login`, then try again.")
    print("Not public, downloading with the GitHub CLI...", flush=True)
    if subprocess.run(["gh", "release", "download", TAG, "-R", REPO, "-p", NAME, "-O", str(out), "--clobber"]).returncode: sys.exit("Download failed.")


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20): h.update(chunk)
    return h.hexdigest()


def main():
    if (ROOT / "assets").exists(): sys.exit("assets/ already exists. Move it away first if you want a fresh copy.")
    with tempfile.TemporaryDirectory(dir=ROOT, prefix=".assets-") as tmp:
        tmp = pathlib.Path(tmp); pack = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else tmp / NAME
        if len(sys.argv) < 2: print(f"Downloading {NAME}", flush=True); download(pack)
        if digest(pack) != SHA256: sys.exit("Checksum mismatch, nothing was installed.")
        with tarfile.open(pack) as t:
            for m in t:                       # only plain files and folders under assets/
                p = pathlib.PurePosixPath(m.name)
                if not (m.isfile() or m.isdir()) or p.is_absolute() or ".." in p.parts or p.parts[:1] != ("assets",): sys.exit(f"Unexpected entry in archive: {m.name}")
                if m.isdir(): (tmp / "out" / p).mkdir(parents=True, exist_ok=True); continue
                to = tmp / "out" / p; to.parent.mkdir(parents=True, exist_ok=True)
                with t.extractfile(m) as src, open(to, "wb") as dst: shutil.copyfileobj(src, dst)
        os.replace(tmp / "out" / "assets", ROOT / "assets")
    print("Assets installed in assets/")


if __name__ == "__main__": main()
