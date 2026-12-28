import { Fragment, useCallback, useState, type ReactNode } from "react";
import { useKey, useLayer } from "./keys.ts";

/** A key as keycaps; a combination ("Cmd", "Enter") is its caps joined by a plus. */
const caps = (...parts: string[]): ReactNode =>
  parts.map((part, i) => (
    <Fragment key={part}>
      {i > 0 && "+"}
      <kbd>{part}</kbd>
    </Fragment>
  ));

/** Every key Funtown answers to: the cap, where it works, what it does. */
const ROWS: { key: ReactNode; where: string; what: string }[] = [
  { key: caps("Space"), where: "Town, classroom, plain list, any pane", what: "Goes to the next thing that needs you and opens its pane; wraps." },
  { key: caps("Shift", "Space"), where: "Town, classroom, plain list, any pane", what: "Goes to the previous one." },
  { key: caps("Enter"), where: "An open card", what: "Sends a light card when the Send button shows the Enter key (its choices start as the agent's pick); on any other card it says why. The button shows the key only while Enter would send: a second after the card shows, with no text box or terminal holding the keyboard. Esc stops a send in the 1.5 s before it goes." },
  { key: caps("Enter"), where: "Town, no pane open", what: "Goes into the marked house." },
  { key: caps("Enter"), where: "Classroom, no pane open", what: "Presses the board: the king walks up to it and its words show. A click on the board does the same." },
  { key: caps("Esc"), where: "Classroom, board pressed", what: "Steps back from the board. A second click on the board does the same." },
  { key: caps("Esc"), where: "Everywhere but the terminal", what: "Closes the top layer, one per press: the undo window, a text box (its text stays), this sheet, a pane, the pressed board, the classroom, the mark." },
  {
    key: (
      <>
        <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd>
      </>
    ),
   
    where: "Town, no pane open",
    what: "Move the mark to the nearest house that way on screen.",
  },
  { key: (<><kbd>1</kbd>–<kbd>4</kbd></>), where: "An open card", what: "Chooses in the current question (toggles it on a multi-select), or Approve and Keep planning on a plan. On a card with several questions a single choice, the chosen one again too, moves on to the next question with no answer, else to the next one, and stays on the last. Never sends." },
  { key: caps("Q"), where: "An open card", what: "Asks the Queen for her word on an open card, a second after it shows; one ask per press. It spends some usage, and says why when it won't ask." },
  { key: caps("D"), where: "An open card", what: "Shows or hides the raw detail. Never sends." },
  { key: caps("R"), where: "Pane of a background lead", what: "Puts the cursor in the reply box when the terminal is hidden, in the terminal when it is shown." },
  { key: caps("Cmd", "Enter"), where: "The reply box", what: "Sends the reply. Plain Enter is a new line." },
  { key: caps("N"), where: "Town with a marked house, classroom, no pane open", what: "The marked house, or the room you're in: What next." },
  { key: caps("P"), where: "The What next pane; town with a marked house, classroom, no pane open", what: "Shows or hides the plan's specs, each with its state, the current one marked. Outside the pane it opens What next with them shown. In a house without a plan there is nothing to show." },
  { key: (<><kbd>1</kbd>–<kbd>9</kbd></>), where: "The What next pane", what: "Picks that recipe and puts the keyboard in its first empty blank." },
  { key: caps("0"), where: "The What next pane", what: "Picks your own prompt and goes to Start: Enter starts." },
  { key: caps("Enter"), where: "The What next pane", what: "Starts the recommended step, a second after it shows; Esc stops it for 1.5 s; when it won't it says why." },
  { key: caps("Cmd", "Enter"), where: "The What next pane, a field of the open row", what: "Starts it." },
  { key: caps("M"), where: "Outside typing places", what: "Opens the next letter: the pane of the character with the newest letter, then the next newest, wrapping." },
  { key: caps("L"), where: "Outside typing places", what: "Flips between the town and the plain list, keeping the house." },
  { key: caps("?"), where: "Outside typing places", what: "Opens this sheet. The keyboard icon does the same." },
  { key: caps("Cmd", "Esc"), where: "The terminal", what: "Leaves it: the keyboard is back in the pane and the terminal stays shown." },
];

/** The key sheet: a pane listing every key and where it works; Esc closes it (its layer, above the panes). */
export function KeySheet({ onClose }: { onClose: () => void }) {
  useLayer("sheet", true, onClose);
  return (
    <aside className="pane keysheet" role="dialog" aria-label="Key sheet">
      <button type="button" className="close" aria-label="Close key sheet" title="Close" onClick={onClose}>✕</button>
      <h2>Keys</h2>
      <p>In a text box or the terminal every key is typing, and Funtown takes none. With Cmd, Ctrl or Option held, a key is the browser's. While a lead you started is on its way, what you type goes to it; Esc gives the page its keys back.</p>
      <table>
        <thead>
          <tr><th>Key</th><th>Where</th><th>What it does</th></tr>
        </thead>
        <tbody>
          {ROWS.map((row, i) => (
            <tr key={i}>
              <td className="key">{row.key}</td>
              <td>{row.where}</td>
              <td>{row.what}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </aside>
  );
}

/** The key sheet's state for a page: whether it is open, a way to open it (the ? key, or an icon) and one to close it. */
export function useKeySheet(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  useKey("?", show);
  return [open, show, hide];
}
