import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";

describe("engram sidecar migration readiness", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("generates dependency audit and sidecar-free readiness checklist", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-sidecar-audit-"));
    tempDirs.push(tempRoot);
    const auditOut = path.join(tempRoot, "engram_sidecar_dependency_audit.md");
    const checklistOut = path.join(tempRoot, "engram_sidecar_readiness_checklist.md");
    const scriptPath = path.resolve(process.cwd(), "scripts/audit_engram_sidecar_migration.py");

    const stdout = execFileSync(
      "python3",
      [scriptPath, "--audit-output", auditOut, "--checklist-output", checklistOut],
      { encoding: "utf-8" },
    );

    expect(stdout).toContain("status=TRANSITIONAL");
    expect(stdout).toContain("risk=controlled");

    const audit = readFileSync(auditOut, "utf-8");
    const checklist = readFileSync(checklistOut, "utf-8");

    expect(audit).toContain("status: TRANSITIONAL");
    expect(audit).toContain("risk: controlled");
    expect(audit).toContain("src-tauri/src/lib.rs");
    expect(checklist).toContain("Current mode: transitional (python-sidecar), migration risk controlled.");
    expect(checklist).toContain("Runtime `rebuild_engram_profile` uses JS/native path as primary.");
  });
});
