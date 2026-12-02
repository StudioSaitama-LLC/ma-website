(() => {
  const reader = document.querySelector(".reader");
  const area = reader.querySelector(".reader-area");
  const viewport = reader.querySelector(".reader-window");
  const track = reader.querySelector(".reader-track");
  const article = reader.querySelector(".reader-text");
  const stops = reader.querySelector(".reader-stops");
  const size = document.getElementById("reader-size");
  const next = document.getElementById("reader-next");
  const prev = document.getElementById("reader-prev");
  const position = document.getElementById("reader-position");
  const bookmarkKey = "ma-notion-reader:chapter-1";

  // しおりはページ番号ではなく、章の先頭からの文字位置で持つ。
  let length = 0;
  const paragraphs = Array.from(article.querySelectorAll("p"), p => {
    const start = length;
    length += p.textContent.length;
    return { node: p.firstChild, start, end: length };
  });
  if (!length) return;

  let offset = 0;
  let page = 0;
  let count = 1;
  let width = 0;
  try {
    document.documentElement.classList.toggle("light", localStorage.getItem("ma-theme") === "light");
    const saved = JSON.parse(localStorage.getItem(bookmarkKey));
    if (saved && Number.isInteger(saved.offset)) {
      offset = Math.max(0, Math.min(saved.offset, length - 1));
    }
    if (saved && Array.from(size.options).some(option => option.value === saved.size)) {
      size.value = saved.size;
    }
  } catch { /* 保存できない端末でも読める。 */ }

  function save() {
    try {
      localStorage.setItem(bookmarkKey, JSON.stringify({ offset, size: size.value }));
    } catch { /* 保存できない端末では、この画面の中だけで位置を保つ。 */ }
  }

  const range = document.createRange();
  function pageOf(index) {
    const p = paragraphs.find(p => index < p.end);
    range.setStart(p.node, index - p.start);
    range.setEnd(p.node, index - p.start + 1);
    const glyph = range.getBoundingClientRect();
    const distance = article.getBoundingClientRect().right - (glyph.left + glyph.right) / 2;
    return Math.max(0, Math.min(count - 1, Math.floor(distance / width)));
  }

  function firstOffset(target) {
    let lo = 0;
    let hi = length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (pageOf(mid) < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function display(target) {
    page = target;
    position.textContent = (page + 1) + " / " + count;
    prev.disabled = page === 0;
    next.disabled = page === count - 1;
  }

  function recordPage(target) {
    if (target === page) return;
    display(target);
    offset = firstOffset(page);
    save();
  }

  function layout() {
    reader.dataset.size = size.value;
    // 右から左への組み。ページ幅を行送りの倍数にして、左端に半行出るのを防ぐ。
    const line = parseFloat(getComputedStyle(article).lineHeight);
    width = Math.max(1, Math.floor(area.clientWidth / line)) * line;
    viewport.style.width = width + "px";
    count = Math.max(1, Math.ceil((article.getBoundingClientRect().width - 0.5) / width));
    track.style.width = width * count + "px";
    track.style.setProperty("--page-width", width + "px");
    stops.replaceChildren(...Array.from({ length: count }, () => document.createElement("span")));
    display(pageOf(offset));
    viewport.scrollLeft = -page * width;
  }

  function turn(delta) {
    const target = Math.max(0, Math.min(count - 1, page + delta));
    viewport.scrollLeft = -target * width;
    recordPage(target);
  }

  reader.classList.add("is-paged");
  reader.querySelector(".reader-nav").hidden = false;
  layout();

  viewport.addEventListener("scroll", () => {
    recordPage(Math.max(0, Math.min(count - 1, Math.round(-viewport.scrollLeft / width))));
  }, { passive: true });
  next.addEventListener("click", () => turn(1));
  prev.addEventListener("click", () => turn(-1));
  document.addEventListener("keydown", event => {
    if (event.target === size || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    turn(event.key === "ArrowLeft" ? 1 : -1);
  });
  size.addEventListener("change", () => {
    layout();
    save();
  });
  new ResizeObserver(layout).observe(area);
})();
