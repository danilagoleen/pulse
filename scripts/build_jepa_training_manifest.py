#!/usr/bin/env python3
import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, Iterable, List, Tuple


def iter_jsonl(path: Path) -> Iterable[Dict]:
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(row, dict):
                yield row


def deterministic_split(sample_id: str) -> str:
    digest = hashlib.sha1(sample_id.encode("utf-8")).hexdigest()
    bucket = int(digest[:8], 16) % 100
    if bucket < 80:
        return "train"
    if bucket < 90:
        return "valid"
    return "test"


def row_has_any_labels(row: Dict) -> bool:
    return any(row.get(k) is not None for k in ("bpm_ref", "key_ref", "scale_ref"))


def source_split(row: Dict) -> str:
    split = str(row.get("split") or "").lower().strip()
    if split in {"train", "valid", "test"}:
        return split
    if split == "val":
        return "valid"
    return ""


def quality_rank(q: str) -> int:
    table = {"none": 0, "low": 1, "medium": 2, "high": 3}
    return table.get((q or "none").lower(), 0)


def build_manifest_rows(corpus_rows: Iterable[Dict], require_existing_paths: bool = True) -> List[Dict]:
    out: List[Dict] = []
    seen = set()

    for row in corpus_rows:
        sample_id = str(row.get("sample_id") or "").strip()
        path_raw = str(row.get("path") or "").strip()
        if not sample_id or not path_raw:
            continue
        if sample_id in seen:
            continue
        seen.add(sample_id)

        if not row_has_any_labels(row):
            continue

        p = Path(path_raw)
        path_exists = p.exists()
        if require_existing_paths and not path_exists:
            continue

        split = source_split(row) or deterministic_split(sample_id)
        label_quality = str(row.get("label_quality") or "none").lower()

        rec = {
            "sample_id": sample_id,
            "dataset": row.get("dataset") or "unknown",
            "path": str(p),
            "source_type": row.get("source_type") or "unknown",
            "split": split,
            "bpm_ref": row.get("bpm_ref"),
            "key_ref": row.get("key_ref"),
            "scale_ref": row.get("scale_ref"),
            "label_quality": label_quality,
            "label_quality_rank": quality_rank(label_quality),
            "has_bpm": row.get("bpm_ref") is not None,
            "has_key": row.get("key_ref") is not None,
            "has_scale": row.get("scale_ref") is not None,
            "path_exists": path_exists,
        }
        out.append(rec)

    return out


def write_jsonl(path: Path, rows: List[Dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=True) + "\n")


def write_csv(path: Path, rows: List[Dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    headers = [
        "sample_id",
        "dataset",
        "path",
        "source_type",
        "split",
        "bpm_ref",
        "key_ref",
        "scale_ref",
        "label_quality",
        "label_quality_rank",
        "has_bpm",
        "has_key",
        "has_scale",
        "path_exists",
    ]
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=headers)
        writer.writeheader()
        writer.writerows(rows)


def render_stats_md(rows: List[Dict], out_path: Path, corpus_input: Path, require_existing_paths: bool) -> None:
    by_dataset = Counter()
    by_split = Counter()
    by_quality = Counter()
    feature_counts = Counter()
    combo_counts = Counter()

    for r in rows:
        by_dataset[str(r["dataset"])] += 1
        by_split[str(r["split"])] += 1
        by_quality[str(r["label_quality"])] += 1
        if r["has_bpm"]:
            feature_counts["bpm"] += 1
        if r["has_key"]:
            feature_counts["key"] += 1
        if r["has_scale"]:
            feature_counts["scale"] += 1
        combo = f"bpm={int(bool(r['has_bpm']))},key={int(bool(r['has_key']))},scale={int(bool(r['has_scale']))}"
        combo_counts[combo] += 1

    lines: List[str] = []
    lines.append("# JEPA Training Manifest Stats")
    lines.append("")
    lines.append(f"- source index: `{corpus_input}`")
    lines.append(f"- require existing paths: `{require_existing_paths}`")
    lines.append(f"- total training rows: `{len(rows)}`")
    lines.append("")

    lines.append("## Split distribution")
    lines.append("")
    lines.append("split | rows")
    lines.append("---|---")
    for k in ("train", "valid", "test"):
        lines.append(f"{k} | {by_split.get(k, 0)}")
    lines.append("")

    lines.append("## Label coverage")
    lines.append("")
    lines.append("label | rows | share")
    lines.append("---|---:|---:")
    total = max(1, len(rows))
    for label in ("bpm", "key", "scale"):
        cnt = feature_counts.get(label, 0)
        lines.append(f"{label} | {cnt} | {(cnt / total) * 100:.1f}%")
    lines.append("")

    lines.append("## Label quality")
    lines.append("")
    lines.append("quality | rows")
    lines.append("---|---")
    for q in ("high", "medium", "low", "none"):
        lines.append(f"{q} | {by_quality.get(q, 0)}")
    lines.append("")

    lines.append("## Dataset distribution")
    lines.append("")
    lines.append("dataset | rows")
    lines.append("---|---")
    for ds, cnt in sorted(by_dataset.items()):
        lines.append(f"{ds} | {cnt}")
    lines.append("")

    lines.append("## Label-combo distribution")
    lines.append("")
    lines.append("combo | rows")
    lines.append("---|---")
    for combo, cnt in sorted(combo_counts.items()):
        lines.append(f"{combo} | {cnt}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build JEPA training manifest from corpus index")
    parser.add_argument(
        "--corpus-index",
        default=str(repo_root / "data/processed/jepa_corpus_index.jsonl"),
        help="Input corpus index JSONL",
    )
    parser.add_argument(
        "--output-jsonl",
        default=str(repo_root / "data/processed/jepa_training_manifest.jsonl"),
        help="Output training manifest JSONL",
    )
    parser.add_argument(
        "--output-csv",
        default=str(repo_root / "data/processed/jepa_training_manifest.csv"),
        help="Output training manifest CSV",
    )
    parser.add_argument(
        "--stats-md",
        default=str(repo_root / "data/processed/jepa_training_manifest_stats.md"),
        help="Output stats markdown",
    )
    parser.add_argument(
        "--allow-missing-paths",
        action="store_true",
        help="Keep rows even when sample path does not exist on disk",
    )
    parser.add_argument(
        "--include-unlabeled",
        action="store_true",
        help="Include rows without bpm/key/scale refs (for self-supervised pretraining corpus)",
    )
    args = parser.parse_args()

    corpus_path = Path(args.corpus_index)
    if not corpus_path.exists():
        raise SystemExit(f"corpus index not found: {corpus_path}")

    rows = build_manifest_rows(
        iter_jsonl(corpus_path),
        require_existing_paths=not args.allow_missing_paths,
    )
    if args.include_unlabeled:
        existing_ids = {str(r.get("sample_id")) for r in rows}
        for row in iter_jsonl(corpus_path):
            sample_id = str(row.get("sample_id") or "").strip()
            path_raw = str(row.get("path") or "").strip()
            if not sample_id or not path_raw:
                continue
            if sample_id in existing_ids:
                continue
            p = Path(path_raw)
            path_exists = p.exists()
            if not args.allow_missing_paths and not path_exists:
                continue
            split = source_split(row) or deterministic_split(sample_id)
            label_quality = str(row.get("label_quality") or "none").lower()
            rows.append(
                {
                    "sample_id": sample_id,
                    "dataset": row.get("dataset") or "unknown",
                    "path": str(p),
                    "source_type": row.get("source_type") or "unknown",
                    "split": split,
                    "bpm_ref": row.get("bpm_ref"),
                    "key_ref": row.get("key_ref"),
                    "scale_ref": row.get("scale_ref"),
                    "label_quality": label_quality,
                    "label_quality_rank": quality_rank(label_quality),
                    "has_bpm": row.get("bpm_ref") is not None,
                    "has_key": row.get("key_ref") is not None,
                    "has_scale": row.get("scale_ref") is not None,
                    "path_exists": path_exists,
                }
            )
            existing_ids.add(sample_id)
    write_jsonl(Path(args.output_jsonl), rows)
    write_csv(Path(args.output_csv), rows)
    render_stats_md(
        rows,
        Path(args.stats_md),
        corpus_path,
        require_existing_paths=not args.allow_missing_paths,
    )

    print(f"corpus_index={corpus_path}")
    print(f"rows={len(rows)}")
    print(f"output_jsonl={args.output_jsonl}")
    print(f"output_csv={args.output_csv}")
    print(f"stats_md={args.stats_md}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
