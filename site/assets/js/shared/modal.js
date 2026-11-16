// NAMWALL Edition Copyright (c) 2026 NAMWALL — MPL-2.0 (https://mozilla.org/MPL/2.0/)
// 공용 모달 — window.prompt/confirm/alert 대체. 사이트 디자인(라인 스타일)에 맞춘다.
// modalPrompt → 문자열 또는 null(취소), modalConfirm → true/false, modalAlert → 닫힐 때까지 대기.

const esc = (value) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const LOCK_SVG = '<svg viewBox="0 0 24 24" class="modal-lock" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 11V8a4 4 0 1 1 8 0v3"></path><rect x="5" y="11" width="14" height="9" rx="2"></rect></svg>';

function openModal({
  title = "",
  message = "",
  sub = "",
  lock = false,
  danger = false,
  okLabel = "확인",
  cancelLabel = "취소",
  showCancel = true,
  input = null,          // null | "text" | "password"
  placeholder = "",
  value = ""
}, settle) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal-panel" role="dialog" aria-modal="true"${title ? ` aria-label="${esc(title)}"` : ""}>
      ${title ? `<div class="modal-title">${esc(title)}</div>` : ""}
      ${message ? `<p class="modal-msg">${lock ? LOCK_SVG : ""}${esc(message)}</p>` : ""}
      ${sub ? `<p class="modal-sub">${esc(sub)}</p>` : ""}
      ${input ? `<input class="modal-input" type="${input === "password" ? "password" : "text"}" placeholder="${esc(placeholder)}" value="${esc(value)}" maxlength="200">` : ""}
      <div class="modal-actions">
        ${showCancel ? `<button type="button" class="btn small modal-cancel">${esc(cancelLabel)}</button>` : ""}
        <button type="button" class="btn small ${danger ? "modal-danger" : "primary"} modal-ok">${esc(okLabel)}</button>
      </div>
    </div>
  `;
  const inputEl = backdrop.querySelector(".modal-input");
  const okEl = backdrop.querySelector(".modal-ok");

  let done = false;
  const close = (result) => {
    if (done) return;
    done = true;
    backdrop.remove();
    document.removeEventListener("keydown", onKey, true);
    settle(result);
  };
  const onKey = (event) => {
    if (event.key === "Escape") { event.preventDefault(); close(null); }
  };

  okEl.addEventListener("click", () => close(inputEl ? inputEl.value : true));
  backdrop.querySelector(".modal-cancel")?.addEventListener("click", () => close(null));
  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) close(null);
  });
  inputEl?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); close(inputEl.value); }
  });
  document.addEventListener("keydown", onKey, true);

  document.body.appendChild(backdrop);
  (inputEl || okEl).focus();
  if (inputEl && value) inputEl.select();
}

// 입력 모달 — 확인: 입력값(빈 문자열 가능), 취소·Esc·바깥 클릭: null
export function modalPrompt(options = {}) {
  return new Promise((resolve) => openModal({ input: "text", ...options }, (result) => {
    resolve(typeof result === "string" ? result : null);
  }));
}

// 확인 모달 — 확인: true, 취소: false
export function modalConfirm(options = {}) {
  return new Promise((resolve) => openModal({ title: "CONFIRM", ...options, input: null }, (result) => {
    resolve(result === true);
  }));
}

// 알림 모달 — 닫으면 resolve
export function modalAlert(message, options = {}) {
  return new Promise((resolve) => openModal({ title: "NOTICE", message, ...options, input: null, showCancel: false }, () => resolve()));
}
