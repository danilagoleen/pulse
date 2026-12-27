import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";

describe("spectral telemetry ingestion", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("aggregates spectral JSONL into md/csv", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-spectral-ingest-"));
    tempDirs.push(tempRoot);
    const input = path.join(tempRoot, "telemetry.jsonl");
    const md = path.join(tempRoot, "report.md");
    const csv = path.join(tempRoot, "report.csv");
    writeFileSync(
      input,
      [
        JSON.stringify({ event: "bpm_lock", source: "smart_audio", bpm: 120 }),
        JSON.stringify({ event: "key_detect", source: "smart_audio", key: "8A" }),
        JSON.stringify({ event: "scale_top3", source: "smart_audio", top_scales: ["Dorian:0.7"] }),
      ].join("\n") + "\n",
      "utf-8",
    );

    const script = path.resolve(process.cwd(), "scripts/ingest_spectral_telemetry.py");
    const out = execFileSync(
      "python3",
      [script, "--input", input, "--md", md, "--csv", csv],
      { encoding: "utf-8" },
    );
    expect(out).toContain("events=3");
    const mdText = readFileSync(md, "utf-8");
    expect(mdText).toContain("total_events: 3");
    const csvText = readFileSync(csv, "utf-8");
    expect(csvText).toContain("bpm_lock");
  });
});
