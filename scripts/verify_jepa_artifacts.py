#!/usr/bin/env python3
import argparse
import json
import re
from pathlib import Path
from typing import Dict, Tuple


def count_jsonl(path: Path) -> int:
    if not path.exists():
        return 0
    c = 0
    with path.open('r', encoding='utf-8') as fh:
        for line in fh:
            if line.strip():
                c += 1
    return c


def coverage_jsonl(path: Path) -> Dict[str, int]:
    out = {'total': 0, 'bpm': 0, 'key': 0, 'scale': 0}
    if not path.exists():
        return out
    with path.open('r', encoding='utf-8') as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            out['total'] += 1
            row = json.loads(line)
            out['bpm'] += int(row.get('bpm_ref') is not None)
            out['key'] += int(row.get('key_ref') is not None)
            out['scale'] += int(row.get('scale_ref') is not None)
    return out


def parse_manifest_stats(path: Path) -> Dict[str, int]:
    """Supports both old and new stats formats."""
    out = {'total_rows': -1, 'bpm_ref_non_null': -1, 'key_ref_non_null': -1, 'scale_ref_non_null': -1}
    if not path.exists():
        return out
    txt = path.read_text(encoding='utf-8')
    patterns = {
        'total_rows': r"total_rows:\s*(\d+)",
        'bpm_ref_non_null': r"bpm_ref_non_null:\s*(\d+)",
        'key_ref_non_null': r"key_ref_non_null:\s*(\d+)",
        'scale_ref_non_null': r"scale_ref_non_null:\s*(\d+)",
    }
    for k, p in patterns.items():
        m = re.search(p, txt)
        if m:
            out[k] = int(m.group(1))

    if out['total_rows'] < 0:
        m = re.search(r"total training rows:\s*`(\d+)`", txt)
        if m:
            out['total_rows'] = int(m.group(1))
        m = re.search(r"\nbpm\s*\|\s*(\d+)\s*\|", txt)
        if m:
            out['bpm_ref_non_null'] = int(m.group(1))
        m = re.search(r"\nkey\s*\|\s*(\d+)\s*\|", txt)
        if m:
            out['key_ref_non_null'] = int(m.group(1))
        m = re.search(r"\nscale\s*\|\s*(\d+)\s*\|", txt)
        if m:
            out['scale_ref_non_null'] = int(m.group(1))

    return out


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description='Verify JEPA data artifacts consistency')
    parser.add_argument('--training-manifest', default=str(repo_root / 'data/processed/jepa_training_manifest.jsonl'))
    parser.add_argument('--eval-subset', default=str(repo_root / 'data/processed/jepa_eval_subset.jsonl'))
    parser.add_argument('--stats-md', default=str(repo_root / 'data/manifests/jepa_training_manifest_stats.md'))
    parser.add_argument('--strict', action='store_true', help='Return non-zero when mismatch is found')
    args = parser.parse_args()

    train = Path(args.training_manifest)
    evalp = Path(args.eval_subset)
    stats = Path(args.stats_md)

    train_count = count_jsonl(train)
    eval_count = count_jsonl(evalp)
    cov = coverage_jsonl(train)
    stats_vals = parse_manifest_stats(stats)

    print(f'training_manifest={train}')
    print(f'eval_subset={evalp}')
    print(f'stats_md={stats}')
    print(f'train_rows_actual={train_count}')
    print(f'eval_rows_actual={eval_count}')
    print(f'coverage_actual=bpm:{cov["bpm"]},key:{cov["key"]},scale:{cov["scale"]}')
    print(
        'coverage_stats=' +
        f"bpm:{stats_vals['bpm_ref_non_null']},key:{stats_vals['key_ref_non_null']},scale:{stats_vals['scale_ref_non_null']}"
    )

    mismatches = []
    if stats_vals['total_rows'] >= 0 and stats_vals['total_rows'] != train_count:
        mismatches.append(f"stats total_rows={stats_vals['total_rows']} != actual {train_count}")
    if stats_vals['bpm_ref_non_null'] >= 0 and stats_vals['bpm_ref_non_null'] != cov['bpm']:
        mismatches.append(f"stats bpm_ref_non_null={stats_vals['bpm_ref_non_null']} != actual {cov['bpm']}")
    if stats_vals['key_ref_non_null'] >= 0 and stats_vals['key_ref_non_null'] != cov['key']:
        mismatches.append(f"stats key_ref_non_null={stats_vals['key_ref_non_null']} != actual {cov['key']}")
    if stats_vals['scale_ref_non_null'] >= 0 and stats_vals['scale_ref_non_null'] != cov['scale']:
        mismatches.append(f"stats scale_ref_non_null={stats_vals['scale_ref_non_null']} != actual {cov['scale']}")

    if mismatches:
        print('status=MISMATCH')
        for m in mismatches:
            print(f'- {m}')
        return 1 if args.strict else 0

    print('status=OK')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
