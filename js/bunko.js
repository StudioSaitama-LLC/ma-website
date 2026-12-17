/* 間文庫。表紙は単独、目次から先は奇数頁を右に置いて読む。 */
(() => {
  "use strict";

  const COVER = 0, TOC = 1, FIRST = 3;
  const fontSizes = {
    phone: { small: 15, normal: 18, large: 22 },
    spread: { small: 18, normal: 20, large: 25 }
  };

  function chapterLabel(chapter) {
    const digits = "〇一二三四五六七八九";
    const n = chapter.no;
    const numeral = n < 10 ? digits[n] : n < 100
      ? (n < 20 ? "" : digits[Math.floor(n / 10)]) + "十" + (n % 10 ? digits[n % 10] : "")
      : String(n);
    return numeral + "、" + chapter.title;
  }

  // しおりの位置は頁番号ではなく章内の文字位置。段落の字下げ・改行は数えない。
  function wrap(text, chars, offset, indent, box) {
    const letters = Array.from(text);
    const lines = [];
    let i = 0;
    while (i < letters.length) {
      let end = Math.min(letters.length, i + chars - (indent ? 1 : 0));
      // 行末の始め括弧、次の行頭の句読点や閉じ括弧を避ける。
      while (end > i + 1 && end < letters.length &&
             (/[「『（【《〈〔“‘]/.test(letters[end - 1]) ||
              /[。、，．！？：；」』）】》〉〕”’々ーっゃゅょッャュョ]/.test(letters[end]))) end--;
      lines.push({ text: letters.slice(i, end).join(""), offset: offset + i, indent, box });
      indent = false;
      i = end;
    }
    return lines;
  }

  function paginate(chapters, chars, columns, spread) {
    const pages = [{ cover: true }];
    const mid = Math.ceil(chapters.length / 2);
    pages.push({ toc: chapters.slice(0, mid) }, { toc: chapters.slice(mid) });
    for (const chapter of chapters) {
      chapter.start = pages.length;
      let lines = [{ title: true, text: chapterLabel(chapter), offset: 0 }, { text: "", offset: 0 }];
      let offset = 1;
      function append(rows, figure) {
        pages.push({ chapter, lines: rows, figure, offset: rows.length ? rows[0].offset : offset });
      }

      // 図の直前の本文を図と一緒に収める。見開きでは図1〜3が左に来るよう手前の頁に分ける。
      function placeFigure(figure) {
        const side = figure.layout === "side";
        const bottom = figure.layout === "bottom";
        const capacity = side ? Math.floor(columns / 2) : 0;
        const above = [];
        if (bottom) {
          // 図4の上は半分の行長で組み直し、溢れる分だけ前の頁に残す。
          while (lines.length && !lines[lines.length - 1].title) {
            const last = lines[lines.length - 1];
            const short = wrap(last.text, Math.ceil(chars / 2), last.offset, last.indent, last.box);
            if (above.length + short.length > columns) break;
            above.unshift(...short);
            lines.pop();
          }
        }
        let count = Math.max(0, Math.ceil((lines.length - capacity) / columns));
        if (spread && !bottom && (pages.length + count) % 2) count++;
        while (count > 0) {
          const take = Math.min(columns, Math.round(lines.length / (count + capacity / columns)));
          append(lines.splice(0, take));
          count--;
        }
        append(bottom ? above : lines, { ...figure, offset });
        lines = [];
      }

      for (const block of chapter.blocks) {
        if (block.layout) {
          placeFigure(block);
          offset++;
        } else {
          // 囲みの罫線と余白に一字分を空ける。
          lines.push(...wrap(block.text, block.box ? chars - 1 : chars, offset, !block.box, block.box));
          offset += Array.from(block.text).length;
        }
      }
      while (lines.length) append(lines.splice(0, columns));
    }
    return pages;
  }

  function readChapter(section) {
    const blocks = [];
    for (const node of section.querySelectorAll(".prose p:not(.fold-end), .manifesto-figure")) {
      if (node.tagName === "FIGURE") {
        blocks.push({ layout: node.dataset.layout, image: node.querySelector("img") });
      } else {
        blocks.push({ text: node.textContent, box: node.parentElement.classList.contains("manifesto-box") });
      }
    }
    return { no: Number(section.id.slice(2)), title: section.dataset.title, blocks };
  }

  function element(tag, name, text) {
    const el = document.createElement(tag);
    el.className = name;
    if (text) el.textContent = text;
    return el;
  }

  const book = document.getElementById("bunko");
  const source = book.nextElementSibling;
  const chapters = Array.from(source.querySelectorAll(".chapter"), readChapter);
  const title = book.querySelector(".bunko-title").textContent;
  const frame = book.querySelector(".bunko-frame");
  const cover = book.querySelector(".bunko-cover");
  const leaves = book.querySelector(".bunko-leaves");
  const prev = book.querySelector(".bunko-prev");
  const next = book.querySelector(".bunko-next");
  const select = book.querySelector("select");
  const status = book.querySelector("[role=status]");
  const wide = window.matchMedia("(min-width: 960px)");
  const key = "ma-bunko";
  let pages, index, bookmark;

  function contents(entries, first) {
    const toc = element("div", "bunko-toc");
    if (first) toc.append(element("h2", "bunko-toc-title", "目次"));
    for (const chapter of entries) {
      const button = element("button", "bunko-entry");
      button.type = "button";
      const number = chapter.start - FIRST + 1;
      button.setAttribute("aria-label", chapterLabel(chapter) + "、" + number + "頁");
      button.append(element("span", "bunko-entry-name", chapterLabel(chapter)),
                    element("span", "bunko-leader"), element("span", "bunko-page-ref", String(number)));
      button.addEventListener("click", () => {
        go(chapter.start);
        frame.focus({ preventScroll: true });
      });
      toc.append(button);
    }
    return toc;
  }

  function leaf(i) {
    const page = pages[i];
    const sheet = element("div", "bunko-page");
    if (!page) return sheet; // 最後の見開きが片頁なら左側は空白。
    if (page.toc) {
      sheet.append(contents(page.toc, i === TOC));
      return sheet;
    }
    const number = i - FIRST + 1;
    const odd = number % 2 === 1;
    const head = element("div", "bunko-running", odd ? page.chapter.title : title);
    const folio = element("span", "bunko-folio", String(number));
    if (!odd) folio.classList.add("is-left");
    sheet.append(head, folio);
    const text = element("div", "bunko-text");
    for (const line of page.lines) {
      const column = element(line.title ? "h3" : "span", "bunko-line", line.text);
      if (line.indent) column.classList.add("is-indent");
      if (line.box) column.classList.add("is-box");
      if (line.title) column.style.setProperty("--length", Array.from(line.text).length);
      text.append(column);
    }
    sheet.append(text);
    if (page.figure) {
      sheet.classList.add("with-" + page.figure.layout);
      const image = page.figure.image.cloneNode();
      image.className = "bunko-figure";
      sheet.append(image);
    }
    return sheet;
  }

  function show(target) {
    // 見開きで左頁に飛んでも、しおりは指定された章・文字位置を覚えておく。
    index = wide.matches && target > COVER && target % 2 === 0 ? target - 1 : target;
    const closed = index === COVER;
    cover.hidden = !closed;
    leaves.hidden = closed;
    book.classList.toggle("is-open", !closed);
    leaves.replaceChildren();
    if (!closed) {
      cover.classList.add("is-read");
      leaves.append(leaf(index));
      if (wide.matches) leaves.append(leaf(index + 1));
    }
    const end = Math.min(index + (wide.matches && !closed ? 1 : 0), pages.length - 1);
    prev.disabled = closed;
    next.disabled = end === pages.length - 1;
    status.textContent = closed ? "表紙" : index < FIRST ? "目次" + (wide.matches ? "" : " " + index)
      : pages[index].chapter.title + "、" + (index - FIRST + 1)
        + (end === index ? "" : "〜" + (end - FIRST + 1)) + "頁";
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ version: book.dataset.version, size: select.value, bookmark }));
    } catch (_) { /* 保存できない環境でもそのまま読める。 */ }
  }

  function go(target, fromLink = false) {
    const page = pages[target];
    if (!page) return;
    // 図のある頁は、文字サイズを替えても同じ図が開くようにする。
    bookmark = page.chapter
      ? { no: page.chapter.no, offset: page.figure ? page.figure.offset : page.offset }
      : { front: target };
    show(target);
    save();
    // 章へのリンクから読み進めた後、再読み込みで章頭に戻るのを防ぐ。
    if (!fromLink && /^#ch\d+$/.test(location.hash)) {
      history.replaceState(history.state, "", "#bunko");
    }
  }

  function turn(direction) {
    const step = wide.matches && index !== COVER ? 2 : 1;
    const target = Math.max(COVER, index + step * direction);
    const left = wide.matches && target > COVER && pages[target + 1];
    go(left && left.figure ? target + 1 : target);
  }

  let lastGrid;
  function reflow() {
    // 本文だけサイト全体の拡大縮小を相殺し、実際の紙面に収まる字数と行数で組む。
    const zoom = parseFloat(getComputedStyle(document.body).zoom) || 1;
    const width = wide.matches ? 262 : document.body.clientWidth * zoom * 0.8;
    const size = (wide.matches ? fontSizes.spread : fontSizes.phone)[select.value];
    book.style.setProperty("--page", width / zoom + "px");
    book.style.setProperty("--text-page", width + "px");
    book.style.setProperty("--text-zoom", 1 / zoom);
    book.style.setProperty("--text-size", size + "px");
    const chars = Math.max(2, Math.floor(width * 1.28 / size));
    const columns = Math.max(2, Math.floor(width * 0.86 / (size * 1.6)));
    const grid = [wide.matches, chars, columns].join("/");
    if (grid === lastGrid) return;
    lastGrid = grid;
    book.style.setProperty("--columns", columns);
    pages = paginate(chapters, chars, columns, wide.matches);
    let target = COVER;
    if (bookmark) {
      if (bookmark.front === TOC || bookmark.front === TOC + 1) target = bookmark.front;
      for (let i = FIRST; i < pages.length; i++) {
        const page = pages[i];
        if (page.chapter.no === bookmark.no && page.offset <= bookmark.offset) target = i;
      }
    }
    show(target);
  }

  function openChapter() {
    const chapter = chapters.find(ch => location.hash === "#ch" + ch.no);
    if (!chapter) return;
    go(chapter.start, true);
    book.scrollIntoView({ block: "start" });
  }

  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Object.hasOwn(fontSizes.phone, saved.size)) {
      select.value = saved.size;
      if (saved.version === book.dataset.version) bookmark = saved.bookmark;
    }
  } catch (_) { /* 保存していない場合は表紙から。 */ }
  reflow();
  source.hidden = true;
  book.hidden = false;
  openChapter();
  window.addEventListener("hashchange", openChapter);
  window.addEventListener("resize", reflow);
  wide.addEventListener("change", reflow);
  select.addEventListener("change", () => { reflow(); save(); });
  next.addEventListener("click", () => turn(1));
  prev.addEventListener("click", () => turn(-1));
  cover.querySelector("button").addEventListener("click", () => {
    turn(1);
    frame.focus({ preventScroll: true });
  });
  leaves.addEventListener("click", event => {
    if (event.target.closest("button") || !window.getSelection().isCollapsed) return;
    const rect = leaves.getBoundingClientRect();
    turn(event.clientX < rect.left + rect.width / 2 ? 1 : -1);
  });
  frame.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      turn(event.key === "ArrowLeft" ? 1 : -1);
      frame.focus({ preventScroll: true });
    }
  });

  // 縦スクロールと拡大はブラウザに任せる。横に払うと、右綴じの向きにめくる。
  let touch;
  frame.addEventListener("touchstart", event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  frame.addEventListener("touchend", event => {
    if (!touch) return;
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // スワイプ後のクリックで二重にめくらない。
      if (event.cancelable) event.preventDefault();
      turn(dx > 0 ? 1 : -1);
    }
  }, { passive: false });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      cover.classList.add("is-visible");
      observer.disconnect();
    });
    observer.observe(cover);
  } else {
    cover.classList.add("is-visible");
  }
})();
