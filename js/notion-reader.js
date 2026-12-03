(() => {
  const reader = document.querySelector(".reader");
  const area = reader.querySelector(".reader-area");
  const viewport = reader.querySelector(".reader-window");
  const track = reader.querySelector(".reader-track");
  const article = reader.querySelector(".reader-text");
  const front = Array.from(track.querySelectorAll(".reader-front"));
  const firstTextPage = front.length;
  const heading = document.getElementById("chapter-heading");
  const chapterTitle = heading.textContent;
  const stops = reader.querySelector(".reader-stops");
  const orientation = reader.querySelector(".reader-orientation");
  const horizontal = orientation.querySelector('[value="horizontal"]');
  const size = document.getElementById("reader-size");
  const next = document.getElementById("reader-next");
  const prev = document.getElementById("reader-prev");
  const position = document.getElementById("reader-position");
  const total = document.getElementById("reader-total");
  const bookmarkKey = "ma-notion-reader:chapter-1";

  // しおりはページ番号ではなく、章の先頭からの文字位置で持つ。
  let length = 0;
  const paragraphs = Array.from(article.querySelectorAll("p"), p => {
    const start = length;
    length += p.textContent.length;
    return { node: p.firstChild, start, end: length };
  });
  if (!length) return;

  let offset = null;
  let page = 0;
  let count = 1;
  let width = 0;
  try {
    document.documentElement.classList.toggle("light", localStorage.getItem("ma-theme") === "light");
    const saved = JSON.parse(localStorage.getItem(bookmarkKey));
    if (saved && Number.isInteger(saved.offset)) {
      offset = Math.max(0, Math.min(saved.offset, length - 1));
      page = firstTextPage;
    }
    if (saved && Array.from(size.options).some(option => option.value === saved.size)) {
      size.value = saved.size;
    }
    if (saved && saved.orientation === "horizontal") horizontal.checked = true;
  } catch { /* 保存できない端末でも読める。 */ }

  function save() {
    try {
      localStorage.setItem(bookmarkKey, JSON.stringify({
        offset, size: size.value, orientation: reader.dataset.orientation
      }));
    } catch { /* 保存できない端末では、この画面の中だけで位置を保つ。 */ }
  }

  const range = document.createRange();
  function pageOf(index) {
    const p = paragraphs.find(p => index < p.end);
    range.setStart(p.node, index - p.start);
    range.setEnd(p.node, index - p.start + 1);
    const glyph = range.getBoundingClientRect();
    const bounds = article.getBoundingClientRect();
    const center = (glyph.left + glyph.right) / 2;
    const distance = horizontal.checked ? center - bounds.left : bounds.right - center;
    return Math.max(firstTextPage, Math.min(count - 1, firstTextPage + Math.floor(distance / width)));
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
    position.textContent = page < firstTextPage
      ? (front[page].getAttribute("aria-label") || front[page].querySelector("h2").textContent) + "。"
      : chapterTitle + "、" + (page + 1) + "ページ。";
    prev.disabled = page === 0;
    next.disabled = page === count - 1;
    front.forEach((sheet, i) => { sheet.inert = i !== page; });
    article.inert = page < firstTextPage;
  }

  function recordPage(target) {
    if (target === page) return;
    display(target);
    if (page >= firstTextPage) {
      offset = firstOffset(page);
      save();
    }
  }

  function scrollToPage(target) {
    viewport.scrollLeft = (horizontal.checked ? target : -target) * width;
  }

  function layout() {
    reader.dataset.size = size.value;
    reader.dataset.orientation = horizontal.checked ? "horizontal" : "vertical";
    next.textContent = horizontal.checked ? "次へ →" : "← 次へ";
    prev.textContent = horizontal.checked ? "← 前へ" : "前へ →";
    if (!area.clientWidth || !area.clientHeight) return;
    // 縦組みは行送りの倍数、横組みは画面に収まる一段をページ幅にする。
    const line = parseFloat(getComputedStyle(article).lineHeight);
    width = horizontal.checked ? area.clientWidth
      : Math.max(1, Math.floor(area.clientWidth / line)) * line;
    viewport.style.width = width + "px";
    track.style.setProperty("--page-width", width + "px");
    const textWidth = horizontal.checked ? article.scrollWidth : article.getBoundingClientRect().width;
    count = firstTextPage + Math.max(1, Math.ceil((textWidth - 0.5) / width));
    track.style.width = width * count + "px";
    stops.replaceChildren(...Array.from({ length: count }, (_, index) => {
      const sheet = document.createElement("span");
      if (index >= firstTextPage) {
        sheet.dataset.chapter = chapterTitle;
        sheet.dataset.folio = index + 1;
      }
      return sheet;
    }));
    total.textContent = "全" + count + "ページ";
    display(page < firstTextPage ? page : pageOf(offset));
    scrollToPage(page);
  }

  function turn(delta) {
    const target = Math.max(0, Math.min(count - 1, page + delta));
    scrollToPage(target);
    recordPage(target);
  }

  reader.classList.add("is-paged");
  heading.classList.add("visually-hidden");
  reader.querySelector(".reader-nav").hidden = false;
  orientation.hidden = false;
  layout();

  viewport.addEventListener("scroll", () => {
    const distance = horizontal.checked ? viewport.scrollLeft : -viewport.scrollLeft;
    recordPage(Math.max(0, Math.min(count - 1, Math.round(distance / width))));
  }, { passive: true });
  next.addEventListener("click", () => turn(1));
  prev.addEventListener("click", () => turn(-1));
  function openText(event, index) {
    event.preventDefault();
    offset = index;
    display(pageOf(offset));
    scrollToPage(page);
    viewport.focus({ preventScroll: true });
    save();
  }
  reader.querySelector(".reader-ribbon").addEventListener("click", event => openText(event, offset ?? 0));
  reader.querySelector(".reader-toc a").addEventListener("click", event => openText(event, 0));
  document.addEventListener("keydown", event => {
    if (event.target === size || orientation.contains(event.target) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const forwardKey = horizontal.checked ? "ArrowRight" : "ArrowLeft";
    turn(event.key === forwardKey ? 1 : -1);
  });
  function changeLayout() {
    layout();
    save();
  }
  orientation.addEventListener("change", changeLayout);
  size.addEventListener("change", changeLayout);
  new ResizeObserver(layout).observe(area);
})();
