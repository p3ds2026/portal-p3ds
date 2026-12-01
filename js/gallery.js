// Modul Galeri Foto & Video. Akses tabel gallery_albums, gallery_media, dan Supabase Storage.
(function () {
  const { db, utils } = window.P3DS;

  const ALBUM_FIELDS = "id, title, description, cover_url, visibility, status, event_id, gdrive_url, created_at";
  const MEDIA_FIELDS = "id, album_id, media_type, file_path, mime_type, file_size, caption, created_at";

  // Jenis file yang diizinkan (ekstensi ditentukan dari jenis file, bukan nama file)
  const ALLOWED = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
    "video/mp4": "mp4", "video/webm": "webm",
  };
  const MAX_PHOTO = 5 * 1024 * 1024;   // 5 MB
  const MAX_VIDEO = 50 * 1024 * 1024;  // 50 MB

  // Album publik disimpan di bucket publik; album anggota di bucket privat
  function bucketOf(album) {
    return album.visibility === "public" ? "gallery-public" : "gallery-members";
  }

  // ----- Album -----
  function latest(limit = 3) {
    return db.from("gallery_albums").select(ALBUM_FIELDS)
      .eq("status", "published").order("created_at", { ascending: false }).limit(limit);
  }
  function listPublished() {
    return db.from("gallery_albums").select(ALBUM_FIELDS)
      .eq("status", "published").order("created_at", { ascending: false });
  }
  function listAll() {
    return db.from("gallery_albums").select(ALBUM_FIELDS).order("created_at", { ascending: false });
  }
  function getAlbum(id) {
    return db.from("gallery_albums").select(ALBUM_FIELDS).eq("id", id).maybeSingle();
  }
  function getAlbumByEvent(eventId) {
    return db.from("gallery_albums").select(ALBUM_FIELDS).eq("event_id", eventId).maybeSingle();
  }
  async function ensureEventAlbum(ev, userId) {
    const existing = await getAlbumByEvent(ev.id);
    if (existing.data) return { data: existing.data, error: null };
    return createAlbum({
      title: "Agenda: " + (ev.title || "Dokumentasi"),
      description: ev.description || null,
      cover_url: ev.cover_url || null,
      event_id: ev.id,
      visibility: ev.visibility || "public",
      status: ev.status || "published",
    }, userId);
  }
  function countPublished() {
    return db.from("gallery_albums").select("id", { count: "exact", head: true }).eq("status", "published");
  }
  function createAlbum(values, userId) {
    return db.from("gallery_albums").insert({ ...values, created_by: userId }).select(ALBUM_FIELDS).single();
  }
  function updateAlbum(id, values) {
    return db.from("gallery_albums").update(values).eq("id", id);
  }

  // ----- Media -----
  function listMedia(albumId) {
    return db.from("gallery_media").select(MEDIA_FIELDS)
      .eq("album_id", albumId).order("created_at", { ascending: true });
  }

  // Mengubah daftar media menjadi alamat yang bisa ditampilkan
  async function mediaUrls(items, album) {
    if (!items.length) return [];

    const results = new Array(items.length);
    const needSupabase = [];

    items.forEach(function (m, idx) {
      if (m.file_path && (m.file_path.startsWith("http://") || m.file_path.startsWith("https://"))) {
        results[idx] = m.file_path;
      } else {
        needSupabase.push({ item: m, idx: idx });
      }
    });

    if (needSupabase.length === 0) {
      return results;
    }

    const bucket = bucketOf(album);
    if (album.visibility === "public") {
      needSupabase.forEach(function (entry) {
        results[entry.idx] = db.storage.from(bucket).getPublicUrl(entry.item.file_path).data.publicUrl;
      });
      return results;
    }

    const { data, error } = await db.storage.from(bucket)
      .createSignedUrls(needSupabase.map(function (entry) { return entry.item.file_path; }), 3600);

    if (error || !data) {
      needSupabase.forEach(function (entry) { results[entry.idx] = ""; });
    } else {
      data.forEach(function (d, i) {
        const targetIdx = needSupabase[i].idx;
        results[targetIdx] = d.signedUrl || "";
      });
    }
    return results;
  }

  function validateFile(file) {
    if (!ALLOWED[file.type]) return "Jenis file tidak diizinkan (hanya JPG, PNG, WEBP, MP4, WEBM).";
    const isVideo = file.type.startsWith("video/");
    if (isVideo && file.size > MAX_VIDEO) return "Video terlalu besar (maksimal 50 MB).";
    if (!isVideo && file.size > MAX_PHOTO) return "Foto terlalu besar (maksimal 5 MB).";
    return null;
  }

  async function uploadMedia(file, album, userId, caption, customFolderName) {
    const problem = validateFile(file);
    if (problem) return { error: problem };

    let filePath = null;

    // Prioritas 1: Unggah ke Google Drive melalui Google Apps Script (hemat kuota Supabase)
    if (window.P3DS && window.P3DS.gdrive && window.P3DS.gdrive.uploadToDrive) {
      try {
        const folderName = customFolderName || ("Galeri " + (album.title || "").trim());
        const driveRes = await window.P3DS.gdrive.uploadToDrive(file, folderName);
        if (driveRes && driveRes.url) {
          filePath = driveRes.url;
        }
      } catch (driveErr) {
        console.warn("Upload GDrive gagal, beralih ke Supabase Storage:", driveErr);
      }
    }

    const bucket = bucketOf(album);

    // Prioritas 2 (Fallback): Supabase Storage jika GDrive belum diatur/gagal
    if (!filePath) {
      const path = album.id + "/" + crypto.randomUUID() + "." + ALLOWED[file.type];
      const up = await db.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) return { error: "File gagal diunggah: " + (up.error.message || "") };
      filePath = path;
    }

    const mediaType = file.type.startsWith("video/") ? "video" : "photo";
    const ins = await db.from("gallery_media").insert({
      album_id: album.id, uploaded_by: userId, media_type: mediaType,
      file_path: filePath, mime_type: file.type, file_size: file.size, caption: caption || null,
    });
    if (ins.error) {
      if (!filePath.startsWith("http")) {
        await db.storage.from(bucket).remove([filePath]);
      }
      return { error: "Data file gagal disimpan ke database." };
    }

    const finalUrl = filePath.startsWith("http")
      ? filePath
      : db.storage.from(bucket).getPublicUrl(filePath).data.publicUrl;

    // Foto pertama otomatis menjadi sampul album jika belum memiliki sampul
    if (mediaType === "photo" && !album.cover_url) {
      await updateAlbum(album.id, { cover_url: finalUrl });
      album.cover_url = finalUrl;
    }
    return { error: null, url: finalUrl, mediaType: mediaType };
  }

  async function deleteMedia(item, album) {
    if (item.file_path && !item.file_path.startsWith("http")) {
      await db.storage.from(bucketOf(album)).remove([item.file_path]);
    }
    return db.from("gallery_media").delete().eq("id", item.id);
  }

  async function deleteAlbum(album) {
    const { data } = await listMedia(album.id);
    if (data && data.length) {
      const localPaths = data.filter(function (m) {
        return m.file_path && !m.file_path.startsWith("http");
      }).map(function (m) { return m.file_path; });
      if (localPaths.length) {
        await db.storage.from(bucketOf(album)).remove(localPaths);
      }
    }
    return db.from("gallery_albums").delete().eq("id", album.id);
  }

  // ----- Tampilan -----
  function cardHtml(album) {
    const cover = utils.safeUrl(album.cover_url);
    const coverHtml = cover
      ? `<img class="card-cover" src="${utils.escapeHtml(cover)}" alt="${utils.escapeHtml(album.title)}" loading="lazy">`
      : `<div class="card-cover placeholder">Galeri</div>`;
    const lock = album.visibility === "member" ? '<span class="badge">Khusus Anggota</span>' : "";
    return `
      <article class="card">
        ${coverHtml}
        <div class="card-body">
          <div class="meta">${lock}${utils.formatDate(album.created_at)}</div>
          <h3><a href="galeri.html?id=${encodeURIComponent(album.id)}">${utils.escapeHtml(album.title)}</a></h3>
          <p>${utils.escapeHtml(utils.shorten(album.description, 100))}</p>
        </div>
      </article>`;
  }

  async function renderLatest(targetId, limit = 3) {
    const el = document.getElementById(targetId);
    if (!el) return;
    const { data, error } = await latest(limit);
    if (error) { el.innerHTML = '<div class="empty">Galeri belum dapat dimuat. Silakan coba lagi nanti.</div>'; return; }
    el.innerHTML = data.length ? data.map(cardHtml).join("") : '<div class="empty">Belum ada album dokumentasi.</div>';
  }

  window.P3DS.gallery = {
    latest, listPublished, listAll, getAlbum, getAlbumByEvent, ensureEventAlbum,
    countPublished, createAlbum, updateAlbum, deleteAlbum,
    listMedia, mediaUrls, uploadMedia, deleteMedia, validateFile, cardHtml, renderLatest,
  };
})();
