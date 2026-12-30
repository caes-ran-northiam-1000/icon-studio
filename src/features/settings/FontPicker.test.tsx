// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import FontPicker from "./FontPicker";

afterEach(cleanup);
describe("FontPicker", () => {
  it("opens a searchable list and selects a font", () => {
    const change = vi.fn();
    render(<FontPicker value="System default" families={["Example Sans", "Example Serif"]} onChange={change}/>);
    fireEvent.click(screen.getByRole("button", {name:"Interface font family"}));
    fireEvent.change(screen.getByRole("textbox", {name:"Search fonts"}), {target:{value:"Example Serif"}});
    fireEvent.click(screen.getByRole("option", {name:"Example Serif"}));
    expect(change).toHaveBeenCalledWith("Example Serif");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
