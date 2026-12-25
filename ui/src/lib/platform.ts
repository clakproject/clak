// The system the page runs on, by its class on <html> (clak.css). Loaded before anything is
// drawn (window.ts).
export const mac: boolean = /Macintosh|Mac OS X/.test(navigator.userAgent);
document.documentElement.classList.add(mac ? "mac" : "win");
