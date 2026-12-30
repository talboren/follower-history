// Runs before first paint. src/use-theme.ts takes over from here.
(() => {
  let choice = null;
  try {
    choice = localStorage.getItem("theme");
  } catch {}
  const isDark =
    choice === "dark" || (choice !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", isDark);
})();
