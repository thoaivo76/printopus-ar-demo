// Printopus AR demo server.
// - Trang tải lên:  /            (chọn ảnh + video, tạo target AR ngay trên trình duyệt)
// - Trang xem AR:   /v/:id       (mở bằng QR, quét ảnh in để video chạy chồng lên)
// - Thẻ in:         /c/:id       (khung ảnh nhỏ kèm QR, tải PNG hoặc in)
import express from "express";
import multer from "multer";
import QRCode from "qrcode";
import { customAlphabet } from "nanoid";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 3000);
const newId = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 8);
const ID_RE = /^[a-z0-9]{8}$/;

fs.mkdirSync(DATA_DIR, { recursive: true });

let ffmpegPath = null;
try {
  ffmpegPath = (await import("ffmpeg-static")).default;
  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) ffmpegPath = null;
} catch {
  ffmpegPath = null;
}

// Địa chỉ công khai dùng trong QR. Ưu tiên biến môi trường (start.js đặt khi mở tunnel).
export function publicBase(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const proto = req.get("x-forwarded-proto") || req.protocol;
  return `${proto}://${req.get("host")}`;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (!req.itemId) {
        req.itemId = newId();
        req.itemDir = path.join(DATA_DIR, req.itemId);
        fs.mkdirSync(req.itemDir, { recursive: true });
      }
      cb(null, req.itemDir);
    },
    filename: (req, file, cb) => {
      const ext = {
        image: path.extname(file.originalname).toLowerCase() === ".png" ? ".png" : ".jpg",
        video: path.extname(file.originalname).toLowerCase() || ".mp4",
        target: ".mind",
      }[file.fieldname];
      cb(null, `${file.fieldname}-src${ext}`);
    },
  }),
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ["image", "video", "target"].includes(file.fieldname)),
});

// Đổi video sang H.264 720p, tối đa 30 giây, để iPhone và Android đều phát được và tải nhanh.
function transcode(src, dst) {
  return new Promise((resolve) => {
    if (!ffmpegPath) return resolve(false);
    const args = [
      "-y", "-i", src, "-t", "30",
      "-vf", "scale='min(1280,iw)':-2",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
      dst,
    ];
    const p = spawn(ffmpegPath, args, { stdio: "ignore" });
    p.on("error", () => resolve(false));
    p.on("exit", (code) => resolve(code === 0 && fs.existsSync(dst)));
  });
}

const app = express();
app.disable("x-powered-by");

app.use(express.static(PUBLIC_DIR, { extensions: ["html"] }));
app.use("/lib/three", express.static(path.join(__dirname, "node_modules/three")));
app.use("/media", express.static(DATA_DIR, { maxAge: "1h" }));

app.post(
  "/api/create",
  upload.fields([{ name: "image", maxCount: 1 }, { name: "video", maxCount: 1 }, { name: "target", maxCount: 1 }]),
  async (req, res) => {
    const f = req.files || {};
    if (!f.image || !f.video || !f.target) {
      if (req.itemDir) fs.rmSync(req.itemDir, { recursive: true, force: true });
      return res.status(400).json({ error: "Cần đủ ảnh, video và file target." });
    }
    const dir = req.itemDir;
    const imageName = path.basename(f.image[0].path).replace("-src", "");
    fs.renameSync(f.image[0].path, path.join(dir, imageName));
    fs.renameSync(f.target[0].path, path.join(dir, "target.mind"));

    let videoName = "video.mp4";
    const ok = await transcode(f.video[0].path, path.join(dir, videoName));
    if (ok) {
      fs.rmSync(f.video[0].path, { force: true });
    } else {
      videoName = "video" + path.extname(f.video[0].path);
      fs.renameSync(f.video[0].path, path.join(dir, videoName));
    }

    const meta = {
      id: req.itemId,
      image: imageName,
      video: videoName,
      width: Number(req.body.width) || null,
      height: Number(req.body.height) || null,
      title: String(req.body.title || "").slice(0, 60),
      transcoded: ok,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2));
    res.json({ id: meta.id, transcoded: ok });
  }
);

function readMeta(id) {
  if (!ID_RE.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, id, "meta.json"), "utf8"));
  } catch {
    return null;
  }
}

app.get("/api/item/:id", (req, res) => {
  const meta = readMeta(req.params.id);
  if (!meta) return res.status(404).json({ error: "Không tìm thấy" });
  res.json({ ...meta, viewUrl: `${publicBase(req)}/v/${meta.id}` });
});

app.get("/api/qr/:id.png", async (req, res) => {
  const meta = readMeta(req.params.id);
  if (!meta) return res.status(404).end();
  const png = await QRCode.toBuffer(`${publicBase(req)}/v/${meta.id}`, {
    errorCorrectionLevel: "M",
    margin: 0,
    width: 600,
    color: { dark: "#1d1d1f", light: "#ffffff" },
  });
  res.type("png").set("Cache-Control", "no-store").send(png);
});

app.get("/api/items", (req, res) => {
  const items = fs
    .readdirSync(DATA_DIR)
    .map(readMeta)
    .filter(Boolean)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(items);
});

app.get("/v/:id", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "view.html")));
app.get("/c/:id", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "card.html")));

export function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(PORT, () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startServer();
  console.log(`Printopus AR demo chạy ở http://localhost:${PORT}`);
  console.log(ffmpegPath ? "ffmpeg: có (video sẽ được nén H.264)" : "ffmpeg: không có (giữ nguyên video gốc)");
}
