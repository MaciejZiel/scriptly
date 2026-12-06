import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vitest";

import { useModalLayer } from "@/lib/useModalLayer";

function Layer({ name, onClose, children }: { name: string; onClose: () => void; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useModalLayer(ref, true, onClose);
  return createPortal(
    <div aria-label={name} ref={ref} role="dialog" tabIndex={-1}>
      <button type="button">{name} first</button>
      <button type="button">{name} last</button>
      {children}
    </div>,
    document.body,
  );
}

function Harness({ onCloseSheet, onCloseDialog }: { onCloseSheet: () => void; onCloseDialog: () => void }) {
  const [dialog, setDialog] = useState(false);
  return (
    <div>
      <button type="button">page button</button>
      <Layer name="sheet" onClose={onCloseSheet} />
      <button onClick={() => setDialog(true)} type="button">
        open dialog
      </button>
      {dialog ? <Layer name="dialog" onClose={onCloseDialog} /> : null}
    </div>
  );
}

describe("useModalLayer", () => {
  it("makes the page behind the layer inert and moves focus into the layer", () => {
    render(<Harness onCloseDialog={vi.fn()} onCloseSheet={vi.fn()} />);

    expect(screen.getByText("page button").closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("dialog", { name: "sheet" }).contains(document.activeElement)).toBe(true);
  });

  it("closes only the topmost layer on Escape", () => {
    const onCloseSheet = vi.fn();
    const onCloseDialog = vi.fn();
    render(<Harness onCloseDialog={onCloseDialog} onCloseSheet={onCloseSheet} />);
    // The opener sits on the inert page in this harness, so click it directly.
    fireEvent.click(screen.getByText("open dialog"));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    expect(onCloseDialog).toHaveBeenCalledTimes(1);
    expect(onCloseSheet).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "sheet" }).closest("[inert]")).not.toBeNull();
  });

  it("keeps Tab inside the layer", () => {
    render(<Harness onCloseDialog={vi.fn()} onCloseSheet={vi.fn()} />);
    screen.getByText("sheet last").focus();

    fireEvent.keyDown(screen.getByText("sheet last"), { key: "Tab" });

    expect(document.activeElement).toBe(screen.getByText("sheet first"));
  });
});
