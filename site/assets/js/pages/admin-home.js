// NAMWALL Edition Copyright (c) 2026 NAMWALL — MPL-2.0 (https://mozilla.org/MPL/2.0/)
// 관리자 · 홈 소개 관리
import { runMutate, naruErrorMessage } from "../core/naru-client.js";
import { loadBoot, clearSiteCache, escapeHtml, parseHomeImages } from "../core/site.js";
import { getValue, setValue, setText, isChecked, setChecked, showNotice, bindImagePicker } from "../shared/ui.js";
import { modalConfirm } from "../shared/modal.js";

let admin = null;
let savedSettings = {};
let savedImages = [];   // [{url, source?}]
const MAX_HOME_IMAGES = 12;
const MAX_SOURCE_LENGTH = 200; // 이미지 출처 ([라벨]URL 표기)
let imagesSaving = false;

export async function initHomeAdmin(adminHandle) {
  admin = adminHandle;
  const boot = await loadBoot();
  savedSettings = boot.settings || {};
  savedImages = parseHomeImages(savedSettings.homeImages);
  fillForm();
  renderSavedImages();

  bindImageControls();
  bindSiteAccess();
  document.getElementById("resetHomeBtn")?.addEventListener("click", () => {
    if (imagesSaving) return;
    fillForm();
    renderSavedImages();
    showMsg("저장된 값으로 되돌렸습니다.");
  });
  document.getElementById("saveHomeBtn")?.addEventListener("click", save);
}

function fillForm() {
  setValue("siteTitleInput", savedSettings.title || "");
  setValue("ownerNameInput", savedSettings.ownerName || "");
  setValue("homeHeaderWidthInput", savedSettings.homeHeaderWidth || "");
  setChecked("homeShowTextInput", savedSettings.homeShowText === "1");
  // 하단 메뉴 노출 — 설정이 없으면 켜진 것으로 본다
  setChecked("homeShowRecentInput", savedSettings.homeShowRecent !== "0");
  setChecked("homeShowSearchInput", savedSettings.homeShowSearch !== "0");
  setChecked("homeShowTagsInput", savedSettings.homeShowTags !== "0");
  setChecked("homeShowLoginInput", savedSettings.homeShowLogin !== "0");
  setValue("homeIntroWidthInput", savedSettings.homeIntroWidth || "");
  setValue("homeIntroHtmlInput", savedSettings.intro || "");
  setValue("homeImageWidthInput", savedSettings.homeImageWidth || "");
  setValue("homeImageHeightInput", savedSettings.homeImageHeight || "");
  fillSiteAccess();
}

// --------------------------------------------------------------------------
// 사이트 공개 설정 — 공개 / 회원 공개 / 코드 / 비공개 (site:saveAccess)
// --------------------------------------------------------------------------
const SITE_ACCESS_LABELS = { public: "공개", member: "회원 공개", code: "코드", private: "비공개" };
const SITE_ACCESS_DESCS = {
  public: "누구나 볼 수 있습니다.",
  member: "나루에 로그인한 회원만 볼 수 있습니다.",
  code: "입장 비밀번호를 아는 사람만 볼 수 있습니다. 비밀번호를 바꾸면 입장한 브라우저도 다시 물어봅니다.",
  private: "관리자만 볼 수 있습니다."
};

function currentAccessMode() {
  return document.querySelector('input[name="siteAccessMode"]:checked')?.value || "public";
}

function fillSiteAccess() {
  const mode = SITE_ACCESS_LABELS[savedSettings.siteAccess] ? savedSettings.siteAccess : "public";
  document.querySelectorAll('input[name="siteAccessMode"]').forEach((input) => {
    input.checked = input.value === mode;
  });
  setValue("siteAccessCodeInput", "");
  refreshSiteAccessUI();
}

function refreshSiteAccessUI() {
  const mode = currentAccessMode();
  document.getElementById("siteAccessCodeRow")?.classList.toggle("hidden", mode !== "code");
  const saved = SITE_ACCESS_LABELS[savedSettings.siteAccess] ? savedSettings.siteAccess : "public";
  setText("siteAccessCurrent",
    `${SITE_ACCESS_DESCS[mode]}${saved !== mode ? ` (현재 저장: ${SITE_ACCESS_LABELS[saved]})` : ""}`);
}

function bindSiteAccess() {
  document.querySelectorAll('input[name="siteAccessMode"]').forEach((input) => {
    input.addEventListener("change", refreshSiteAccessUI);
  });
  document.getElementById("saveSiteAccessBtn")?.addEventListener("click", async () => {
    const access = currentAccessMode();
    const code = getValue("siteAccessCodeInput").trim();
    const msgEl = document.getElementById("siteAccessMsg");
    try {
      await runMutate("site:saveAccess", { access, code });
      savedSettings.siteAccess = access;
      clearSiteCache();
      setValue("siteAccessCodeInput", "");
      refreshSiteAccessUI();
      showNotice(msgEl, `공개 설정을 "${SITE_ACCESS_LABELS[access]}"(으)로 저장했습니다.`);
    } catch (error) {
      showNotice(msgEl, naruErrorMessage(error, "공개 설정 저장에 실패했습니다."), true);
    }
  });
}

// 홈 이미지: 고르거나 끌어놓으면 바로 업로드해 설정에 저장한다.
// 한 장 올릴 때마다 저장하므로 중간에 실패해도 그때까지 올린 것은 등록돼 있다.
// 출처는 '저장된 이미지'의 입력칸에서 적는다.
function bindImageControls() {
  bindImagePicker({
    button: document.getElementById("selectHomeImagesBtn"),
    input: document.getElementById("homeImageInput"),
    dropZone: document.getElementById("homeImageDropZone"),
    clickZone: true
  }, async (files) => {
    if (imagesSaving) return;
    const room = MAX_HOME_IMAGES - savedImages.length;
    if (files.length > room) {
      return showMsg(room > 0
        ? `홈 이미지는 ${MAX_HOME_IMAGES}장까지입니다. ${room}장만 더 올릴 수 있습니다.`
        : `홈 이미지는 ${MAX_HOME_IMAGES}장까지입니다. 등록된 이미지를 먼저 빼 주세요.`, true);
    }
    setImagesSaving(true);
    const countEl = document.getElementById("homeImageSelectionCount");
    let done = 0;
    try {
      for (const file of files) {
        if (countEl) countEl.textContent = `업로드 중… (${done + 1}/${files.length})`;
        showMsg(`${file.name} 업로드 중…`);
        const uploaded = await admin.media.upload(file, { keepOriginal: true });
        await persistImages([...savedImages, { url: uploaded.url }]);
        done += 1;
        renderSavedImages();
      }
      showMsg(`${done}장 업로드했습니다.`);
    } catch (error) {
      showMsg(naruErrorMessage(error, done ? `${done}장은 올라갔고, 나머지 업로드에 실패했습니다.` : "업로드에 실패했습니다."), true);
    } finally {
      if (countEl) countEl.textContent = "";
      setImagesSaving(false);
    }
  });
}

function renderSavedImages() {
  const listEl = document.getElementById("homeImageItems");
  if (!listEl) return;
  listEl.innerHTML = savedImages.length
    ? savedImages.map((item, index) => `
        <div class="previewItem">
          <img class="previewImage" src="${escapeHtml(item.url)}" alt="">
          <button type="button" class="admin-image-remove" data-saved-remove="${index}" aria-label="목록에서 제거">&times;</button>
          ${renderSourceInput(`data-saved-source="${index}"`, item.source)}
        </div>
      `).join("")
    : '<div class="muted small">등록된 이미지가 없습니다.</div>';
  // 저장된 이미지의 출처는 입력칸을 벗어나면 바로 저장한다
  listEl.querySelectorAll("[data-saved-source]").forEach((input) => {
    input.addEventListener("change", async () => {
      if (imagesSaving) return;
      const index = Number(input.dataset.savedSource);
      const source = input.value.trim();
      input.value = source;
      if (!savedImages[index] || source === (savedImages[index].source || "")) return;
      setImagesSaving(true);
      try {
        await persistImages(savedImages.map((item, itemIndex) => (itemIndex === index ? { ...item, source } : item)));
        showMsg(source ? "출처를 저장했습니다." : "출처를 지웠습니다.");
      } catch (error) {
        input.value = savedImages[index]?.source || "";
        showMsg(naruErrorMessage(error, "출처를 저장하지 못했습니다."), true);
      } finally {
        setImagesSaving(false);
      }
    });
  });
  listEl.querySelectorAll("[data-saved-remove]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (imagesSaving) return;
      if (!await modalConfirm({ message: "이 이미지를 홈 목록에서 뺄까요?", sub: "파일은 미디어 라이브러리에 남습니다." })) return;
      const index = Number(button.dataset.savedRemove);
      setImagesSaving(true);
      try {
        await persistImages(savedImages.filter((_item, itemIndex) => itemIndex !== index));
        renderSavedImages();
        showMsg("목록에서 제거했습니다.");
      } catch (error) {
        showMsg(naruErrorMessage(error, "목록에서 제거하지 못했습니다."), true);
      } finally {
        setImagesSaving(false);
      }
    });
  });
}

function setImagesSaving(value) {
  imagesSaving = value;
  ["selectHomeImagesBtn", "homeImageInput", "resetHomeBtn"].forEach((id) => {
    const button = document.getElementById(id);
    if (button) button.disabled = value;
  });
  document.getElementById("homeImageItems")?.querySelectorAll("button, input").forEach((control) => { control.disabled = value; });
}

function renderSourceInput(dataAttribute, value) {
  return `<input type="text" class="admin-image-source" ${dataAttribute} value="${escapeHtml(value || "")}" autocomplete="off"
    maxlength="${MAX_SOURCE_LENGTH}" placeholder="출처 (선택)" title="출처 (선택) — [라벨]https://… 처럼 쓰면 라벨이 링크가 됩니다" aria-label="이미지 출처 (선택)">`;
}

async function persistImages(images) {
  // 빈 출처는 키를 빼서 설정 길이 한도를 아낀다
  const nextImages = images.slice(0, MAX_HOME_IMAGES).map(({ url, source }) => {
    const trimmed = String(source || "").trim().slice(0, MAX_SOURCE_LENGTH);
    return trimmed ? { url, source: trimmed } : { url };
  });
  const homeImages = JSON.stringify(nextImages);
  await runMutate("site:saveSettings", { homeImages });
  savedImages = nextImages;
  savedSettings = { ...savedSettings, homeImages };
  clearSiteCache();
}

async function save() {
  const saveBtn = document.getElementById("saveHomeBtn");
  if (saveBtn) saveBtn.disabled = true;
  try {
    const values = {
      title: getValue("siteTitleInput").trim(),
      ownerName: getValue("ownerNameInput").trim(),
      intro: getValue("homeIntroHtmlInput"),
      homeShowText: isChecked("homeShowTextInput") ? "1" : "",
      homeShowRecent: isChecked("homeShowRecentInput") ? "1" : "0",
      homeShowSearch: isChecked("homeShowSearchInput") ? "1" : "0",
      homeShowTags: isChecked("homeShowTagsInput") ? "1" : "0",
      homeShowLogin: isChecked("homeShowLoginInput") ? "1" : "0",
      homeIntroWidth: getValue("homeIntroWidthInput").trim(),
      homeImageWidth: getValue("homeImageWidthInput").trim(),
      homeImageHeight: getValue("homeImageHeightInput").trim(),
      homeHeaderWidth: getValue("homeHeaderWidthInput").trim()
    };
    await runMutate("site:saveSettings", values);
    clearSiteCache();
    savedSettings = { ...savedSettings, ...values };
    showMsg("저장했습니다.");
  } catch (error) {
    showMsg(naruErrorMessage(error, "저장에 실패했습니다."), true);
  }
  if (saveBtn) saveBtn.disabled = false;
}

function showMsg(text, isError = false) {
  showNotice("homeMsg", text, isError);
}
