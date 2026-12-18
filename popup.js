const DEFAULT_PROFILE = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  location: "",
  website: "",
  linkedin: "",
  github: "",
  work: [],
  education: [],
  answers: []
};

const profileForm = document.querySelector("#profile-form");
const saveStatus = document.querySelector("#save-status");
const suggestions = document.querySelector("#suggestions");
const scanStatus = document.querySelector("#scan-status");
const fillFooter = document.querySelector("#fill-footer");
let detectedFields = [];
let profile = structuredClone(DEFAULT_PROFILE);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function entryMarkup(type, entry = {}) {
  const definitions = {
    work: {
      title: "Role",
      fields: [
        ["title", "Job title"], ["company", "Company"],
        ["location", "Location"], ["startDate", "Start date"],
        ["endDate", "End date"], ["description", "Description", "textarea"]
      ]
    },
    education: {
      title: "Education",
      fields: [
        ["school", "School"], ["degree", "Degree"],
        ["fieldOfStudy", "Field of study"], ["startDate", "Start date"],
        ["endDate", "End date"]
      ]
    },
    answer: {
      title: "Custom answer",
      fields: [["question", "Application question", "textarea"], ["answer", "Your answer", "textarea"]]
    }
  };
  const definition = definitions[type];
  const fields = definition.fields.map(([key, label, kind]) => {
    const control = kind === "textarea"
      ? `<textarea data-key="${key}" aria-label="${label}">${escapeHtml(entry[key] || "")}</textarea>`
      : `<input data-key="${key}" aria-label="${label}" value="${escapeHtml(entry[key] || "")}">`;
    return `<label class="${kind === "textarea" ? "wide" : ""}">${label}${control}</label>`;
  }).join("");

  return `<article class="entry-card" data-type="${type}">
    <div class="entry-title">${definition.title}</div>
    <button class="remove-entry" type="button" aria-label="Remove ${definition.title.toLowerCase()}">Remove</button>
    <div class="entry-grid">${fields}</div>
  </article>`;
}

function renderEntries(type, values) {
  const target = document.querySelector(`#${type}-list`);
  target.innerHTML = values.map(entry => entryMarkup(type, entry)).join("");
}

function hydrateForm(data) {
  profile = { ...structuredClone(DEFAULT_PROFILE), ...data };
  for (const [key, value] of Object.entries(profile)) {
    if (["work", "education", "answers"].includes(key)) continue;
    const input = profileForm.elements.namedItem(key);
    if (input) input.value = value || "";
  }
  renderEntries("work", profile.work);
  renderEntries("education", profile.education);
  renderEntries("answer", profile.answers);
}

function collectEntries(type) {
  return [...document.querySelectorAll(`.entry-card[data-type="${type}"]`)].map(card => {
    const entry = {};
    for (const control of card.querySelectorAll("[data-key]")) {
      entry[control.dataset.key] = control.value.trim();
    }
    return entry;
  }).filter(entry => Object.values(entry).some(Boolean));
}

function collectProfile() {
  const data = {};
  for (const key of ["firstName", "lastName", "email", "phone", "location", "website", "linkedin", "github"]) {
    data[key] = profileForm.elements.namedItem(key).value.trim();
  }
  data.work = collectEntries("work");
  data.education = collectEntries("education");
  data.answers = collectEntries("answer");
  return data;
}

async function saveProfile() {
  profile = collectProfile();
  await chrome.storage.local.set({ profile });
  saveStatus.textContent = "Saved on this device";
}

function normalizedWords(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function customAnswerFor(fieldText) {
  const words = normalizedWords(fieldText).split(/\s+/).filter(word => word.length > 2);
  return profile.answers
    .filter(item => item.question && item.answer)
    .map(item => {
      const questionWords = normalizedWords(item.question).split(/\s+/).filter(word => word.length > 2);
      const overlap = questionWords.filter(word => words.includes(word)).length;
      const score = overlap / Math.max(questionWords.length, 1);
      return { answer: item.answer, score, overlap };
    })
    .filter(match => match.overlap >= 2 && match.score >= 0.3)
    .sort((a, b) => b.score - a.score)[0]?.answer;
}

function valueForField(field, occurrences) {
  const text = normalizedWords(`${field.label} ${field.name} ${field.id} ${field.placeholder} ${field.autocomplete}`);
  const customAnswer = customAnswerFor(text);
  if (customAnswer) return { value: customAnswer, kind: "Custom answer" };

  if (/\b(email|e mail)\b/.test(text)) return { value: profile.email, kind: "Contact" };
  if (/\b(phone|mobile|telephone)\b/.test(text)) return { value: profile.phone, kind: "Contact" };
  if (/\b(first name|given name)\b/.test(text)) return { value: profile.firstName, kind: "Contact" };
  if (/\b(last name|family name|surname)\b/.test(text)) return { value: profile.lastName, kind: "Contact" };
  if (/\b(full name|your name|name)\b/.test(text) && !/\b(company|school|reference|user name|preferred name|middle name)\b/.test(text)) {
    return { value: [profile.firstName, profile.lastName].filter(Boolean).join(" "), kind: "Contact" };
  }
  if (/\b(linkedin)\b/.test(text)) return { value: profile.linkedin, kind: "Link" };
  if (/\b(github)\b/.test(text)) return { value: profile.github, kind: "Link" };
  if (/\b(portfolio|website|personal site|web site)\b/.test(text)) return { value: profile.website, kind: "Link" };
  if (/\b(city|location|address|region)\b/.test(text)) return { value: profile.location, kind: "Contact" };

  const workMatch = text.match(/\b(company|employer|job title|current title|position|occupation|workplace)\b/);
  if (workMatch && profile.work.length) {
    const key = /\b(job title|current title|position|occupation)\b/.test(text) ? "title" : "company";
    const occurrence = occurrences[key] || 0;
    occurrences[key] = occurrence + 1;
    const role = profile.work[Math.min(occurrence, profile.work.length - 1)];
    return { value: role[key] || "", kind: "Work history" };
  }
  if (/\b(school|university|college|institution)\b/.test(text) && profile.education.length) {
    const occurrence = occurrences.school || 0;
    occurrences.school = occurrence + 1;
    const item = profile.education[Math.min(occurrence, profile.education.length - 1)];
    return { value: item.school || "", kind: "Education" };
  }
  if (/\b(degree|qualification)\b/.test(text) && profile.education.length) {
    const occurrence = occurrences.degree || 0;
    occurrences.degree = occurrence + 1;
    const item = profile.education[Math.min(occurrence, profile.education.length - 1)];
    return { value: item.degree || "", kind: "Education" };
  }
  if (/\b(field of study|major|subject)\b/.test(text) && profile.education.length) {
    const item = profile.education[Math.min(occurrences.field || 0, profile.education.length - 1)];
    occurrences.field = (occurrences.field || 0) + 1;
    return { value: item.fieldOfStudy || "", kind: "Education" };
  }
  if (/\b(about you|summary|experience description|responsibilities)\b/.test(text) && profile.work.length) {
    return { value: profile.work[0].description || "", kind: "Work history" };
  }
  return null;
}

function renderSuggestions(fields) {
  const occurrences = {};
  const matches = fields.map(field => ({ field, suggestion: valueForField(field, occurrences) }))
    .filter(item => item.suggestion?.value);
  detectedFields = matches.map(item => item.field);
  suggestions.replaceChildren();

  if (!matches.length) {
    suggestions.innerHTML = `<div class="empty-state">No matching fields found. Add details to your profile, or try scanning a page with a job application form.</div>`;
    fillFooter.classList.add("hidden");
    return;
  }

  matches.forEach(({ field, suggestion }, index) => {
    const card = document.createElement("article");
    card.className = "suggestion";
    const heading = document.createElement("div");
    heading.className = "suggestion-heading";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.dataset.index = String(index);
    checkbox.setAttribute("aria-label", `Select ${field.label}`);
    const description = document.createElement("div");
    const label = document.createElement("div");
    label.className = "suggestion-label";
    label.textContent = field.label || field.name || "Application field";
    const kind = document.createElement("span");
    kind.className = "suggestion-kind";
    kind.textContent = suggestion.kind;
    label.append(kind);
    description.append(label);
    heading.append(checkbox, description);
    const textarea = document.createElement("textarea");
    textarea.value = suggestion.value;
    textarea.dataset.index = String(index);
    textarea.setAttribute("aria-label", `Review answer for ${field.label || field.name}`);
    card.append(heading, textarea);
    suggestions.append(card);
  });
  fillFooter.classList.remove("hidden");
  updateFillCount();
}

function updateFillCount() {
  const selected = suggestions.querySelectorAll('input[type="checkbox"]:checked').length;
  document.querySelector("#fill-count").textContent = `${selected} field${selected === 1 ? "" : "s"} selected`;
  document.querySelector("#fill-button").disabled = selected === 0;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active browser tab was found.");
  return tab;
}

async function scanPage() {
  scanStatus.textContent = "Looking for application fields…";
  suggestions.replaceChildren();
  fillFooter.classList.add("hidden");
  try {
    const tab = await getActiveTab();
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    const response = await chrome.tabs.sendMessage(tab.id, { type: "SCAN_FIELDS" });
    if (!response?.ok) throw new Error(response?.error || "The page could not be scanned.");
    renderSuggestions(response.fields);
    scanStatus.textContent = response.fields.length
      ? `Found ${response.fields.length} visible form field${response.fields.length === 1 ? "" : "s"}. Review suggestions below.`
      : "No visible form fields were found on this page.";
  } catch (error) {
    scanStatus.textContent = error.message || "Could not scan this page. Try a regular webpage with a job application form.";
  }
}

async function fillPage() {
  const selectedItems = [...suggestions.querySelectorAll('input[type="checkbox"]:checked')].map(checkbox => {
    const index = Number(checkbox.dataset.index);
    const textarea = suggestions.querySelector(`textarea[data-index="${index}"]`);
    return { index: detectedFields[index].index, value: textarea.value };
  });
  if (!selectedItems.length) return;

  try {
    const tab = await getActiveTab();
    const response = await chrome.tabs.sendMessage(tab.id, { type: "FILL_FIELDS", items: selectedItems });
    if (!response?.ok) throw new Error(response?.error || "Fields could not be filled.");
    scanStatus.textContent = `Filled ${response.filled} field${response.filled === 1 ? "" : "s"}. The application has not been submitted.`;
    fillFooter.classList.add("hidden");
  } catch (error) {
    scanStatus.textContent = error.message || "Could not fill the page. Scan it again and try once more.";
  }
}

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(item => item.classList.toggle("active", item === tab));
    document.querySelectorAll(".panel").forEach(panel => panel.classList.toggle("hidden", panel.id !== `${tab.dataset.panel}-panel`));
  });
});

document.querySelectorAll("[data-add]").forEach(button => {
  button.addEventListener("click", () => {
    const type = button.dataset.add;
    const list = document.querySelector(`#${type === "answer" ? "answer" : type}-list`);
    list.insertAdjacentHTML("beforeend", entryMarkup(type));
  });
});

document.addEventListener("click", event => {
  if (event.target.matches(".remove-entry")) event.target.closest(".entry-card").remove();
});

profileForm.addEventListener("input", () => { saveStatus.textContent = "Unsaved changes"; });
profileForm.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await saveProfile();
  } catch (error) {
    saveStatus.textContent = `Could not save profile: ${error.message || "storage is unavailable"}`;
  }
});
suggestions.addEventListener("change", event => {
  if (event.target.matches('input[type="checkbox"]')) updateFillCount();
});
document.querySelector("#scan-button").addEventListener("click", scanPage);
document.querySelector("#fill-button").addEventListener("click", fillPage);

async function loadProfile() {
  try {
    const { profile: savedProfile } = await chrome.storage.local.get("profile");
    hydrateForm(savedProfile || DEFAULT_PROFILE);
  } catch (error) {
    saveStatus.textContent = `Could not load saved profile: ${error.message || "storage is unavailable"}`;
  }
}

loadProfile();
