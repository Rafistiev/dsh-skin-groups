// Optional RC.3 branding. No private state, prompt injection, or host component replacement.
export function brandGreetingPicker(random = Math.random) {
  const previous = new Map();
  return (id, list) => {
    const choices = [...new Set(list)].filter(s => typeof s === "string" && s.trim());
    const nonRepeating = choices.filter(s => s !== previous.get(id));
    const pool = nonRepeating.length ? nonRepeating : choices;
    const chosen = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))] || "";
    if (chosen) previous.set(id, chosen);
    return chosen;
  };
}

// Recognize placeholders, but never look up arbitrary object properties or private host data.
// No providers are installed by default; unrecognized placeholders are preserved literally.
export function formatBrandGreeting(template, providers = new Map()) {
  return String(template ?? "").replace(/\{([^{}]{1,40})\}/g, (literal, key) => {
    try {
      const value = providers.get(key)?.();
      return typeof value === "string" ? value : literal;
    } catch { return literal; }
  });
}

export function mountBrandClient(ctx, controller, React, assetUrl, claimGreeting) {
  if (typeof document === "undefined" || !document.body || typeof MutationObserver !== "function") return;
  const OWN = "data-dshsg-welcome-owned";
  const ORIGINAL = "data-dshsg-welcome-original";
  const MAIN = '[data-conversation-content][data-conversation-variant="main"][data-content-phase="hero"]';
  const MARK = '[data-slot="conversation.hero.brand.mark"]';
  const css = document.createElement("style");
  css.dataset.plugin = "dsh-skin-groups-welcome";
  css.textContent = "[" + ORIGINAL + "]{display:none!important}";
  document.head.append(css);
  const picker = brandGreetingPicker();
  const images = new Map();
  const disposers = new Map();
  const passes = name => node => [...node?.classList ?? []].some(cls => cls.endsWith("_" + name));
  const hitbox = passes("fishHitbox"), headline = passes("headline"), stack = passes("stack");
  const titleGroup = passes("titleGroup"), previewBadge = passes("previewBadge");
  let stopped = false, scheduled = false, current = null, visit = null, painted = null, rejected = null;
  const trim = s => typeof s === "string" ? s.trim() : "";
  const color = s => /^#[0-9a-f]{6}$/i.test(trim(s)) ? trim(s) : "var(--dsw-alias-label-primary, currentColor)";
  const svg = s => /\.(svg)$/i.test(trim(s));
  const nativeInk = "var(--dsw-alias-label-primary, currentColor)";
  function schedule() {
    if (stopped || scheduled) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; if (!stopped) update(); });
  }
  function clear() {
    if (!painted) return;
    painted.row.removeAttribute(ORIGINAL);
    painted.custom.remove();
    painted = null;
  }
  function find() {
    const mains = [...document.querySelectorAll(MAIN)];
    if (mains.length !== 1) return null;
    const main = mains[0];
    // A retained or background occurrence is not a visible welcome entrance.
    if (document.visibilityState === "hidden" || main.closest("[hidden], [aria-hidden='true']")
        || !main.getClientRects().length || getComputedStyle(main).visibility !== "visible") return { main, deferred: true };
    const seats = [...main.querySelectorAll("[data-composer-seat]")].filter(x => x.closest("[data-conversation-content]") === main);
    if (seats.length !== 1) return null;
    const seat = seats[0];
    const marks = [...seat.querySelectorAll(MARK)].filter(x => x.closest("[data-composer-seat]") === seat && x.closest("[data-conversation-content]") === main);
    if (marks.length !== 1) return { main };
    const hit = marks[0].parentElement;
    const row = hit?.parentElement;
    const titles = row?.children[1];
    if (!hitbox(hit) || !headline(row) || !stack(row?.parentElement) || row.children.length !== 2
      || row.firstElementChild !== hit || !titleGroup(titles) || titles.children.length < 1 || titles.children.length > 2
      || (titles.children.length === 2 && !previewBadge(titles.children[1]))) return { main };
    return { main, row, title: titles.children[0], badge: titles.children[1], hit };
  }
  function dimensions(img, size, max) {
    return Math.max(1, Math.min(max, size * img.width / img.height));
  }
  function artStyle(item, ink, size, max) {
    const width = dimensions(item, size, max);
    const base = { width, height: size, maxWidth: "100%", flex: "none", display: "inline-block", verticalAlign: "middle" };
    if (!item.vector) return { ...base, objectFit: "contain" };
    return { ...base, backgroundColor: ink, mask: "url(" + JSON.stringify(item.url) + ") center / contain no-repeat" };
  }
  function preload(group, file, kind) {
    if (!trim(file)) return null;
    const vector = svg(file);
    if (vector && globalThis.CSS?.supports && !CSS.supports("mask", "url(x) center / contain no-repeat")) return null;
    const url = assetUrl(group.id, kind, 0, group.assetRevision ?? group.revision);
    if (images.has(url)) return images.get(url);
    const item = { url, vector, ready: false, failed: false, width: 0, height: 0 };
    images.set(url, item);
    if (images.size > 64) images.delete(images.keys().next().value);
    const image = new Image();
    const fail = () => { item.failed = true; schedule(); };
    image.onload = () => {
      const finish = () => {
        item.width = image.naturalWidth;
        item.height = image.naturalHeight;
        item.ready = item.width > 0 && item.height > 0;
        if (!item.ready) item.failed = true;
        schedule();
      };
      if (typeof image.decode === "function") image.decode().then(finish, fail);
      else finish();
    };
    image.onerror = fail;
    image.src = url;
    return item;
  }
  function reactArt(item, ink, size, max, label) {
    const style = artStyle(item, ink, size, max);
    return item.vector
      ? React.createElement("span", { role: label ? "img" : undefined, "aria-label": label || undefined, "aria-hidden": !label || undefined, style })
      : React.createElement("img", { src: item.url, alt: label ?? "", style });
  }
  const getCurrent = () => current;
  function SidebarMark({ size = 24 }) {
    const value = React.useSyncExternalStore(subscribeVisual, getCurrent);
    return value?.mark?.ready ? reactArt(value.mark, value.markInk, size, size) : null;
  }
  function SidebarName() {
    const value = React.useSyncExternalStore(subscribeVisual, getCurrent);
    if (!value) return null;
    const { wordmark, wordmarkInk, name, showHarness } = value;
    return React.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", minWidth: 0 } },
      wordmark?.ready ? reactArt(wordmark, wordmarkInk, 22, 145, name || undefined)
        : React.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: nativeInk } }, name),
      showHarness ? React.createElement("span", { style: { fontSize: 9, fontWeight: 600, color: "var(--dsw-alias-label-inverse, #fff)", background: nativeInk, borderRadius: 3, padding: "1px 4px", flex: "none" } }, "HARNESS") : null);
  }
  function slot(name, live, component) {
    if (!live) {
      const off = disposers.get(name);
      disposers.delete(name);
      try { off?.(); } catch {}
      return;
    }
    if (!disposers.has(name)) {
      try {
        const off = ctx.slots.inject(name, () => ctx.slots.register({ name, priority: -5 }, component));
        if (typeof off === "function") disposers.set(name, off);
      } catch { /* Do not compete with another owner. Retry on the next group. */ }
    }
  }
  function paint(found, greeting, values) {
    const { row, title, badge, hit } = found;
    const custom = document.createElement("div");
    custom.setAttribute(OWN, "");
    custom.style.cssText = "display:none;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;min-width:0;max-width:100%;font-size:26px;line-height:1.25;font-weight:500;color:" + nativeInk;
    if (values.mark?.ready) {
      const item = values.mark;
      const icon = document.createElement(item.vector ? "span" : "img");
      if (!item.vector) { icon.src = item.url; icon.alt = ""; }
      icon.setAttribute("aria-hidden", "true");
      Object.assign(icon.style, artStyle(item, values.markInk, 34, 34), { width: "34px", height: "34px" });
      custom.append(icon);
    } else {
      // Keep the existing visual when a pack customizes only the text. This detached SVG
      // comes exclusively from the built-in fallback, never from imported content.
      const native = hit.querySelector(":scope > [data-slot] > svg");
      if (native?.namespaceURI === "http://www.w3.org/2000/svg" && native.querySelector(":scope > path")) {
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        for (const key of ["width", "height", "viewBox", "fill"]) {
          if (native.hasAttribute(key)) icon.setAttribute(key, native.getAttribute(key));
        }
        const path = document.createElementNS(icon.namespaceURI, "path");
        path.setAttribute("d", native.querySelector(":scope > path").getAttribute("d") ?? "");
        path.setAttribute("fill", "currentColor");
        icon.append(path);
        icon.setAttribute("aria-hidden", "true");
        custom.append(icon);
      }
    }
    const text = document.createElement("span");
    text.textContent = greeting || title.textContent;
    text.style.cssText = "min-width:0;max-width:100%;overflow-wrap:anywhere;text-align:center";
    custom.append(text);
    if (values.showPreview && badge?.textContent) {
      const small = document.createElement("span");
      small.textContent = badge.textContent;
      small.style.cssText = "align-self:flex-start;font-size:12px;border:1px solid currentColor;border-radius:999px;padding:1px 6px;white-space:nowrap";
      custom.append(small);
    }
    row.after(custom);
    row.setAttribute(ORIGINAL, "");
    if (getComputedStyle(row).display !== "none") {
      row.removeAttribute(ORIGINAL);
      custom.remove();
      rejected = row;
      return;
    }
    custom.style.display = "flex";
    painted = { row, custom, values, greeting };
  }
  function update() {
    const group = controller.currentGroup;
    const config = group && controller.bindingReady && controller.state?.enabled !== false
      ? controller.brandAppearance(group.id) : null;
    const live = config && config.enabled !== false;
    const dark = controller.isDarkTheme?.() === true;
    const mark = live ? preload(group, config.mark, "brand-mark") : null;
    const wordmark = live ? preload(group, config.wordmark, "brand-wordmark") : null;
    const name = live ? trim(config.wordmarkText) : "";
    // The official wordmark combines the name and HARNESS in one SVG. A ready,
    // mark-only customization can hide its badge using a plain literal label.
    // A pending or broken requested wordmark instead keeps the official fallback.
    const markOnlyName = mark?.ready && !trim(config.wordmark) && !name && config.showHarness !== true
      ? "deepseek" : "";
    const next = {
      mark: mark?.ready ? mark : null, wordmark: wordmark?.ready ? wordmark : null, name: name || markOnlyName,
      markInk: color(dark ? (config?.markDarkColor || config?.markColor) : config?.markColor), wordmarkInk: color(dark ? config?.wordmarkDarkColor : config?.wordmarkColor),
      showHarness: live && config.showHarness === true, showPreview: live && config.showPreview === true,
    };
    const valuesChanged = !current || Object.keys(next).some(k => next[k] !== current[k]);
    if (valuesChanged) {
      current = next;
      for (const fn of visualListeners) fn();
    }
    slot("sidebar.brand.mark", !!next.mark, SidebarMark);
    slot("sidebar.brand.name", !!next.wordmark || !!next.name, SidebarName);
    const found = find();
    if (found?.deferred) return;
    const greetings = Array.isArray(config?.greetings) ? config.greetings : [];
    const wantsGreeting = greetings.length > 0 || (typeof claimGreeting === "function" && !!config?.greetingSchedule);
    if (!found || !live || (!config.mark && !wantsGreeting)) {
      clear();
      // A pending group is not a navigation away from the current welcome row.
      if (!found || controller.bindingReady) visit = null;
      return;
    }
    const signature = JSON.stringify([greetings, config.greetingSchedule]);
    if (visit && (visit.main !== found.main || visit.id !== group.id || visit.signature !== signature)) { visit = null; rejected = null; }
    if (!found.row || found.row === rejected || (config.mark && !next.mark)) { clear(); return; }
    if (!visit) {
      // Confirm our scoped stylesheet can actually hide the native row
      // before asking the Host to spend this instance's first-welcome quota.
      clear();
      found.row.setAttribute(ORIGINAL, "");
      const canDisplay = getComputedStyle(found.row).display === "none";
      found.row.removeAttribute(ORIGINAL);
      if (!canDisplay) { rejected = found.row; return; }
      const thisVisit = { main: found.main, id: group.id, signature, raw: "", period: "", waiting: false };
      visit = thisVisit;
      rejected = null;
      if (wantsGreeting && typeof claimGreeting === "function") {
        const token = globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
        thisVisit.waiting = true;
        // The host owns the claim once dispatched. Ignore stale UI results rather
        // than trying to undo a server decision or issuing another claim on failure.
        Promise.resolve().then(() => {
          if (stopped || visit !== thisVisit) return null;
          return claimGreeting(group.id, token);
        }).then(result => {
          if (stopped || visit !== thisVisit) return;
          thisVisit.waiting = false;
          thisVisit.raw = trim(result?.line);
          thisVisit.period = trim(result?.period);
          schedule();
        }, () => {
          if (stopped || visit !== thisVisit) return;
          thisVisit.waiting = false;
          schedule();
        });
      } else {
        thisVisit.raw = picker(group.id, greetings);
      }
    }
    // Only the skin display name and the Host's public period label are exposed.
    const greeting = formatBrandGreeting(visit.raw, new Map([
      ["皮肤名", () => group.name], ["时段", () => visit.period || undefined],
    ]));
    if (visit.waiting || (!greeting && !next.mark)) { clear(); return; }
    if (painted?.row === found.row && painted.values === current && painted.greeting === greeting
      && painted.custom.parentElement === found.row.parentElement && getComputedStyle(found.row).display === "none") return;
    clear();
    paint(found, greeting, current);
  }
  const visualListeners = new Set();
  const subscribeVisual = fn => { visualListeners.add(fn); return () => visualListeners.delete(fn); };
  const watched = MARK + ", [data-conversation-content], [data-composer-seat], [" + OWN + "]";
  const relevant = node => node.nodeType === 1 && (node.matches(watched) || node.querySelector(watched));
  const observer = new MutationObserver(records => {
    // Treat the host's main-occurrence change as a new entrance without reading its session ID.
    if (visit && records.some(record => record.attributeName === "data-conversation-session" && record.target === visit.main)) visit = null;
    if (records.some(record => record.type === "attributes" ||
      [...record.addedNodes, ...record.removedNodes].some(relevant))) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-content-phase", "data-slot", "data-conversation-variant", "data-conversation-session", "hidden", "aria-hidden"] });
  document.addEventListener("visibilitychange", schedule);
  const offController = controller.subscribe(schedule);
  schedule();
  return () => {
    stopped = true;
    observer.disconnect();
    document.removeEventListener("visibilitychange", schedule);
    offController?.();
    clear();
    css.remove();
    for (const key of [...disposers.keys()]) slot(key, false);
    visualListeners.clear();
    images.clear();
  };
}
