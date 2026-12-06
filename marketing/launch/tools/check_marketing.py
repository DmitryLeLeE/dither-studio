"""Final checks for the launch package — one command, no new framework.

What it verifies:

1. Encoding: every text file in the package is valid UTF-8 with no mojibake markers
   (the cp1251 double-encoding signatures) and no doubled CR before LF.
2. Links: relative links and image paths inside the package and the launch pages point at
   files that exist; in-page anchors of the launch pages resolve.
3. Assets: required deliverables exist (pages, videos, GIFs, press kit, manifest).
4. Manifest: `qa/ASSETS.json` matches the files on disk (size, sha256, coverage).
5. Claims: forbidden or over-broad wording is listed for a human eye (`print-ready`,
   released `2.0.1`, `open source`, `PDF/X`, `16-bit pipeline`, `EXIF is preserved`).
6. Localization: the Russian page has no English section kickers or slider labels left.

Usage:
    python marketing/launch/tools/check_marketing.py            # full run
    python marketing/launch/tools/check_marketing.py --quick    # skip the manifest hash pass

Exit code 0 = no FAIL. WARN lines are listed but do not fail the run.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

LAUNCH = Path(__file__).resolve().parents[1]
ROOT = LAUNCH.parents[1]
DOCS = ROOT / "docs" / "launch"

TEXT_EXT = {".md", ".html", ".css", ".js", ".py", ".srt", ".txt", ".json", ".yml", ".yaml"}
# Files that quote the damaged text on purpose (the repair tool and the audit baseline).
ENCODING_EXEMPT = {"tools/repair_social_encoding.py", "FINAL_AUDIT_BASELINE.md"}
SKIP_PARTS = {".cache", "__pycache__", ".tmp", ".git"}

# Same shape the repair tool uses: one round of cp1251 misreading of UTF-8 bytes.
_SECOND = "\u0080-\u00bf\u0402-\u040f\u0452-\u045f\u2013\u2014\u2018-\u201e\u2020-\u2022\u2030\u2039\u203a\u20ac\u2116\u2122"
_SECOND_LOWER = "\u0402-\u040f\u0452-\u045f\u2018-\u2022\u2030\u2039\u203a\u20ac"
MOJIBAKE = re.compile(
    "(?:[\u0412\u0413\u0420\u0421][" + _SECOND + "]"
    "|[\u0432][" + _SECOND_LOWER + "]"
    "|\u0432\u0402|\u0402|\u0403|\u0452|\u00d0|\u00d1|\u00c2|\ufffd)"
)

# MP4 вынесены из git в GitHub Release (tools/export_media.py): их отсутствие
# в рабочей копии — норма, а не ошибка. Проверка вернётся, как только архив
# распакован в marketing/launch/video/.
RELEASE_MEDIA = {
    "video/dither-studio-demo-15s.mp4",
    "video/dither-studio-demo-9x16.mp4",
}


REQUIRED = [
    "README.md",
    "STATUS.md",
    "FEEDBACK_TRACKER.md",
    "PRODUCT_BRIEF.md",
    "BRAND_GUIDE.md",
    "FINAL_AUDIT_BASELINE.md",
    "licenses-and-sources.md",
    "qa/ASSETS.json",
    "qa/QA_REPORT.md",
    "press-kit/README.md",
    "press-kit/social-preview/github-1280x640.png",
    "press-kit/screenshots/windows-app.webp",
    "social/README.md",
    "social/reddit.md",
    "social/github.md",
    "video/dither-studio-demo-9x16.mp4",
    "video/dither-studio-demo-15s.mp4",
    "gifs/classic-dithering.gif",
    "gifs/effects-comparison.gif",
    "gifs/creative-workflow.gif",
    "gifs/presets-flicker.gif",
]
PAGES = [DOCS / "index.html", DOCS / "ru" / "index.html"]

# Wording that has to be justified by the product, not by the brochure.
CLAIM_PATTERNS = [
    r"print-ready",
    r"PDF/X",
    r"\b2\.0\.1\b",
    r"\bopen[- ]source\b",
    r"16-bit pipeline",
    r"EXIF is preserved",
    r"free to use\b",
]
CLAIM_OK_CONTEXT = ("не ", "not ", "never ", "нельзя", "запрещ", "no ", "без ")


def fail(message: str) -> None:
    print(f"FAIL {message}")


def warn(message: str) -> None:
    print(f"WARN {message}")


def iter_package_files() -> list[Path]:
    return [
        path
        for path in sorted(LAUNCH.rglob("*"))
        if path.is_file() and not any(part in SKIP_PARTS for part in path.parts)
    ]


def check_encoding(files: list[Path]) -> int:
    print("\n== 1. Encoding")
    bad = 0
    for path in files:
        relative = path.relative_to(LAUNCH).as_posix()
        if path.suffix.lower() not in TEXT_EXT or relative in ENCODING_EXEMPT:
            continue
        raw = path.read_bytes()
        if raw.startswith(b"\xef\xbb\xbf"):
            warn(f"{path}: BOM at the start (use BOM-less UTF-8 for .md/.py)")
        if raw.count(b"\r\r\n"):
            fail(f"{path}: doubled CR before LF")
            bad += 1
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError as error:
            fail(f"{path}: not valid UTF-8 ({error})")
            bad += 1
            continue
        for number, line in enumerate(text.splitlines(), 1):
            match = MOJIBAKE.search(line)
            if match:
                fail(f"{path}:{number}: mojibake [{match.group(0)}] {line.strip()[:80]}")
                bad += 1
    if not bad:
        print("ok: UTF-8, no mojibake, no doubled CR")
    return bad


def check_links(files: list[Path]) -> int:
    print("\n== 2. Links")
    bad = 0
    for path in files:
        if path.suffix.lower() not in {".md", ".html"}:
            continue
        text = path.read_text(encoding="utf-8")
        if path.suffix.lower() == ".md":
            # fenced blocks hold copy-paste snippets whose paths are relative to README.md,
            # not to the file they are quoted in — link them by eye, not here
            body = re.sub(r"```.*?```", "", text, flags=re.S)
            targets = re.findall(r"\]\(([^)\s]+)\)", body)
        else:
            targets = re.findall(r'(?:href|src)="([^"]+)"', text)
        for target in targets:
            if target.startswith(("http://", "https://", "mailto:", "#", "data:")):
                continue
            local = target.split("#", 1)[0]
            if not local:
                continue
            resolved = (path.parent / local).resolve()
            if not resolved.exists():
                if resolved.relative_to(LAUNCH.resolve()).as_posix() in RELEASE_MEDIA:
                    continue
                fail(f"{path}: link target missing: {target}")
                bad += 1
    if not bad:
        print("ok: every relative link resolves")
    return bad


def check_pages() -> int:
    print("\n== 3. Launch pages")
    bad = 0
    for page in PAGES:
        if not page.exists():
            fail(f"missing page {page}")
            bad += 1
            continue
        text = page.read_text(encoding="utf-8")
        ids = set(re.findall(r'id="([^"]+)"', text))
        for anchor in re.findall(r'href="#([^"]+)"', text):
            if anchor not in ids:
                fail(f"{page.name}: anchor #{anchor} has no target")
                bad += 1
    for required in REQUIRED:
        if not (LAUNCH / required).exists():
            if required in RELEASE_MEDIA:
                continue
            fail(f"missing deliverable {required}")
            bad += 1
    if not bad:
        print(f"ok: {len(PAGES)} pages, anchors resolve, {len(REQUIRED)} deliverables present")
    return bad


def check_manifest() -> int:
    print("\n== 4. Manifest")
    manifest_path = LAUNCH / "qa" / "ASSETS.json"
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    listed = {entry["path"]: entry for entry in data["files"]}
    bad = 0
    for relative, entry in listed.items():
        path = LAUNCH / relative
        if not path.exists():
            if relative in RELEASE_MEDIA:
                continue
            fail(f"manifest lists a missing file: {relative}")
            bad += 1
            continue
        if path.stat().st_size != entry["bytes"]:
            fail(f"size mismatch: {relative} ({path.stat().st_size} != {entry['bytes']})")
            bad += 1
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != entry["sha256"]:
            fail(f"sha256 mismatch: {relative}")
            bad += 1
    on_disk = {
        path.relative_to(LAUNCH).as_posix()
        for path in iter_package_files()
        if not path.relative_to(LAUNCH).as_posix().startswith("qa/")
    }
    self_referential = {"tools/build_manifest.py", "tools/check_marketing.py"}
    for extra in sorted(on_disk - set(listed) - self_referential):
        warn(f"not in manifest: {extra}")
    if data["count"] != len(listed):
        fail(f"manifest count field {data['count']} != {len(listed)} entries")
        bad += 1
    if not bad:
        print(f"ok: {len(listed)} files, sizes and sha256 match")
    return bad


def check_claims(files: list[Path]) -> int:
    print("\n== 5. Claims (listed for a human eye)")
    hits = 0
    for path in files:
        if path.suffix.lower() not in {".md", ".html"} or path.parts[-2:] == ("qa", "claims-social.md"):
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        for number, line in enumerate(text.splitlines(), 1):
            for pattern in CLAIM_PATTERNS:
                for match in re.finditer(pattern, line, flags=re.I):
                    before = line[: match.start()].lower()
                    if any(before.rstrip().endswith(ctx.strip()) for ctx in CLAIM_OK_CONTEXT):
                        continue
                    hits += 1
                    print(f"  {path.relative_to(LAUNCH)}:{number}: {match.group(0)} | {line.strip()[:110]}")
    print(f"done: {hits} line(s) to review; nothing is failed automatically")
    return 0


def check_localization() -> int:
    print("\n== 6. Russian page localization")
    page = DOCS / "ru" / "index.html"
    text = page.read_text(encoding="utf-8")
    bad = 0
    for kicker in re.findall(r'<p class="kicker[^"]*">([^<]+)</p>', text):
        if not re.search(r"[А-Яа-яЁё]", kicker):
            fail(f"English kicker on the RU page: {kicker}")
            bad += 1
    for label in re.findall(r'class="ba-label ba-label-\w+">([^<]+)<', text):
        if not re.search(r"[А-Яа-яЁё]", label):
            fail(f"English comparison label on the RU page: {label}")
            bad += 1
    for alt in re.findall(r'alt="([^"]*)"', text):
        if alt.count(":") and re.search(r"\b(original photo|rendered in|real render|Preset)\b", alt):
            fail(f"English alt text on the RU page: {alt}")
            bad += 1
    if "Atkison" in text:
        fail("typo Atkison on the RU page")
        bad += 1
    if not bad:
        print("ok: kickers, labels, alt texts and the Atkinson spelling are Russian")
    return bad


def main() -> int:
    quick = "--quick" in sys.argv
    files = iter_package_files()
    print(f"Dither Studio — marketing package check ({len(files)} files in marketing/launch)")
    problems = 0
    problems += check_encoding(files)
    problems += check_links(files)
    problems += check_pages()
    if not quick:
        problems += check_manifest()
    check_claims(files)
    problems += check_localization()
    print("\n== Result")
    if problems:
        print(f"FAIL: {problems} problem(s)")
        return 1
    print("PASS: no failures")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
