const fs = require('fs');
const path = require('path');

const backendRoot = path.resolve(__dirname, '../..');

/** Mounts the real /uploads handler, cut out of server.js: the file itself starts the whole platform. */
const mountUploadsHandler = (app) => {
  const source = fs.readFileSync(path.join(backendRoot, 'server.js'), 'utf8');
  const cut = (from, to) => {
    const start = source.indexOf(from);
    const end = source.indexOf(to, start);
    if (start < 0 || end < 0) throw new Error(`server.js no longer contains: ${from}`);
    return source.slice(start, end);
  };
  const code =
    cut('const uploadRoots = [', '// FAST STARTUP') +
    cut('const NO_CACHE_UPLOAD_PREFIXES', '// 📖 App Explanations');
  const requireFromServer = (id) => require(id.startsWith('.') ? path.join(backendRoot, id) : id);
  new Function('app', 'require', 'path', 'fs', '__dirname', code)(app, requireFromServer, path, fs, backendRoot);
};

module.exports = { mountUploadsHandler };
