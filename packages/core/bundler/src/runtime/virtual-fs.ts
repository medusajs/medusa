/**
 * Inlined in the entry: an fs layer serving the directories and files the
 * build snapshotted (keyed like everything else), so boot never needs the
 * packages on disk. Anything not snapshotted falls through to the real fs.
 */
export const RUNTIME_VIRTUAL_FS = `
function __medusaInstallVirtualFs(directories, files) {
  var fs = require("fs"), path = require("path"), url = require("url");
  var dirs = new Map(Object.entries(directories));
  var contents = new Map(Object.entries(files));
  var toPath = (p) => (p instanceof URL ? url.fileURLToPath(p) : typeof p === "string" ? path.resolve(p) : null);
  var kindOf = (p) => {
    var file = toPath(p);
    if (!file) return null;
    var key = __medusaPathToKey(file);
    if (dirs.has(key)) return "dir";
    if (contents.has(key)) return "file";
    // Walk up to the nearest snapshotted directory, then back down: a name
    // missing from a snapshotted listing doesn't exist (listings are complete)
    var missing = [];
    for (var dir = file; ; ) {
      var parent = path.dirname(dir);
      if (parent === dir) return null;
      missing.unshift(path.basename(dir));
      dir = parent;
      if (dirs.has(__medusaPathToKey(dir))) break;
    }
    for (var i = 0; i < missing.length; i++) {
      var entry = (dirs.get(__medusaPathToKey(dir)) || []).find((e) => e[0] === missing[i]);
      if (!entry) return "missing";
      if (i === missing.length - 1) return entry[1] ? "dir" : "file";
      if (!entry[1]) return "missing";
      dir = path.join(dir, missing[i]);
    }
    return null;
  };
  globalThis.__medusaVirtualKind = kindOf;
  var embedded = (p) => {
    var file = toPath(p);
    return file ? contents.get(__medusaPathToKey(file)) : undefined;
  };
  var bytes = (data) => typeof data === "string" ? Buffer.from(data) : Buffer.from(data.base64, "base64");
  globalThis.__medusaVirtualRead = (p) => {
    var data = embedded(p);
    return data === undefined || typeof data === "string" ? data : bytes(data).toString();
  };
  var enoent = (op, p) => Object.assign(new Error("ENOENT: no such file or directory, " + op + " '" + p + "'"), { code: "ENOENT", errno: -2, syscall: op, path: String(p) });
  var stats = (kind, p) => {
    var data = embedded(p);
    var size = data === undefined ? 0 : typeof data === "string" ? Buffer.byteLength(data) : Buffer.byteLength(data.base64, "base64");
    var time = new Date(0);
    return { isDirectory: () => kind === "dir", isFile: () => kind === "file", isSymbolicLink: () => false, isFIFO: () => false, isSocket: () => false, isBlockDevice: () => false, isCharacterDevice: () => false, size, mode: kind === "dir" ? 16877 : 33188, mtime: time, ctime: time, atime: time, birthtime: time, mtimeMs: 0, ctimeMs: 0, atimeMs: 0, birthtimeMs: 0 };
  };
  var dirent = (name, isDir, parent) => ({ name, parentPath: parent, path: parent, isDirectory: () => isDir, isFile: () => !isDir, isSymbolicLink: () => false });
  var list = (p, options) => {
    var dir = toPath(p);
    var withTypes = options && typeof options === "object" && options.withFileTypes;
    var recursive = options && typeof options === "object" && options.recursive;
    var out = [];
    var walk = (current, prefix) => {
      for (var entry of dirs.get(__medusaPathToKey(current)) || []) {
        var name = prefix ? path.join(prefix, entry[0]) : entry[0];
        out.push(withTypes ? dirent(entry[0], entry[1], current) : name);
        if (recursive && entry[1]) walk(path.join(current, entry[0]), name);
      }
    };
    walk(dir, "");
    return out;
  };
  var read = (p, options) => {
    var data = embedded(p);
    var encoding = typeof options === "string" ? options : options && options.encoding;
    if (typeof data === "string" && (encoding === "utf8" || encoding === "utf-8")) return data;
    return encoding ? bytes(data).toString(encoding) : bytes(data);
  };
  // A listed file whose content wasn't embedded is read from the disk, where
  // bundle.include may have copied it
  var virtualKind = (p, op) => {
    var kind = kindOf(p);
    return kind === "file" && op.indexOf("readFile") === 0 && !contents.has(__medusaPathToKey(toPath(p))) ? null : kind;
  };
  var syncVariant = (name, run) => {
    var original = fs[name];
    fs[name] = function (p, ...rest) {
      var kind = virtualKind(p, name);
      return kind ? run(kind, p, rest, name) : original.call(this, p, ...rest);
    };
  };
  var answer = (kind, p, rest, op) => {
    switch (op.replace(/Sync$/, "")) {
      case "existsSync": case "exists": return kind !== "missing";
      case "readdir": if (kind !== "dir") throw enoent("scandir", p); return list(p, rest[0]);
      case "stat": case "lstat":
        if (kind !== "missing") return stats(kind, p);
        if (op.endsWith("Sync") && rest[0]?.throwIfNoEntry === false) return undefined;
        throw enoent(op, p);
      case "access": if (kind === "missing") throw enoent("access", p); return undefined;
      case "realpath": if (kind === "missing") throw enoent("realpath", p); return toPath(p);
      case "readFile": if (kind !== "file") throw enoent("open", p); return read(p, rest[0]);
    }
  };
  for (var name of ["readdirSync", "statSync", "lstatSync", "accessSync", "realpathSync", "readFileSync"]) syncVariant(name, answer);
  var existsSync = fs.existsSync;
  fs.existsSync = (p) => { var kind = kindOf(p); return kind ? kind !== "missing" : existsSync(p); };
  fs.realpathSync.native = fs.realpathSync;
  for (var name of ["readdir", "stat", "lstat", "access", "realpath", "readFile"]) {
    (function (name) {
      var original = fs[name];
      fs[name] = function (p, ...rest) {
        var kind = virtualKind(p, name);
        if (!kind) return original.call(this, p, ...rest);
        var cb = rest.pop();
        try { var result = answer(kind, p, rest, name); process.nextTick(() => cb(null, result)); } catch (e) { process.nextTick(() => cb(e)); }
      };
      var promised = fs.promises[name];
      fs.promises[name] = function (p, ...rest) {
        var kind = virtualKind(p, name);
        if (!kind) return promised.call(this, p, ...rest);
        try { return Promise.resolve(answer(kind, p, rest, name)); } catch (e) { return Promise.reject(e); }
      };
    })(name);
  }
  // fs-extra and others expect the native variant of the callback form too
  fs.realpath.native = fs.realpath;
  // A file missing from the bundle's own territory (the output folder, the
  // bundled packages' folders) may have been read through a path computed at
  // run time. Only the message of the error gains a hint, and only on a failed
  // read, so code probing for optional files behaves as before.
  var isRead = (name, arg) => {
    var flags = name.indexOf("readFile") === 0 ? arg && typeof arg === "object" ? arg.flag : undefined : arg;
    if (flags == null || typeof flags === "function") return true;
    return typeof flags === "number" ? (flags & 3) === 0 : String(flags).indexOf("r") !== -1 && String(flags).indexOf("+") === -1;
  };
  var hintMissing = (error, p, name, arg) => {
    try {
      if (!isRead(name, arg)) return error;
      if (!error || error.code !== "ENOENT" || error.syscall !== "open" || typeof error.message !== "string" || error.message.indexOf("bundle.include") !== -1) return error;
      var file = toPath(p);
      if (!file || (__medusaPathToKey(file) === file && kindOf(file) !== "missing")) return error;
      // Read before the message changes: V8 formats the stack on first access
      var stack = error.stack;
      var message = error.message;
      error.message = message + ". If this file ships with your app and is read through a path computed at run time, add it to bundle.include in medusa-config and rebuild: the build doesn't find such files on its own.";
      if (typeof stack === "string" && stack.indexOf(message) !== -1) error.stack = stack.replace(message, error.message);
    } catch (e) {}
    return error;
  };
  for (const name of ["readFileSync", "openSync"]) {
    const inner = fs[name];
    fs[name] = function (p, ...rest) {
      try { return inner.call(this, p, ...rest); } catch (e) { throw hintMissing(e, p, name, rest[0]); }
    };
  }
  for (const name of ["readFile", "open"]) {
    const inner = fs[name];
    fs[name] = function (p, ...rest) {
      var last = rest.length - 1;
      if (typeof rest[last] === "function") { var cb = rest[last]; var arg = rest[0]; rest[last] = (error, ...results) => cb(hintMissing(error, p, name, arg), ...results); }
      return inner.call(this, p, ...rest);
    };
    const promised = fs.promises[name];
    fs.promises[name] = function (p, ...rest) {
      return promised.call(this, p, ...rest).catch((e) => { throw hintMissing(e, p, name, rest[0]); });
    };
  }
}
`
