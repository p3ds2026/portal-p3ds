// Logika halaman kelola-agenda.html (khusus pengurus, korwil, dan administrator)
// Mendukung Foto Sampul Agenda + Upload Banyak Foto & Video Dokumentasi langsung ke Google Drive
(function () {
  const { events, gallery, auth, utils } = window.P3DS;
  let profile = null;
  let rows = [];
  let currentEvent = null;
  let currentAlbum = null;
  let mediaItems = [];

  function show(el, type, text) {
    el.className = "alert alert-" + type;
    el.textContent = text;
    el.classList.remove("is-hidden");
  }

  function emptyToNull(v) {
    const t = String(v ?? "").trim();
    return t === "" ? null : t;
  }

  // ISO (UTC) -> nilai untuk input datetime-local (waktu setempat)
  function toLocalInput(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  // Nilai input datetime-local -> ISO (UTC)
  function toIso(local) {
    return local ? new Date(local).toISOString() : null;
  }

  function isDrivePreviewUrl(url) {
    return !!(url && /drive\.google\.com\/file\/d\/[^/]+\/preview/i.test(url));
  }

  function isDirectVideoUrl(url) {
    return !!(url && /\.(mp4|webm)(\?.*)?$/i.test(url));
  }

  function resetForm(form) {
    form.reset();
    form.id.value = "";
    const coverFile = document.getElementById("cover_file");
    if (coverFile) coverFile.value = "";
    const agendaMediaFiles = document.getElementById("agenda_media_files");
    if (agendaMediaFiles) agendaMediaFiles.value = "";
    const agendaMediaHint = document.getElementById("agenda-media-hint");
    if (agendaMediaHint) {
      agendaMediaHint.textContent = "☁️ Bisa langsung pilih banyak foto (maks 5 MB/foto) dan video (maks 50 MB) sekaligus! Semua akan otomatis tersimpan ke Google Drive saat tombol Simpan diklik.";
      agendaMediaHint.style.color = "";
    }
    const coverPreviewBox = document.getElementById("cover-preview-box");
    if (coverPreviewBox) coverPreviewBox.classList.add("is-hidden");
    const coverPreviewImg = document.getElementById("cover-preview-img");
    if (coverPreviewImg) { coverPreviewImg.src = ""; coverPreviewImg.classList.add("is-hidden"); }
    const coverPreviewVideo = document.getElementById("cover-preview-video");
    if (coverPreviewVideo) { coverPreviewVideo.src = ""; coverPreviewVideo.classList.add("is-hidden"); }
    const coverPreviewIframe = document.getElementById("cover-preview-iframe");
    if (coverPreviewIframe) { coverPreviewIframe.src = ""; coverPreviewIframe.classList.add("is-hidden"); }
    const coverStatus = document.getElementById("cover-upload-status");
    if (coverStatus) {
      coverStatus.textContent = "Tampil sebagai gambar depan kartu Agenda (maks 5 MB). Otomatis tersimpan ke Google Drive.";
      coverStatus.style.color = "";
    }
    document.getElementById("form-title").textContent = "Tambah Agenda Baru";
    document.getElementById("btn-cancel").classList.add("is-hidden");
  }

  async function loadTable() {
    const body = document.getElementById("table-body");
    body.innerHTML = '<tr><td colspan="5">Memuat...</td></tr>';
    const { data, error } = await events.listAll();
    if (error) { body.innerHTML = '<tr><td colspan="5">Data belum dapat dimuat.</td></tr>'; return; }
    rows = data;
    if (!rows.length) { body.innerHTML = '<tr><td colspan="5">Belum ada agenda. Silakan tambah agenda pertama di atas.</td></tr>'; return; }
    body.innerHTML = rows.map(function (r) {
      return `<tr>
        <td>${utils.escapeHtml(r.title)}</td>
        <td>${utils.formatDateTime(r.start_at)}</td>
        <td>${utils.escapeHtml(r.location || "-")}</td>
        <td><span class="badge">${r.status === "published" ? "Terbit" : "Draft"}</span>${r.visibility === "member" ? '<span class="badge">Anggota</span>' : ""}</td>
        <td class="actions">
          <button class="btn btn-small" data-act="media" data-id="${utils.escapeHtml(r.id)}" type="button">📸 Foto/Video</button>
          <button class="btn btn-small btn-outline-dark" data-act="edit" data-id="${utils.escapeHtml(r.id)}" type="button">Ubah</button>
          <button class="btn btn-small btn-danger" data-act="del" data-id="${utils.escapeHtml(r.id)}" type="button">Hapus</button>
        </td>
      </tr>`;
    }).join("");
  }

  async function loadEventMedia() {
    const grid = document.getElementById("media-grid");
    if (!currentEvent || !gallery) return;
    grid.innerHTML = '<div class="loading">Memuat dokumentasi...</div>';

    const { data: album } = await gallery.getAlbumByEvent(currentEvent.id);
    currentAlbum = album || null;
    if (!currentAlbum) {
      mediaItems = [];
      grid.innerHTML = '<div class="empty">Belum ada foto atau video dokumentasi pada agenda ini. Silakan pilih file di atas untuk mengunggah.</div>';
      return;
    }

    const { data } = await gallery.listMedia(currentAlbum.id);
    mediaItems = data || [];
    const urls = await gallery.mediaUrls(mediaItems, currentAlbum);
    if (!mediaItems.length) {
      grid.innerHTML = '<div class="empty">Belum ada foto atau video dokumentasi pada agenda ini.</div>';
      return;
    }

    grid.innerHTML = mediaItems.map(function (m, i) {
      const url = utils.safeUrl(urls[i]);
      let thumb = "";
      if (url) {
        if (m.media_type === "video" || isDrivePreviewUrl(url) || isDirectVideoUrl(url)) {
          if (isDrivePreviewUrl(url)) {
            thumb = `<iframe src="${utils.escapeHtml(url)}" allow="autoplay; fullscreen" allowfullscreen style="width:100%; height:180px; border:0; background:#000;"></iframe>`;
          } else {
            thumb = `<video controls preload="metadata" src="${utils.escapeHtml(url)}" style="width:100%; max-height:180px; background:#000;"></video>`;
          }
        } else {
          thumb = `<img src="${utils.escapeHtml(url)}" alt="${utils.escapeHtml(m.caption || currentEvent.title)}" loading="lazy">`;
        }
      }
      return `<div class="media-item">${thumb}
        <div class="media-caption">${utils.escapeHtml(m.caption || "")}</div>
        <div style="padding:0 0.5rem;">
          <button class="btn btn-small btn-danger" data-media-del="${utils.escapeHtml(m.id)}" type="button">Hapus</button>
        </div>
      </div>`;
    }).join("");
  }

  function openMediaPanel(ev) {
    currentEvent = ev;
    const panel = document.getElementById("media-panel");
    const upMsg = document.getElementById("up-msg");
    if (upMsg) upMsg.classList.add("is-hidden");
    document.getElementById("media-title").textContent = "📸 Foto & Video: " + ev.title;
    panel.classList.remove("is-hidden");
    panel.scrollIntoView({ behavior: "smooth" });
    loadEventMedia();
  }

  document.addEventListener("DOMContentLoaded", async function () {
    profile = await auth.requireLogin();
    if (!profile) return;

    const denied = document.getElementById("denied");
    const panel = document.getElementById("panel");
    const isKorwil = profile.role === "korwil" || (window.P3DS.korwil && window.P3DS.korwil.isUserKorwilSync && window.P3DS.korwil.isUserKorwilSync(profile.id));
    const isStaff = profile.status === "active" && (profile.role === "pengurus" || profile.role === "admin" || profile.role === "korwil" || isKorwil);
    if (!isStaff) { denied.classList.remove("is-hidden"); return; }
    panel.classList.remove("is-hidden");

    const form = document.getElementById("form-agenda");
    const msg = document.getElementById("msg");
    const btn = document.getElementById("btn-submit");
    const upForm = document.getElementById("form-upload");
    const upMsg = document.getElementById("up-msg");
    const upBtn = document.getElementById("btn-upload");

    // Pengelolaan Unggah Foto Sampul Agenda ke Google Drive
    const coverFile = document.getElementById("cover_file");
    const coverStatus = document.getElementById("cover-upload-status");
    const coverPreviewBox = document.getElementById("cover-preview-box");
    const coverPreviewImg = document.getElementById("cover-preview-img");
    const coverPreviewVideo = document.getElementById("cover-preview-video");
    const coverPreviewIframe = document.getElementById("cover-preview-iframe");
    const btnRemoveCover = document.getElementById("btn-remove-cover");
    const coverUrlManual = document.getElementById("cover_url_manual");
    const agendaMediaFiles = document.getElementById("agenda_media_files");
    const agendaMediaHint = document.getElementById("agenda-media-hint");

    function updateCoverPreview(url) {
      if (url) {
        if (isDrivePreviewUrl(url)) {
          if (coverPreviewIframe) {
            coverPreviewIframe.src = url;
            coverPreviewIframe.classList.remove("is-hidden");
          }
          coverPreviewImg.classList.add("is-hidden");
          coverPreviewImg.src = "";
          coverPreviewVideo.classList.add("is-hidden");
          coverPreviewVideo.src = "";
        } else if (isDirectVideoUrl(url)) {
          coverPreviewVideo.src = url;
          coverPreviewVideo.classList.remove("is-hidden");
          coverPreviewImg.classList.add("is-hidden");
          coverPreviewImg.src = "";
          if (coverPreviewIframe) { coverPreviewIframe.src = ""; coverPreviewIframe.classList.add("is-hidden"); }
        } else {
          coverPreviewImg.src = url;
          coverPreviewImg.classList.remove("is-hidden");
          coverPreviewVideo.classList.add("is-hidden");
          coverPreviewVideo.src = "";
          if (coverPreviewIframe) { coverPreviewIframe.src = ""; coverPreviewIframe.classList.add("is-hidden"); }
        }
        coverPreviewBox.classList.remove("is-hidden");
        form.cover_url.value = url;
        if (coverUrlManual) coverUrlManual.value = url;
        coverStatus.textContent = "Sampul agenda siap disimpan.";
        coverStatus.style.color = "var(--navy)";
      } else {
        coverPreviewImg.src = "";
        coverPreviewImg.classList.add("is-hidden");
        coverPreviewVideo.src = "";
        coverPreviewVideo.classList.add("is-hidden");
        if (coverPreviewIframe) { coverPreviewIframe.src = ""; coverPreviewIframe.classList.add("is-hidden"); }
        coverPreviewBox.classList.add("is-hidden");
        form.cover_url.value = "";
        if (coverUrlManual) coverUrlManual.value = "";
      }
    }

    if (agendaMediaFiles) {
      agendaMediaFiles.addEventListener("change", function () {
        const count = agendaMediaFiles.files ? agendaMediaFiles.files.length : 0;
        if (count > 0) {
          agendaMediaHint.textContent = "✅ " + count + " file dokumentasi dipilih. Akan otomatis diunggah ke Google Drive saat tombol Simpan Agenda diklik.";
          agendaMediaHint.style.color = "#166534";
        } else {
          agendaMediaHint.textContent = "☁️ Bisa langsung pilih banyak foto (maks 5 MB/foto) dan video (maks 50 MB) sekaligus! Semua akan otomatis tersimpan ke Google Drive saat tombol Simpan diklik.";
          agendaMediaHint.style.color = "";
        }
      });
    }

    if (coverFile) {
      coverFile.addEventListener("change", async function (e) {
        const file = e.target.files[0];
        if (!file) return;

        const isVideo = file.type.startsWith("video/");
        const isImage = file.type.startsWith("image/");

        if (!isImage && !isVideo) {
          coverStatus.textContent = "❌ Hanya file foto (JPG, PNG, WEBP) atau video (MP4, WEBM) yang diperbolehkan.";
          coverStatus.style.color = "#d93025";
          return;
        }

        if (isImage && file.size > 5 * 1024 * 1024) {
          coverStatus.textContent = "❌ Ukuran foto terlalu besar (maksimal 5 MB).";
          coverStatus.style.color = "#d93025";
          return;
        }

        if (isVideo && file.size > 50 * 1024 * 1024) {
          coverStatus.textContent = "❌ Ukuran video terlalu besar (maksimal 50 MB).";
          coverStatus.style.color = "#d93025";
          return;
        }

        coverStatus.textContent = isVideo ? "⏳ Sedang mengunggah video ke Google Drive..." : "⏳ Sedang mengunggah foto sampul ke Google Drive...";
        coverStatus.style.color = "var(--navy)";
        btn.disabled = true;

        try {
          let publicUrl = "";

          // Prioritas 1: Google Drive (15 GB)
          if (window.P3DS && window.P3DS.gdrive && window.P3DS.gdrive.uploadToDrive) {
            try {
              const driveRes = await window.P3DS.gdrive.uploadToDrive(file, "Agenda Kegiatan");
              if (driveRes && driveRes.url) {
                publicUrl = driveRes.url;
                updateCoverPreview(publicUrl);
                coverStatus.textContent = isVideo ? "✅ Video berhasil disimpan ke Google Drive!" : "✅ Foto sampul berhasil disimpan ke Google Drive!";
                coverStatus.style.color = "#1e8e3e";
                return;
              }
            } catch (driveErr) {
              console.warn("Upload GDrive agenda gagal, mencoba Supabase:", driveErr);
            }
          }

          // Prioritas 2 (Fallback): Supabase Storage
          coverStatus.textContent = "⏳ Mengunggah media cadangan ke Supabase Storage...";
          const ext = file.name.split(".").pop().toLowerCase() || (isVideo ? "mp4" : "jpg");
          const safeName = "agenda-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7) + "." + ext;
          const path = "agenda/" + safeName;

          const { error: upErr } = await window.P3DS.db.storage
            .from("gallery-public")
            .upload(path, file, { contentType: file.type, upsert: false });

          if (upErr) throw upErr;

          const { data: urlData } = window.P3DS.db.storage
            .from("gallery-public")
            .getPublicUrl(path);

          publicUrl = urlData ? urlData.publicUrl : "";
          updateCoverPreview(publicUrl);
          coverStatus.textContent = "✅ Media berhasil diunggah!";
          coverStatus.style.color = "#1e8e3e";
        } catch (err) {
          coverStatus.textContent = "❌ Terjadi kesalahan saat mengunggah media.";
          coverStatus.style.color = "#d93025";
        } finally {
          btn.disabled = false;
        }
      });
    }

    if (btnRemoveCover) {
      btnRemoveCover.addEventListener("click", function () {
        if (coverFile) coverFile.value = "";
        updateCoverPreview("");
        coverStatus.textContent = "Foto sampul dihapus.";
        coverStatus.style.color = "var(--muted)";
      });
    }

    if (coverUrlManual) {
      coverUrlManual.addEventListener("input", function (e) {
        const val = e.target.value.trim();
        if (val) updateCoverPreview(val);
      });
    }

    document.getElementById("btn-cancel").addEventListener("click", function () { resetForm(form); });

    document.getElementById("table-body").addEventListener("click", async function (e) {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      const row = rows.find(function (r) { return r.id === b.dataset.id; });
      if (!row) return;

      if (b.dataset.act === "media") {
        openMediaPanel(row);
      }

      if (b.dataset.act === "edit") {
        form.id.value = row.id;
        form.title.value = row.title;
        form.description.value = row.description || "";
        form.location.value = row.location || "";
        form.start_at.value = toLocalInput(row.start_at);
        form.end_at.value = toLocalInput(row.end_at);
        form.cover_url.value = row.cover_url || "";
        updateCoverPreview(row.cover_url || "");
        form.visibility.value = row.visibility;
        form.status.value = row.status;
        document.getElementById("form-title").textContent = "Ubah Agenda";
        document.getElementById("btn-cancel").classList.remove("is-hidden");
        form.scrollIntoView({ behavior: "smooth" });
      }

      if (b.dataset.act === "del") {
        if (!window.confirm('Hapus agenda "' + row.title + '"? Tindakan ini tidak dapat dibatalkan.')) return;
        const { error } = await events.remove(row.id);
        if (error) { show(msg, "error", "Agenda gagal dihapus."); return; }
        if (currentEvent && currentEvent.id === row.id) {
          currentEvent = null;
          currentAlbum = null;
          document.getElementById("media-panel").classList.add("is-hidden");
        }
        show(msg, "success", "Agenda berhasil dihapus.");
        loadTable();
      }
    });

    // Simpan Agenda (+ otomatis unggah banyak foto/video dokumentasi jika dipilih)
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      const title = form.title.value.trim();
      const cover = emptyToNull(form.cover_url.value);

      if (title.length < 3 || title.length > 200) { show(msg, "error", "Judul harus 3 sampai 200 huruf."); return; }
      if (!form.start_at.value) { show(msg, "error", "Waktu mulai wajib diisi."); return; }
      if (form.end_at.value && new Date(form.end_at.value) < new Date(form.start_at.value)) {
        show(msg, "error", "Waktu selesai tidak boleh lebih awal dari waktu mulai."); return;
      }
      if (cover && !cover.startsWith("https://")) { show(msg, "error", "Alamat gambar harus diawali https://"); return; }

      const values = {
        title,
        description: emptyToNull(form.description.value),
        location: emptyToNull(form.location.value),
        start_at: toIso(form.start_at.value),
        end_at: toIso(form.end_at.value),
        cover_url: cover,
        visibility: form.visibility.value,
        status: form.status.value,
      };

      const extraFiles = agendaMediaFiles && agendaMediaFiles.files ? Array.from(agendaMediaFiles.files) : [];

      btn.disabled = true;
      btn.textContent = "Menyimpan agenda...";
      const id = form.id.value;
      let savedId = id;
      let error = null;

      if (id) {
        ({ error } = await events.update(id, values));
      } else {
        const res = await events.create(values, profile.id);
        error = res.error;
        if (res.data && res.data.id) savedId = res.data.id;
      }

      if (error || !savedId) {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Agenda";
        show(msg, "error", "Agenda gagal disimpan. Pastikan Anda berstatus pengurus/korwil/admin aktif.");
        return;
      }

      // Sinkronkan status album dokumentasi (jika sudah ada) dengan status agenda
      if (gallery) {
        const existingAlbumRes = await gallery.getAlbumByEvent(savedId);
        if (existingAlbumRes.data) {
          await gallery.updateAlbum(existingAlbumRes.data.id, {
            title: "Agenda: " + title,
            status: values.status,
          });
        }
      }

      // Jika pengguna langsung memilih banyak foto/video dokumentasi pada form
      let uploadedOk = 0;
      const uploadProblems = [];
      if (extraFiles.length > 0 && gallery) {
        const albumRes = await gallery.ensureEventAlbum({ id: savedId, ...values }, profile.id);
        if (albumRes.data) {
          let firstPhotoUrl = null;
          for (let i = 0; i < extraFiles.length; i++) {
            btn.textContent = "☁️ Mengunggah foto/video " + (i + 1) + " dari " + extraFiles.length + " ke Google Drive...";
            const up = await gallery.uploadMedia(extraFiles[i], albumRes.data, profile.id, null, "Agenda - " + title);
            if (up.error) {
              uploadProblems.push(extraFiles[i].name + ": " + up.error);
            } else {
              uploadedOk++;
              if (!firstPhotoUrl && up.mediaType === "photo" && up.url) {
                firstPhotoUrl = up.url;
              }
            }
          }
          // Jika agenda belum punya foto sampul, jadikan foto pertama sebagai sampul otomatis
          if (!values.cover_url && firstPhotoUrl) {
            await events.update(savedId, { cover_url: firstPhotoUrl });
          }
        } else {
          uploadProblems.push("Album dokumentasi agenda gagal dibuat.");
        }
      }

      btn.disabled = false;
      btn.textContent = "💾 Simpan Agenda";

      if (uploadProblems.length) {
        show(msg, "error", "Agenda disimpan, " + uploadedOk + " file berhasil diunggah. Gagal: " + uploadProblems.join(" | "));
      } else if (uploadedOk > 0) {
        show(msg, "success", "✅ Agenda berhasil disimpan beserta " + uploadedOk + " foto/video dokumentasi ke Google Drive!");
      } else {
        show(msg, "success", id ? "✅ Agenda berhasil diperbarui." : "✅ Agenda berhasil disimpan. Klik tombol 📸 Foto/Video pada tabel untuk menambah dokumentasi kapan saja.");
      }

      resetForm(form);
      await loadTable();
      if (currentEvent && currentEvent.id === savedId) {
        loadEventMedia();
      }
    });

    // Hapus satu file media dari panel dokumentasi agenda
    document.getElementById("media-grid").addEventListener("click", async function (e) {
      const b = e.target.closest("button[data-media-del]");
      if (!b || !currentAlbum) return;
      const item = mediaItems.find(function (m) { return m.id === b.dataset.mediaDel; });
      if (!item || !window.confirm("Hapus foto/video ini dari dokumentasi agenda?")) return;
      const { error } = await gallery.deleteMedia(item, currentAlbum);
      if (error) { show(upMsg, "error", "File gagal dihapus."); return; }
      loadEventMedia();
    });

    // Unggah banyak foto/video melalui panel dokumentasi agenda
    if (upForm) {
      upForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        if (!currentEvent || !gallery) return;
        const files = Array.from(upForm.files.files);
        if (!files.length) { show(upMsg, "error", "Pilih minimal satu file foto atau video."); return; }
        const caption = emptyToNull(upForm.caption.value);

        upBtn.disabled = true;
        upBtn.textContent = "Menyiapkan folder Google Drive...";

        const albumRes = await gallery.ensureEventAlbum(currentEvent, profile.id);
        if (albumRes.error || !albumRes.data) {
          upBtn.disabled = false;
          upBtn.textContent = "☁️ Unggah ke Google Drive";
          show(upMsg, "error", "Gagal menyiapkan penyimpanan dokumentasi agenda.");
          return;
        }
        currentAlbum = albumRes.data;

        let ok = 0;
        let firstPhotoUrl = null;
        const problems = [];
        for (let i = 0; i < files.length; i++) {
          upBtn.textContent = "☁️ Mengunggah " + (i + 1) + " dari " + files.length + " ke Google Drive...";
          const up = await gallery.uploadMedia(files[i], currentAlbum, profile.id, caption, "Agenda - " + currentEvent.title);
          if (up.error) {
            problems.push(files[i].name + ": " + up.error);
          } else {
            ok++;
            if (!firstPhotoUrl && up.mediaType === "photo" && up.url) {
              firstPhotoUrl = up.url;
            }
          }
        }

        // Jika agenda belum punya foto sampul, jadikan foto pertama otomatis sebagai sampul
        if (!currentEvent.cover_url && firstPhotoUrl) {
          await events.update(currentEvent.id, { cover_url: firstPhotoUrl });
          currentEvent.cover_url = firstPhotoUrl;
        }

        upBtn.disabled = false;
        upBtn.textContent = "☁️ Unggah ke Google Drive";
        upForm.reset();

        if (problems.length) show(upMsg, "error", ok + " file berhasil. Gagal: " + problems.join(" | "));
        else show(upMsg, "success", "✅ " + ok + " foto/video berhasil disimpan ke Google Drive!");

        loadEventMedia();
        loadTable();
      });
    }

    loadTable();
  });
})();
