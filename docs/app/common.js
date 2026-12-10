// Dùng chung cho các trang: cấu hình repo, gọi GitHub API, vẽ thẻ in có QR.
import qrcode from "../lib/qrcode.mjs";

// ---------- Cấu hình ----------
// Trên GitHub Pages (https://<owner>.github.io/<repo>/) tự suy ra owner/repo.
// Có thể ghi đè trong phần "Cài đặt" của trang tạo (lưu ở localStorage).
export function getConfig() {
  const saved = JSON.parse(localStorage.getItem("pa_config") || "{}");
  let owner = "", repo = "";
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (m) {
    owner = m[1];
    repo = location.pathname.split("/").filter(Boolean)[0] || `${owner}.github.io`;
  }
  return {
    owner: saved.owner || owner,
    repo: saved.repo || repo,
    branch: saved.branch || "main",
    dir: saved.dir || "docs",
    token: localStorage.getItem("pa_token") || "",
    apiBase: saved.apiBase || "https://api.github.com",
  };
}
export function saveConfig(cfg) {
  const { token, ...rest } = cfg;
  localStorage.setItem("pa_config", JSON.stringify(rest));
  if (token !== undefined) localStorage.setItem("pa_token", token);
}

// Thư mục gốc của trang (để dựng link xem AR đặt trong QR).
export function siteBase() {
  return location.href.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
}
export function viewUrl(id) {
  return `${siteBase()}view.html?id=${encodeURIComponent(id)}`;
}

export function newId() {
  const chars = "23456789abcdefghjkmnpqrstuvwxyz";
  const a = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(a, (b) => chars[b % chars.length]).join("");
}

export async function fetchJson(url) {
  const r = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// ---------- GitHub API ----------
function ghHeaders(cfg) {
  return {
    Authorization: `Bearer ${cfg.token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}
export async function gh(cfg, method, path, body) {
  const r = await fetch(cfg.apiBase + path, {
    method,
    headers: { ...ghHeaders(cfg), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) {
    const err = new Error(ghError(r.status, data));
    err.status = r.status;
    throw err;
  }
  return data;
}
function ghError(status, data) {
  const msg = (data && data.message) || "";
  if (status === 401) return "Token GitHub không hợp lệ hoặc đã hết hạn.";
  if (status === 403 || status === 404) return `Token không có quyền ghi vào repo (${msg || status}). Kiểm tra token có quyền Contents: Read and write cho đúng repo.`;
  if (status === 409 || status === 422) return `GitHub từ chối (${msg}).`;
  return `Lỗi GitHub ${status}: ${msg}`;
}

// Tạo blob lớn bằng XHR để có tiến độ tải lên.
function ghBlobXhr(cfg, base64, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${cfg.apiBase}/repos/${cfg.owner}/${cfg.repo}/git/blobs`);
    for (const [k, v] of Object.entries({ ...ghHeaders(cfg), "Content-Type": "application/json" })) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch {}
      xhr.status >= 200 && xhr.status < 300 ? resolve(data) : reject(new Error(ghError(xhr.status, data)));
    };
    xhr.onerror = () => reject(new Error("Mất kết nối khi tải lên GitHub."));
    xhr.send(JSON.stringify({ content: base64, encoding: "base64" }));
  });
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}
function utf8ToBase64(str) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(str)));
}
function base64ToUtf8(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
}

// Đẩy nhiều file trong MỘT commit (để GitHub Pages chỉ build một lần).
// files: [{ path, blob? , text? }]; updateIndex(list) => list mới cho items/index.json
export async function commitFiles(cfg, files, message, updateIndex, onProgress = () => {}) {
  const repoPath = `/repos/${cfg.owner}/${cfg.repo}`;
  const totalBytes = files.reduce((s, f) => s + (f.blob ? f.blob.size : f.text.length), 0) || 1;
  let doneBytes = 0;
  const entries = [];
  for (const f of files) {
    const size = f.blob ? f.blob.size : f.text.length;
    const b64 = f.blob ? await blobToBase64(f.blob) : utf8ToBase64(f.text);
    const res = await ghBlobXhr(cfg, b64, (p) => onProgress((doneBytes + p * size) / totalBytes));
    doneBytes += size;
    onProgress(doneBytes / totalBytes);
    entries.push({ path: `${cfg.dir}/${f.path}`.replace(/^\/+/, ""), mode: "100644", type: "blob", sha: res.sha });
  }

  // Thử tối đa 3 lần phòng khi có commit khác chen vào giữa chừng.
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await gh(cfg, "GET", `${repoPath}/git/ref/heads/${cfg.branch}`);
    const parentSha = ref.object.sha;
    const parent = await gh(cfg, "GET", `${repoPath}/git/commits/${parentSha}`);
    const treeEntries = [...entries];
    if (updateIndex) {
      const indexPath = `${cfg.dir}/items/index.json`.replace(/^\/+/, "");
      let list = [];
      try {
        const cur = await gh(cfg, "GET", `${repoPath}/contents/${indexPath}?ref=${parentSha}`);
        list = JSON.parse(base64ToUtf8(cur.content));
      } catch (e) {
        if (e.status !== 404) throw e;
      }
      const idx = await gh(cfg, "POST", `${repoPath}/git/blobs`, {
        content: JSON.stringify(updateIndex(list), null, 2) + "\n",
        encoding: "utf-8",
      });
      treeEntries.push({ path: indexPath, mode: "100644", type: "blob", sha: idx.sha });
    }
    const tree = await gh(cfg, "POST", `${repoPath}/git/trees`, { base_tree: parent.tree.sha, tree: treeEntries });
    const commit = await gh(cfg, "POST", `${repoPath}/git/commits`, { message, tree: tree.sha, parents: [parentSha] });
    try {
      await gh(cfg, "PATCH", `${repoPath}/git/refs/heads/${cfg.branch}`, { sha: commit.sha });
      return commit.sha;
    } catch (e) {
      if (e.status !== 422 || attempt === 2) throw e;
    }
  }
}

// Kiểm tra nhanh token + quyền ghi.
export async function checkAccess(cfg) {
  const repo = await gh(cfg, "GET", `/repos/${cfg.owner}/${cfg.repo}`);
  if (repo.permissions && !repo.permissions.push) throw new Error("Token chỉ có quyền đọc, cần quyền ghi (Contents: Read and write).");
  return repo;
}

// ---------- Thẻ in ----------
export const CARD = { width: 76, side: 5, top: 5, band: 25, maxPhotoH: 90, qr: 18, dpi: 300 };

function drawQr(ctx, text, x, y, size) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / n;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = "#1d1d1f";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) ctx.fillRect(Math.floor(x + c * cell), Math.floor(y + r * cell), Math.ceil(cell), Math.ceil(cell));
}

// Vẽ thẻ kiểu polaroid nhỏ: ảnh giữ nguyên (không cắt) để khớp target AR, dải dưới có chữ + QR.
export function renderCard(photo, { title = "", url }) {
  const MM = CARD.dpi / 25.4;
  const px = (mm) => mm * MM;
  const pw = photo.naturalWidth || photo.width, ph = photo.naturalHeight || photo.height;
  const aspect = ph / pw;
  let photoW = CARD.width - CARD.side * 2, photoH = photoW * aspect;
  if (photoH > CARD.maxPhotoH) { photoH = CARD.maxPhotoH; photoW = photoH / aspect; }
  const cardH = CARD.top + photoH + CARD.band;

  const c = document.createElement("canvas");
  c.width = Math.round(px(CARD.width));
  c.height = Math.round(px(cardH));
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = "#d8d8d8";
  ctx.lineWidth = px(0.2);
  ctx.strokeRect(px(0.1), px(0.1), c.width - px(0.2), c.height - px(0.2));

  ctx.drawImage(photo, px((CARD.width - photoW) / 2), px(CARD.top), px(photoW), px(photoH));

  const qrX = CARD.width - CARD.side - CARD.qr;
  const qrY = CARD.top + photoH + (CARD.band - CARD.qr) / 2;
  drawQr(ctx, url, px(qrX), px(qrY), px(CARD.qr));

  const textX = CARD.side, textW = qrX - CARD.side - 3;
  let y = CARD.top + photoH + 6.5;
  ctx.textBaseline = "top";
  const font = (w, size) => `${w} ${px(size)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const wrap = (text, y, lineH, maxLines) => {
    const words = text.split(/\s+/);
    let line = "", lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + " " + words[i] : words[i];
      if (ctx.measureText(test).width > px(textW) && line) {
        ctx.fillText(line, px(textX), px(y));
        y += lineH; lines++; line = words[i];
        if (lines >= maxLines - 1) { line = words.slice(i).join(" "); break; }
      } else line = test;
    }
    if (line) { ctx.fillText(line, px(textX), px(y)); y += lineH; }
    return y;
  };
  if (title) {
    ctx.font = font(700, 3.6);
    ctx.fillStyle = "#1d1d1f";
    y = wrap(title, y, 4.4, 2) + 1.2;
  }
  ctx.font = font(400, 2.5);
  ctx.fillStyle = "#55555a";
  wrap("Quét mã QR rồi hướng camera vào ảnh để xem ảnh chuyển động", y, 3.2, 3);
  ctx.font = font(700, 2.4);
  ctx.fillStyle = "#e2574c";
  ctx.fillText("PRINTOPUS", px(textX), px(CARD.top + photoH + CARD.band - 5.5));

  return { canvas: c, widthMm: CARD.width, heightMm: cardH, photoW, photoH };
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không tải được ảnh"));
    img.src = src;
  });
}
