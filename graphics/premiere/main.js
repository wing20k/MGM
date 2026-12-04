// Motion Graphics Maker's panel in Premiere Pro: sets up the panel, then runs panel.js, which works in the background
// whether the panel is shown or not. A copy installed for testing (with a file named `dev` beside this one) takes
// panel.js from a local file server on 3297 when one is running, so a change needs only Reload, not a reinstall and a
// restart of Premiere. The panel installed from the app's Settings has no `dev` file and always runs its own copy.
console.log("[MGM] panel script loaded");
require("uxp").entrypoints.setup({
  panels: {
    mgmPanel: {
      create() {},
      show() {},
    },
  },
});

const isDev = async () => {
  try {
    const folder = await require("uxp").storage.localFileSystem.getPluginFolder();
    await folder.getEntry("dev");
    return true;
  } catch {
    return false;
  }
};

const load = async () => {
  if (await isDev()) {
    document.getElementById("dev").style.display = "block";
    try {
      const res = await fetch("http://127.0.0.1:3297/panel.js", { cache: "no-store" });
      if (res.ok) {
        new Function("require", await res.text())(require);
        document.getElementById("source").textContent = "Code: test server";
        return;
      }
    } catch (e) {
      console.log(`[MGM] no test server: ${e.message}`);
    }
    document.getElementById("source").textContent = "Code: installed";
  }
  require("./panel.js");
};
document.getElementById("reload").onclick = () => void load();
void load();
