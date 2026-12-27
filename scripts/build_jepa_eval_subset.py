#!/usr/bin/env python3
import argparse
import json
import random
from collections import defaultdict, Counter
from pathlib import Path
from typing import Dict, List, Tuple


def load_jsonl(path: Path) -> List[Dict]:
    rows: List[Dict] = []
    if not path.exists():
        return rows
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return rows


def write_jsonl(path: Path, rows: List[Dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=True) + "\n")


def stratified_subset(rows: List[Dict], target_size: int, seed: int) -> List[Dict]:
    if not rows:
        return []

    total = len(rows)
    if total <= target_size:
        return rows[:]

    groups: Dict[Tuple[str, str, str], List[Dict]] = defaultdict(list)
    for r in rows:
        key = (str(r.get("dataset", "unknown")), str(r.get("split", "unknown")), str(r.get("label_quality", "unknown")))
        groups[key].append(r)

    random_gen = random.Random(seed)
    for g in groups.values():
        random_gen.shuffle(g)

    target = min(target_size, total)
    exact = {k: (len(v) / total) * target for k, v in groups.items()}
    base = {k: int(exact[k]) for k in groups}

    used = sum(base.values())
    remainders = sorted(((exact[k] - base[k], k) for k in groups), reverse=True)
    idx = 0
    while used < target and idx < len(remainders):
        _, k = remainders[idx]
        if base[k] < len(groups[k]):
            base[k] += 1
            used += 1
        idx += 1

    if used < target:
        for k in groups:
            if used >= target:
                break
            spare = len(groups[k]) - base[k]
            if spare > 0:
                take = min(spare, target - used)
                base[k] += take
                used += take

    subset: List[Dict] = []
    for k, rows_k in groups.items():
        subset.extend(rows_k[: base[k]])

    random_gen.shuffle(subset)
    return subset[:target]


def write_scale_ab_report(path: Path, training_rows: List[Dict], subset_rows: List[Dict]) -> None:
    def summarize(rows: List[Dict]) -> Dict[str, int]:
        a = sum(1 for r in rows if r.get("scale_ref") is not None)
        b = len(rows) - a
        return {"A_scale_known": a, "B_scale_missing": b}

    train_summary = summarize(training_rows)
    subset_summary = summarize(subset_rows)
    by_dataset_train = Counter(r.get("dataset", "unknown") for r in training_rows if r.get("scale_ref") is not None)
    by_dataset_subset = Counter(r.get("dataset", "unknown") for r in subset_rows if r.get("scale_ref") is not None)

    lines = [
        "# Scale A/B Report",
        "",
        "A = scale_ref is present",
        "B = scale_ref is missing",
        "",
        "scope | A_scale_known | B_scale_missing | total",
        "---|---:|---:|---:",
        f"training_manifest | {train_summary['A_scale_known']} | {train_summary['B_scale_missing']} | {len(training_rows)}",
        f"eval_subset | {subset_summary['A_scale_known']} | {subset_summary['B_scale_missing']} | {len(subset_rows)}",
        "",
        "## Scale-known By Dataset (training)",
        "dataset | A_rows",
        "---|---:",
    ]

    for ds, cnt in sorted(by_dataset_train.items()):
        lines.append(f"{ds} | {cnt}")

    lines += ["", "## Scale-known By Dataset (eval subset)", "dataset | A_rows", "---|---:"]
    for ds, cnt in sorted(by_dataset_subset.items()):
        lines.append(f"{ds} | {cnt}")

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build fixed stratified eval subset for JEPA")
    parser.add_argument("--input", default=str(repo_root / "data/processed/jepa_training_manifest.jsonl"))
    parser.add_argument("--output", default=str(repo_root / "data/processed/jepa_eval_subset.jsonl"))
    parser.add_argument("--report", default=str(repo_root / "data/processed/jepa_eval_subset_report.md"))
    parser.add_argument("--target-size", type=int, default=300)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    input_path = Path(args.input)
    output_path = Path(args.output)
    report_path = Path(args.report)

    rows = load_jsonl(input_path)
    subset = stratified_subset(rows, target_size=args.target_size, seed=args.seed)

    write_jsonl(output_path, subset)
    write_scale_ab_report(report_path, rows, subset)

    print(f"input={input_path}")
    print(f"training_rows={len(rows)}")
    print(f"subset_rows={len(subset)}")
    print(f"output={output_path}")
    print(f"report={report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
