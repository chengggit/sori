const { execFileSync } = require("node:child_process");
const { writeFileSync, copyFileSync, unlinkSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");

module.exports = function attachSmokeChecks(window, { app, isDev, smokeHash }) {
  let smokeDone = false;
  function finishSmoke(exitCode, message) {
    if (message) console.error(message);
    app.exit(exitCode);
  }
  const watchdog = setTimeout(
    () => finishSmoke(2, "Smoke check timed out waiting for the page."),
    20_000,
  );
  window.webContents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
    if (!isMainFrame) return;
    clearTimeout(watchdog);
    finishSmoke(1, `Smoke check failed to load: ${description} (${code})`);
  });
  window.webContents.once("did-finish-load", async () => {
    if (smokeDone) return;
    smokeDone = true;
    try {
      const title = await window.webContents.executeJavaScript("document.title");
      const mounted = await window.webContents.executeJavaScript(
        'Boolean(document.querySelector("#app > *"))',
      );
      if (title !== "Sori" || !mounted) {
        clearTimeout(watchdog);
        finishSmoke(1);
        return;
      }
      if (smokeHash === "home") {
        const path = join(process.env.SORI_DATA_DIR, "home-smoke.mkv");
        execFileSync(
          app.isPackaged
            ? join(process.resourcesPath, "bin", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg")
            : "ffmpeg",
          [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x240:d=4",
            "-pix_fmt",
            "yuv420p",
            "-y",
            path,
          ],
          { timeout: 30000 },
        );
        const seeded = await window.webContents.executeJavaScript(`(async () => {
          const imported = await window.sori.invoke('core:invoke', 'video:import', { path: ${JSON.stringify(path)} });
          if (!imported.ok) throw new Error(imported.error);
          const id = imported.data.id;
          const saved = await window.sori.invoke('core:invoke', 'video:saveProgress', { id, seconds: 1, duration: 4 });
          if (!saved.ok) throw new Error(saved.error);
          const thumbnail = await window.sori.invoke('core:invoke', 'video:thumbnail', { id });
          if (!thumbnail.ok) throw new Error(thumbnail.error);
          return id;
        })()`);
        // Remount Home after seeding the real temporary library.
        await window.webContents.executeJavaScript(`location.hash = '#/library'`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await window.webContents.executeJavaScript(`location.hash = '#/home'`);
        let result;
        for (let attempt = 0; attempt < 30; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          result = await window.webContents.executeJavaScript(`(() => {
            const card = document.querySelector('[data-testid=resume-card]');
            const img = card?.querySelector('img');
            return { text: card?.textContent, loaded: !!img?.naturalWidth, href: card?.querySelector('a')?.getAttribute('href') };
          })()`);
          if (result.loaded) break;
        }
        clearTimeout(watchdog);
        finishSmoke(
          result.loaded && result.href === "#/watch?id=" + seeded ? 0 : 1,
          `Home page: ${JSON.stringify(result)}`,
        );
        return;
      }
      if (smokeHash === "settings") {
        const js = (code) => window.webContents.executeJavaScript(code);
        const waitFor = async (code) => {
          for (let attempt = 0; attempt < 30; attempt++) {
            if (await js(code)) return true;
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          throw new Error("Settings UI did not reach the expected state.");
        };
        const click = (label) =>
          js(`(() => {
          const button = [...document.querySelectorAll('[data-testid=settings-content] button')]
            .find(node => node.textContent.trim() === ${JSON.stringify(label)});
          if (!button) throw new Error('Missing Settings control');
          button.click();
        })()`);
        const choose = (text) =>
          js(`(() => {
          const option = [...document.querySelectorAll('[role=option]')]
            .find(node => node.textContent.trim() === ${JSON.stringify(text)});
          if (!option) throw new Error('Missing Settings option');
          for (const type of ['pointerdown', 'pointerup'])
            option.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 0, clientY: 0 }));
        })()`);
        const fill = (label, value) =>
          js(`(() => {
          const field = document.querySelector('input[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']');
          field.focus();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(value)});
          field.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
        await js(`location.hash = '#/library'`);
        await waitFor(`Boolean(document.querySelector('[data-testid=nav-settings]'))`);
        await js(`document.querySelector('[data-testid=nav-settings]').click()`);
        await waitFor(`Boolean(document.querySelector('[data-testid=appearance-settings]'))`);
        const stayed = await js(`location.hash === '#/library'`);
        await js(`document.querySelector('[data-testid=settings-theme]').click()`);
        await waitFor(`Boolean(document.querySelector('[role=option]'))`);
        await choose("Dark");
        await waitFor(`document.documentElement.classList.contains('dark')`);
        await click("Dictionaries");
        await js(`document.querySelector('[data-testid=dictionary-settings] [role=combobox]').click()`);
        await waitFor(`Boolean(document.querySelector('[role=option]'))`);
        await choose("KRDict");
        await waitFor(`Boolean(document.querySelector('[aria-label="KRDict API key"]'))`);
        await fill("KRDict API key", "0123456789abcdef0123456789abcdef");
        await js(`document.activeElement.blur()`);
        await waitFor(
          `[...document.querySelectorAll('[data-testid=dictionary-settings] p')].some(node => node.textContent === 'KRDict key saved. Analysis dictionary updated.')`,
        );
        await waitFor(
          `document.querySelector('[data-testid=dictionary-settings] [role=combobox]').textContent.includes('KRDict')`,
        );
        await waitFor(
          `document.querySelector('[aria-label="KRDict API key"]').value === '0123456789abcdef0123456789abcdef'`,
        );
        const dictionary = await js(`window.sori.invoke('core:invoke', 'dictionary:settings', {})`);
        await fill("KRDict API key", "");
        await js(`document.activeElement.blur()`);
        await waitFor(
          `document.querySelector('[data-testid=dictionary-settings] [role=combobox]').textContent.includes('Wiktionary')`,
        );
        await click("Connections");
        await waitFor(`!document.querySelector('[aria-label="YouTube API key"]').disabled`);
        await fill("YouTube API key", "AIzaSettingsSmoke123456");
        await js(`document.activeElement.blur()`);
        await waitFor(
          `[...document.querySelectorAll('[data-testid=youtube-settings] p')].some(node => node.textContent === 'YouTube API key saved.')`,
        );
        await waitFor(
          `document.querySelector('[aria-label="YouTube API key"]').value === 'AIzaSettingsSmoke123456'`,
        );
        const youtube = await js(`window.sori.invoke('core:invoke', 'youtube:settings', {})`);
        await fill("YouTube API key", "");
        await js(`document.activeElement.blur()`);
        await waitFor(
          `[...document.querySelectorAll('[data-testid=youtube-settings] p')].some(node => node.textContent === 'Saved YouTube key removed.')`,
        );
        const cleared = await js(`window.sori.invoke('core:invoke', 'youtube:settings', {})`);
        const state = await js(
          `({ dark: document.documentElement.classList.contains('dark'), sections: ['appearance-settings', 'dictionary-settings', 'youtube-settings', 'embed-settings'].filter(id => document.querySelector('[data-testid=' + id + ']')).length })`,
        );
        clearTimeout(watchdog);
        finishSmoke(
          stayed &&
            state.dark &&
            state.sections === 4 &&
            dictionary.data.provider === "krdict" &&
            dictionary.data.hasKey &&
            youtube.data.saved &&
            !cleared.data.saved
            ? 0
            : 1,
          `Settings: ${JSON.stringify({
            stayed,
            ...state,
            dictionary: { provider: dictionary.data.provider, hasKey: dictionary.data.hasKey },
            youtube: { saved: youtube.data.saved },
            cleared: { saved: cleared.data.saved },
          })}`,
        );
        return;
      }
      if (smokeHash === "youtube") {
        const settings = await window.webContents.executeJavaScript(`(async () => {
        const before = await window.sori.invoke('core:invoke', 'youtube:settings', {});
        const saved = await window.sori.invoke('core:invoke', 'youtube:saveKey', { key: 'AIzaTestKey123456' });
        const after = await window.sori.invoke('core:invoke', 'youtube:settings', {});
        await window.sori.invoke('core:invoke', 'youtube:removeKey', {});
        const cleared = await window.sori.invoke('core:invoke', 'youtube:settings', {});
        return {
          before: before.data.saved,
          saved: saved.ok,
          after: after.data.saved,
          cleared: cleared.data.saved,
        };
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/explore'`);
        for (let attempt = 0; attempt < 20; attempt++) {
          const ready = await window.webContents.executeJavaScript(
            'Boolean(document.querySelector("[data-testid=explore-page]"))',
          );
          if (ready) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await window.webContents.executeJavaScript(`(() => {
          [...document.querySelectorAll('button')].find(node => node.textContent.trim() === 'Paste video link')?.click();
        })()`);
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const ready = await window.webContents.executeJavaScript(
            'Boolean(document.querySelector("[aria-label=\\"YouTube link\\"]"))',
          );
          if (ready) break;
        }
        await window.webContents.executeJavaScript(`(() => {
        const field = document.querySelector('[aria-label="YouTube link"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(field, 'https://youtu.be/dQw4w9WgXcQ');
        field.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
        await window.webContents.executeJavaScript(`(() => {
        const play = [...document.querySelectorAll('button')].find((node) => node.textContent.trim() === 'Open video');
        play?.click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 800));
        const src = await window.webContents.executeJavaScript(
          'document.querySelector("iframe[data-testid=youtube-player]")?.src ?? ""',
        );
        clearTimeout(watchdog);
        finishSmoke(
          !settings.before &&
            settings.saved &&
            settings.after &&
            !settings.cleared &&
            src.includes("dQw4w9WgXcQ")
            ? 0
            : 1,
          `YouTube: ${JSON.stringify({ settings, src })}`,
        );
        return;
      }
      if (smokeHash === "dictionary") {
        const settings = await window.webContents.executeJavaScript(`(async () => {
        const bad = await window.sori.invoke('core:invoke', 'dictionary:saveKey', { key: 'bad' });
        const good = await window.sori.invoke('core:invoke', 'dictionary:saveKey', {
          key: '0123456789abcdef0123456789abcdef',
        });
        const current = await window.sori.invoke('core:invoke', 'dictionary:settings', {});
        await window.sori.invoke('core:invoke', 'dictionary:removeKey', {});
        return { badOk: bad.ok, goodOk: good.ok, provider: current.data.provider, hasKey: current.data.hasKey };
      })()`);
        await window.webContents.executeJavaScript(`(async () => {
        await window.sori.invoke('core:invoke', 'document:add', { title: '사전 스모크', content: '학교에 갔어요.' });
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/reader?id=1'`);
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const ready = await window.webContents.executeJavaScript(
            'Boolean(document.querySelector("[data-testid^=token-]"))',
          );
          if (ready) break;
        }
        await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid^=token-]")?.click()',
        );
        await new Promise((resolve) => setTimeout(resolve, 300));
        await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid^=lookup-]")?.click()',
        );
        await new Promise((resolve) => setTimeout(resolve, 800));
        const panel = await window.webContents.executeJavaScript(
          'Boolean(document.querySelector("[data-testid=analysis-panel]"))',
        );
        const tabs = await window.webContents.executeJavaScript(
          'document.querySelectorAll("[data-testid^=embed-tab-]").length',
        );
        clearTimeout(watchdog);
        finishSmoke(
          !settings.badOk &&
            settings.goodOk &&
            settings.provider === "wiktionary" &&
            settings.hasKey &&
            panel &&
            tabs >= 3
            ? 0
            : 1,
          `Dictionary: ${JSON.stringify({ settings, panel, tabs })}`,
        );
        return;
      }
      if (smokeHash === "subtitles") {
        const directory = process.env.SORI_DATA_DIR || tmpdir();
        const srtPath = join(directory, "sori-subs.srt");
        const videoPath = join(directory, "sori-subs.mkv");
        writeFileSync(
          srtPath,
          "1\n00:00:00,000 --> 00:00:03,000\n안녕하세요\n\n" +
            "2\n00:00:03,000 --> 00:00:06,000\n학교에 갔어요\n",
        );
        execFileSync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x240:d=6",
            "-i",
            srtPath,
            "-map",
            "0:v",
            "-map",
            "1:s",
            "-c:s",
            "srt",
            "-pix_fmt",
            "yuv420p",
            "-metadata:s:s:0",
            "language=kor",
            "-metadata:s:s:0",
            "title=Korean",
            "-y",
            videoPath,
          ],
          { timeout: 30000 },
        );
        const id = await window.webContents.executeJavaScript(`(async () => {
        const imported = await window.sori.invoke('core:invoke', 'video:import', { path: ${JSON.stringify(videoPath)} });
        if (!imported.ok) return -1;
        const state = await window.sori.invoke('core:invoke', 'library:state', {});
        return state.data.videos[0].id;
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/watch?id=${id}'`);
        let caption = "";
        for (let attempt = 0; attempt < 30; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          caption = await window.webContents.executeJavaScript(
            'document.querySelector("[data-testid=primary-caption]")?.textContent ?? ""',
          );
          if (caption.includes("안녕하세요")) break;
        }
        for (let attempt = 0; attempt < 30; attempt++) {
          const ready = await window.webContents.executeJavaScript(
            'Boolean(document.querySelector("[data-testid=primary-caption] [role=button]"))',
          );
          if (ready) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await window.webContents.executeJavaScript(`(() => {
        document.querySelector('[data-testid=primary-caption] [role=button]')?.click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 600));
        await window.webContents.executeJavaScript(`(() => {
          [...document.querySelectorAll('[data-testid=caption-definition] button')].find(node => node.textContent.trim() === 'Open full analysis')?.click();
        })()`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        const analysis = await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid=watch-analysis]")?.textContent ?? ""',
        );
        const transcript = await window.webContents.executeJavaScript(
          'Boolean(document.querySelector("[data-testid=transcript]"))',
        );
        await window.webContents.executeJavaScript(
          `document.querySelector('[aria-label="Save word"]')?.click()`,
        );
        await new Promise((resolve) => setTimeout(resolve, 100));
        await window.webContents.executeJavaScript(
          `document.querySelector('[data-testid=save-word-editor] button[type=submit]')?.click()`,
        );
        let savedWord = false;
        for (let attempt = 0; attempt < 15; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          savedWord = await window.webContents.executeJavaScript(`(async () => {
            const state = await window.sori.invoke('core:invoke', 'library:state', {});
            const entry = state.data.vocabulary[0];
            if (!entry) return false;
            const found = await window.sori.invoke('core:invoke', 'vocabulary:find', { kind: 'local', id: ${id}, word: entry.word, context: entry.context });
            return found.ok && found.data?.id === entry.id;
          })()`);
          if (savedWord) break;
        }

        await window.webContents.executeJavaScript(`(() => {
        document.querySelector('[data-testid=cue-3]')?.click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        const position = await window.webContents.executeJavaScript(
          'document.querySelector("video").currentTime',
        );
        clearTimeout(watchdog);
        finishSmoke(
          caption.includes("안녕하세요") &&
            analysis.includes("Ending") &&
            position >= 3 &&
            transcript &&
            savedWord
            ? 0
            : 1,
          `Subtitles: ${JSON.stringify({ caption, analysis, position, transcript, savedWord })}`,
        );
        return;
      }
      if (smokeHash === "history") {
        const path = join(process.env.SORI_DATA_DIR || tmpdir(), "history.mp4");
        const unplayed = join(process.env.SORI_DATA_DIR || tmpdir(), "unplayed.mp4");
        const ffmpeg = app.isPackaged
          ? join(process.resourcesPath, "bin", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg")
          : "ffmpeg";
        execFileSync(
          ffmpeg,
          [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x240:d=5",
            "-pix_fmt",
            "yuv420p",
            "-y",
            path,
          ],
          { timeout: 30000 },
        );
        copyFileSync(path, unplayed);
        const id = await window.webContents.executeJavaScript(`(async () => {
          for (const path of ${JSON.stringify([path, unplayed])}) {
            const reply = await window.sori.invoke('core:invoke', 'video:import', {path});
            if (!reply.ok) throw new Error(reply.error);
          }
          const state = await window.sori.invoke('core:invoke', 'library:state', {});
          const id = state.data.videos.find(item => item.title === 'history').id;
          await window.sori.invoke('core:invoke', 'video:saveProgress', {id,seconds:1,duration:5});
          await window.sori.invoke('core:invoke', 'youtube:saveProgress', {id:'abcdefghijk',title:'한국 역사',channel:'Korean',seconds:2,duration:10});
          return id;
        })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/history'`);
        let rows = 0,
          thumbnail = false;
        for (let attempt = 0; attempt < 35; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          [rows, thumbnail] = await window.webContents.executeJavaScript(`[
            document.querySelectorAll('.history-row').length,
            Boolean(document.querySelector('[data-testid="history-local:${id}"] img')?.naturalWidth)
          ]`);
          if (rows === 2 && thumbnail) break;
        }
        await window.webContents.executeJavaScript(
          `document.querySelector('[data-testid="history-local:${id}"]').click()`,
        );
        let resumed = false;
        for (let attempt = 0; attempt < 25; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          resumed = await window.webContents.executeJavaScript(
            `Boolean(document.querySelector('video')?.readyState >= 1 && Math.abs(document.querySelector('video').currentTime-1)<0.1)`,
          );
          if (resumed) break;
        }
        await window.webContents.executeJavaScript(`(async()=>{
          const video = document.querySelector('video'); video.currentTime=2;await video.play();
        })()`);
        await new Promise((resolve) => setTimeout(resolve, 200));
        await window.webContents.executeJavaScript(`document.querySelector('video').pause()`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await window.webContents.executeJavaScript(
          `[...document.querySelectorAll('button')].find(node=>node.textContent.trim()==='Back')?.click()`,
        );
        let returned = false;
        for (let attempt = 0; attempt < 20; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          returned = await window.webContents.executeJavaScript(
            `location.hash === '#/history' && Boolean(document.querySelector('[data-testid="history-local:${id}"]')?.textContent.includes('0:02'))`,
          );
          if (returned) break;
        }
        unlinkSync(path);
        await window.webContents.executeJavaScript(
          `document.querySelector('[data-testid="history-local:${id}"]').click()`,
        );
        let unavailable = false;
        for (let attempt = 0; attempt < 20; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          unavailable = await window.webContents.executeJavaScript(
            `location.hash === '#/history' && [...document.querySelectorAll('[role=alert]')].some(node=>node.textContent.includes('moved or removed'))`,
          );
          if (unavailable) break;
        }
        const retained = await window.webContents.executeJavaScript(`(async()=>{
          const state=await window.sori.invoke('core:invoke','library:state',{});
          return state.data.videos.length === 2 && state.data.videos.find(item=>item.id===${id}).seconds>=2 && document.querySelectorAll('.history-row').length===2;
        })()`);
        clearTimeout(watchdog);
        finishSmoke(
          rows === 2 && thumbnail && resumed && returned && unavailable && retained ? 0 : 1,
          `History page: ${JSON.stringify({ rows, thumbnail, resumed, returned, unavailable, retained })}`,
        );
        return;
      }
      if (smokeHash === "watch") {
        const videoPath = join(process.env.SORI_DATA_DIR || tmpdir(), "sori-smoke.mkv");
        execFileSync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x240:d=4",
            "-pix_fmt",
            "yuv420p",
            "-y",
            videoPath,
          ],
          { timeout: 30000 },
        );
        const id = await window.webContents.executeJavaScript(`(async () => {
        const imported = await window.sori.invoke('core:invoke', 'video:import', { path: ${JSON.stringify(videoPath)} });
        if (!imported.ok) return -1;
        const state = await window.sori.invoke('core:invoke', 'library:state', {});
        return state.data.videos[0].id;
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/watch?id=${id}'`);
        let ready = false;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          ready = await window.webContents.executeJavaScript(`(() => {
          const element = document.querySelector('video');
          return Boolean(element && element.src.startsWith('sori-media:') && element.readyState >= 1);
        })()`);
          if (ready) break;
        }
        await window.webContents.executeJavaScript(
          'document.querySelector("[aria-label=Play]")?.click()',
        );
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const currentTime = await window.webContents.executeJavaScript(
          'document.querySelector("video").currentTime',
        );
        await window.webContents.executeJavaScript(`(() => {
        const element = document.querySelector('video');
        element.pause();
        element.currentTime = 2;
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 600));
        const saved = await window.webContents.executeJavaScript(`(async () => {
        const result = await window.sori.invoke('core:invoke', 'video:read', { id: ${id} });
        return result.data.seconds;
      })()`);
        clearTimeout(watchdog);
        finishSmoke(
          ready && currentTime > 0 && saved > 0 ? 0 : 1,
          `Watch page: ${JSON.stringify({ id, ready, currentTime, saved })}`,
        );
        return;
      }
      if (smokeHash === "pdf") {
        const fixture = join(process.cwd(), "tests", "fixtures", "pdf-rendering.pdf");
        const id = await window.webContents.executeJavaScript(`(async () => {
        const imported = await window.sori.invoke('core:invoke', 'document:import', { path: ${JSON.stringify(fixture)} });
        if (!imported.ok) return -1;
        const state = await window.sori.invoke('core:invoke', 'library:state', {});
        return state.data.documents[0].id;
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/reader?id=${id}'`);
        let pages = 0;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          pages = await window.webContents.executeJavaScript(
            'document.querySelectorAll("[data-testid=pdf-container] canvas").length',
          );
          if (pages > 0) break;
        }
        const problem = await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid=pdf-error]")?.textContent ?? ""',
        );
        let spans = 0;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          spans = await window.webContents.executeJavaScript(
            'document.querySelectorAll("[data-testid=pdf-container] .textLayer span").length',
          );
          if (spans > 0) break;
        }
        let analysis = "";
        if (spans > 0) {
          await window.webContents.executeJavaScript(
            'document.querySelector("[data-testid=pdf-container] .textLayer span").click()',
          );
          for (let attempt = 0; attempt < 20; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 300));
            analysis = await window.webContents.executeJavaScript(
              'document.querySelector("[data-testid=reader-analysis]")?.textContent ?? ""',
            );
            if (analysis) break;
          }
        }
        await window.webContents.executeJavaScript(`(() => {
        const scroll = [...document.querySelectorAll('button')]
          .find((node) => node.textContent.trim() === 'Scroll');
        scroll?.click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const scrollPages = await window.webContents.executeJavaScript(
          'document.querySelectorAll("[data-testid=pdf-container] canvas").length',
        );
        clearTimeout(watchdog);
        finishSmoke(
          id > 0 && pages > 0 && scrollPages > 0 && !problem && analysis ? 0 : 1,
          `PDF page: ${JSON.stringify({ id, pages, spans, analysis, scrollPages, problem })}`,
        );
        return;
      }
      if (smokeHash === "vocabulary") {
        await window.webContents.executeJavaScript(`(async () => {
        await window.sori.invoke('core:invoke', 'document:add', { title: '단어 스모크', content: '안녕하세요' });
        const state = await window.sori.invoke('core:invoke', 'library:state', {});
        const documentId = state.data.documents[0].id;
        await window.sori.invoke('core:invoke', 'vocabulary:save', {
          kind: 'document', id: documentId,
          input: { word: '안녕', context: '안녕하세요', tags: ['reading'] }
        });
        await window.sori.invoke('core:invoke', 'document:remove', { id: documentId });
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/vocabulary'`);
        for (let attempt = 0; attempt < 10; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const ready = await window.webContents.executeJavaScript(
            'Boolean(document.querySelector("[data-testid^=word-card-]"))',
          );
          if (ready) break;
        }
        await window.webContents.executeJavaScript(`(() => {
        document.querySelector('[aria-label="Open details for 안녕"]').click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        const snapshot = await window.webContents.executeJavaScript(`(() => {
        const panel = document.querySelector('[data-testid=vocabulary-details]');
        return panel.textContent.includes('단어 스모크') && panel.textContent.includes('안녕하세요');
      })()`);
        await window.webContents.executeJavaScript(
          'document.querySelector("[aria-label=\"Close word details\"]").click()',
        );
        await window.webContents.executeJavaScript(`(() => {
        document.querySelector('[aria-label="More actions for 안녕"]').click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await window.webContents.executeJavaScript(`(() => {
        [...document.querySelectorAll('[role=menuitem]')]
          .find((item) => item.textContent.includes('Edit')).click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await window.webContents.executeJavaScript(`(() => {
        const field = document.querySelector('[data-testid=vocabulary-editor] textarea[aria-label=Meaning]');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(field, 'hello');
        field.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
        await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid=save-vocabulary]").click()',
        );
        await new Promise((resolve) => setTimeout(resolve, 600));
        const saved = await window.webContents.executeJavaScript(`(async () => {
        const state = await window.sori.invoke('core:invoke', 'library:state', {});
        return state.data.vocabulary[0];
      })()`);
        await window.webContents.executeJavaScript(
          'document.querySelector("[aria-label=\"Open details for 안녕\"]").click()',
        );
        await new Promise((resolve) => setTimeout(resolve, 300));
        const detailsUpdated = await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid=vocabulary-details]").textContent.includes("hello")',
        );
        await window.webContents.executeJavaScript(
          'document.querySelector("[aria-label=\"Close word details\"]").click()',
        );
        await window.webContents.executeJavaScript(`(() => {
        document.querySelector('[aria-label="More actions for 안녕"]').click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await window.webContents.executeJavaScript(`(() => {
        [...document.querySelectorAll('[role=menuitem]')]
          .find((item) => item.textContent.includes('Remove')).click();
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 600));
        const dialogVisible = await window.webContents.executeJavaScript(
          'Boolean(document.querySelector("[data-testid=vocabulary-delete]"))',
        );
        await window.webContents.executeJavaScript(`(() => {
        const remove = [...document.querySelectorAll('[data-testid=vocabulary-delete] button')]
          .find((node) => node.textContent.includes('Remove'));
        remove?.click();
      })()`);
        let remaining = 1;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          remaining = await window.webContents.executeJavaScript(`(async () => {
          const state = await window.sori.invoke('core:invoke', 'library:state', {});
          return state.data.vocabulary.length;
        })()`);
          if (remaining === 0) break;
        }
        clearTimeout(watchdog);
        finishSmoke(
          snapshot &&
            detailsUpdated &&
            saved.definition?.text === "hello" &&
            saved.documentId === null &&
            saved.sourceTitle === "단어 스모크" &&
            saved.context === "안녕하세요" &&
            saved.tags.includes("reading") &&
            dialogVisible &&
            remaining === 0
            ? 0
            : 1,
          `Vocabulary page: ${JSON.stringify({ snapshot, detailsUpdated, saved, dialogVisible, remaining })}`,
        );
        return;
      }
      if (smokeHash === "reader") {
        const id = await window.webContents.executeJavaScript(`(async () => {
        await window.sori.invoke('core:invoke', 'document:add', { title: '리더 스모크', content: '학교에 갔어요.\\n\\n'.repeat(160) });
        const state = await window.sori.invoke('core:invoke', 'library:state', {});
        return state.data.documents[0].id;
      })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/reader?id=${id}'`);
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const ready = await window.webContents.executeJavaScript(
            'Boolean(document.querySelector("[data-testid^=token-]"))',
          );
          if (ready) break;
        }
        await window.webContents.executeJavaScript(
          'document.querySelector("[data-testid^=token-]")?.click()',
        );
        let panel = "";
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          panel = await window.webContents.executeJavaScript(
            'document.querySelector("[data-testid=reader-analysis]")?.textContent ?? ""',
          );
          if (panel.includes("학교")) break;
        }
        await window.webContents.executeJavaScript(
          `document.querySelector('[aria-label="Save word"]')?.click()`,
        );
        await new Promise((resolve) => setTimeout(resolve, 100));
        await window.webContents.executeJavaScript(
          `document.querySelector('[data-testid=save-word-editor] button[type=submit]')?.click()`,
        );
        let vocabulary = 0;
        for (let attempt = 0; attempt < 10; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          vocabulary = await window.webContents.executeJavaScript(`(async () => {
          const state = await window.sori.invoke('core:invoke', 'library:state', {});
          return state.data.vocabulary.length;
        })()`);
          if (vocabulary >= 1) break;
        }
        await window.webContents.executeJavaScript(`(() => {
        const element = document.querySelector('[data-testid=reader-text]');
        element.scrollTop = (element.scrollHeight - element.clientHeight) * 0.6;
        element.dispatchEvent(new Event('scroll'));
      })()`);
        await new Promise((resolve) => setTimeout(resolve, 900));
        const position = await window.webContents.executeJavaScript(`(async () => {
        const result = await window.sori.invoke('core:invoke', 'document:read', { id: ${id} });
        return result.data.position;
      })()`);
        clearTimeout(watchdog);
        finishSmoke(
          panel.includes("학교") && vocabulary >= 1 && position > 0.4 ? 0 : 1,
          `Reader page: ${JSON.stringify({ panel, vocabulary, position })}`,
        );
        return;
      }
      if (smokeHash === "library") {
        const movie = join(process.env.SORI_DATA_DIR, "library-smoke.mkv");
        execFileSync(
          app.isPackaged
            ? join(process.resourcesPath, "bin", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg")
            : "ffmpeg",
          [
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=320x240:d=4",
            "-pix_fmt",
            "yuv420p",
            "-y",
            movie,
          ],
          { timeout: 30000 },
        );
        const pdf = join(process.cwd(), "tests", "fixtures", "pdf-rendering.pdf");
        const seeded = await window.webContents.executeJavaScript(`(async () => {
          for (const [command, payload] of [
            ['document:add', { title: '스모크 문서', content: '안녕하세요' }],
            ['document:import', { path: ${JSON.stringify(pdf)} }],
          ]) {
            const reply = await window.sori.invoke('core:invoke', command, payload);
            if (!reply.ok) throw new Error(reply.error);
          }
          const imported = await window.sori.invoke('core:invoke', 'video:import', { path: ${JSON.stringify(movie)} });
          if (!imported.ok) throw new Error(imported.error);
          const id = imported.data.id;
          await window.sori.invoke('core:invoke', 'video:saveProgress', { id, seconds: 1, duration: 4 });
          return id;
        })()`);
        await window.webContents.executeJavaScript(`location.hash = '#/library'`);
        let result;
        for (let attempt = 0; attempt < 35; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          result = await window.webContents.executeJavaScript(`(() => {
            const documents = document.querySelector('[data-testid=document-list]');
            const img = document.querySelector('[data-testid=video-list] img');
            return { text: documents?.textContent, pdf: documents?.textContent.includes('PDF'), loaded: !!img?.naturalWidth, progress: document.querySelector('[data-testid=video-list] [role=progressbar]')?.getAttribute('aria-valuenow') };
          })()`);
          if (result.loaded && result.pdf) break;
        }
        if (
          !result.loaded ||
          !result.pdf ||
          !result.text?.includes("스모크 문서") ||
          result.progress !== "25"
        ) {
          clearTimeout(watchdog);
          finishSmoke(1, `Library page: ${JSON.stringify(result)}`);
          return;
        }
        await window.webContents.executeJavaScript(`(async () => {
          const reply = await window.sori.invoke('core:invoke', 'video:remove', { id: ${seeded} });
          if (!reply.ok) throw new Error(reply.error);
        })()`);
        const retained = require("node:fs").existsSync(movie);
        clearTimeout(watchdog);
        finishSmoke(retained ? 0 : 1, `Library page: ${JSON.stringify({ ...result, retained })}`);
        return;
      }
      if (smokeHash === "analysis") {
        let result = { panel: false, terms: "", error: "" };
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          result = await window.webContents.executeJavaScript(`(() => {
          const panel = document.querySelector('[data-testid=analysis-panel]');
          const error = document.querySelector('[data-testid=analysis-error]');
          return { panel: Boolean(panel), terms: panel ? panel.textContent : '', error: error ? error.textContent : '' };
        })()`);
          if (result.panel && result.terms.includes("학교")) break;
        }
        clearTimeout(watchdog);
        finishSmoke(
          result.panel && !result.error && result.terms.includes("학교") ? 0 : 1,
          `Analysis page: ${JSON.stringify(result)}`,
        );
        return;
      }
      if (smokeHash === "bridge") {
        let values = [];
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          values = await window.webContents.executeJavaScript(
            '[...document.querySelectorAll("[data-testid^=bridge-]")].map((node) => node.textContent)',
          );
          if (values.length === 3 && values.every((value) => value && value !== "waiting…")) break;
        }
        const populated = values.length === 3 && values.every((value) => value && value !== "waiting…");
        const analyzed = !isDev || String(values[1]).includes("NNG");
        clearTimeout(watchdog);
        finishSmoke(populated && analyzed ? 0 : 1, `Bridge page: ${JSON.stringify(values)}`);
        return;
      }
      clearTimeout(watchdog);
      finishSmoke(0);
    } catch (error) {
      clearTimeout(watchdog);
      finishSmoke(1, `Smoke check could not inspect the page: ${error.message}`);
    }
  });
};
