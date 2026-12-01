// Modul Agenda Kegiatan. Semua akses data tabel public.events ada di sini.
(function () {
  const { db, utils } = window.P3DS;
  const FIELDS = "id, title, description, location, start_at, end_at, cover_url, visibility, status, created_at";

  // ----- Ambil data -----
  function upcoming(limit = 4) {
    return db.from("events").select(FIELDS)
      .eq("status", "published")
      .gte("start_at", new Date().toISOString())
      .order("start_at", { ascending: true })
      .limit(limit);
  }

  // scope: "upcoming" (mendatang) atau "past" (sudah lewat)
  function listPublished(scope) {
    const now = new Date().toISOString();
    let q = db.from("events").select(FIELDS).eq("status", "published");
    if (scope === "past") q = q.lt("start_at", now).order("start_at", { ascending: false });
    else q = q.gte("start_at", now).order("start_at", { ascending: true });
    return q;
  }

  // Untuk pengurus/admin: RLS mengizinkan melihat semua, termasuk draft
  function listAll() {
    return db.from("events").select(FIELDS).order("start_at", { ascending: false });
  }

  function getById(id) {
    return db.from("events").select(FIELDS).eq("id", id).maybeSingle();
  }

  function countUpcoming() {
    return db.from("events").select("id", { count: "exact", head: true })
      .eq("status", "published")
      .gte("start_at", new Date().toISOString());
  }

  // ----- Ubah data (hanya pengurus/admin, dijaga RLS) -----
  function create(values, userId) {
    return db.from("events").insert({ ...values, created_by: userId }).select("id").single();
  }

  function update(id, values) {
    return db.from("events").update(values).eq("id", id);
  }

  function remove(id) {
    return db.from("events").delete().eq("id", id);
  }

  // ----- Tampilan -----
  function itemHtml(ev) {
    const d = new Date(ev.start_at);
    const day = d.getDate();
    const month = d.toLocaleDateString("id-ID", { month: "short" });
    const lock = ev.visibility === "member" ? '<span class="badge">Khusus Anggota</span>' : "";
    const cover = utils.safeUrl(ev.cover_url);
    const isDriveVideo = cover && /drive\.google\.com\/file\/d\/[^/]+\/preview/i.test(cover);
    const isDirectVideo = cover && /\.(mp4|webm)(\?.*)?$/i.test(cover);

    const coverHtml = cover
      ? (isDriveVideo
          ? `<div class="card-cover" style="position:relative;background:linear-gradient(135deg,#0b2545,#1e293b);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:0.35rem;color:#ffd700;"><span style="font-size:2.2rem;">🎥</span><span style="background:rgba(0,0,0,0.55);color:#ffd700;padding:4px 10px;border-radius:6px;font-size:0.78rem;font-weight:700;">▶ Video Agenda</span></div>`
          : isDirectVideo
            ? `<div class="card-cover" style="position:relative;background:#000;display:flex;align-items:center;justify-content:center;"><video preload="metadata" src="${utils.escapeHtml(cover)}" style="width:100%;height:100%;object-fit:cover;"></video><span style="position:absolute;background:rgba(0,0,0,0.65);color:#ffd700;padding:4px 8px;border-radius:4px;font-size:0.75rem;font-weight:700;">▶ Video Agenda</span></div>`
            : `<img class="card-cover" src="${utils.escapeHtml(cover)}" alt="${utils.escapeHtml(ev.title)}" loading="lazy">`)
      : `<div class="card-cover placeholder-agenda" style="background:linear-gradient(135deg, #0b2545 0%, #1e3a5f 100%);color:var(--gold);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:1.15rem;gap:0.5rem;border-bottom:2px solid var(--gold);"><span>🗓️</span> Agenda PPDS</div>`;

    return `
      <article class="card event-card-rich">
        <div style="position:relative;">
          ${coverHtml}
          <div class="event-floating-date" style="position:absolute;bottom:8px;left:10px;background:var(--navy);color:#fff;border:2px solid var(--gold);border-radius:8px;padding:3px 9px;text-align:center;box-shadow:0 4px 8px rgba(0,0,0,0.4);">
            <div style="font-size:1.25rem;font-weight:800;line-height:1;color:var(--gold);">${day}</div>
            <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;">${utils.escapeHtml(month)}</div>
          </div>
        </div>
        <div class="card-body">
          <div class="meta">${lock}⏰ ${utils.formatDateTime(ev.start_at)}${ev.location ? " · 📍 " + utils.escapeHtml(ev.location) : ""}</div>
          <h3><a href="agenda.html?id=${encodeURIComponent(ev.id)}">${utils.escapeHtml(ev.title)}</a></h3>
          <p>${utils.escapeHtml(utils.shorten(ev.description || "", 110))}</p>
          <div style="margin-top:0.75rem;">
            <a class="read-more" href="agenda.html?id=${encodeURIComponent(ev.id)}">Lihat Rincian Agenda &rarr;</a>
          </div>
        </div>
      </article>`;
  }

  async function renderUpcoming(targetId, limit = 4) {
    const el = document.getElementById(targetId);
    if (!el) return;
    const { data, error } = await upcoming(limit);
    if (error) { el.innerHTML = '<div class="empty">Agenda belum dapat dimuat. Silakan coba lagi nanti.</div>'; return; }
    el.innerHTML = data.length ? data.map(itemHtml).join("") : '<div class="empty">Belum ada agenda mendatang.</div>';
  }

  window.P3DS.events = {
    upcoming, listPublished, listAll, getById, countUpcoming,
    create, update, remove, itemHtml, renderUpcoming,
  };
})();
