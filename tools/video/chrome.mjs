// Start the installed Google Chrome without a window, through the repository's Playwright.
// Set CHROME to the path of another Chromium-based browser.
import { chromium } from 'playwright';

export function launch() {
  return chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    headless: true,
    args: ['--allow-file-access-from-files', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
}
