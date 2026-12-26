import puppeteer from 'puppeteer-core';
export const launch = (w = 1600, h = 1000, extra = []) => puppeteer.launch({
  executablePath: process.env.EDGE ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, defaultViewport: { width: w, height: h, deviceScaleFactor: 1 },
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--hide-scrollbars', '--force-color-profile=srgb', '--no-first-run', ...extra], protocolTimeout: 180000,
});
