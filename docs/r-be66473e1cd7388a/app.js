"use strict";

const roles = [
  { name: "소유자", english: "User", initial: 6 },
  { name: "그룹", english: "Group", initial: 4 },
  { name: "기타 사용자", english: "Other", initial: 4 },
];

const permissions = [
  { symbol: "r", name: "읽기", weight: 4 },
  { symbol: "w", name: "쓰기", weight: 2 },
  { symbol: "x", name: "실행", weight: 1 },
];

const matrix = document.querySelector("#permissions");
const octal = document.querySelector("#octal");
const symbolic = document.querySelector("#symbolic");
const command = document.querySelector("#command");
const permissionStatus = document.querySelector("#permission-status");
const copyStatus = document.querySelector("#copy-status");
const defaultCopyStatus = copyStatus.textContent;
const copyButton = document.querySelector("#copy");

const rows = roles.map((role) => {
  const row = document.createElement("fieldset");
  row.className = "permission-row";
  row.innerHTML = `
    <legend class="sr-only">${role.name}</legend>
    <div class="identity">
      <strong>${role.name}</strong>
      <small class="english">${role.english}</small>
      <small class="equation"></small>
    </div>
    ${permissions.map((permission) => `
      <label class="permission">
        <code aria-hidden="true">${permission.symbol}</code>
        <input type="checkbox" aria-label="${role.name} ${permission.name}">
        <small aria-hidden="true">${permission.name} · ${permission.weight}</small>
      </label>
    `).join("")}
  `;

  matrix.append(row);
  return {
    initial: role.initial,
    inputs: [...row.querySelectorAll("input")],
    equation: row.querySelector(".equation"),
  };
});

function setDisplayParts(container, parts) {
  container.replaceChildren(...parts.map((part) => {
    const span = document.createElement("span");
    span.textContent = part;
    return span;
  }));
}

function renderPermissions() {
  const modes = rows.map(({ inputs, equation }) => {
    const selected = permissions.filter((_, index) => inputs[index].checked);
    const value = selected.reduce((sum, { weight }) => sum + weight, 0);
    const terms = selected.map(({ weight }) => weight).join(" + ");
    equation.textContent = selected.length > 1 ? `${terms} = ${value}` : String(value);
    const letters = permissions.map(({ symbol }, index) => inputs[index].checked ? symbol : "-").join("");
    return { digit: String(value), letters };
  });

  const digits = modes.map(({ digit }) => digit);
  const groups = modes.map(({ letters }) => letters);
  setDisplayParts(octal, digits);
  setDisplayParts(symbolic, groups);
  command.textContent = `chmod ${digits.join("")} example.txt`;
  permissionStatus.textContent = `8진수 ${digits.join(" ")}, 문자 권한 ${groups.join(" ")}`;
  copyStatus.textContent = defaultCopyStatus;
}

function resetPermissions() {
  for (const { initial, inputs } of rows) {
    inputs.forEach((input, index) => {
      input.checked = Boolean(initial & permissions[index].weight);
    });
  }
  renderPermissions();
}

function tryLegacyCopy(text) {
  const buffer = document.createElement("textarea");
  buffer.value = text;
  buffer.readOnly = true;
  buffer.className = "clipboard-buffer";
  document.body.append(buffer);
  buffer.select();
  buffer.setSelectionRange(0, buffer.value.length);

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    buffer.remove();
    copyButton.focus({ preventScroll: true });
  }
}

async function copyCommand() {
  const text = command.textContent;
  try {
    await navigator.clipboard.writeText(text);
    if (command.textContent === text) copyStatus.textContent = "명령어를 복사했습니다.";
    return;
  } catch {
    if (command.textContent !== text) return;
  }

  if (tryLegacyCopy(text)) {
    copyStatus.textContent = "명령어를 복사했습니다.";
    return;
  }

  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(command);
  selection.removeAllRanges();
  selection.addRange(range);
  copyStatus.textContent = "명령어를 선택했습니다. 복사 단축키를 누르거나 길게 눌러 복사하세요.";
}

const themeButton = document.querySelector("#theme");
const themeIcon = document.querySelector("#theme-icon");
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
let selectedTheme = null;

function renderTheme() {
  const dark = selectedTheme ?? systemTheme.matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  themeButton.setAttribute("aria-pressed", String(dark));
  themeIcon.textContent = dark ? "☀" : "☾";
}

matrix.addEventListener("change", renderPermissions);
document.querySelector("#reset").addEventListener("click", resetPermissions);
copyButton.addEventListener("click", copyCommand);
themeButton.addEventListener("click", () => {
  selectedTheme = document.documentElement.dataset.theme !== "dark";
  renderTheme();
});
systemTheme.addEventListener("change", renderTheme);

resetPermissions();
renderTheme();
