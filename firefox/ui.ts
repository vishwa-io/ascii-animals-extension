/**
 * Page chrome shared by every scene: glass segmented choices and the chat composer.
 */
/** A greeting by the local time: "Good morning, Stephen" … "Still up, Stephen?" after 10pm. */
export function greetingFor(name: string, date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return `Good morning, ${name}`;
  if (h >= 12 && h < 17) return `Good afternoon, ${name}`;
  if (h >= 17 && h < 22) return `Good evening, ${name}`;
  return `Still up, ${name}?`;
}

/** Greet by the time of day using the name saved in Tweaks. */
export function mountGreeting(defaultName: string) {
  const heading = document.querySelector<HTMLElement>(".greeting");
  if (!heading) return;
  const update = () => {
    let name = defaultName;
    try { name = localStorage.getItem("ascii-animals:name") || defaultName; }
    catch { /* Use the default name when storage is unavailable. */ }
    heading.textContent = greetingFor(name);
  };
  update();
  window.addEventListener("ascii-animals:name-change", update);
  setInterval(update, 60_000);
}

/** Submit searches with the engine selected in Tweaks. */
export function mountComposer() {
  const form = document.querySelector<HTMLFormElement>(".composer")!;
  const prompt = form.querySelector<HTMLInputElement>('input[name="prompt"]')!;
  const send = form.querySelector<HTMLButtonElement>(".send")!;
  const searchIcon = form.querySelector<SVGElement>(".composer-search");
  const engineLogo = document.createElement("img");
  engineLogo.className = "composer-engine-logo";
  engineLogo.alt = "";
  engineLogo.setAttribute("aria-hidden", "true");
  engineLogo.width = 20;
  engineLogo.height = 20;
  searchIcon?.replaceWith(engineLogo);
  const engineDomains: Record<string, string> = {
    google: "google.com",
    duckduckgo: "duckduckgo.com",
    ecosia: "ecosia.org",
    bing: "bing.com",
    yahoo: "yahoo.com",
  };
  const updateEngineLogo = () => {
    let engine = "google";
    try { engine = localStorage.getItem("ascii-animals:search-engine") || "google"; }
    catch { /* Google is the fallback when storage is unavailable. */ }
    const domain = engineDomains[engine] || engineDomains.google;
    engineLogo.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
    engineLogo.title = engine;
  };
  updateEngineLogo();
  window.addEventListener("ascii-animals:search-engine-change", updateEngineLogo);
  window.addEventListener("storage", (event) => {
    if (event.key === "ascii-animals:search-engine") updateEngineLogo();
  });
  const engines: Record<string, string> = {
    google: "https://www.google.com/search?q=",
    duckduckgo: "https://duckduckgo.com/?q=",
    ecosia: "https://www.ecosia.org/search?q=",
    bing: "https://www.bing.com/search?q=",
    yahoo: "https://search.yahoo.com/search?p=",
  };
  const suggestions = document.createElement("div");
  suggestions.className = "search-suggestions";
  suggestions.setAttribute("role", "listbox");
  suggestions.setAttribute("aria-label", "Search suggestions");
  suggestions.hidden = true;
  form.after(suggestions);
  let suggestionItems: string[] = [];
  let activeSuggestion = -1;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let requestController: AbortController | undefined;

  const closeSuggestions = () => {
    suggestions.hidden = true;
    document.querySelector(".stage")?.classList.remove("suggestions-open");
    suggestions.replaceChildren();
    suggestionItems = [];
    activeSuggestion = -1;
    prompt.removeAttribute("aria-activedescendant");
  };
  const chooseSuggestion = (value: string) => {
    prompt.value = value;
    fit();
    closeSuggestions();
    form.requestSubmit();
  };
  const renderSuggestions = (items: string[]) => {
    suggestionItems = items.slice(0, 8);
    activeSuggestion = -1;
    suggestions.replaceChildren();
    for (const [index, value] of suggestionItems.entries()) {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "search-suggestion";
      option.setAttribute("role", "option");
      option.id = `search-suggestion-${index}`;
      option.textContent = value;
      option.addEventListener("pointerdown", (event) => event.preventDefault());
      option.addEventListener("click", () => chooseSuggestion(value));
      suggestions.append(option);
    }
    suggestions.hidden = suggestionItems.length === 0;
    document.querySelector(".stage")?.classList.toggle("suggestions-open", suggestionItems.length > 0);
  };
  const loadSuggestions = async (query: string) => {
    requestController?.abort();
    requestController = new AbortController();
    try {
      let engine = "google";
      try { engine = localStorage.getItem("ascii-animals:search-engine") || "google"; }
      catch { /* Google is the fallback when storage is unavailable. */ }
      const encoded = encodeURIComponent(query);
      const suggestionUrls: Record<string, string> = {
        google: `https://suggestqueries.google.com/complete/search?client=firefox&q=${encoded}`,
        duckduckgo: `https://duckduckgo.com/ac/?q=${encoded}&type=list`,
        ecosia: `https://ac.ecosia.org/autocomplete?q=${encoded}&type=list`,
        bing: `https://www.bing.com/osjson.aspx?query=${encoded}&language=en`,
        yahoo: `https://search.yahoo.com/sugg/chrome?output=fxjson&appid=crmas_sfp&command=${encoded}`,
      };
      const url = suggestionUrls[engine] || suggestionUrls.google;
      const response = await fetch(url, { signal: requestController.signal });
      if (!response.ok) throw new Error("Suggestion request failed");
      const data = await response.json() as unknown;
      let items: string[] = [];
      if (Array.isArray(data)) {
        if (Array.isArray(data[1])) items = data[1].filter((item): item is string => typeof item === "string");
        else if (data.length && typeof data[0] === "object" && data[0] !== null) {
          items = data.map((item) => {
            const entry = item as { phrase?: unknown; query?: unknown; key?: unknown };
            return [entry.phrase, entry.query, entry.key].find((value): value is string => typeof value === "string") || "";
          }).filter(Boolean);
        }
      } else if (data && typeof data === "object" && "gossip" in data) {
        const gossip = (data as { gossip?: { results?: Array<{ key?: string }> } }).gossip;
        items = gossip?.results?.map((item) => item.key || "").filter(Boolean) || [];
      }
      if (prompt.value.trim() === query) renderSuggestions(items);
    } catch (error) {
      if ((error as Error).name !== "AbortError") closeSuggestions();
    }
  };
  const fit = () => (send.disabled = prompt.value.trim() === "");
  prompt.addEventListener("input", () => {
    fit();
    const query = prompt.value.trim();
    document.querySelector(".stage")?.classList.toggle("search-focused", query.length > 0);
    clearTimeout(debounceTimer);
    if (query.length < 2) {
      requestController?.abort();
      closeSuggestions();
      return;
    }
    debounceTimer = setTimeout(() => void loadSuggestions(query), 220);
  });
  prompt.addEventListener("blur", () => setTimeout(closeSuggestions, 120));
  prompt.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && suggestionItems.length) {
      e.preventDefault();
      activeSuggestion = (activeSuggestion + 1) % suggestionItems.length;
    } else if (e.key === "ArrowUp" && suggestionItems.length) {
      e.preventDefault();
      activeSuggestion = (activeSuggestion - 1 + suggestionItems.length) % suggestionItems.length;
    } else if (e.key === "Escape") {
      closeSuggestions();
      return;
    } else if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      if (activeSuggestion >= 0) chooseSuggestion(suggestionItems[activeSuggestion]);
      else form.requestSubmit();
      return;
    } else return;
    [...suggestions.children].forEach((node, index) => {
      node.classList.toggle("is-active", index === activeSuggestion);
      node.setAttribute("aria-selected", String(index === activeSuggestion));
    });
    if (activeSuggestion >= 0) prompt.setAttribute("aria-activedescendant", `search-suggestion-${activeSuggestion}`);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const query = prompt.value.trim();
    if (!query) return;
    let engine = "google";
    try { engine = localStorage.getItem("ascii-animals:search-engine") || "google"; }
    catch { /* Google is the fallback when storage is unavailable. */ }
    const base = engines[engine] || engines.google;
    window.location.assign(base + encodeURIComponent(query));
  });
}

export interface Choice {
  value: string;
  label: string;
  /** CSS colour for a dot before the label; none if left out. */
  swatch?: string;
}

/**
 * A glass segmented control in `host` (a radiogroup): every choice in a row, with a thumb that slides
 * under the current one. Arrow keys move between them; the row scrolls sideways if it doesn't fit.
 */
export function mountChoices(host: HTMLElement, choices: Choice[], current: string, onPick: (value: string) => void) {
  const thumb = document.createElement("span");
  thumb.className = "thumb";
  thumb.setAttribute("aria-hidden", "true");
  host.append(thumb);

  const buttons = choices.map((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.value = c.value;
    const dot = c.swatch ? `<span class="dot" style="--swatch: ${c.swatch}" aria-hidden="true"></span>` : "";
    b.innerHTML = `${dot}<span>${c.label}</span>`;
    b.addEventListener("click", () => select(c.value, true));
    host.append(b);
    return b;
  });

  function place() {
    const b = buttons.find((x) => x.getAttribute("aria-checked") === "true");
    if (!b) return;
    thumb.style.translate = `${b.offsetLeft}px 0`;
    thumb.style.width = `${b.offsetWidth}px`;
  }

  function select(value: string, pick: boolean) {
    for (const b of buttons) {
      const on = b.dataset.value === value;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    place();
    if (pick) onPick(value);
  }

  host.addEventListener("keydown", (e) => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0 || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
    e.preventDefault();
    const next = buttons[(at + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length];
    next.focus();
    select(next.dataset.value!, true);
  });

  select(current, false);
  // Labels change width once the webfont arrives, and when the window resizes.
  document.fonts?.ready.then(place);
  window.addEventListener("resize", place);
}

interface Shortcut {
  id: string;
  name: string;
  url: string;
}

const SHORTCUTS_KEY = "ascii-animals:shortcuts";
const DEFAULT_SHORTCUTS: Shortcut[] = [
  { id: "github", name: "GitHub", url: "https://github.com/" },
  { id: "youtube", name: "YouTube", url: "https://www.youtube.com/" },
  { id: "pinterest", name: "Pinterest", url: "https://www.pinterest.com/" },
  { id: "spotify", name: "Spotify", url: "https://open.spotify.com/" },
];

function readShortcuts(): Shortcut[] {
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    if (raw === null) return [...DEFAULT_SHORTCUTS];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_SHORTCUTS];
    return parsed.filter((item): item is Shortcut =>
      item && typeof item.id === "string" && typeof item.name === "string" &&
      typeof item.url === "string" && /^https?:\/\//i.test(item.url)
    ).slice(0, 12);
  } catch {
    return [...DEFAULT_SHORTCUTS];
  }
}

function saveShortcuts(items: Shortcut[]) {
  try { localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(items)); }
  catch { /* Shortcuts remain available for this page session. */ }
}

function safeShortcutUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Chrome-style shortcut tiles with a native-feeling add/edit dialog. */
export function mountShortcuts() {
  const host = document.querySelector<HTMLElement>(".shortcuts");
  const list = host?.querySelector<HTMLElement>(".shortcut-list");
  const add = host?.querySelector<HTMLButtonElement>(".shortcut-add");
  if (!host || !list || !add) return;

  // Keep narrowed references available inside the nested render callbacks.
  const shortcutList = list;
  const addButton = add;

  let shortcuts = readShortcuts();
  let editingId: string | null = null;

  const dialog = document.createElement("dialog");
  dialog.className = "shortcut-dialog";
  dialog.innerHTML = `
    <form class="shortcut-dialog-form" method="dialog">
      <h2 class="shortcut-dialog-title">Add shortcut</h2>
      <label class="shortcut-dialog-label" for="shortcut-name-input">Name</label>
      <input class="shortcut-dialog-input" id="shortcut-name-input" name="name" type="text" maxlength="40" autocomplete="off" required />
      <label class="shortcut-dialog-label" for="shortcut-url-input">URL</label>
      <input class="shortcut-dialog-input" id="shortcut-url-input" name="url" type="url" placeholder="https://" autocomplete="url" required />
      <p class="shortcut-dialog-error" role="alert" aria-live="polite"></p>
      <div class="shortcut-dialog-actions">
        <button class="shortcut-cancel" type="button">Cancel</button>
        <button class="shortcut-done" type="submit">Done</button>
      </div>
    </form>`;
  document.body.append(dialog);

  const dialogForm = dialog.querySelector<HTMLFormElement>(".shortcut-dialog-form")!;
  const dialogTitle = dialog.querySelector<HTMLElement>(".shortcut-dialog-title")!;
  const nameInput = dialog.querySelector<HTMLInputElement>("#shortcut-name-input")!;
  const urlInput = dialog.querySelector<HTMLInputElement>("#shortcut-url-input")!;
  const error = dialog.querySelector<HTMLElement>(".shortcut-dialog-error")!;

  function openDialog(item?: Shortcut) {
    editingId = item?.id ?? null;
    dialogTitle.textContent = item ? "Edit shortcut" : "Add shortcut";
    nameInput.value = item?.name ?? "";
    urlInput.value = item?.url ?? "";
    error.textContent = "";
    dialog.showModal();
    requestAnimationFrame(() => nameInput.focus());
  }

  function closeDialog() {
    dialog.close();
    error.textContent = "";
  }

  dialog.querySelector<HTMLButtonElement>(".shortcut-cancel")!.addEventListener("click", closeDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });
  dialogForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const url = safeShortcutUrl(urlInput.value);
    if (!name) {
      error.textContent = "Enter a name for this shortcut.";
      nameInput.focus();
      return;
    }
    if (!url) {
      error.textContent = "Enter a valid URL starting with http:// or https://.";
      urlInput.focus();
      return;
    }
    if (editingId) {
      shortcuts = shortcuts.map((item) => item.id === editingId ? { ...item, name, url } : item);
    } else {
      if (shortcuts.length >= 12) {
        error.textContent = "You can add up to 12 shortcuts.";
        return;
      }
      shortcuts.push({ id: `shortcut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, url });
    }
    saveShortcuts(shortcuts);
    render();
    closeDialog();
  });

  function render() {
    shortcutList.replaceChildren();
    shortcuts.forEach((item) => {
      const tile = document.createElement("div");
      tile.className = "shortcut-tile";

      const link = document.createElement("a");
      link.className = "shortcut-link";
      link.href = item.url;
      link.title = item.name;
      link.setAttribute("aria-label", item.name);
      const iconWrap = document.createElement("span");
      iconWrap.className = "shortcut-icon-wrap";
      const icon = document.createElement("img");
      icon.className = "shortcut-icon";
      try {
        const site = new URL(item.url);
        icon.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(site.hostname)}&sz=64`;
      } catch {
        icon.remove();
      }
      icon.alt = `${item.name} icon`;
      icon.loading = "lazy";
      icon.onerror = () => {
        // Keep the shortcut clean rather than replacing a missing favicon with a letter.
        icon.remove();
      };
      iconWrap.append(icon);
      const label = document.createElement("span");
      label.className = "shortcut-name";
      label.textContent = item.name;
      link.append(iconWrap, label);

      const menu = document.createElement("div");
      menu.className = "shortcut-menu";
      const menuButton = document.createElement("button");
      menuButton.type = "button";
      menuButton.className = "shortcut-menu-button";
      menuButton.textContent = "⋮";
      menuButton.setAttribute("aria-label", `Options for ${item.name}`);
      menuButton.setAttribute("aria-expanded", "false");
      const menuItems = document.createElement("div");
      menuItems.className = "shortcut-menu-items";
      menuItems.hidden = true;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit shortcut";
      edit.addEventListener("click", () => openDialog(item));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        shortcuts = shortcuts.filter((shortcut) => shortcut.id !== item.id);
        saveShortcuts(shortcuts);
        render();
      });
      menuItems.append(edit, remove);
      menuButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const opening = menuItems.hidden;
        shortcutList.querySelectorAll<HTMLElement>(".shortcut-menu-items").forEach((el) => { el.hidden = true; });
        shortcutList.querySelectorAll<HTMLButtonElement>(".shortcut-menu-button").forEach((el) => el.setAttribute("aria-expanded", "false"));
        menuItems.hidden = !opening;
        menuButton.setAttribute("aria-expanded", String(opening));
      });
      menu.append(menuButton, menuItems);
      tile.append(link, menu);
      shortcutList.append(tile);
    });
    addButton.disabled = shortcuts.length >= 12;
  }

  add.addEventListener("click", () => {
    if (shortcuts.length < 12) openDialog();
  });

  document.addEventListener("click", (event) => {
    if (host.contains(event.target as Node)) return;
    shortcutList.querySelectorAll<HTMLElement>(".shortcut-menu-items").forEach((el) => { el.hidden = true; });
    shortcutList.querySelectorAll<HTMLButtonElement>(".shortcut-menu-button").forEach((el) => el.setAttribute("aria-expanded", "false"));
  });

  render();
}
