#!/usr/bin/env python3
import argparse
import json
import hashlib
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Tuple


def read_jsonl(path: Path) -> List[Dict]:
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
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=True) + "\n")


def rank_key(sample_id: str, seed: str) -> int:
    h = hashlib.sha1(f"{seed}|{sample_id}".encode("utf-8")).hexdigest()
    return int(h[:8], 16)


def is_fully_labeled(row: Dict) -> bool:
    return row.get("bpm_ref") is not None and row.get("key_ref") is not None and row.get("scale_ref") is not None


def stratified_pick(rows: List[Dict], target: int, seed: str) -> List[Dict]:
    groups: Dict[Tuple[str, str], List[Dict]] = defaultdict(list)
    for r in rows:
        scale = str(r.get("scale_ref") or "unknown")
        dataset = str(r.get("dataset") or "unknown")
        groups[(scale, dataset)].append(r)

    for k, items in groups.items():
        items.sort(key=lambda r: rank_key(str(r.get("sample_id") or ""), f"{seed}:{k[0]}:{k[1]}"))

    keys = sorted(groups.keys())
    if not keys:
        return []

    total = sum(len(v) for v in groups.values())
    target = max(0, min(target, total))

    quotas: Dict[Tuple[str, str], int] = {}
    for k in keys:
        quotas[k] = min(len(groups[k]), int(round((len(groups[k]) / max(1, total)) * target)))

    if target >= len(keys):
        for k in keys:
            if quotas[k] == 0 and len(groups[k]) > 0:
                quotas[k] = 1

    def qsum() -> int:
        return sum(quotas.values())

    while qsum() > target:
        k = max(keys, key=lambda x: quotas[x])
        if quotas[k] > 0:
            quotas[k] -= 1
        else:
            break

    while qsum() < target:
        candidates = [k for k in keys if quotas[k] < len(groups[k])]
        if not candidates:
            break
        k = min(candidates, key=lambda x: quotas[x] / max(1, len(groups[x])))
        quotas[k] += 1

    out: List[Dict] = []
    for k in keys:
        out.extend(groups[k][:quotas[k]])

    out.sort(key=lambda r: rank_key(str(r.get("sample_id") or ""), f"{seed}:final"))
    return out[:target]


def write_stats(path: Path, source: Path, rows_in: int, selected: List[Dict], target: int, seed: str) -> None:
    by_scale = Counter(str(r.get("scale_ref") or "unknown") for r in selected)
    by_dataset = Counter(str(r.get("dataset") or "unknown") for r in selected)

    lines: List[str] = []
    lines.append("# JEPA Calibration Pack Stats")
    lines.append("")
    lines.append(f"- source: `{source}`")
    lines.append(f"- input fully-labeled rows: `{rows_in}`")
    lines.append(f"- target size: `{target}`")
    lines.append(f"- selected rows: `{len(selected)}`")
    lines.append(f"- seed: `{seed}`")
    lines.append("")

    lines.append("## By Dataset")
    lines.append("")
    lines.append("dataset | rows")
    lines.append("---|---")
    for ds, cnt in sorted(by_dataset.items()):
        lines.append(f"{ds} | {cnt}")
    lines.append("")

    lines.append("## By Scale")
    lines.append("")
    lines.append("scale_ref | rows")
    lines.append("---|---")
    for s, cnt in sorted(by_scale.items(), key=lambda x: (-x[1], x[0])):
        lines.append(f"{s} | {cnt}")

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build JEPA calibration pack from eval subset")
    parser.add_argument("--input", default=str(repo_root / "data/processed/jepa_eval_subset.jsonl"))
    parser.add_argument("--output", default=str(repo_root / "data/processed/jepa_calibration_pack.jsonl"))
    parser.add_argument("--stats", default=str(repo_root / "data/processed/jepa_calibration_pack_stats.md"))
    parser.add_argument("--size", type=int, default=120)
    parser.add_argument("--seed", default="pulse-jepa-cal-v1")
    args = parser.parse_args()

    src = Path(args.input)
    rows = read_jsonl(src)
    labeled = [r for r in rows if is_fully_labeled(r)]
    selected = stratified_pick(labeled, args.size, args.seed)

    write_jsonl(Path(args.output), selected)
    write_stats(Path(args.stats), src, len(labeled), selected, args.size, args.seed)

    print(f"input={src}")
    print(f"labeled_rows={len(labeled)}")
    print(f"selected_rows={len(selected)}")
    print(f"output={args.output}")
    print(f"stats={args.stats}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
