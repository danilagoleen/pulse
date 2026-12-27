#!/usr/bin/env python3
import argparse
import csv
import shlex
import subprocess
import time
from pathlib import Path
from typing import List, Tuple


DEFAULT_STEPS = [
    ("test", "npm test"),
    ("build", "npm run build"),
    ("verify", "python3 scripts/verify_jepa_artifacts.py"),
    ("bench_offline", "npm run bench:scale:ab:offline"),
]


def parse_step(raw: str) -> Tuple[str, str]:
    if "::" not in raw:
        raise ValueError(f"Invalid step format '{raw}', expected name::command")
    name, command = raw.split("::", 1)
    name = name.strip()
    command = command.strip()
    if not name or not command:
        raise ValueError(f"Invalid step format '{raw}', expected name::command")
    return name, command


def run_step(command: str, cwd: Path) -> Tuple[int, float]:
    start = time.monotonic()
    completed = subprocess.run(command, shell=True, cwd=str(cwd))
    duration = time.monotonic() - start
    return completed.returncode, duration


def write_csv(path: Path, rows: List[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(
            fh,
            fieldnames=["step", "command", "status", "exit_code", "duration_sec"],
        )
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def write_md(path: Path, rows: List[dict], overall_status: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "# One-Shot Quality Gate Report",
        "",
        f"overall_status: {overall_status}",
        "",
        "step | status | exit_code | duration_sec | command",
        "---|---|---:|---:|---",
    ]
    for row in rows:
        lines.append(
            f"{row['step']} | {row['status']} | {row['exit_code']} | {row['duration_sec']} | `{row['command']}`"
        )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Run one-shot quality gate and generate md/csv reports")
    parser.add_argument(
        "--step",
        action="append",
        default=[],
        help="Custom step in format name::command. If omitted, default gate steps are used.",
    )
    parser.add_argument(
        "--report-md",
        default=str(repo_root / "data/processed/quality_gate_report.md"),
    )
    parser.add_argument(
        "--report-csv",
        default=str(repo_root / "data/processed/quality_gate_report.csv"),
    )
    args = parser.parse_args()

    steps: List[Tuple[str, str]]
    if args.step:
        steps = [parse_step(raw) for raw in args.step]
    else:
        steps = DEFAULT_STEPS

    rows: List[dict] = []
    has_failure = False
    for name, command in steps:
        print(f"[gate] running: {name} -> {command}")
        code, duration = run_step(command, repo_root)
        status = "pass" if code == 0 else "fail"
        if code != 0:
            has_failure = True
        rows.append(
            {
                "step": name,
                "command": command,
                "status": status,
                "exit_code": code,
                "duration_sec": f"{duration:.2f}",
            }
        )

    overall_status = "fail" if has_failure else "pass"
    md_path = Path(args.report_md)
    csv_path = Path(args.report_csv)
    write_md(md_path, rows, overall_status)
    write_csv(csv_path, rows)

    print(f"report_md={md_path}")
    print(f"report_csv={csv_path}")
    print(f"overall_status={overall_status}")
    return 1 if has_failure else 0


if __name__ == "__main__":
    raise SystemExit(main())
