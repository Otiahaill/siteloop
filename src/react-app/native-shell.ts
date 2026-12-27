/**
 * Native-app shell behaviour: no zoom, no pull-to-refresh, no browser back/forward jumps.
 */

type BackResult = "handled" | "root";

let installed = false;
let currentHref = "";

function isStandaloneDisplay() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Back never changes pages: the bottom nav is how users move around.
 * Only an open overlay (tour or modal/sheet) is closed.
 */
export function handleAppBack(): BackResult {
  const tour = document.querySelector<HTMLElement>(".tour-root");
  if (tour) {
    const skip = Array.from(tour.querySelectorAll<HTMLButtonElement>("button")).find((b) => /skip tour/i.test(b.textContent || ""));
    if (skip) {
      skip.click();
      return "handled";
    }
  }
  const backdrops = document.querySelectorAll<HTMLElement>(".modal-backdrop");
  const backdrop = backdrops[backdrops.length - 1];
  if (backdrop) {
    backdrop.click();
    return "handled";
  }
  return "root";
}

function installZoomGuards() {
  const stop = (event: Event) => event.preventDefault();
  // iOS Safari pinch gestures
  document.addEventListener("gesturestart", stop, { passive: false });
  document.addEventListener("gesturechange", stop, { passive: false });
  document.addEventListener("gestureend", stop, { passive: false });

  // Multi-touch pinch
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );

  // Double-tap zoom (ignore form fields so typing/caret placement still works)
  let lastTouchEnd = 0;
  document.addEventListener(
    "touchend",
    (event) => {
      const now = Date.now();
      const target = event.target as HTMLElement | null;
      const editable = target?.closest("input, textarea, select, [contenteditable]");
      if (!editable && now - lastTouchEnd <= 320) event.preventDefault();
      lastTouchEnd = now;
    },
    { passive: false },
  );

  // Ctrl/⌘ + wheel zoom and keyboard zoom shortcuts
  window.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );
  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && ["+", "-", "=", "0"].includes(event.key)) event.preventDefault();
  });
}

function inHorizontalScroller(target: EventTarget | null) {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    if ((style.overflowX === "auto" || style.overflowX === "scroll") && node.scrollWidth > node.clientWidth + 2) return true;
    node = node.parentElement;
  }
  return false;
}

function installEdgeSwipeGuard() {
  let edgeStart = false;
  let startX = 0;
  let startY = 0;
  // Block the gesture at its start when it begins on a screen edge (where the browser allows it).
  window.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.touches[0];
      if (!touch || event.touches.length !== 1) return;
      const nearEdge = touch.clientX < 24 || touch.clientX > window.innerWidth - 24;
      if (!nearEdge) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (inHorizontalScroller(event.target)) return;
      if (event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.touches[0];
      if (!touch || event.touches.length !== 1) {
        edgeStart = false;
        return;
      }
      startX = touch.clientX;
      startY = touch.clientY;
      const nearEdge = startX < 24 || startX > window.innerWidth - 24;
      edgeStart = nearEdge && !inHorizontalScroller(event.target);
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      if (!edgeStart) return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = Math.abs(touch.clientX - startX);
      const dy = Math.abs(touch.clientY - startY);
      // Horizontal drag starting at the screen edge = browser back/forward swipe.
      if (dx > 6 && dx > dy && event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
}

function installHistoryLock() {
  currentHref = window.location.href;
  const originalPush = history.pushState.bind(history);
  const originalReplace = history.replaceState.bind(history);
  history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    originalPush(data, unused, url);
    currentHref = window.location.href;
  };
  history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    originalReplace(data, unused, url);
    currentHref = window.location.href;
  };

  // Keep one spare same-document entry behind us so Back fires popstate instead of leaving the app.
  originalPush({ slLock: true }, "", window.location.href);
  currentHref = window.location.href;

  window.addEventListener(
    "popstate",
    (event) => {
      // Swallow the browser history change before React Router sees it, and stay on the current screen.
      event.stopImmediatePropagation();
      originalPush({ slLock: true }, "", currentHref || window.location.href);
      handleAppBack();
    },
    true,
  );
}

function installNativeChrome() {
  document.addEventListener("contextmenu", (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable], .selectable-text, .a4-page, .a4-sheet")) return;
    event.preventDefault();
  });
  document.addEventListener("dragstart", (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("img, svg, a")) event.preventDefault();
  });
}

export function installNativeShell() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  document.documentElement.classList.add("native-shell");
  if (isStandaloneDisplay()) document.documentElement.classList.add("standalone");
  installZoomGuards();
  installEdgeSwipeGuard();
  installHistoryLock();
  installNativeChrome();
}
