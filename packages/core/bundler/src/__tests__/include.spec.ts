import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { copyIncludedFiles } from "../include"
import { RUNTIME_PATH_KEYS } from "../paths"
import { RUNTIME_VIRTUAL_FS } from "../runtime/virtual-fs"

const logger = () => ({ info: jest.fn(), warn: jest.fn() })

describe("copyIncludedFiles", () => {
  const setup = () => {
    // Like a pnpm monorepo: the app in apps/backend, packages in the root's .pnpm
    const base = realpathSync(
      mkdtempSync(path.join(tmpdir(), "medusa-include-"))
    )
    const directory = path.join(base, "apps/backend")
    const touch = (file: string, content = "x") => {
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, content)
    }
    touch(path.join(directory, "src/templates/a.html"), "a")
    touch(path.join(directory, "src/templates/b.txt"))
    const pkg = path.join(base, "node_modules/.pnpm/pkg@1.0.0/node_modules/pkg")
    touch(path.join(pkg, "data/one.json"), "{}")
    mkdirSync(path.join(directory, "node_modules"), { recursive: true })
    symlinkSync(pkg, path.join(directory, "node_modules/pkg"))
    return {
      directory,
      outDir: path.join(directory, ".medusa/server"),
      nodeModulesRoot: path.join(base, "node_modules"),
    }
  }

  it("copies app files and the real location of package files, once", () => {
    const paths = setup()
    const log = logger()
    const result = copyIncludedFiles({
      ...paths,
      patterns: ["src/templates/**/*.html", "node_modules/pkg/data/**"],
      logger: log,
    })
    expect(result.files).toBe(2)
    expect(
      readFileSync(path.join(paths.outDir, "src/templates/a.html"), "utf8")
    ).toBe("a")
    expect(
      existsSync(
        path.join(
          paths.outDir,
          "node_modules/.pnpm/pkg@1.0.0/node_modules/pkg/data/one.json"
        )
      )
    ).toBe(true)
    expect(existsSync(path.join(paths.outDir, "src/templates/b.txt"))).toBe(
      false
    )
    expect(log.warn).not.toHaveBeenCalled()
    // Files already in the output are left alone
    expect(
      copyIncludedFiles({
        ...paths,
        patterns: ["src/templates/*.html"],
        logger: log,
      }).files
    ).toBe(0)
  })

  it("warns about a pattern that matches nothing", () => {
    const log = logger()
    copyIncludedFiles({ ...setup(), patterns: ["nope/**"], logger: log })
    expect(log.warn).toHaveBeenCalledWith(
      'bundle.include: "nope/**" matches no files'
    )
  })

  it.each(["../x", "src/../../x", "/etc/passwd"])("rejects %s", (pattern) => {
    expect(() =>
      copyIncludedFiles({ ...setup(), patterns: [pattern], logger: logger() })
    ).toThrow(/relative to the project root/)
  })
})

describe("missing file hint", () => {
  const run = (code: string) => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-hint-")))
    const script = `
      var __dirname = ${JSON.stringify(root)};
      ${RUNTIME_PATH_KEYS}
      ${RUNTIME_VIRTUAL_FS}
      __medusaInstallVirtualFs({}, {});
      var fs = require("fs");
      ${code}
    `
    const { spawnSync } = require("child_process")
    const result = spawnSync(process.execPath, ["-e", script], {
      encoding: "utf8",
    })
    return { root, out: result.stdout.trim(), err: result.stderr }
  }

  it("adds the hint inside the bundle's territory only, keeping the error's fields", () => {
    const { out, err } = run(`
      var inside = __dirname + "/src/a.txt";
      var show = (e) => JSON.stringify([e.code, e.errno, e.syscall, e.path === inside, /bundle\\.include/.test(e.message)]);
      var lines = [];
      try { fs.readFileSync(inside) } catch (e) { lines.push(show(e)) }
      fs.readFile(inside, (e) => { lines.push(show(e));
        fs.promises.readFile(inside).catch((e) => { lines.push(show(e));
          fs.createReadStream(inside).on("error", (e) => { lines.push(show(e));
            try { fs.readFileSync("/tmp/medusa-missing-file") } catch (e) { lines.push(/bundle/.test(e.message)) }
            lines.push(fs.existsSync(inside));
            console.log(lines.join("\\n"));
          });
        });
      });
    `)
    expect(err).toBe("")
    expect(out.split("\n")).toEqual([
      ...Array(4).fill('["ENOENT",-2,"open",true,true]'),
      "false",
      "false",
    ])
  })
})
