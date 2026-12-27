#!/usr/bin/env python3
import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List


def read_jsonl(path: Path) -> List[Dict]:
    rows: List[Dict] = []
    if not path.exists():
        return rows
    with path.open('r', encoding='utf-8') as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return rows


def safe_ratio(a: int, b: int) -> float:
    return round((a / b), 6) if b > 0 else 0.0


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description='Build personalization feedback metrics')
    parser.add_argument('--input', default=str(repo_root / 'data/processed/jepa_feedback_events.jsonl'))
    parser.add_argument('--output-json', default=str(repo_root / 'data/processed/personalization_metrics.json'))
    parser.add_argument('--output-md', default=str(repo_root / 'data/processed/personalization_metrics.md'))
    args = parser.parse_args()

    rows = read_jsonl(Path(args.input))

    total = len(rows)
    explicit = [r for r in rows if r.get('explicit_feedback') in {'like', 'dislike', 'neutral'}]
    implicit = [r for r in rows if r.get('explicit_feedback') not in {'like', 'dislike', 'neutral'}]

    likes = sum(1 for r in rows if r.get('explicit_feedback') == 'like')
    dislikes = sum(1 for r in rows if r.get('explicit_feedback') == 'dislike')
    neutrals = sum(1 for r in rows if r.get('explicit_feedback') == 'neutral')
    skips = sum(1 for r in rows if bool(r.get('skip_flag')))

    accepted = likes
    rejected = dislikes
    acceptance_rate = safe_ratio(accepted, accepted + rejected)

    by_scale = defaultdict(lambda: Counter())
    by_genre = defaultdict(lambda: Counter())

    for r in rows:
      scale = str(r.get('committed_scale') or r.get('detected_scale') or 'unknown')
      genre = str((r.get('genre') or 'unknown')).strip().lower()
      fb = r.get('explicit_feedback')
      skip = bool(r.get('skip_flag'))

      by_scale[scale]['events'] += 1
      by_genre[genre]['events'] += 1

      if fb == 'like':
        by_scale[scale]['like'] += 1
        by_genre[genre]['like'] += 1
      elif fb == 'dislike':
        by_scale[scale]['dislike'] += 1
        by_genre[genre]['dislike'] += 1
      elif fb == 'neutral':
        by_scale[scale]['neutral'] += 1
        by_genre[genre]['neutral'] += 1

      if skip:
        by_scale[scale]['skip'] += 1
        by_genre[genre]['skip'] += 1

    metrics = {
      'total_events': total,
      'explicit_events': len(explicit),
      'implicit_events': len(implicit),
      'like_count': likes,
      'dislike_count': dislikes,
      'neutral_count': neutrals,
      'skip_count': skips,
      'acceptance_rate': acceptance_rate,
      'skip_rate': safe_ratio(skips, total),
      'like_rate': safe_ratio(likes, total),
      'dislike_rate': safe_ratio(dislikes, total),
      'by_scale': {
        k: {
          **dict(v),
          'acceptance_rate': safe_ratio(v['like'], v['like'] + v['dislike']),
          'skip_rate': safe_ratio(v['skip'], v['events']),
        }
        for k, v in sorted(by_scale.items(), key=lambda kv: (-kv[1]['events'], kv[0]))
      },
      'by_genre': {
        k: {
          **dict(v),
          'acceptance_rate': safe_ratio(v['like'], v['like'] + v['dislike']),
          'skip_rate': safe_ratio(v['skip'], v['events']),
        }
        for k, v in sorted(by_genre.items(), key=lambda kv: (-kv[1]['events'], kv[0]))
      },
    }

    out_json = Path(args.output_json)
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(metrics, indent=2, ensure_ascii=True) + '\n', encoding='utf-8')

    lines = [
      '# Personalization Metrics',
      '',
      f"- total_events: {metrics['total_events']}",
      f"- explicit_events: {metrics['explicit_events']}",
      f"- implicit_events: {metrics['implicit_events']}",
      f"- acceptance_rate: {metrics['acceptance_rate']}",
      f"- skip_rate: {metrics['skip_rate']}",
      '',
      '## By Scale',
      'scale | events | like | dislike | acceptance_rate | skip_rate',
      '---|---:|---:|---:|---:|---:',
    ]
    for scale, v in metrics['by_scale'].items():
      lines.append(f"{scale} | {v.get('events',0)} | {v.get('like',0)} | {v.get('dislike',0)} | {v.get('acceptance_rate',0)} | {v.get('skip_rate',0)}")

    lines += [
      '',
      '## By Genre',
      'genre | events | like | dislike | acceptance_rate | skip_rate',
      '---|---:|---:|---:|---:|---:',
    ]
    for genre, v in metrics['by_genre'].items():
      lines.append(f"{genre} | {v.get('events',0)} | {v.get('like',0)} | {v.get('dislike',0)} | {v.get('acceptance_rate',0)} | {v.get('skip_rate',0)}")

    out_md = Path(args.output_md)
    out_md.parent.mkdir(parents=True, exist_ok=True)
    out_md.write_text('\n'.join(lines) + '\n', encoding='utf-8')

    print(f"input={args.input}")
    print(f"events={total}")
    print(f"output_json={args.output_json}")
    print(f"output_md={args.output_md}")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
