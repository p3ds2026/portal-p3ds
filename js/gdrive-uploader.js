// Modul Pengunggah Google Drive untuk PORTAL PPDS
// Mengunggah Foto & Video langsung ke Google Drive melalui Google Apps Script (Gratis 15 GB)
(function () {
  const getScriptUrl = function () {
    return (window.PPDS_CONFIG && window.PPDS_CONFIG.GDRIVE_SCRIPT_URL) ||
           (window.P3DS_CONFIG && window.P3DS_CONFIG.GDRIVE_SCRIPT_URL) || "";
  };

  // Konversi File objek browser ke Base64 string
  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const result = String(reader.result || "");
        const commaIndex = result.indexOf(",");
        const base64 = commaIndex >= 0 ? result.substring(commaIndex + 1) : result;
        resolve(base64);
      };
      reader.onerror = function (err) {
        reject(err);
      };
      reader.readAsDataURL(file);
    });
  }

  // Unggah file foto atau video langsung ke Google Drive
  async function uploadToDrive(file, folderName) {
    const scriptUrl = getScriptUrl();
    if (!scriptUrl) {
      throw new Error("GDRIVE_SCRIPT_URL belum diatur di js/config.js");
    }

    const base64 = await fileToBase64(file);
    const targetFolder = folderName || "PORTAL PPDS UPLOADS";

    const payload = {
      action: "upload",
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      folderName: targetFolder,
      base64: base64
    };

    // Dikirim sebagai string JSON standar (text/plain) agar tidak memicu CORS preflight OPTIONS di browser
    const res = await fetch(scriptUrl, {
      method: "POST",
      body: JSON.stringify(payload)
    });

    const json = await res.json();
    if (!json || json.success === false) {
      throw new Error(json ? (json.error || "Gagal mengunggah ke Google Drive.") : "Respon server tidak valid.");
    }

    const isVideo = file.type && file.type.startsWith("video/");
    const videoPreviewUrl = json.fileId
      ? ("https://drive.google.com/file/d/" + json.fileId + "/preview")
      : (json.downloadUrl || json.url);

    return {
      success: true,
      fileId: json.fileId,
      isVideo: isVideo,
      url: isVideo ? videoPreviewUrl : (json.url || json.thumbnailUrl),
      thumbnailUrl: json.thumbnailUrl,
      downloadUrl: json.downloadUrl
    };
  }

  function extractDriveFileId(url) {
    if (!url) return null;
    const str = String(url);
    const m1 = str.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
    if (m1) return m1[1];
    const m2 = str.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m2) return m2[1];
    const m3 = str.match(/drive\.google\.com\/.*[?&]id=([a-zA-Z0-9_-]+)/);
    if (m3) return m3[1];
    return null;
  }

  function getDownloadUrl(url) {
    const id = extractDriveFileId(url);
    return id ? ("https://drive.google.com/uc?export=download&id=" + id) : url;
  }

  window.P3DS = window.P3DS || {};
  window.P3DS.gdrive = { uploadToDrive, fileToBase64, extractDriveFileId, getDownloadUrl };
})();
