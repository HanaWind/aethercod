// Run with playwright-cli against the locally served production build (see README).
// This fixture only implements the bridge methods used in this test.
async (page) => {
  const entry = page.url().split("?")[0];
  if (!/^http:\/\/127\.0\.0\.1:\d+\/(index\.html)?$/.test(entry) || !await page.locator("[data-aethercod-entry]").count()) {
    throw new Error("Open the local Aethercod production build in an isolated Playwright session first.");
  }
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const nav = label => page.locator(".workspace-nav button").filter({ hasText: label }).click();
  const checkToolbar = async selector => {
    const control = page.locator(selector).first();
    await control.waitFor();
    const single = await control.evaluate(element => {
      const style = getComputedStyle(element);
      return style.borderTopStyle === "solid" && style.boxShadow === "none" &&
        style.backdropFilter === "none" && style.backgroundImage === "none" &&
        !element.querySelector(".optical-surface");
    });
    check(single, "Unexpected toolbar layers on " + selector);
  };
  const marker = present => page.waitForFunction(expected =>
    document.querySelector(".title-project")?.textContent.endsWith("（已修改）") === expected, present);
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.addInitScript(base => {
    if (location.href.split("?")[0] !== base) return;
    const type = { id: "person", name: "人物", icon: "UserRound", is_builtin: true };
    const id = i => (i + 1).toString(16).padStart(32, "0");
    const nodes = Array.from({ length: 400 }, (_, i) => ({
      id: id(i), name: "Test " + i, type_id: type.id, summary: "", is_favorite: false,
      color: i % 2 ? "#805ad5" : "#26ab88", x: .5, y: .5,
    }));
    // Old layouts may have outliers even within the normalized canvas.
    Object.assign(nodes[0], { position_saved: true, x: .94, y: .1 });
    Object.assign(nodes[1], { position_saved: true, x: -.25, y: 1.2 });
    const edges = nodes.flatMap((node, i) => [1, 7].map(step => ({
      id: i + "-" + step, source_id: node.id, target_id: id((i + step) % nodes.length), label: "认识",
    })));
    const state = {
      project: { name: "Test", path: "test.aethercod", era_name: "纪元", author: "", description: "" },
      types: [type], entities: nodes, writable: true, read_only: false, save_mode: "manual", save_interval: 5,
    };
    let record = { ...nodes[0], type, notes: "Test", remarks: "", tags: [], aliases: [], fields: [],
      custom_fields: {}, dates: [], relations: [], backlinks: [], created_at: "", updated_at: "", deleted_at: null };
    localStorage.setItem("aethercod-theme", "dark");
    localStorage.setItem("aethercod-language", "zh");
    localStorage.setItem("aethercod-transitions", ["?welcome", "?feedback"].includes(location.search) ? "on" : "off");
    localStorage.setItem("aethercod-recent-libraries", JSON.stringify([{
      name: "Chronicle of Aetherland",
      path: "D:\\世界\\Chronicle_of_Aetherland_extended_edition_2026.AETHERCOD",
    }]));
    if (location.search === "?no-webgl") {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === "webgl2" ? null : getContext.call(this, type, ...args);
      };
    }
    window.pywebview = { api: {
      window_maximized: async () => false,
      get_state: async () => location.search === "?welcome"
        ? { ...state, project: null, types: [], entities: [] }
        : structuredClone(state),
      get_entity: async () => structuredClone(record),
      get_history: async () => [],
      list_fields: async () => [],
      save_entity: async value => {
        if (window.failSave) throw new Error("Simulated save failure");
        record = structuredClone(value);
        return value;
      },
      delete_entity: async () => { throw new Error("Simulated delete failure"); },
      update_save_settings: async mode => {
        state.save_mode = mode;
        return structuredClone(state);
      },
      get_graph: async () => ({ nodes, edges }),
      get_timeline: async () => [],
    } };
  }, entry);

  // Check the visible text as well as the computed font. A border alone can grow.
  const checkLabels = async selector => {
    await page.evaluate(() => document.fonts.ready);
    const measure = button => button.evaluate(async el => {
      const host = el.closest(".startup-action, .recent-library") ?? el;
      await Promise.all(host.getAnimations({ subtree: true }).map(a => a.finished.catch(() => {})));
      const label = el.querySelector(".sidebar-action-label, .recent-copy strong") ?? el;
      const range = document.createRange();
      range.selectNodeContents(label.lastChild);
      const { x, y, width, height } = range.getBoundingClientRect();
      const style = getComputedStyle(label);
      return { font: [style.fontFamily, style.fontWeight, style.fontSize, style.lineHeight].join(" "),
        x, y, width, height };
    });
    for (const button of await page.locator(selector).all()) {
      const before = await measure(button);
      await button.hover();
      const hovered = await measure(button);
      await page.mouse.move(5, 5);
      check(before.font.includes("LINE Seed Sans") && before.font === hovered.font &&
        hovered.width > before.width * 1.02 && hovered.height > before.height * 1.02 &&
        JSON.stringify(before) === JSON.stringify(await measure(button)),
        "Text didn't scale and return with its original font on " + await button.innerText());
    }
  };

  await page.goto(entry + "?welcome");
  await page.locator(".recent-open").waitFor();
  const outlines = await page.locator('.optical-card[data-variant="clear"]').evaluateAll(cards =>
    cards.map(card => getComputedStyle(card, "::before").borderTopStyle));
  check(outlines.length === 2 && outlines.every(style => style === "solid"), "Dark card borders missing");
  await checkLabels(".startup-action button, .recent-open");

  const filename = page.locator(".recent-copy > span");
  check(/^Chron.*….*2026$/.test(await filename.innerText()), "Recent filename lost an end or kept the extension");
  await page.locator(".recent-open").hover();
  const tip = page.locator(".recent-tooltip");
  await tip.waitFor();
  check((await tip.innerText()).includes("D:\\世界\\Chronicle_of_Aetherland_extended_edition_2026.AETHERCOD"), "Incomplete library path");
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await page.goto(entry + "?feedback");
  await page.locator(".favorite-toggle").waitFor();
  await checkLabels(".workspace-nav button, .subtle-action, .entry-search .command-trigger");
  const relationToggle = page.locator(".relation-form-toggle");
  await relationToggle.click();
  const relationInput = page.locator(".relation-form input").first();
  await relationInput.fill("同伴");
  check(await relationToggle.getAttribute("aria-expanded") === "true", "Relation toggle did not open");
  await relationToggle.click();
  await relationInput.waitFor({ state: "detached" });
  await relationToggle.click();
  check(await relationInput.inputValue() === "同伴", "Collapsed relation lost its draft");
  await relationInput.press("Escape");
  await relationInput.waitFor({ state: "detached" });
  const toolbar = page.locator(".toolbar-right > button");
  check(await toolbar.count() === 5, "Missing entry toolbar buttons");
  for (const button of await toolbar.all()) {
    const icon = button.locator("svg");
    const before = await icon.boundingBox();
    // An odd icon in an even button can shift a pixel when the compositor releases the layer.
    check(before.width % 2 === 0 && before.height % 2 === 0, "Half-pixel toolbar icon inset");
    await button.hover();
    await button.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const hovered = await icon.boundingBox();
    check(Math.abs(hovered.width / before.width - 1.075) < .001, "Inconsistent toolbar scale");
    await page.mouse.move(5, 5);
    await button.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    check(JSON.stringify(before) === JSON.stringify(await icon.boundingBox()), "Toolbar icon moved after hover");
  }
  const notices = page.locator('.status-toast-slot[aria-hidden="false"] .status-toast');
  for (let i = 0; i < 4; i++) await page.locator(".favorite-toggle").click();
  await page.waitForFunction(() => document.querySelectorAll(".status-toast-slot").length === 3 &&
    !document.querySelector('.status-toast-slot[aria-hidden="true"]'));
  await notices.evaluateAll(items => Promise.all(items.flatMap(el =>
    el.parentElement.getAnimations().map(a => a.finished.catch(() => {})))));
  const stack = await notices.evaluateAll(items => items.map(el => {
    const { y, height } = el.getBoundingClientRect();
    return { y, height, text: el.textContent };
  }));
  check(stack[0].text === stack[2].text && stack[0].text !== stack[1].text &&
    stack.slice(1).every((item, i) => Math.abs(item.y - stack[i].y - stack[i].height / 6) < .5),
    "Notification overlap or replacement order regressed");
  await nav("设置");
  const switchFor = name => page.locator('.motion-preferences input[name="' + name + '"]');
  await switchFor("particles").uncheck();
  await checkLabels(".workspace-nav button");
  await switchFor("feedback").uncheck();
  await switchFor("all").uncheck();
  check(await switchFor("pages").isDisabled(), "Motion master switch did not pause options");
  await switchFor("all").check();
  check(!await switchFor("feedback").isChecked() && !await switchFor("particles").isChecked() &&
    await switchFor("menus").isChecked(), "Master switch discarded motion preferences");
  await switchFor("feedback").check();
  await switchFor("particles").check();
  await page.goto(entry + "?smoke");
  await page.locator(".sidebar-toggle").click();
  const book = page.locator(".sidebar[data-collapsed=true] .library-selector");
  await book.click();
  await page.locator(".library-goo-action").first().waitFor();
  const clear = await page.evaluate(() => {
    const header = document.querySelector(".main-panel header").getBoundingClientRect();
    const actions = [...document.querySelectorAll(".library-goo-action")].map(el => el.getBoundingClientRect());
    const rail = document.querySelector(".sidebar").getBoundingClientRect();
    return actions.length === 6 && actions.every((b, i) => b.y >= header.bottom && b.left > rail.right &&
      Math.abs(b.x - actions[0].x) < .01 && b.right < 140 &&
      b.bottom <= innerHeight && actions.slice(0, i).every(a => Math.hypot(a.x - b.x, a.y - b.y) >= 55));
  });
  check(clear, "Collapsed menu overlaps the toolbar or buttons");
  await page.keyboard.press("Escape");
  check(await book.evaluate(el => document.activeElement === el), "Book lost focus after closing the menu");
  await page.locator(".sidebar-toggle").click();
  const favorite = page.locator(".favorite-toggle");
  await favorite.click();
  await marker(true);
  await favorite.click();
  await marker(false);
  const tags = page.locator(".category-input");
  await page.locator(".category-label").click();
  await tags.fill("取消这次修改");
  await marker(true);
  await tags.press("Escape");
  await marker(false);
  await page.locator(".category-label").click();
  await tags.fill("航线，港口");
  await tags.press("Control+s");
  await marker(false);
  check(await page.evaluate(async () => (await window.pywebview.api.get_entity()).tags.join()) === "航线,港口",
    "Keyboard save missed category changes");
  await page.locator(".notes-view").click();
  await page.locator(".notes-editor").fill([
    "==高亮== [[人物|引用]] [^1] $t=d/v$", "", "- [x] 完成", "",
    "`[[保留原文]]`", "", "[^1]: 脚注",
  ].join("\n"));
  await page.keyboard.press("Escape");
  await marker(true);
  for (const selector of ["mark", "a[href^='#entry:']", ".footnotes", ".katex", "input:checked"]) {
    await page.locator(".notes-view " + selector).waitFor();
  }
  check(await page.locator(".notes-view code").textContent() === "[[保留原文]]", "Wiki link inside code changed");
  await page.evaluate(() => { window.failSave = true; });
  await page.keyboard.press("Control+s");
  await page.getByText("Simulated save failure").waitFor();
  await marker(true);
  await page.locator(".entry-toolbar-action.destructive-action").click();
  await page.locator(".action-dialog .primary-button").click();
  await page.getByText("Simulated delete failure").waitFor();
  await marker(true);
  await page.evaluate(() => { window.failSave = false; });
  await page.keyboard.press("Control+s");
  await marker(false);
  check((await page.evaluate(async () => (await window.pywebview.api.get_entity()).notes)).includes("==高亮=="),
    "Retry lost the draft");

  await page.locator(".entry-add-date-trigger").click();
  await page.locator(".world-year input").last().fill("2024");
  const selects = page.locator(".world-date-editor select");
  await selects.nth(0).selectOption("2");
  await selects.nth(1).selectOption("29");
  await page.locator(".world-year-steps button").first().click();
  check(await selects.nth(1).inputValue() === "", "Leap day survived in a non-leap year");

  await nav("时间线");
  for (const selector of [".timeline-era-chip", ".timeline-year-filters", ".timeline-type-filter", ".timeline-mode-control"]) {
    await checkToolbar(selector);
  }
  const year = page.locator(".timeline-year-filters input").first();
  await year.fill("invalid");
  await page.locator("#timeline-year-error").waitFor();
  await checkToolbar(".timeline-year-filters");
  await year.clear();
  const filter = page.locator(".timeline-type-filter .dropdown-trigger");
  await filter.click();
  await checkToolbar(".timeline-type-filter");
  check(await filter.evaluate(button => getComputedStyle(button).borderTopWidth === "0px" &&
    getComputedStyle(button).backgroundColor === "rgba(0, 0, 0, 0)"), "Nested filter border or fill");
  await page.keyboard.press("Escape");

  await nav("设置");
  for (const selector of [".settings-tabs", ".language-options", ".timeline-display-settings .timeline-mode-control"]) {
    await checkToolbar(selector);
  }
  const name = page.locator(".settings-section input").first();
  await name.fill("Edited");
  await marker(true);
  await page.locator(".save-mode-option").last().click();
  await page.locator("form.settings-section").last().locator("button[type=submit]").click();
  await page.getByText("保存机制已更新").waitFor();
  check(await name.inputValue() === "Edited", "Saving preferences reset a different form");
  await nav("关系网");
  await page.locator(".action-dialog .secondary-button").click();
  await marker(true);
  await name.fill("Test");
  await marker(false);

  const modes = [];
  for (const fallback of [false, true]) {
    if (fallback) await page.goto(entry + "?no-webgl");
    await nav("关系网");
    for (const selector of [".graph-toolbar .dropdown-trigger", ".graph-filter-wrap .command-surface",
      ".graph-layout-toggle", ".graph-icon-button"]) {
      await checkToolbar(selector);
    }
    await page.locator(".graph-filter-wrap .command-trigger").click();
    await page.locator(".graph-filter-wrap input").waitFor();
    await checkToolbar(".graph-filter-wrap .command-surface");
    await page.keyboard.press("Escape");
    const layer = page.locator(".graph-node-layer");
    const base = page.locator(".graph-canvas canvas[data-renderer]");
    await page.waitForFunction(() => document.querySelectorAll(".graph-node-hit").length === 400 &&
      document.querySelector(".graph-canvas canvas")?.width > 300);
    const mode = await base.getAttribute("data-renderer");
    modes.push(mode);
    check(fallback ? mode === "2d" : ["2d", "webgl2"].includes(mode), "Unexpected renderer");
    const snapshot = () => layer.evaluate(el => JSON.stringify([el.style.transform,
      ...Array.from(el.querySelectorAll(".graph-node-position"), card =>
        [card.dataset.graphPosition, card.style.transform]).sort()]));
    const firstCluster = await snapshot();
    const layouts = page.locator(".graph-layout-button");
    await layouts.nth(1).click();
    check(await snapshot() !== firstCluster, "Concentric layout didn't activate");
    await layouts.nth(0).click();
    check(await snapshot() === firstCluster, "Restoring stale coordinates distorted the initial cluster");
    const node = layer.locator(".graph-node-hit").first();
    await node.hover();
    await page.waitForFunction(() => document.querySelectorAll(".is-neighbor").length === 4);
    // A CSS marker alone cannot tell us whether the foreground was painted.
    const painted = await node.evaluate(button => {
      const canvas = document.querySelector(".graph-canvas canvas:last-child");
      const rect = canvas.getBoundingClientRect(), box = button.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      const x = (box.left + box.width / 2 - rect.left) * canvas.width / rect.width;
      const y = (box.top + box.height / 2 - rect.top) * canvas.height / rect.height;
      return canvas.getContext("2d").getImageData(x, y, 1, 1).data[3] > 180;
    });
    check(painted, "Highlight did not cover the hovered card");
    await layer.evaluate(element => {
      for (const button of [...element.querySelectorAll("button")].slice(0, 80)) {
        button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        button.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      }
    });
    await page.mouse.move(10, 10);
    await page.waitForFunction(() => !document.querySelector(".has-spotlight, .is-spotlight, .is-neighbor"));
    check(await page.locator(".graph-canvas canvas").last().isHidden(), "Highlight layer didn't clear");
    const captions = page.locator(".graph-captions");
    check(await captions.isHidden(), "Captions visible at overview zoom");
    const wrap = page.locator(".graph-canvas-wrap");
    const zoomAtCenter = deltaY => wrap.evaluate((el, delta) => {
      const box = el.getBoundingClientRect();
      el.dispatchEvent(new WheelEvent("wheel", { deltaY: delta, bubbles: true, cancelable: true,
        clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
    }, deltaY);
    await zoomAtCenter(-2800);
    await captions.waitFor();
    const stable = await layer.evaluate(async element => {
      const frame = () => new Promise(requestAnimationFrame);
      const canvas = document.querySelector(".graph-captions");
      const ctx = canvas.getContext("2d");
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      if (!pixels.some((v, i) => i % 4 === 3 && v > 150)) return false;
      const original = ctx.clearRect;
      let redraws = 0;
      ctx.clearRect = function (...args) { redraws++; original.apply(this, args); };
      try {
        for (const button of [...element.querySelectorAll("button")].slice(0, 8)) {
          button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          await frame();
          if (!canvas.classList.contains("is-muted")) return false;
          button.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
        }
      } finally {
        ctx.clearRect = original;
      }
      return !redraws;
    });
    check(stable, "Hover cleared or repainted the cached captions");
    await page.waitForFunction(() => !document.querySelector(".is-spotlight,.graph-captions.is-muted,.graph-overview.is-muted"));
    await page.locator(".graph-icon-button").last().click();
    await captions.waitFor({ state: "hidden" });
    const rect = await page.locator(".graph-canvas-wrap").boundingBox();
    await page.mouse.move(rect.x + 5, rect.y + 5);
    const before = await layer.boundingBox();
    await page.mouse.down();
    await page.mouse.move(rect.x + 50, rect.y + 30, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(x => document.querySelector(".graph-node-layer").getBoundingClientRect().x > x + 40, before.x);
    const zoom = await page.locator(".graph-zoom-level").textContent();
    await page.mouse.wheel(0, -300);
    await page.waitForFunction(w => document.querySelector(".graph-node-layer").getBoundingClientRect().width > w, before.width);
    check(await page.locator(".graph-zoom-level").textContent() !== zoom, "Zoom percentage not updated");
    if (mode === "webgl2" && await base.evaluate(canvas => {
      const ext = canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
      ext?.loseContext();
      return !!ext;
    })) await page.locator(".graph-canvas canvas[data-renderer='2d']").waitFor();
  }
  check(!errors.length, errors.join("\n"));
  return { passed: true, modes };
}
