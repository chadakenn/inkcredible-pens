#!/usr/bin/env python3
"""Publish only successful signed main-branch GitHub Actions builds."""
import grp
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

REPO = "chadakenn/InkcredibleStoreManager"
WORKFLOW = ".github/workflows/release.yml"
ARTIFACT = "InkcredibleStoreManager-signed-release"
DEST = Path("/var/lib/inkcredible/android-releases")
MAX_SIZE = 100 * 1024 * 1024


def gh(args, timeout=40):
    result = subprocess.run(["gh", *args], capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError("GitHub request failed (exit %d)" % result.returncode)
    return result.stdout


def validate_manifest(m):
    if not isinstance(m, dict):
        raise ValueError("invalid manifest")
    code, name, sha, size = (m.get(k) for k in ("versionCode", "versionName", "sha256", "sizeBytes"))
    if (type(code) is not int or not 1 <= code <= 2100000000
            or not isinstance(name, str) or not re.fullmatch(r"\d+\.\d+\.\d+(?:-[a-z0-9.]+)?", name)
            or not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{64}", sha)
            or type(size) is not int or not 1 <= size <= MAX_SIZE):
        raise ValueError("invalid manifest")
    return code, name, sha, size


def version_from_gradle(source):
    codes = re.findall(r"\bversionCode\s*=\s*(\d+)", source)
    names = re.findall(r'\bversionName\s*=\s*"([^"]+)"', source)
    if len(codes) != 1 or len(names) != 1:
        raise ValueError("cannot determine source version")
    return int(codes[0]), names[0]


def trusted_run(run):
    return (run.get("conclusion") == "success" and run.get("status") == "completed"
            and run.get("head_branch") == "main"
            and run.get("event") in ("push", "workflow_dispatch")
            and run.get("path") == WORKFLOW
            and (run.get("head_repository") or {}).get("full_name", "").lower() == REPO.lower()
            and isinstance(run.get("head_sha"), str)
            and re.fullmatch(r"[a-f0-9]{40}", run["head_sha"])
            and type(run.get("id")) is int and run["id"] > 0)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def read_manifest(path):
    if not path.is_file() or path.is_symlink() or path.stat().st_size > 16384:
        raise ValueError("missing or invalid manifest file")
    m = json.loads(path.read_text())
    validate_manifest(m)
    return m


def atomic_write(dest, data, gid):
    fd, name = tempfile.mkstemp(prefix=".mobile-", dir=dest.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fchown(f.fileno(), os.geteuid(), gid)
            os.fchmod(f.fileno(), 0o640)
            os.fsync(f.fileno())
        os.replace(name, dest)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def publish_bundle(bundle, dest, expected, gid):
    m = read_manifest(bundle / "latest.json")
    code, name, sha, size = validate_manifest(m)
    if (code, name) != expected:
        raise ValueError("artifact does not match signed source version")
    apk_name = f"inkcredible-{code}-{sha}.apk"
    apk = bundle / apk_name
    if apk.is_symlink() or not apk.is_file() or apk.stat().st_size != size or digest(apk) != sha:
        raise ValueError("APK checksum/size mismatch")
    latest = dest / "latest.json"
    if latest.exists():
        previous = read_manifest(latest)
        old_code, _, old_sha, _ = validate_manifest(previous)
        if code < old_code or (code == old_code and sha != old_sha):
            raise ValueError("refusing rollback or replacement of an existing version")
        if code == old_code:
            return False
    final = dest / apk_name
    if final.exists() and (final.is_symlink() or not final.is_file()
                           or final.stat().st_size != size or digest(final) != sha):
        raise ValueError("existing immutable APK mismatch")
    if not final.exists():
        data = apk.read_bytes()
        if len(data) != size or hashlib.sha256(data).hexdigest() != sha:
            raise ValueError("APK changed during read")
        atomic_write(final, data, gid)
    manifest = dict(versionCode=code, versionName=name, sha256=sha, sizeBytes=size,
                    notes=m.get("notes", "")[:2000] if isinstance(m.get("notes"), str) else "")
    atomic_write(latest, (json.dumps(manifest, indent=2) + "\n").encode(), gid)
    return True


def main():
    # The existing authenticated update endpoint must already be configured.
    env_path = Path(os.environ.get("INKCREDIBLE_ROOT", "/opt/inkcredible-pens")) / ".env"
    if not env_path.is_file() or f"INKCREDIBLE_ANDROID_RELEASE_DIR={DEST}" not in env_path.read_text().splitlines():
        print("[mobile-release] update directory not configured; skipping")
        return
    if not DEST.is_dir() or DEST.is_symlink():
        raise ValueError("update directory not provisioned")
    old = read_manifest(DEST / "latest.json")
    current_code = validate_manifest(old)[0]
    result = json.loads(gh(["api", "--method", "GET",
        f"repos/{REPO}/actions/workflows/release.yml/runs",
        "-f", "branch=main", "-f", "status=success", "-f", "per_page=10"]))
    candidates = [run for run in result.get("workflow_runs", []) if trusted_run(run)]
    if not candidates:
        raise RuntimeError("no trusted successful signing workflow found")
    run = candidates[0]
    source = gh(["api", "-H", "Accept: application/vnd.github.raw+json",
                 f"repos/{REPO}/contents/app/build.gradle.kts?ref={run['head_sha']}"])
    expected = version_from_gradle(source)
    if expected[0] <= current_code:
        print(f"[mobile-release] already current at {old['versionName']}")
        return
    with tempfile.TemporaryDirectory(prefix="inkcredible-mobile-") as work:
        gh(["run", "download", str(run["id"]), "--repo", REPO,
            "--name", ARTIFACT, "--dir", work], timeout=180)
        bundle = Path(work) / "update-bundle"
        if bundle.is_symlink() or not bundle.is_dir():
            raise ValueError("invalid update bundle")
        if publish_bundle(bundle, DEST, expected, grp.getgrnam("inkcredible").gr_gid):
            print(f"[mobile-release] published {expected[1]} (run {run['id']})")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Do not print GitHub credentials, raw provider output or .env.
        print(f"[mobile-release] failed safely: {type(exc).__name__}: {str(exc) if isinstance(exc, (ValueError, RuntimeError)) and not isinstance(exc, json.JSONDecodeError) else 'check local configuration'}", file=sys.stderr)
        sys.exit(1)
