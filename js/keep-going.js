// Lets the reading of a file go on while the app is hidden, for as long as the phone allows it.
// PDF.js draws a page in animation frames, and those stop as soon as another app is in front.
let running = 0;
let lock = null;
const realFrame = window.requestAnimationFrame.bind(window);

function frame(work) {
  let id = 0;
  let isDone = false;
  const go = (time) => {
    if (isDone) return;
    isDone = true;
    cancelAnimationFrame(id);
    document.removeEventListener('visibilitychange', whenHidden);
    work(time);
  };
  // A message is not slowed down in a hidden page, a timer is.
  function whenHidden() {
    if (!document.hidden) return;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); go(performance.now()); };
    port2.postMessage(0);
  }
  id = realFrame(go);
  document.addEventListener('visibilitychange', whenHidden);
  whenHidden();
  return id;
}

// The screen stays on while a file is read: a phone that locks itself stops the app.
async function holdScreen() {
  if (!running || document.hidden || lock) return;
  try {
    lock = await navigator.wakeLock?.request('screen') || null;
    lock?.addEventListener('release', () => { lock = null; });
    if (!running) lock?.release();
  } catch { /* battery saver, or a browser without it */ }
}
document.addEventListener('visibilitychange', holdScreen);

// Gives a function to call when the work is over.
export function keepGoing() {
  running += 1;
  window.requestAnimationFrame = frame;
  holdScreen();
  let isOver = false;
  return () => {
    if (isOver) return;
    isOver = true;
    running -= 1;
    if (running) return;
    window.requestAnimationFrame = realFrame;
    lock?.release();
  };
}
