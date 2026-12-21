(() => {
  const storageKey = "p2p.tarot.theme";
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let dialog;

  function readPreference() {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return root.dataset.theme;
    }
  }

  function applyTheme(value) {
    const theme = value === "dark" ? "dark" : "light";
    root.dataset.theme = theme;
    themeColor.content = theme === "dark" ? "#000000" : "#ffffff";

    if (dialog) {
      for (const radio of dialog.querySelectorAll('input[name="theme"]')) {
        radio.checked = radio.value === theme;
      }
    }
  }

  // The script runs in the head so a returning reader sees the saved theme on first paint.
  applyTheme(readPreference());

  window.addEventListener("storage", event => {
    if (event.key === storageKey || event.key === null) applyTheme(readPreference());
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) applyTheme(readPreference());
  });

  document.addEventListener("DOMContentLoaded", () => {
    const opener = document.getElementById("theme-button");
    dialog = document.createElement("dialog");
    dialog.id = "theme-settings";
    dialog.className = "theme-dialog";
    dialog.setAttribute("aria-labelledby", "theme-title");
    dialog.setAttribute("aria-describedby", "theme-hint");
    dialog.innerHTML = `
      <form method="dialog" class="dialog-body">
        <div class="dialog-heading">
          <h2 id="theme-title">테마 설정</h2>
          <button type="submit" class="icon-only" aria-label="테마 설정 닫기">
            <i class="ico i-close" aria-hidden="true"></i>
          </button>
        </div>
        <fieldset class="theme-options">
          <legend class="sr-only">화면 테마</legend>
          <label class="theme-option">
            <span class="theme-sample sample-light" aria-hidden="true"><i></i><i></i></span>
            <input type="radio" name="theme" value="light"><span>라이트</span>
          </label>
          <label class="theme-option">
            <span class="theme-sample sample-dark" aria-hidden="true"><i></i><i></i></span>
            <input type="radio" name="theme" value="dark"><span>다크</span>
          </label>
        </fieldset>
        <p class="theme-hint" id="theme-hint">선택한 테마는 이 브라우저에 저장됩니다.</p>
      </form>`;
    document.body.append(dialog);
    applyTheme(root.dataset.theme);

    opener.addEventListener("click", () => {
      dialog.showModal();
      dialog.querySelector("input:checked").focus();
    });
    dialog.addEventListener("change", event => {
      if (!event.target.matches('input[name="theme"]')) return;
      applyTheme(event.target.value);
      try {
        localStorage.setItem(storageKey, root.dataset.theme);
      } catch {
        // Storage can be unavailable. The current page still uses the selected theme.
      }
    });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  });
})();
