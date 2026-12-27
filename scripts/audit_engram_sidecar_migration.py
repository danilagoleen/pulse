#!/usr/bin/env python3
import argparse
from pathlib import Path


RUNTIME_SURFACE = [
    ("src-tauri/src/lib.rs", "Command::new(\"python3\")"),
    ("src-tauri/src/lib.rs", "scripts/build_engram_profile.py"),
    ("src/App.tsx", 'invoke<EngramRebuildResult>("rebuild_engram_profile")'),
    ("package.json", '"jepa:engram:build": "python3 scripts/build_engram_profile.py"'),
]


def exists_snippet(repo_root: Path, rel_path: str, snippet: str) -> bool:
    path = repo_root / rel_path
    if not path.exists():
        return False
    text = path.read_text(encoding="utf-8")
    return snippet in text


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Audit ENGRAM python-sidecar migration readiness")
    parser.add_argument(
        "--audit-output",
        default=str(repo_root / "data/manifests/engram_sidecar_dependency_audit.md"),
    )
    parser.add_argument(
        "--checklist-output",
        default=str(repo_root / "data/manifests/engram_sidecar_readiness_checklist.md"),
    )
    args = parser.parse_args()

    findings = []
    matched = 0
    for rel_path, snippet in RUNTIME_SURFACE:
        ok = exists_snippet(repo_root, rel_path, snippet)
        findings.append((rel_path, snippet, ok))
        if ok:
            matched += 1

    status = "TRANSITIONAL"
    risk = "controlled"

    audit_lines = [
        "# ENGRAM Sidecar Dependency Audit",
        "",
        f"status: {status}",
        f"risk: {risk}",
        "",
        "## Runtime Surface",
        "path | snippet | detected",
        "---|---|---",
    ]
    for rel_path, snippet, ok in findings:
        audit_lines.append(f"{rel_path} | `{snippet}` | {'yes' if ok else 'no'}")

    audit_lines += [
        "",
        "## Summary",
        f"- matched_surface_entries: {matched}/{len(RUNTIME_SURFACE)}",
        "- note: python-sidecar remains active by design in transitional phase.",
    ]

    checklist_lines = [
        "# ENGRAM Sidecar-Free Readiness Checklist",
        "",
        "- [ ] JS/native rebuild implementation mirrors python formulas and rounding.",
        "- [ ] Runtime `rebuild_engram_profile` uses JS/native path as primary.",
        "- [ ] Python rebuild remains optional fallback behind explicit flag.",
        "- [ ] Packaged app rebuild works without python installed.",
        "- [ ] Parity report (python vs JS/native) has no material drift.",
        "- [ ] Integration tests cover sidecar-free runtime rebuild path.",
        "",
        "Current mode: transitional (python-sidecar), migration risk controlled.",
    ]

    audit_path = Path(args.audit_output)
    audit_path.parent.mkdir(parents=True, exist_ok=True)
    audit_path.write_text("\n".join(audit_lines) + "\n", encoding="utf-8")

    checklist_path = Path(args.checklist_output)
    checklist_path.parent.mkdir(parents=True, exist_ok=True)
    checklist_path.write_text("\n".join(checklist_lines) + "\n", encoding="utf-8")

    print(f"audit={audit_path}")
    print(f"checklist={checklist_path}")
    print(f"status={status}")
    print(f"risk={risk}")
    print(f"matched_surface_entries={matched}/{len(RUNTIME_SURFACE)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
