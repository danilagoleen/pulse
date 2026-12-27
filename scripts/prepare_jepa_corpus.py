#!/usr/bin/env python3
import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

MIDI_EXTS = {".mid", ".midi"}
AUDIO_EXTS = {".wav", ".mp3", ".flac", ".ogg", ".aif", ".aiff", ".m4a"}
LABEL_EXTS = {".json", ".jsonl", ".csv", ".tsv", ".txt"}


def infer_split(path: Path) -> str:
    parts = {p.lower() for p in path.parts}
    for candidate in ("train", "valid", "val", "test", "dev", "eval"):
        if candidate in parts:
            return "valid" if candidate == "val" else candidate
    return "unknown"


def infer_quality_from_manifest(labels: List[str]) -> str:
    s = set(labels)
    if {"bpm", "key", "scale"}.issubset(s):
        return "high"
    if "derived" in s and ("bpm" in s or "key" in s or "scale" in s):
        return "medium"
    if s:
        return "low"
    return "none"


def infer_quality_from_values(bpm_ref: Optional[float], key_ref: Optional[str], scale_ref: Optional[str], fallback: str) -> str:
    present = sum(v is not None for v in (bpm_ref, key_ref, scale_ref))
    if present == 3:
        return "high"
    if present == 2:
        return "medium"
    if present == 1:
        return "low"
    return fallback


def iter_candidate_files(dataset_dir: Path, source_format: str) -> Iterable[Path]:
    if not dataset_dir.exists():
        return []

    if source_format == "midi":
        allowed = MIDI_EXTS
    elif source_format == "audio":
        allowed = AUDIO_EXTS
    else:
        allowed = MIDI_EXTS | AUDIO_EXTS

    return [p for p in dataset_dir.rglob("*") if p.is_file() and p.suffix.lower() in allowed]


def make_sample_id(dataset_id: str, rel_path: str) -> str:
    digest = hashlib.sha1(rel_path.encode("utf-8")).hexdigest()[:12]
    return f"{dataset_id}:{digest}"


def normalize_key_str(value: object) -> Optional[str]:
    if value is None:
        return None
    s = str(value).strip()
    return s or None


def parse_bpm(value: object) -> Optional[float]:
    if value is None:
        return None
    try:
        bpm = float(str(value).strip())
        if bpm <= 0:
            return None
        return bpm
    except Exception:
        return None


def extract_refs_from_row(row: Dict[str, object]) -> Tuple[Optional[float], Optional[str], Optional[str], Optional[str]]:
    norm = {str(k).strip().lower(): v for k, v in row.items()}

    id_keys = (
        "sample_id", "sample", "id", "track_id", "track", "path", "filepath", "file", "filename", "audio_path", "midi_path", "name",
    )
    bpm_keys = ("bpm", "tempo", "bpm_ref", "tempo_bpm")
    key_keys = ("key", "key_ref", "tonic_key", "musical_key")
    scale_keys = ("scale", "scale_ref", "mode", "scale_name")

    identifier = None
    for k in id_keys:
        if k in norm and normalize_key_str(norm[k]):
            identifier = normalize_key_str(norm[k])
            break

    bpm_ref = None
    for k in bpm_keys:
        if k in norm:
            bpm_ref = parse_bpm(norm[k])
            if bpm_ref is not None:
                break

    key_ref = None
    for k in key_keys:
        if k in norm:
            key_ref = normalize_key_str(norm[k])
            if key_ref:
                break

    scale_ref = None
    for k in scale_keys:
        if k in norm:
            scale_ref = normalize_key_str(norm[k])
            if scale_ref:
                break

    return bpm_ref, key_ref, scale_ref, identifier


def label_file_candidates(dataset_dir: Path) -> List[Path]:
    candidates: List[Path] = []
    for p in dataset_dir.rglob("*"):
        if not p.is_file() or p.suffix.lower() not in LABEL_EXTS:
            continue
        lname = p.name.lower()
        if any(token in lname for token in ("label", "annot", "meta", "bpm", "key", "scale", "tempo")):
            candidates.append(p)
    return candidates


def add_label_mapping(mapping: Dict[str, Dict[str, object]], key: str, bpm_ref: Optional[float], key_ref: Optional[str], scale_ref: Optional[str]) -> None:
    if not key:
        return
    low = key.replace("\\", "/").strip().lower()
    if not low:
        return
    mapping[low] = {"bpm_ref": bpm_ref, "key_ref": key_ref, "scale_ref": scale_ref}


def parse_label_file(path: Path) -> List[Tuple[Optional[float], Optional[str], Optional[str], Optional[str]]]:
    out: List[Tuple[Optional[float], Optional[str], Optional[str], Optional[str]]] = []

    if path.suffix.lower() == ".json":
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, list):
            for row in data:
                if isinstance(row, dict):
                    out.append(extract_refs_from_row(row))
        elif isinstance(data, dict):
            if isinstance(data.get("samples"), list):
                for row in data["samples"]:
                    if isinstance(row, dict):
                        out.append(extract_refs_from_row(row))
            else:
                for k, v in data.items():
                    if isinstance(v, dict):
                        bpm_ref, key_ref, scale_ref, identifier = extract_refs_from_row(v)
                        out.append((bpm_ref, key_ref, scale_ref, identifier or str(k)))

    elif path.suffix.lower() == ".jsonl":
        with path.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                row = json.loads(line)
                if isinstance(row, dict):
                    out.append(extract_refs_from_row(row))

    elif path.suffix.lower() in {".csv", ".tsv"}:
        delimiter = "\t" if path.suffix.lower() == ".tsv" else ","
        with path.open("r", encoding="utf-8", newline="") as fh:
            reader = csv.DictReader(fh, delimiter=delimiter)
            for row in reader:
                out.append(extract_refs_from_row(row))

    elif path.suffix.lower() == ".txt":
        with path.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                if "," in line:
                    parts = [p.strip() for p in line.split(",")]
                    if len(parts) >= 4:
                        ident = parts[0]
                        bpm_ref = parse_bpm(parts[1])
                        key_ref = normalize_key_str(parts[2])
                        scale_ref = normalize_key_str(parts[3])
                        out.append((bpm_ref, key_ref, scale_ref, ident))

    return out


def build_label_index(dataset_dir: Path) -> Dict[str, Dict[str, object]]:
    mapping: Dict[str, Dict[str, object]] = {}
    for label_path in label_file_candidates(dataset_dir):
        try:
            rows = parse_label_file(label_path)
        except Exception:
            continue
        for bpm_ref, key_ref, scale_ref, identifier in rows:
            if not identifier:
                continue
            ident = identifier.replace("\\", "/")
            add_label_mapping(mapping, ident, bpm_ref, key_ref, scale_ref)
            add_label_mapping(mapping, Path(ident).name, bpm_ref, key_ref, scale_ref)
            add_label_mapping(mapping, Path(ident).stem, bpm_ref, key_ref, scale_ref)
    return mapping


def resolve_refs(rel: Path, label_index: Dict[str, Dict[str, object]]) -> Tuple[Optional[float], Optional[str], Optional[str]]:
    keys = [str(rel).replace("\\", "/").lower(), rel.name.lower(), rel.stem.lower()]
    for k in keys:
        if k in label_index:
            hit = label_index[k]
            return hit.get("bpm_ref"), hit.get("key_ref"), hit.get("scale_ref")
    return None, None, None


def write_jsonl(path: Path, rows: List[Dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for rec in rows:
            fh.write(json.dumps(rec, ensure_ascii=True) + "\n")


def write_stats(path: Path, training_rows: List[Dict]) -> None:
    dataset_counts = Counter(r["dataset"] for r in training_rows)
    split_counts = Counter(r["split"] for r in training_rows)
    quality_counts = Counter(r["label_quality"] for r in training_rows)

    bpm_count = sum(r.get("bpm_ref") is not None for r in training_rows)
    key_count = sum(r.get("key_ref") is not None for r in training_rows)
    scale_count = sum(r.get("scale_ref") is not None for r in training_rows)

    lines = [
        "# JEPA Training Manifest Stats",
        "",
        f"total_rows: {len(training_rows)}",
        f"bpm_ref_non_null: {bpm_count}",
        f"key_ref_non_null: {key_count}",
        f"scale_ref_non_null: {scale_count}",
        "",
        "## By Dataset",
        "dataset | rows",
        "---|---",
    ]

    for ds, cnt in sorted(dataset_counts.items()):
        lines.append(f"{ds} | {cnt}")

    lines += ["", "## By Split", "split | rows", "---|---"]
    for split, cnt in sorted(split_counts.items()):
        lines.append(f"{split} | {cnt}")

    lines += ["", "## By Label Quality", "label_quality | rows", "---|---"]
    for q, cnt in sorted(quality_counts.items()):
        lines.append(f"{q} | {cnt}")

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build JEPA corpus and training manifests")
    parser.add_argument("--manifest", default=str(repo_root / "data/manifests/jepa_datasets_manifest.json"))
    parser.add_argument("--datasets-dir", default=str(repo_root / "data/datasets"))
    parser.add_argument("--output", default=str(repo_root / "data/processed/jepa_corpus_index.jsonl"))
    parser.add_argument("--training-output", default=str(repo_root / "data/processed/jepa_training_manifest.jsonl"))
    parser.add_argument("--stats-output", default=str(repo_root / "data/manifests/jepa_training_manifest_stats.md"))
    args = parser.parse_args()

    manifest_path = Path(args.manifest)
    datasets_root = Path(args.datasets_dir)
    output_path = Path(args.output)
    training_output_path = Path(args.training_output)
    stats_output_path = Path(args.stats_output)

    with manifest_path.open("r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    datasets = manifest.get("datasets", [])
    records: List[Dict] = []

    for item in datasets:
        dataset_id = item["id"]
        source_format = item.get("format", "")
        labels = item.get("labels_available", [])
        fallback_quality = infer_quality_from_manifest(labels)
        dataset_dir = datasets_root / dataset_id
        files = list(iter_candidate_files(dataset_dir, source_format))
        label_index = build_label_index(dataset_dir)

        if not files:
            records.append(
                {
                    "sample_id": make_sample_id(dataset_id, "__dataset_stub__"),
                    "dataset": dataset_id,
                    "path": str(dataset_dir),
                    "split": "unknown",
                    "bpm_ref": None,
                    "key_ref": None,
                    "scale_ref": None,
                    "label_quality": fallback_quality,
                    "source_type": source_format or "unknown",
                }
            )
            continue

        for p in files:
            rel = p.relative_to(datasets_root)
            bpm_ref, key_ref, scale_ref = resolve_refs(rel, label_index)
            records.append(
                {
                    "sample_id": make_sample_id(dataset_id, str(rel)),
                    "dataset": dataset_id,
                    "path": str(p),
                    "split": infer_split(rel),
                    "bpm_ref": bpm_ref,
                    "key_ref": key_ref,
                    "scale_ref": scale_ref,
                    "label_quality": infer_quality_from_values(bpm_ref, key_ref, scale_ref, fallback_quality),
                    "source_type": source_format or "unknown",
                }
            )

    training_rows = [r for r in records if Path(r["path"]).is_file()]

    write_jsonl(output_path, records)
    write_jsonl(training_output_path, training_rows)
    write_stats(stats_output_path, training_rows)

    print(f"manifest={manifest_path}")
    print(f"datasets={len(datasets)}")
    print(f"records={len(records)}")
    print(f"training_rows={len(training_rows)}")
    print(f"output={output_path}")
    print(f"training_output={training_output_path}")
    print(f"stats_output={stats_output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
