(() => {
  if (window.__jobProfileAutofillInstalled) return;
  window.__jobProfileAutofillInstalled = true;

  let scannedElements = [];

  function visible(element) {
    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && element.getClientRects().length > 0;
  }

  function fieldLabel(element) {
    const label = element.id ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`) : null;
    const parentLabel = element.closest("label");
    const labelledBy = element.getAttribute("aria-labelledby");
    const ariaText = labelledBy
      ? labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || "").join(" ")
      : "";
    const legend = element.closest("fieldset")?.querySelector("legend")?.textContent || "";
    return [label?.textContent, parentLabel?.textContent, ariaText, element.getAttribute("aria-label"), legend]
      .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }

  function scanFields() {
    scannedElements = [...document.querySelectorAll("input, textarea, select")].filter(element => {
      const type = (element.getAttribute("type") || "").toLowerCase();
      return visible(element) && !["hidden", "submit", "button", "reset", "password", "file", "checkbox", "radio", "image"].includes(type)
        && !element.disabled && !element.readOnly;
    });

    return scannedElements.map((element, index) => ({
      index,
      label: fieldLabel(element),
      name: element.getAttribute("name") || "",
      id: element.id || "",
      placeholder: element.getAttribute("placeholder") || "",
      autocomplete: element.getAttribute("autocomplete") || ""
    }));
  }

  function setValue(element, value) {
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "SCAN_FIELDS") {
      sendResponse({ ok: true, fields: scanFields() });
      return;
    }
    if (message.type === "FILL_FIELDS") {
      if (!Array.isArray(message.items)) {
        sendResponse({ ok: false, error: "The reviewed field list was invalid. Scan the page again." });
        return;
      }
      let filled = 0;
      for (const item of message.items) {
        const element = scannedElements[item.index];
        if (!element || !element.isConnected || typeof item.value !== "string") continue;
        setValue(element, item.value);
        filled += 1;
      }
      sendResponse({ ok: true, filled });
    }
  });
})();
