import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { usePosScanner } from "../pos-page/usePosScanner";

const onCode = jest.fn();
const onBlocked = jest.fn();
const onPay = jest.fn();
let clock = 0;

const Page = ({ blocked = false }: { blocked?: boolean }) => {
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [cash, setCash] = useState("100");
  usePosScanner({ searchRef, blocked, onCode, onBlocked });
  return (
    <>
      <input aria-label="search" ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} />
      <input aria-label="cash" value={cash} onChange={(event) => setCash(event.target.value)} />
      <button onClick={onPay}>pay</button>
    </>
  );
};

const press = (key: string, code: string, gap: number) => {
  const target = document.activeElement as HTMLElement;
  const event = createEvent.keyDown(target, { key, code });
  clock += gap;
  Object.defineProperty(event, "timeStamp", { value: clock });
  const goesOn = fireEvent(target, event);
  if (goesOn && target instanceof HTMLInputElement && key.length === 1) fireEvent.change(target, { target: { value: target.value + key } });
  if (goesOn && key === "Enter" && target instanceof HTMLButtonElement) target.click();
};
const type = (text: string, gap: number, end: string | null = "Enter", pause = 1000) => {
  clock += pause;
  for (const digit of text) press(digit, `Digit${digit}`, gap);
  if (end) press(end, end, gap);
};
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);

beforeEach(() => {
  clock += 10_000;
  jest.clearAllMocks();
});

describe("usePosScanner", () => {
  it.each(["Enter", "Tab"])("reads a scan ended by %s with nothing focused, and in the search box", (end) => {
    render(<Page />);
    type("6221033101234", 8, end);
    expect(onCode.mock.calls[0][0][0]).toBe("6221033101234");
    field("search").focus();
    type("6221033101234", 8, end);
    expect(onCode.mock.calls[1][0][0]).toBe("6221033101234");
  });

  it("still has the whole code when the scanner pauses half way", () => {
    render(<Page />);
    for (const name of [null, "search"]) {
      if (name) field(name).focus();
      type("6221", 8, null);
      type("033101234", 8, "Enter", 120);
      expect(onCode.mock.calls.pop()[0]).toContain("6221033101234");
    }
  });

  it("never changes an amount or presses a button while a window is open", () => {
    render(<Page blocked />);
    field("cash").focus();
    type("6221033101234", 8);
    expect(field("cash").value).toBe("100");
    screen.getByText("pay").focus();
    type("200", 8);
    expect(onPay).not.toHaveBeenCalled();
    expect(onCode).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledTimes(2);
  });

  it("leaves what is typed by hand alone", () => {
    render(<Page blocked />);
    field("cash").focus();
    type("50", 120);
    expect(field("cash").value).toBe("10050");
    screen.getByText("pay").focus();
    type("", 120);
    expect(onPay).toHaveBeenCalledTimes(1);
    expect(onBlocked).not.toHaveBeenCalled();
  });

  it("looks up a code typed by hand in the search box", () => {
    render(<Page />);
    field("search").focus();
    type("200", 120);
    expect(onCode).toHaveBeenCalledWith(["200"]);
  });
});
