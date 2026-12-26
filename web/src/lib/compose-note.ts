// Writing a note from anywhere (coregateway#252): + asks for the Feed's chat
// box, and the Feed, open already or about to be, takes the asking and
// focuses it.

let wanted = false;
const listeners = new Set<() => void>();

// holdKeyboard brings a phone's keyboard up within the tap, which is the only
// time some browsers allow it, on a field nobody sees. It stays up as the
// focus moves on to the chat box, however long that takes to arrive.
function holdKeyboard() {
  const field = document.createElement("textarea");
  field.setAttribute("aria-label", "Opening the Feed");
  field.tabIndex = -1;
  // 16px, or iOS zooms in on it.
  field.style.cssText = "position:fixed;bottom:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none";
  document.body.append(field);
  const drop = () => {
    clearTimeout(late);
    field.remove();
  };
  // The Feed never came (its page couldn't load): let the keyboard go.
  const late = setTimeout(drop, 5000);
  field.addEventListener("blur", drop, { once: true });
  field.focus({ preventScroll: true });
}

export function composeNote() {
  wanted = true;
  holdKeyboard();
  listeners.forEach((l) => l());
}

// onComposeNote runs focus when a note is asked for, or was just before the
// Feed opened; a frame later, once what the Feed was showing has settled.
export function onComposeNote(focus: () => void): () => void {
  let frame = 0;
  const take = () => {
    if (!wanted) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      wanted = false;
      focus();
    });
  };
  take();
  listeners.add(take);
  return () => {
    cancelAnimationFrame(frame);
    listeners.delete(take);
  };
}
