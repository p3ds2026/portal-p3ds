// Modul Berita & Pengumuman. Semua akses data tabel public.announcements ada di sini.
(function () {
  const { db, utils } = window.P3DS;
  const FIELDS = "*";

  // ----- Ambil data -----
  function latest(limit = 3) {
    return db.from("announcements").select(FIELDS)
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(limit);
  }

  function listPublished(category) {
    let q = db.from("announcements").select(FIELDS)
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false });
    if (category) q = q.eq("category", category);
    return q;
  }

  // Untuk pengurus/admin: RLS mengizinkan melihat semua, termasuk draft
  function listAll() {
    return db.from("announcements").select(FIELDS).order("created_at", { ascending: false });
  }

  function getById(id) {
    return db.from("announcements").select(FIELDS).eq("id", id).maybeSingle();
  }

  function countPublished() {
    return db.from("announcements").select("id", { count: "exact", head: true }).eq("status", "published");
  }

  // ----- Ubah data (hanya pengurus/admin, dijaga RLS) -----
  function create(values, authorId) {
    const row = { ...values, author_id: authorId };
    if (row.status === "published") row.published_at = new Date().toISOString();
    return db.from("announcements").insert(row).select("id").single();
  }

  async function update(id, values) {
    const row = { ...values };
    if (row.status === "published") {
      const { data } = await getById(id);
      if (!data || !data.published_at) row.published_at = new Date().toISOString();
    }
    return db.from("announcements").update(row).eq("id", id);
  }

  function remove(id) {
    return db.from("announcements").delete().eq("id", id);
  }

  // Tambah hitungan pembaca artikel (+1) secara atomik
  async function incrementViews(id) {
    if (!id || !db) return null;
    try {
      const { data, error } = await db.rpc("increment_announcement_views", { announcement_id: id });
      if (!error && data !== null && data !== undefined) {
        return Number(data);
      }
    } catch (e) {
      console.warn("Gagal mencatat hitungan pembaca:", e);
    }
    return null;
  }

  const CATEGORY_MAP = {
    berita: { label: "Berita", class: "badge" },
    pengumuman: { label: "Pengumuman", class: "badge" },
    duka: { label: "🖤 Kabar Duka Cita", class: "badge badge-duka" },
    kesehatan: { label: "🏥 Layanan & Pensiun", class: "badge badge-kesehatan" },
  };

  // ----- Tampilan -----
  function cardHtml(item) {
    const isDuka = item.category === "duka";
    const cover = utils.safeUrl(item.cover_url);
    let coverHtml = "";
    if (cover) {
      coverHtml = `<img class="card-cover" src="${utils.escapeHtml(cover)}" alt="" loading="lazy">`;
    } else if (isDuka) {
      coverHtml = `
        <div class="card-cover placeholder placeholder-duka">
          <div class="duka-cover-icon">🕊️</div>
          <div class="duka-cover-title">KABAR DUKA CITA PPDS</div>
          <div class="duka-cover-sub">Inna lillahi wa inna ilaihi raji'un</div>
        </div>`;
    } else {
      coverHtml = `<div class="card-cover placeholder">PPDS</div>`;
    }

    let rawText = item.summary || item.content || "";
    // Bersihkan karakter markdown (*, _, #) agar cuplikan di kartu bersih dan rapi
    const cleanText = rawText.replace(/[*_~`#]/g, "").replace(/\s+/g, " ").trim();
    const text = utils.shorten(cleanText, 140);
    const lock = item.visibility === "member" ? '<span class="badge">Khusus Anggota</span>' : "";
    const catConfig = CATEGORY_MAP[item.category] || { label: item.category || "Berita", class: "badge" };
    const catBadge = `<span class="${catConfig.class}">${utils.escapeHtml(catConfig.label)}</span>`;
    const dukaBorder = isDuka ? ' style="border-top:4px solid #1a252f;"' : "";
    const viewsCount = Number(item.views || 0);
    const viewsHtml = `<span class="meta-views" title="Sudah dibaca ${viewsCount} kali">👁️ ${viewsCount.toLocaleString("id-ID")}</span>`;
    return `
      <article class="card"${dukaBorder}>
        ${coverHtml}
        <div class="card-body">
          <div class="meta">
            ${catBadge}${lock}
            <span>${utils.formatDate(item.published_at)}</span>
            ${viewsHtml}
          </div>
          <h3><a href="berita.html?id=${encodeURIComponent(item.id)}">${utils.escapeHtml(item.title)}</a></h3>
          <p>${utils.escapeHtml(text)}</p>
          <div style="margin-top:auto; padding-top:0.75rem;">
            <a href="berita.html?id=${encodeURIComponent(item.id)}" class="read-more">Baca Selengkapnya &rarr;</a>
          </div>
        </div>
      </article>`;
  }

  async function renderLatest(targetId, limit = 3) {
    const el = document.getElementById(targetId);
    if (!el) return;
    const { data, error } = await latest(limit);
    if (error) { el.innerHTML = '<div class="empty">Berita belum dapat dimuat. Silakan coba lagi nanti.</div>'; return; }
    el.innerHTML = data.length ? data.map(cardHtml).join("") : '<div class="empty">Belum ada berita yang dipublikasikan.</div>';
  }

  window.P3DS.news = {
    latest, listPublished, listAll, getById, countPublished,
    create, update, remove, incrementViews, cardHtml, renderLatest,
  };
})();
