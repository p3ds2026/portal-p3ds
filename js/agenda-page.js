// Logika halaman agenda.html: daftar agenda atau detail satu agenda (?id=...)
// Mendukung Foto Sampul + Galeri Banyak Foto & Video Dokumentasi Agenda dari Google Drive
(function () {
  const { events, gallery, utils } = window.P3DS;

  function isDrivePreviewUrl(url) {
    return !!(url && /drive\.google\.com\/file\/d\/[^/]+\/preview/i.test(url));
  }

  function isDirectVideoUrl(url) {
    return !!(url && /\.(mp4|webm)(\?.*)?$/i.test(url));
  }

  function getDownloadUrl(url) {
    if (window.P3DS && window.P3DS.gdrive && window.P3DS.gdrive.getDownloadUrl) {
      return window.P3DS.gdrive.getDownloadUrl(url);
    }
    return url;
  }

  function renderCoverHtml(cover, title) {
    if (!cover) return "";
    if (isDrivePreviewUrl(cover)) {
      return `<iframe src="${utils.escapeHtml(cover)}" allow="autoplay; fullscreen" allowfullscreen style="width:100%; height:420px; border:0; border-radius:8px; margin:1rem 0; background:#000;"></iframe>`;
    }
    if (isDirectVideoUrl(cover)) {
      return `<video controls src="${utils.escapeHtml(cover)}" style="width:100%; max-height:420px; border-radius:8px; margin:1rem 0; background:#000;"></video>`;
    }
    return `<img class="article-cover" src="${utils.escapeHtml(cover)}" alt="${utils.escapeHtml(title || "")}">`;
  }

  async function showDetail(id) {
    const box = document.getElementById("detail");
    document.getElementById("list-section").classList.add("is-hidden");
    box.classList.remove("is-hidden");
    box.innerHTML = '<div class="loading">Memuat agenda...</div>';

    const { data, error } = await events.getById(id);
    if (error || !data || data.status !== "published") {
      box.innerHTML = '<div class="empty">Agenda tidak ditemukan atau Anda belum berhak melihatnya. ' +
        '<a href="agenda.html">Kembali ke daftar agenda</a></div>';
      return;
    }
    const cover = utils.safeUrl(data.cover_url);
    document.title = data.title + " – PORTAL PPDS";

    // Ambil foto & video dokumentasi agenda (jika ada)
    let mediaSectionHtml = "";
    if (gallery && gallery.getAlbumByEvent) {
      const { data: album } = await gallery.getAlbumByEvent(data.id);
      if (album) {
        const { data: items } = await gallery.listMedia(album.id);
        if (items && items.length) {
          const urls = await gallery.mediaUrls(items, album);
          const cards = items.map(function (m, i) {
            const url = utils.safeUrl(urls[i]);
            if (!url) return "";
            const isVideo = m.media_type === "video" || isDrivePreviewUrl(url) || isDirectVideoUrl(url);
            const dlUrl = getDownloadUrl(url);
            const cap = m.caption ? `<div class="media-caption">${utils.escapeHtml(m.caption)}</div>` : "";
            let mediaEl = "";
            if (isVideo) {
              if (isDrivePreviewUrl(url)) {
                mediaEl = `<iframe src="${utils.escapeHtml(url)}" allow="autoplay; fullscreen" allowfullscreen style="width:100%; height:220px; border:0; background:#000;"></iframe>`;
              } else {
                mediaEl = `<video controls preload="metadata" src="${utils.escapeHtml(url)}" style="width:100%; max-height:240px; background:#000;"></video>`;
              }
            } else {
              mediaEl = `<a href="${utils.escapeHtml(dlUrl)}" target="_blank" rel="noopener"><img src="${utils.escapeHtml(url)}" alt="${utils.escapeHtml(m.caption || data.title)}" loading="lazy"></a>`;
            }
            return `
              <div class="media-item">
                ${mediaEl}
                ${cap}
                <div style="padding:0.5rem; text-align:center; background:#fafbfc; border-top:1px solid #dbe2ec;">
                  <a class="btn btn-small" href="${utils.escapeHtml(dlUrl)}" target="_blank" rel="noopener" style="display:block; width:100%; background:#0b2545; color:#fff; border-radius:6px; padding:7px; font-weight:700; text-decoration:none; font-size:0.84rem;">
                    ⬇ Unduh ${isVideo ? "Video" : "Foto"}
                  </a>
                </div>
              </div>`;
          }).filter(Boolean).join("");

          if (cards) {
            mediaSectionHtml = `
              <section style="margin-top: 2rem;">
                <h2 style="margin-bottom:0.5rem;">📸 Dokumentasi Foto & Video Kegiatan (${items.length})</h2>
                <div class="media-grid">${cards}</div>
              </section>`;
          }
        }
      }
    }

    const pageUrl = window.location.href;
    const waktuText = utils.formatDateTime(data.start_at) + (data.end_at ? " s.d. " + utils.formatDateTime(data.end_at) : "");
    const lokasiText = data.location ? `\n📍 Tempat: ${data.location}` : "";
    const shareText = `🗓️ *[AGENDA PPDS]*\n*${data.title}*\nPensiunan Pertamina Dumai – Sei Pakning\n\n⏰ Waktu: ${waktuText}${lokasiText}\n\nRincian agenda selengkapnya di portal resmi:\n${pageUrl}`;
    const waShareUrl = "https://api.whatsapp.com/send?text=" + encodeURIComponent(shareText);

    const shareBoxHtml = `
      <div class="share-wa-card" style="margin: 1.5rem 0; padding: 1rem 1.25rem; background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.85rem;">
        <div>
          <div style="font-weight: 600; color: #166534; font-size: 0.98rem;">📲 Bagikan Agenda ke Grup WhatsApp</div>
          <div style="color: #15803d; font-size: 0.85rem; margin-top: 0.2rem;">Ajak rekan pensiunan untuk menghadiri agenda kegiatan ini.</div>
        </div>
        <a href="${waShareUrl}" target="_blank" rel="noopener noreferrer" class="btn" style="background: #25d366; color: #ffffff; border-color: #20b858; display: inline-flex; align-items: center; gap: 0.5rem; font-weight: 600; padding: 0.55rem 1.15rem; font-size: 0.92rem; text-decoration: none;">
          💬 Bagikan ke WhatsApp
        </a>
      </div>`;

    box.innerHTML = `
      <article class="article">
        <p><a href="agenda.html">&larr; Kembali ke daftar agenda</a></p>
        <h1>${utils.escapeHtml(data.title)}</h1>
        <p class="meta"><strong>Waktu:</strong> ${utils.formatDateTime(data.start_at)}
          ${data.end_at ? " s.d. " + utils.formatDateTime(data.end_at) : ""}<br>
          ${data.location ? "<strong>Tempat:</strong> " + utils.escapeHtml(data.location) : ""}</p>
        ${renderCoverHtml(cover, data.title)}
        <div class="article-content">${utils.escapeHtml(data.description || "")}</div>
        ${mediaSectionHtml}
        ${shareBoxHtml}
      </article>`;
  }

  async function showList(scope) {
    const el = document.getElementById("events-list");
    el.innerHTML = '<div class="loading">Memuat agenda...</div>';
    const { data, error } = await events.listPublished(scope);
    if (error) { el.innerHTML = '<div class="empty">Agenda belum dapat dimuat. Silakan coba lagi nanti.</div>'; return; }
    el.innerHTML = data.length
      ? data.map(events.itemHtml).join("")
      : '<div class="empty">' + (scope === "past" ? "Belum ada agenda yang sudah lewat." : "Belum ada agenda mendatang.") + "</div>";
  }

  document.addEventListener("DOMContentLoaded", function () {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) { showDetail(id); return; }
    const select = document.getElementById("filter-scope");
    select.addEventListener("change", function () { showList(select.value); });
    showList("upcoming");
  });
})();
