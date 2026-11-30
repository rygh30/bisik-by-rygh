// client/ui/styleGallery.js
// 21-Style Visual Preview Gallery, Category Filters & Favorites Sync

function buildPreviewCaptionEl(styleObj) {
  const cap = document.createElement("div");
  cap.className = `preview-caption ${styleObj.cssClass || ""}`;
  const parts = Array.isArray(styleObj.previewParts) ? styleObj.previewParts : [styleObj.name || ""];
  parts.forEach((part) => {
    if (typeof part === "string") {
      cap.appendChild(document.createTextNode(part));
    } else if (part && typeof part.accent === "string") {
      const span = document.createElement("span");
      span.className = "aw";
      span.textContent = part.accent;
      cap.appendChild(span);
    }
  });
  return cap;
}

function createStyleGallery({ getEl, styles, saveAppSettings }) {
  let activeCategoryFilter = "all";

  function renderStylePreviewGallery() {
    const gallery = getEl("stylePreviewGallery");
    const styleSelectEl = getEl("styleSelect");
    if (!gallery) return;

    gallery.textContent = "";
    const currentMogrt = styleSelectEl ? styleSelectEl.value : "bisik_clean-cut.mogrt";

    const filtered = styles.filter((item) => {
      if (activeCategoryFilter === "all") return true;
      if (activeCategoryFilter === "fav") return Boolean(item.favorite);
      return item.category === activeCategoryFilter;
    });

    if (filtered.length === 0) {
      const emptyMsg = document.createElement("div");
      emptyMsg.style.cssText = "grid-column: 1 / -1; text-align: center; color: var(--muted); padding: 24px 8px; font-size: 11px;";
      emptyMsg.textContent = activeCategoryFilter === "fav"
        ? "No styles in Saved yet. Click the ★ icon on any style card to add it here."
        : "No styles found in this category.";
      gallery.appendChild(emptyMsg);
      return;
    }

    filtered.forEach((styleObj) => {
      const card = document.createElement("div");
      const isSelected = styleObj.mogrt === currentMogrt;
      card.className = "style-preview-card" + (isSelected ? " selected" : "");

      const stage = document.createElement("div");
      stage.className = "preview-stage";
      stage.appendChild(buildPreviewCaptionEl(styleObj));

      const footer = document.createElement("div");
      footer.className = "preview-footer";

      const footerLeft = document.createElement("div");
      footerLeft.className = "preview-footer-left";

      const tBadge = document.createElement("span");
      tBadge.className = "t-badge";
      tBadge.textContent = "T";

      const titleSpan = document.createElement("span");
      titleSpan.className = "style-card-title";
      titleSpan.textContent = styleObj.title;

      footerLeft.append(tBadge, titleSpan);

      const starEl = document.createElement("span");
      starEl.className = "style-fav-star" + (styleObj.favorite ? " favorited" : "");
      starEl.title = "Save to Favorites";
      starEl.textContent = "★";

      footer.append(footerLeft, starEl);
      card.append(stage, footer);

      card.addEventListener("click", () => {
        if (styleSelectEl) styleSelectEl.value = styleObj.mogrt;
        const badge = getEl("activeStyleBadge");
        if (badge) badge.textContent = `${styleObj.title} (${styleObj.name})`;
        renderStylePreviewGallery();
        saveAppSettings();
      });

      starEl.addEventListener("click", (e) => {
        e.stopPropagation();
        styleObj.favorite = !styleObj.favorite;
        renderStylePreviewGallery();
        saveAppSettings();
      });

      gallery.appendChild(card);
    });

    const curScale = parseInt(getEl("textScale")?.value, 10) || 100;
    gallery.querySelectorAll(".preview-caption").forEach((el) => {
      el.style.transform = `scale(${curScale / 100})`;
      el.style.transformOrigin = "center center";
    });
  }

  function syncSelectedStyleUI() {
    const styleSelectEl = getEl("styleSelect");
    const badge = getEl("activeStyleBadge");
    if (styleSelectEl && badge) {
      const match = styles.find((s) => s.mogrt === styleSelectEl.value);
      if (match) {
        badge.textContent = `${match.title} (${match.name})`;
      }
    }
    renderStylePreviewGallery();
  }

  function initGalleryAndFilterListeners() {
    const filterBar = getEl("styleFilterBar");
    if (filterBar) {
      filterBar.querySelectorAll(".filter-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
          filterBar.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"));
          tab.classList.add("active");
          activeCategoryFilter = tab.dataset.filter || "all";
          renderStylePreviewGallery();
        });
      });
    }

    const styleSelectEl = getEl("styleSelect");
    if (styleSelectEl) {
      styleSelectEl.addEventListener("change", () => {
        syncSelectedStyleUI();
        saveAppSettings();
      });
    }
  }

  return {
    renderStylePreviewGallery,
    syncSelectedStyleUI,
    initGalleryAndFilterListeners
  };
}

module.exports = {
  createStyleGallery
};
