// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { VerticalNoteMatrix } from "../components/VerticalNoteMatrix";

afterEach(() => {
  cleanup();
});

describe("VerticalNoteMatrix", () => {
  it("renders 12 note cells", () => {
    render(<VerticalNoteMatrix activeNoteName={null} />);
    const matrix = screen.getByTestId("vertical-note-matrix");
    expect(matrix).toBeTruthy();
    expect(screen.getAllByTestId(/note-cell-/)).toHaveLength(12);
  });

  it("highlights active note from midi-like note name", () => {
    render(<VerticalNoteMatrix activeNoteName={"C#4"} />);
    expect(screen.getByTestId("note-cell-C#").getAttribute("aria-current")).toBe("true");
    expect(screen.getByTestId("note-cell-C").getAttribute("aria-current")).toBe("false");
  });
});
