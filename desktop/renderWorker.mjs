// Embedded Chromium render backend for Electron: uses hidden BrowserWindow instances
// with webContents.debugger (CDP 1.3) so exports render with the exact same Chromium engine
// as the live preview — zero external Google Chrome installation required.

export const createElectronRenderBackend = (BrowserWindow) => async () => {
  const openWindows = new Set();

  const openWorker = async (renderUrl, { scale = 1, transparent = false, width = 1920, height = 1080 } = {}) => {
    const win = new BrowserWindow({
      width,
      height,
      show: false,
      frame: false,
      transparent,
      enableLargerThanScreen: true,
      useContentSize: true,
      webPreferences: {
        offscreen: true,
        backgroundThrottling: false,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    openWindows.add(win);

    const wc = win.webContents;
    wc.setFrameRate(240);
    const dbg = wc.debugger;

    const close = async () => {
      openWindows.delete(win);
      try {
        if (!win.isDestroyed()) {
          if (dbg.isAttached()) dbg.detach();
          win.destroy();
        }
      } catch {}
    };

    try {
      // Load the render harness FIRST so Electron's renderer process exists before attaching CDP.
      await win.loadURL(renderUrl);

      dbg.attach("1.3");
      await dbg.sendCommand("Page.enable");
      await dbg.sendCommand("Runtime.enable");
      await dbg.sendCommand("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
      });
      if (transparent) {
        await dbg.sendCommand("Emulation.setDefaultBackgroundColorOverride", {
          color: { r: 0, g: 0, b: 0, a: 0 },
        });
      }

      let ready = false;
      const start = Date.now();
      while (Date.now() - start < 20000) {
        const res = await dbg.sendCommand("Runtime.evaluate", {
          expression: "Boolean(window.__MGM_READY__)",
          returnByValue: true,
        });
        if (res?.result?.value === true) {
          ready = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      if (!ready) {
        await close();
        throw new Error(`Render page (${renderUrl}) did not finish loading within 20s.`);
      }

      let isPrepared = false;
      const prepare = async (type, props) => {
        const expr = `window.__MGM_PREPARE__(${JSON.stringify(type)}, ${JSON.stringify(props)})`;
        const evalRes = await dbg.sendCommand("Runtime.evaluate", {
          expression: expr,
          returnByValue: true,
        });
        if (evalRes?.exceptionDetails) {
          const desc = evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text || "Prepare failed";
          throw new Error(desc);
        }
        isPrepared = true;
        return evalRes?.result?.value ?? { durationInFrames: 240, fps: 30 };
      };

      const captureFrame = async (type, props, frame, reuse = (_, take) => take()) => {
        const expr = isPrepared
          ? `window.__MGM_RENDER_FRAME__(${Number(frame)}, ${Number(width)}, ${Number(height)})`
          : `window.__MGM_RENDER__(${JSON.stringify(type)}, ${JSON.stringify(props)}, ${Number(frame)}, ${Number(width)}, ${Number(height)})`;
        const evalRes = await dbg.sendCommand("Runtime.evaluate", {
          expression: expr,
          awaitPromise: true,
          returnByValue: true,
        });
        if (evalRes?.exceptionDetails) {
          const desc = evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text || "Frame render failed";
          throw new Error(desc);
        }
        return reuse(evalRes?.result?.value, async () => {
          const { data } = await dbg.sendCommand("Page.captureScreenshot", {
            format: "png",
            fromSurface: true,
            optimizeForSpeed: true,
          });
          return Buffer.from(data, "base64");
        });
      };

      return { prepare, captureFrame, close };
    } catch (err) {
      await close();
      throw err;
    }
  };

  // A page printed as a PDF, at the paper size its own CSS gives, once it says it's ready.
  const toPdf = async (url) => {
    const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true } });
    openWindows.add(win);
    try {
      await win.loadURL(url);
      const start = Date.now();
      while (!(await win.webContents.executeJavaScript("Boolean(window.__MGM_READY__)"))) {
        if (Date.now() - start > 60000) throw new Error("The page to print didn't finish loading.");
        await new Promise((r) => setTimeout(r, 50));
      }
      return await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
    } finally {
      openWindows.delete(win);
      if (!win.isDestroyed()) win.destroy();
    }
  };

  const close = async () => {
    for (const win of [...openWindows]) {
      try {
        if (!win.isDestroyed()) {
          if (win.webContents.debugger.isAttached()) win.webContents.debugger.detach();
          win.destroy();
        }
      } catch {}
    }
    openWindows.clear();
  };

  return { openWorker, toPdf, close };
};
