#!/usr/bin/env python3
"""Check that the Nexus repo is in a releasable state before a tag is pushed.

ERRORS reproduce, locally and for free, the exact `Validate version metadata`
guard and built-artifact size gate in .github/workflows/release.yml:

  1. package.json version is a bare X.Y.Z
  2. manifest.json version equals it
  3. versions.json has an entry keyed by it
  4. with --tag: the tag equals it and is itself a bare X.Y.Z (the workflow's
     tag filter has no `v` prefix, and a non-matching tag fires nothing at all)
  5. schemas/manifest.json points at CLI and MCP artifacts for that version
  6. built plugin assets exist and fit scripts/release-size-budget.json

A non-zero exit here is a release that would have failed after the tag existed.

WARNINGS are drift the workflow tolerates but that still ships wrong: a stale
lockfile version, a versions.json entry whose minAppVersion disagrees with the
manifest, a missing or under-written changelog entry, hand-reformatted version
files, and a workflow trigger that no longer matches what this check assumes.

Stdlib only. Does not need node_modules and changes nothing. Reads git history
(read-only, `git tag` and `git log`) for the changelog-coverage warning only,
and skips that one check when git is unavailable or the tag range cannot be
resolved.

Usage:
  python3 check_release_ready.py                 # check the working tree as-is
  python3 check_release_ready.py --tag 5.9.1     # also check the tag you will push
  python3 check_release_ready.py --repo /path/to/nexus --strict

Exit 0 when clean, 1 when an error is found (or --strict and any warning),
2 on usage error.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

SEMVER = re.compile(r"^\d+\.\d+\.\d+$")
ISSUE_REF = re.compile(r"#(\d+)")
WORKFLOW = Path(".github") / "workflows" / "release.yml"


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, where: str, message: str) -> None:
        self.errors.append(f"{where}: {message}")

    def warn(self, where: str, message: str) -> None:
        self.warnings.append(f"{where}: {message}")


def find_repo_root(start: Path) -> Path | None:
    """Nearest ancestor holding both package.json and manifest.json."""
    for candidate in [start, *start.parents]:
        if (candidate / "package.json").is_file() and (candidate / "manifest.json").is_file():
            return candidate
    return None


def locate(path: Path, needle: str) -> str:
    """Return 'file:line' for the first line containing needle, else 'file'."""
    rel = path.name
    try:
        for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if needle in line:
                return f"{rel}:{i}"
    except OSError:
        pass
    return rel


def load_json(path: Path, report: Report) -> dict | None:
    if not path.is_file():
        report.error(path.name, "file is missing")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        report.error(path.name, f"cannot be parsed: {exc}")
        return None


def check_versions(root: Path, tag: str | None, report: Report) -> str | None:
    pkg = load_json(root / "package.json", report)
    manifest = load_json(root / "manifest.json", report)
    versions = load_json(root / "versions.json", report)
    if pkg is None or manifest is None or versions is None:
        return None

    version = str(pkg.get("version", ""))
    where_pkg = locate(root / "package.json", '"version"')
    if not SEMVER.match(version):
        report.error(where_pkg, f"version {version!r} is not a bare X.Y.Z")
        return None

    manifest_version = str(manifest.get("version", ""))
    if manifest_version != version:
        report.error(
            locate(root / "manifest.json", '"version"'),
            f"version {manifest_version!r} != package.json {version!r} "
            "-- the workflow guard rejects this",
        )

    if version not in versions:
        report.error(
            "versions.json",
            f"no entry for {version!r} -- the workflow guard rejects this. "
            "Bump with `npm version <bump> --no-git-tag-version`, which runs "
            "version-bump.mjs and writes the entry",
        )
    else:
        min_app = str(manifest.get("minAppVersion", ""))
        recorded = str(versions[version])
        if min_app and recorded != min_app:
            report.warn(
                locate(root / "versions.json", f'"{version}"'),
                f"maps to {recorded!r} but manifest.json minAppVersion is "
                f"{min_app!r}; the workflow does not check this",
            )

    if tag is not None:
        if not SEMVER.match(tag):
            report.error(
                "tag",
                f"{tag!r} is not a bare X.Y.Z -- the workflow's tag filter will "
                "not match it and nothing will run, silently",
            )
        elif tag != version:
            report.error("tag", f"{tag!r} != package.json version {version!r}")

    return version


def check_lockfile(root: Path, version: str, report: Report) -> None:
    lock_path = root / "package-lock.json"
    if not lock_path.is_file():
        report.warn("package-lock.json", "missing; the workflow runs `npm ci`, which requires it")
        return
    lock = load_json(lock_path, report)
    if lock is None:
        return
    root_pkg = lock.get("packages", {}).get("", {})
    stale = {str(lock.get("version", "")), str(root_pkg.get("version", ""))} - {version}
    if stale:
        report.warn(
            locate(lock_path, '"version"'),
            f"records {', '.join(sorted(repr(s) for s in stale))} but package.json "
            f"is {version!r}; `npm ci` tolerates this, but it is the signature of a "
            "hand-edited bump -- `npm version` keeps them together",
        )


def check_schema_catalog(root: Path, version: str, report: Report) -> None:
    manifest_path = root / "schemas" / "manifest.json"
    manifest = load_json(manifest_path, report)
    if manifest is None:
        return
    if manifest.get("latest") != version:
        report.error(
            "schemas/manifest.json",
            f"latest {manifest.get('latest')!r} != package.json {version!r}; "
            "run `npm run schemas:release`",
        )
    entry = manifest.get("versions", {}).get(version)
    if not isinstance(entry, dict):
        report.error("schemas/manifest.json", f"has no release entry for {version!r}")
        return
    for kind in ("cli", "mcp"):
        relative = entry.get(kind)
        if not isinstance(relative, str) or not relative:
            report.error("schemas/manifest.json", f"{version!r} has no {kind} artifact path")
            continue
        artifact_path = root / "schemas" / relative
        artifact = load_json(artifact_path, report)
        if artifact is not None and artifact.get("nexusVersion") != version:
            report.error(
                str(artifact_path.relative_to(root)),
                f"nexusVersion {artifact.get('nexusVersion')!r} != {version!r}",
            )


def check_changelog(root: Path, version: str, report: Report) -> None:
    changelog = root / "docs" / "changelog.md"
    if not changelog.is_file():
        report.warn("docs/changelog.md", "not found; skipping the changelog check")
        return
    text = changelog.read_text(encoding="utf-8")
    if f"**v{version}**" not in text and version not in text:
        report.warn(
            "docs/changelog.md",
            f"no entry mentioning {version}; the release ships without a curated "
            "changelog entry",
        )
        return
    check_changelog_coverage(root, version, text, report)


def git(root: Path, *args: str) -> str | None:
    """Run a read-only git command, or return None if git cannot answer."""
    try:
        done = subprocess.run(
            ("git", *args),
            cwd=root,
            capture_output=True,
            text=True,
            timeout=20,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 else None


def previous_release_tag(root: Path, version: str) -> str | None:
    """The highest bare-semver tag below `version`. Bare only: a `v`-prefixed tag
    never triggered a release, so it never bounded one."""
    out = git(root, "tag", "--list")
    if out is None:
        return None
    def key(tag: str) -> tuple[int, int, int]:
        return tuple(int(p) for p in tag.split("."))  # type: ignore[return-value]
    if not SEMVER.match(version):
        return None
    older = [t for t in out.split() if SEMVER.match(t) and key(t) < key(version)]
    return max(older, key=key) if older else None


def changelog_entry(text: str, version: str) -> str | None:
    """The one version block, from its `**vX.Y.Z**` heading to the next block."""
    start = text.find(f"**v{version}**")
    if start == -1:
        return None
    rest = text[start + 1 :]
    end = min(
        (i for i in (rest.find("\n---\n"), rest.find("\n**v")) if i != -1),
        default=-1,
    )
    return rest if end == -1 else rest[:end]


def check_changelog_coverage(root: Path, version: str, text: str, report: Report) -> None:
    """Warn about PRs and issues merged since the last release that the new
    changelog entry never mentions.

    A pre-existing "Unreleased" entry is the trap: it is written when the first
    feature lands and then read as finished, so everything merged after it ships
    undocumented. Not every merge earns a bullet -- CI, build and internal work
    legitimately have none -- so this is a warning to triage, never an error."""
    entry = changelog_entry(text, version)
    if entry is None:
        return
    previous = previous_release_tag(root, version)
    if previous is None:
        return
    log = git(root, "log", "--no-merges", "--format=%s%n%b", f"{previous}..HEAD")
    if log is None:
        return
    merged = {m for m in ISSUE_REF.findall(log)}
    # A body that cites an older PR ("reverses part of #410") is not new work:
    # drop references whose own squash commit already shipped in a release.
    shipped_log = git(root, "log", "--no-merges", "--format=%s", previous)
    shipped = set(ISSUE_REF.findall(shipped_log)) if shipped_log else set()
    documented = set(ISSUE_REF.findall(entry))
    missing = sorted(merged - documented - shipped, key=int)
    if missing:
        report.warn(
            "docs/changelog.md",
            f"the v{version} entry never mentions "
            + ", ".join(f"#{n}" for n in missing)
            + f", merged since {previous}; confirm each is internal rather than an "
            "undocumented user-facing change",
        )


def check_formatting(root: Path, report: Report) -> None:
    """versions.json is written tab-indented by version-bump.mjs. Space
    indentation there means someone edited it by hand.

    manifest.json is deliberately NOT checked: version-bump.mjs rewrites it with
    2-space indentation regardless of what it had, so its indentation says
    nothing about how the bump was done."""
    path = root / "versions.json"
    if not path.is_file():
        return
    lines = [ln for ln in path.read_text(encoding="utf-8").splitlines()[1:] if ln.strip()]
    indented = [ln for ln in lines if ln[:1] in (" ", "\t")]
    if indented and not any(ln.startswith("\t") for ln in indented):
        report.warn(
            "versions.json",
            "is not tab-indented; version-bump.mjs writes tabs, so this file was "
            "probably hand-edited",
        )


def check_workflow(root: Path, report: Report) -> None:
    """Confirm this script's core assumption still holds: the release trigger is
    a bare version tag. If the workflow changes, this warns instead of quietly
    validating against a rule that no longer exists."""
    path = root / WORKFLOW
    if not path.is_file():
        report.warn(str(WORKFLOW), "not found; cannot confirm the release trigger")
        return
    lines = path.read_text(encoding="utf-8").splitlines()
    patterns: list[str] = []
    in_tags = False
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("tags:"):
            in_tags = True
            continue
        if in_tags:
            if stripped.startswith("- "):
                patterns.append(stripped[2:].strip().strip("'\""))
                continue
            if stripped:
                break
    if not patterns:
        report.warn(str(WORKFLOW), "no `tags:` trigger patterns found; the release may not be tag-driven any more")
        return
    if all(p.startswith("v") for p in patterns):
        report.warn(
            str(WORKFLOW),
            f"trigger patterns {patterns} all expect a `v` prefix -- this skill "
            "assumes bare X.Y.Z tags and is out of date",
        )


def check_release_size(root: Path, report: Report) -> None:
    """Use the same byte budget as the Node build and hosted release gates."""
    budget = load_json(root / "scripts" / "release-size-budget.json", report)
    if budget is None:
        return
    limit = budget.get("maxBytes")
    assets = budget.get("assets")
    if (type(limit) is not int or limit <= 0 or not isinstance(assets, list)
            or not assets or any(not isinstance(name, str) or Path(name).name != name for name in assets)):
        report.error("scripts/release-size-budget.json", "invalid byte limit or asset list")
        return
    for name in assets:
        asset = root / name
        try:
            if not asset.is_file():
                report.error(name, "built asset is missing; run the production build before tagging")
                continue
            size = asset.stat().st_size
            if size == 0:
                report.error(name, "built asset is empty")
            elif size > limit:
                report.error(name, f"{size} bytes exceeds the {limit}-byte release limit")
        except OSError as exc:
            report.error(name, f"cannot inspect built asset: {exc}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "--repo",
        default=".",
        help="path inside the Nexus repo (default: cwd); the root is found by walking up",
    )
    parser.add_argument("--tag", help="the tag you intend to push, e.g. 5.9.1")
    parser.add_argument(
        "--strict", action="store_true", help="treat warnings as errors"
    )
    args = parser.parse_args()

    start = Path(args.repo).resolve()
    if not start.is_dir():
        print(f"error: not a directory: {start}", file=sys.stderr)
        return 2
    root = find_repo_root(start)
    if root is None:
        print(
            f"error: no repo root above {start} (looked for package.json + manifest.json)",
            file=sys.stderr,
        )
        return 2

    report = Report()
    version = check_versions(root, args.tag, report)
    if version:
        check_lockfile(root, version, report)
        check_schema_catalog(root, version, report)
        check_changelog(root, version, report)
    check_formatting(root, report)
    check_workflow(root, report)
    check_release_size(root, report)

    for w in report.warnings:
        print(f"WARN  {w}")
    for e in report.errors:
        print(f"ERROR {e}")

    failed = bool(report.errors) or (args.strict and bool(report.warnings))
    summary = f"{len(report.errors)} error(s), {len(report.warnings)} warning(s)"
    if failed:
        print(f"\nNOT READY: {summary}")
        print("Fix these before tagging. Recovery after a bad tag: protocols/recover.md")
        return 1

    print(f"\nREADY: {summary}" + (f" -- tag {args.tag} will pass the workflow guard" if args.tag else ""))
    print(
        "\nNEXT: a clean check is not a release. Commit and push main, then push "
        "the bare tag:\n"
        f"  git tag {args.tag or 'X.Y.Z'} && git push origin {args.tag or 'X.Y.Z'}\n"
        "Then verify the run and the published assets: protocols/cut-release.md step 12"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
