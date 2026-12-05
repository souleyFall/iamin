/**
 * Rend la vidéo de présentation : photographie les écrans de la démo, puis la scène image par image,
 * et laisse ffmpeg assembler. Demande un Chromium (`CHROME_PATH`, sinon celui de Playwright) et ffmpeg.
 *
 *   pnpm --filter @iamin/web build:demo && node apps/web/demo/video/render.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { TEXTS } from './texts.mjs';

const FPS = 30;
const SECONDS = 30;
const LOCALE_TAGS = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const dir of readdirSync(root).sort().reverse()) {
    if (!dir.startsWith('chromium_headless_shell-')) continue;
    const found = readdirSync(join(root, dir), { recursive: true }).find((f) =>
      /headless[-_]shell\.exe$/.test(f),
    );
    if (found && existsSync(join(root, dir, found))) return join(root, dir, found);
  }
  throw new Error('Aucun Chromium trouvé : définir CHROME_PATH');
}

async function openBrowser() {
  const profile = mkdtempSync(join(tmpdir(), 'iamin-video-'));
  const child = spawn(findChrome(), [
    '--headless',
    '--remote-debugging-port=0',
    '--allow-file-access-from-files',
    '--hide-scrollbars',
    `--user-data-dir=${profile}`,
    'about:blank',
  ]);
  const port = await new Promise((resolve, reject) => {
    let log = '';
    child.stderr.on('data', (d) => {
      log += d;
      const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(log);
      if (m) resolve(m[1]);
    });
    child.on('exit', () => reject(new Error(log)));
  });
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => socket.addEventListener('open', r, { once: true }));
  const pending = new Map();
  let id = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const waiting = pending.get(message.id);
    if (!waiting) return;
    pending.delete(message.id);
    if (message.error) waiting.reject(new Error(message.error.message));
    else waiting.resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const size = (width, height, scale) =>
    send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: scale,
      mobile: false,
    });
  const shot = async () =>
    (await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data;
  const close = async () => {
    socket.close();
    child.kill();
    await wait(500);
    rmSync(profile, { recursive: true, force: true });
  };
  return { send, run, size, shot, close };
}

/** Clique le premier lien ou bouton dont le texte contient `text`, dès qu'il apparaît. */
const click = (text) => `new Promise((ok, ko) => {
  let left = 100;
  const look = () => {
    const el = [...document.querySelectorAll('a, button')].find((e) => e.textContent.includes(${JSON.stringify(text)}));
    if (el) { el.click(); setTimeout(ok, 500); }
    else if (--left) setTimeout(look, 50);
    else ko(new Error('introuvable : ' + ${JSON.stringify(text)} + ' sur ' + location.pathname + ' : ' + document.body.innerText.slice(0, 400)));
  };
  look();
})`;

const server = await preview({ configFile: here('../../vite.demo.config.ts') });
const base = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await openBrowser();
try {
  await browser.send('Page.enable');
  for (const [lang, text] of Object.entries(TEXTS)) {
    await browser.size(390, 760, 2);
    // Le thème sombre de l'application, comme la page de présentation.
    await browser.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }],
    });
    // La démo suit la préférence de langue ; ses exemples sont réécrits à chaque langue.
    await browser.send('Emulation.setLocaleOverride', { locale: LOCALE_TAGS[lang] });
    await browser.send('Page.navigate', { url: `${base}/` });
    await wait(600);
    await browser.run(`localStorage.setItem('iamin-lang', '${lang}'); sessionStorage.clear()`);
    const screens = {};
    const capture = async (name, ...steps) => {
      await browser.send('Page.navigate', { url: `${base}/demo` });
      await wait(900);
      for (const step of steps) await browser.run(click(step));
      // Le bandeau « démo » n'a rien à faire dans la vidéo.
      await browser.run(
        `document.querySelector('.demo-bar')?.remove(); document.fonts.ready.then(() => 1)`,
      );
      // L'adresse de la machine qui rend la vidéo n'a pas à s'y voir.
      await browser.run(
        `document.querySelectorAll('code').forEach((c) => (c.textContent = ${JSON.stringify(text.link)}))`,
      );
      await wait(300);
      screens[name] = await browser.shot();
    };
    for (const [name, steps] of Object.entries(text.screens)) await capture(name, ...steps);

    await browser.size(720, 1280, 1);
    await browser.send('Page.navigate', { url: pathToFileURL(here('./scene.html')).href });
    await wait(600);
    await browser.run(`for (const [key, value] of Object.entries(${JSON.stringify(text.html)})) {
      for (const el of document.querySelectorAll('[data-t="' + key + '"]')) el.innerHTML = value;
    }`);
    await browser.run(`Promise.all(Object.entries(${JSON.stringify(screens)}).map(([id, data]) => {
      const img = document.getElementById(id);
      img.src = 'data:image/jpeg;base64,' + data;
      return img.decode();
    })).then(() => document.fonts.ready).then(() => 1)`);

    const video = here(`../public/presentation-${lang}.mp4`);
    const ffmpeg = spawn(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', `${FPS}`, '-i', '-']
        // yuv420p et faststart : lisible partout, et la lecture commence sans tout télécharger.
        .concat([
          '-c:v',
          'libx264',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          video,
        ]),
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const done = new Promise((resolve, reject) =>
      ffmpeg.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg : ${code}`)))),
    );
    for (let frame = 0; frame < SECONDS * FPS; frame++) {
      await browser.run(`window.seek(${frame / FPS})`);
      const image = Buffer.from(await browser.shot(), 'base64');
      if (!ffmpeg.stdin.write(image)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
    }
    ffmpeg.stdin.end();
    await done;

    // Image d'attente : la scène « 100 % gratuit ».
    await browser.run('window.seek(8)');
    writeFileSync(
      here(`../public/presentation-${lang}.jpg`),
      Buffer.from(await browser.shot(), 'base64'),
    );
    console.log(`Vidéo rendue : ${lang}`);
  }
} finally {
  await browser.close();
  await server.close();
}
