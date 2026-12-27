import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";

describe("quality gate command", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("writes md/csv report and returns zero on passing steps", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-quality-gate-"));
    tempDirs.push(tempRoot);
    const md = path.join(tempRoot, "report.md");
    const csv = path.join(tempRoot, "report.csv");
    const script = path.resolve(process.cwd(), "scripts/run_quality_gate.py");

    const out = execFileSync(
      "python3",
      [
        script,
        "--step",
        "ok1::python3 -c \"print('ok1')\"",
        "--step",
        "ok2::python3 -c \"print('ok2')\"",
        "--report-md",
        md,
        "--report-csv",
        csv,
      ],
      { encoding: "utf-8" },
    );

    expect(out).toContain("overall_status=pass");
    expect(readFileSync(md, "utf-8")).toContain("overall_status: pass");
    expect(readFileSync(csv, "utf-8")).toContain("ok1");
    expect(readFileSync(csv, "utf-8")).toContain("ok2");
  });

  it("returns non-zero when at least one step fails", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-quality-gate-fail-"));
    tempDirs.push(tempRoot);
    const md = path.join(tempRoot, "report.md");
    const csv = path.join(tempRoot, "report.csv");
    const script = path.resolve(process.cwd(), "scripts/run_quality_gate.py");

    const res = spawnSync(
      "python3",
      [
        script,
        "--step",
        "ok::python3 -c \"print('ok')\"",
        "--step",
        "bad::python3 -c \"import sys; sys.exit(2)\"",
        "--report-md",
        md,
        "--report-csv",
        csv,
      ],
      { encoding: "utf-8" },
    );

    expect(res.status).toBe(1);
    expect(readFileSync(md, "utf-8")).toContain("overall_status: fail");
    expect(readFileSync(csv, "utf-8")).toContain("bad");
  });
});
