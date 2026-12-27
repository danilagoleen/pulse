#!/usr/bin/env python3
import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List


def parse_line(line: str):
    row = json.loads(line)
    if "schema_version" not in row:
        row["schema_version"] = 0
    return row


def implicit_signal(event: Dict) -> float:
    if event.get("skip_flag"):
        return -0.7
    play_sec = max(0.0, float(event.get("play_sec", 0.0) or 0.0))
    if play_sec >= 90:
        return 0.35
    if play_sec >= 30:
        return 0.2
    if play_sec >= 10:
        return 0.08
    return -0.08


def explicit_signal(value):
    if value == "like":
        return 1.0
    if value == "dislike":
        return -1.0
    return 0.0


def decay(age_ms: float, half_life_hours: float) -> float:
    if half_life_hours <= 0:
        return 1.0
    half_life_ms = half_life_hours * 3600.0 * 1000.0
    if age_ms <= 0:
        return 1.0
    return 0.5 ** (age_ms / half_life_ms)


def main() -> int:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Build ENGRAM preference profile from JEPA feedback events")
    parser.add_argument("--input", default=str(repo_root / "data/processed/jepa_feedback_events.jsonl"))
    parser.add_argument("--profile-output", default=str(repo_root / "data/processed/engram_preference_profile.json"))
    parser.add_argument("--stats-output", default=str(repo_root / "data/processed/engram_preference_profile_stats.md"))
    parser.add_argument("--now-ts", type=int, default=1735689600000)
    parser.add_argument("--decay-half-life-hours", type=float, default=72.0)
    parser.add_argument("--explicit-weight", type=float, default=2.5)
    parser.add_argument("--implicit-weight", type=float, default=1.0)
    args = parser.parse_args()

    input_path = Path(args.input)
    events: List[Dict] = []
    if input_path.exists():
      with input_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            events.append(parse_line(line))

    scale_weights = defaultdict(float)
    genre_weights = defaultdict(float)
    implicit_count = 0
    explicit_count = 0
    schema_versions = Counter()

    for e in events:
        schema_versions[str(e.get("schema_version", 0))] += 1
        ts = int(e.get("ts", args.now_ts))
        age_ms = max(0, args.now_ts - ts)
        w_decay = decay(age_ms, args.decay_half_life_hours)

        imp = implicit_signal(e) * args.implicit_weight
        exp = explicit_signal(e.get("explicit_feedback")) * args.explicit_weight
        if e.get("explicit_feedback") in {"like", "dislike", "neutral"}:
            explicit_count += 1
        else:
            implicit_count += 1

        conf = float(e.get("confidence", 0.0) or 0.0)
        conf = max(0.0, min(1.0, conf))
        conf_factor = 0.4 + conf * 0.6
        total = (imp + exp) * w_decay * conf_factor

        scale = e.get("committed_scale") or e.get("detected_scale")
        genre = e.get("genre")
        if scale:
            scale_weights[str(scale)] += total
        if genre:
            genre_weights[str(genre).lower()] += total * 0.45

    profile = {
        "generated_at": args.now_ts,
        "decay_half_life_hours": args.decay_half_life_hours,
        "explicit_weight": args.explicit_weight,
        "implicit_weight": args.implicit_weight,
        "event_count": len(events),
        "scale_weights": {k: round(v, 6) for k, v in sorted(scale_weights.items())},
        "genre_weights": {k: round(v, 6) for k, v in sorted(genre_weights.items())},
    }

    profile_path = Path(args.profile_output)
    profile_path.parent.mkdir(parents=True, exist_ok=True)
    profile_path.write_text(json.dumps(profile, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")

    top_scales = Counter(profile["scale_weights"]).most_common(5)
    top_genres = Counter(profile["genre_weights"]).most_common(5)

    lines = [
        "# ENGRAM Preference Profile Stats",
        "",
        f"total events: {len(events)}",
        f"implicit count: {implicit_count}",
        f"explicit count: {explicit_count}",
        "",
        "## Top Preferred Scales",
        "scale | score",
        "---|---:",
    ]
    for k, _ in top_scales:
        lines.append(f"{k} | {profile['scale_weights'][k]}")

    lines += ["", "## Top Preferred Genres", "genre | score", "---|---:"]
    for k, _ in top_genres:
        lines.append(f"{k} | {profile['genre_weights'][k]}")

    lines += [
        "",
        "## Schema Versions",
        "schema_version | count",
        "---|---:",
    ]
    for version, count in sorted(schema_versions.items(), key=lambda pair: pair[0]):
        lines.append(f"{version} | {count}")

    lines += [
        "",
        "## Decay Params",
        f"- decay_half_life_hours: {args.decay_half_life_hours}",
        f"- explicit_weight: {args.explicit_weight}",
        f"- implicit_weight: {args.implicit_weight}",
    ]

    stats_path = Path(args.stats_output)
    stats_path.parent.mkdir(parents=True, exist_ok=True)
    stats_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"input={input_path}")
    print(f"events={len(events)}")
    print(f"profile={profile_path}")
    print(f"stats={stats_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
