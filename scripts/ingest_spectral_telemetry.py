#!/usr/bin/env python3
import argparse
import csv
import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Dict, List


def parse_line(line: str) -> Dict:
    try:
        return json.loads(line)
    except json.JSONDecodeError:
        return {}


def load_events(path: Path) -> List[Dict]:
    if not path.exists():
        return []
    events = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            parsed = parse_line(line)
            if parsed:
                events.append(parsed)
    return events


def build_reports(events: List[Dict]) -> Dict[str, Counter]:
    event_counter = Counter()
    top_scale_counter = Counter()
    key_counter = Counter()
    source_counter = Counter()
    for event in events:
        event_name = event.get("event") or "unknown"
        event_counter[event_name] += 1
        source_counter[event.get("source") or "unknown"] += 1
        for scale in event.get("top_scales") or []:
            top_scale_counter[scale] += 1
        if event.get("key"):
            key_counter[event["key"]] += 1
    return {
        "event": event_counter,
        "top_scales": top_scale_counter,
        "key": key_counter,
        "source": source_counter,
    }


def write_md(path: Path, summary: Dict[str, Counter], total: int, status: str) -> None:
    lines = [
        "# Spectral Telemetry Ingestion Report",
        "",
        f"generated_at: {datetime.utcnow().isoformat()}Z",
        f"status: {status}",
        f"total_events: {total}",
        "",
        "## Event counts",
        "event | count",
        "---|---:",
    ]
    for event, count in summary["event"].most_common():
        lines.append(f"{event} | {count}")
    lines += ["", "## Top scales", "scale | count", "---|---:"]
    for scale, count in summary["top_scales"].most_common(5):
        lines.append(f"{scale} | {count}")
    lines += ["", "## Key histogram", "key | count", "---|---:"]
    for key, count in summary["key"].most_common():
        lines.append(f"{key} | {count}")
    lines += ["", "## Sources", "source | count", "---|---:"]
    for source, count in summary["source"].most_common():
        lines.append(f"{source} | {count}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_csv(path: Path, summary: Dict[str, Counter], total: int, status: str) -> None:
    rows = []
    for label in ["event", "top_scales", "key", "source"]:
        for name, count in summary[label].items():
            rows.append({
                "group": label,
                "label": name,
                "count": count,
            })
    fieldnames = ["group", "label", "count"]
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Aggregate pulse spectral telemetry JSONL")
    parser.add_argument(
        "--input",
        default=str(repo_root / "data/processed/pulse_spectral_telemetry.jsonl"),
    )
    parser.add_argument(
        "--md",
        default=str(repo_root / "data/processed/spectral_ingestion_report.md"),
    )
    parser.add_argument(
        "--csv",
        default=str(repo_root / "data/processed/spectral_ingestion_report.csv"),
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    events = load_events(input_path)
    summary = build_reports(events)
    status = "pass" if events else "empty"
    write_md(Path(args.md), summary, len(events), status)
    write_csv(Path(args.csv), summary, len(events), status)

    print(f"input={input_path}")
    print(f"events={len(events)}")
    print(f"md={args.md}")
    print(f"csv={args.csv}")
    print(f"status={status}")
    return 0 if events or input_path.exists() else 0


if __name__ == "__main__":
    raise SystemExit(main())
