import { Config } from "@remotion/cli/config";
// Reuse the headless Chrome already on this machine (no extra browser download).
Config.setBrowserExecutable("C:/Users/Admin/AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe");
Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(92);
Config.setCodec("h264");
Config.setCrf(18);
Config.setConcurrency(4);
