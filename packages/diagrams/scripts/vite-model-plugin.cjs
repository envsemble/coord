const path = require("node:path");
const virtualId = "virtual:coord/model";
const resolvedId = `\0${virtualId}`;

function createPayloadCache(build) {
  let revision = 0,
    pending = null;
  return {
    invalidate() {
      revision++;
      pending = null;
    },
    async get() {
      while (true) {
        const current = revision;
        if (!pending) pending = Promise.resolve().then(build);
        const active = pending;
        try {
          const payload = await active;
          if (current === revision) return payload;
        } catch (error) {
          if (current === revision) {
            pending = null;
            throw error;
          }
        }
      }
    },
  };
}
/**
 * A folder's diagrams, each family laid out once as the app does: the list,
 * and each diagram's payload by its path.
 */
async function folderPayload(root, folder) {
  const fs = require("node:fs");
  const coord = require(path.join(root, "lib/index.cjs"));
  const files = fs
    .readdirSync(folder, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".puml"))
    .map((file) => ({
      path: file.replaceAll("\\", "/"),
      text: fs.readFileSync(path.join(folder, file), "utf8"),
    }));
  const diagrams = coord.describeDiagrams(files);
  const payloads = {};
  for (const root of new Set(
    diagrams.filter((d) => d.valid).map((d) => d.family || d.path),
  )) {
    const { prepared } = await coord.prepareDiagrams({ files, paths: [root] });
    for (const [file, viewer] of prepared) payloads[file] = viewer.payload;
  }
  return {
    folder: {
      name: path.basename(folder),
      diagrams: diagrams.map((d) => ({
        path: d.path,
        title: d.title,
        role: d.role,
        family: d.family,
        capturedAt: d.capture?.capturedAt ?? null,
        valid: d.valid,
      })),
      payloads,
    },
  };
}
function modelPlugin({ root, buildPayload } = {}) {
  root ||= path.resolve(__dirname, "..");
  const folder = process.env.COORD_DIAGRAMS_FOLDER;
  const modelDirectories = ["examples", "lib", "scripts"].map((dir) =>
    path.join(root, dir),
  );
  const renderingDirectory = path.join(root, "src/canvas");
  const inside = (file, directory) => {
    const relative = path.relative(directory, file);
    return (
      relative === "" ||
      (!relative.startsWith(`..${path.sep}`) &&
        relative !== ".." &&
        !path.isAbsolute(relative))
    );
  };
  const buildsModel = (file) =>
    [...modelDirectories, renderingDirectory].some((dir) => inside(file, dir));
  const cache = createPayloadCache(
    buildPayload ||
      (async () => {
        // Reload only project-owned CommonJS modules. Registry dependencies remain
        // cached, while the example diagrams and the layout stay fresh.
        for (const file of Object.keys(require.cache))
          if (
            [...modelDirectories, renderingDirectory].some((dir) =>
              inside(file, dir),
            )
          )
            delete require.cache[file];
        // COORD_DIAGRAMS_FOLDER shows a work folder's diagrams instead, as
        // the app lists and lays them out, for looking at real diagrams.
        if (folder) return folderPayload(root, folder);
        const { prepareExample } = require(
          path.join(root, "scripts/build.cjs"),
        );
        // With its exports: the viewer reads each view's SVG and the
        // downloads from them.
        return (await prepareExample("shop")).prepared.payload;
      }),
  );
  let server,
    timer,
    closed = false;
  async function refresh() {
    try {
      const payload = await cache.get();
      if (closed) return;
      const module = server.moduleGraph.getModuleById(resolvedId);
      if (module) server.moduleGraph.invalidateModule(module);
      // Let Vite clear a previous model error overlay on a successful rebuild.
      server.ws.send({ type: "update", updates: [] });
      server.ws.send({
        type: "custom",
        event: "coord:model-update",
        data: payload,
      });
    } catch (error) {
      if (closed) return;
      server.config.logger.error(`Model update failed: ${error.message}`);
      server.ws.send({
        type: "error",
        err: {
          message: error.message,
          stack: error.stack || "",
          plugin: "coord-model",
        },
      });
    }
  }
  function schedule(file) {
    if (!buildsModel(file) || closed) return;
    cache.invalidate();
    clearTimeout(timer);
    timer = setTimeout(refresh, 80);
  }
  return {
    name: "coord-model",
    apply: "serve",
    resolveId(id) {
      if (id === virtualId) return resolvedId;
    },
    async load(id) {
      if (id !== resolvedId) return;
      return `export default ${JSON.stringify(await cache.get()).replaceAll("<", "\\u003c")};`;
    },
    configureServer(devServer) {
      server = devServer;
      closed = false;
      server.watcher.add([...modelDirectories, renderingDirectory]);
      server.watcher.on("add", schedule);
      server.watcher.on("unlink", schedule);
    },
    handleHotUpdate({ file, modules }) {
      if (!buildsModel(file)) return;
      schedule(file);
      return inside(file, renderingDirectory) ? modules : [];
    },
    closeServer() {
      closed = true;
      clearTimeout(timer);
      server?.watcher.off("add", schedule);
      server?.watcher.off("unlink", schedule);
    },
  };
}
module.exports = { modelPlugin, createPayloadCache };
