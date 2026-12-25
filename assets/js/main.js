const menuButton = document.querySelector(".menu-toggle");
const mainNav = document.querySelector("#main-nav");

if (menuButton && mainNav) {
  menuButton.addEventListener("click", () => {
    const isOpen = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "باز کردن منو" : "بستن منو");
    mainNav.classList.toggle("is-open", !isOpen);
  });

  mainNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      menuButton.setAttribute("aria-expanded", "false");
      menuButton.setAttribute("aria-label", "باز کردن منو");
      mainNav.classList.remove("is-open");
    });
  });
}

const revealItems = document.querySelectorAll("[data-reveal]");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if ("IntersectionObserver" in window && !reducedMotion) {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.14 });

  revealItems.forEach((item) => revealObserver.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}

// Windows download: use the installer from the "windows-latest" release when it exists
const windowsButton = document.querySelector("#windows-download");
const windowsStatus = document.querySelector("#windows-status");

if (windowsButton) {
  fetch("https://api.github.com/repos/k473nm/nova-music/releases/tags/windows-latest")
    .then((response) => (response.ok ? response.json() : null))
    .then((release) => {
      const exe = release?.assets?.find((asset) => /\.exe$/i.test(asset.name));
      if (!exe) return;
      windowsButton.href = exe.browser_download_url;
      windowsButton.removeAttribute("target");
      windowsButton.removeAttribute("rel");
      windowsButton.setAttribute("download", "");
      const build = (/build\s+(\d+)/.exec(release.body || "") || [])[1];
      if (windowsStatus) windowsStatus.textContent = build ? "نسخهٔ " + build + " آماده است" : "آمادهٔ دانلود";
    })
    .catch(() => {});
}
