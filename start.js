// Chạy server + mở đường hầm HTTPS công khai (Cloudflare quick tunnel, không cần tài khoản)
// để điện thoại ở bất kỳ đâu cũng quét QR và mở camera được.
import { Tunnel, bin, install } from "cloudflared";
import { spawn } from "node:child_process";
import { startServer } from "./server.js";

const PORT = Number(process.env.PORT || 3000);

await startServer();
console.log(`\nServer chạy ở http://localhost:${PORT}`);

if (process.env.PUBLIC_URL) {
  console.log(`Dùng địa chỉ công khai có sẵn: ${process.env.PUBLIC_URL}`);
  openBrowser(`http://localhost:${PORT}`);
} else {
  console.log("Đang mở đường hầm HTTPS công khai (lần đầu sẽ tải cloudflared, mất khoảng 1 phút)...");
  await install(bin, {});
  const tunnel = Tunnel.quick(`http://localhost:${PORT}`);
  const url = await new Promise((resolve, reject) => {
    tunnel.once("url", resolve);
    tunnel.once("error", reject);
    tunnel.once("exit", (code) => reject(new Error("cloudflared thoát, mã " + code)));
  });
  await new Promise((resolve) => tunnel.once("connected", resolve));
  process.env.PUBLIC_URL = url;
  console.log("\n==============================================");
  console.log(" Địa chỉ công khai: " + url);
  console.log(" Mở địa chỉ này để tải ảnh + video lên.");
  console.log(" Giữ cửa sổ này mở trong lúc demo. Tắt đi thì QR đã in sẽ không mở được,");
  console.log(" và lần chạy sau địa chỉ sẽ đổi (cần in lại QR).");
  console.log("==============================================\n");
  openBrowser(url);
  const stop = () => { tunnel.stop(); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }).unref(); } catch {}
}
