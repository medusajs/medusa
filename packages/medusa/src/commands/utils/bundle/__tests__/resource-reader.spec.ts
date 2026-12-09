import { mkdirSync, mkdtempSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { readResources } from "../resource-reader"

const ts = require("typescript")

const root = mkdtempSync(path.join(os.tmpdir(), "resource-reader-"))
let counter = 0
/** Writes a compiled file to a folder of its own for each test */
function project() {
  const base = path.join(root, `case-${counter++}`)
  const file = (relative: string, content: string) => {
    const full = path.join(base, relative)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, content)
    return full
  }
  const read = () =>
    readResources({
      ts,
      apiDirs: [path.join(base, "api")],
      subscriberDirs: [path.join(base, "subscribers")],
      workflowScanDirs: [path.join(base, "workflows"), path.join(base, "lib")],
    })
  return { file, read }
}

const tsc = (body: string) =>
  `"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\n${body}\n`

describe("readResources: routes", () => {
  it("reads a function declaration, an arrow const and a handler assigned from a local const", () => {
    const { file, read } = project()
    const route = file(
      "api/products/route.js",
      tsc(`exports.POST = exports.DELETE = exports.GET = void 0;
exports.PUT = PUT;
const GET = async (req, res) => { res.json({}) };
exports.GET = GET;
const handler = function (req, res) {};
exports.POST = handler;
exports.DELETE = (req, res) => {};
async function PUT(req, res) {}`)
    )

    const result = read()

    expect(result.unreadable).toEqual({})
    expect(result.routes[route].methods.sort()).toEqual([
      "DELETE",
      "GET",
      "POST",
      "PUT",
    ])
  })

  it("leaves out an export that is provably not a function", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`exports.GET = async () => {};
exports.POST = "nope";
exports.PUT = { a: 1 };
exports.DELETE = 3;
exports.PATCH = true;`)
    )

    expect(read().routes[route]).toEqual({ methods: ["GET"] })
  })

  it("can't read a handler wrapped in a call", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`const utils_1 = require("@medusajs/framework/utils");
const handler = async () => {};
exports.GET = (0, utils_1.wrap)(handler);`)
    )

    const result = read()

    expect(result.routes[route]).toBeUndefined()
    expect(result.unreadable[route]).toBe("route: can't tell what GET is")
  })

  it("follows a route re-exported from another file through a getter", () => {
    const { file, read } = project()
    file(
      "api/a/handlers.js",
      tsc(`exports.GET = GET;
exports.POST = "x";
async function GET() {}`)
    )
    const route = file(
      "api/a/route.js",
      tsc(`const route_1 = require("./handlers");
Object.defineProperty(exports, "GET", { enumerable: true, get: function () { return route_1.GET; } });
Object.defineProperty(exports, "POST", { enumerable: true, get: function () { return route_1.POST; } });`)
    )

    expect(read().routes[route]).toEqual({ methods: ["GET"] })
  })

  it("follows an export star", () => {
    const { file, read } = project()
    file(
      "api/a/handlers.js",
      tsc(`exports.GET = async () => {};\nexports.AUTHENTICATE = false;`)
    )
    const route = file(
      "api/a/route.js",
      tsc(`const tslib_1 = require("tslib");
tslib_1.__exportStar(require("./handlers"), exports);`)
    )

    expect(read().routes[route]).toEqual({
      methods: ["GET"],
      authenticate: false,
    })
  })

  it("can't read a route that re-exports a file it can't find", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`__exportStar(require("./missing"), exports);`)
    )

    expect(read().unreadable[route]).toBeDefined()
  })

  it("reads AUTHENTICATE and CORS when exported", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`exports.AUTHENTICATE = false;
exports.CORS = !1;
exports.GET = async () => {};`)
    )
    const plain = file("api/b/route.js", tsc(`exports.GET = async () => {};`))

    const result = read()

    expect(result.routes[route]).toEqual({
      methods: ["GET"],
      authenticate: false,
      cors: false,
    })
    expect(result.routes[plain]).toEqual({ methods: ["GET"] })
  })

  it("can't read a computed AUTHENTICATE", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`exports.AUTHENTICATE = process.env.AUTH === "1";
exports.GET = async () => {};`)
    )

    const result = read()

    expect(result.routes[route]).toBeUndefined()
    expect(result.unreadable[route]).toBe("route: can't read AUTHENTICATE")
  })

  it("skips routes under a path segment starting with an underscore", () => {
    const { file, read } = project()
    const skipped = file(
      "api/_internal/route.js",
      tsc(`exports.GET = async () => {};`)
    )
    const nested = file(
      "api/a/_b/route.js",
      tsc(`exports.GET = async () => {};`)
    )

    const result = read()

    expect(result.routes[skipped]).toBeUndefined()
    expect(result.routes[nested]).toBeUndefined()
    expect(result.unreadable).toEqual({})
  })

  it("skips files with a defineFileConfig call, and notes them", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`const utils_1 = require("@medusajs/framework/utils");
(0, utils_1.defineFileConfig)({ isDisabled: () => false });
exports.GET = (0, utils_1.wrap)(async () => {});`)
    )

    const result = read()

    expect(result.routes[route]).toBeUndefined()
    expect(result.unreadable[route]).toBeUndefined()
    expect(result.fileConfigured.has(route)).toBe(true)
  })

  it("doesn't describe middlewares files", () => {
    const { file, read } = project()
    const middlewares = file(
      "api/middlewares.js",
      tsc(`exports.default = { routes: [] };`)
    )

    const result = read()

    expect(result.routes[middlewares]).toBeUndefined()
    expect(result.unreadable[middlewares]).toBeUndefined()
  })

  it("reads swc output", () => {
    const { file, read } = project()
    file(
      "api/a/handlers.js",
      `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
Object.defineProperty(exports, "POST", { enumerable: true, get: function() { return POST; } });
async function POST() {}
`
    )
    const route = file(
      "api/a/route.js",
      `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
function _export(target, all) {
    for(var name in all)Object.defineProperty(target, name, { enumerable: true, get: all[name] });
}
_export(exports, {
    AUTHENTICATE: function() { return AUTHENTICATE; },
    GET: function() { return GET; },
    POST: function() { return _handlers.POST; }
});
const _handlers = require("./handlers");
const AUTHENTICATE = false;
const GET = async (req, res)=>{};
`
    )

    expect(read().routes[route]).toEqual({
      methods: ["GET", "POST"],
      authenticate: false,
    })
  })

  it("reads swc output that wraps imports in an interop helper", () => {
    const { file, read } = project()
    file("api/a/handlers.js", `exports.GET = async function GET() {};`)
    const route = file(
      "api/a/route.js",
      `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
_export(exports, { GET: function() { return _handlers.GET; } });
const _handlers = /*#__PURE__*/ _interop_require_wildcard(require("./handlers"));
`
    )

    expect(read().routes[route]).toEqual({ methods: ["GET"] })
  })

  it("can't read a file with a syntax error, and doesn't throw", () => {
    const { file, read } = project()
    const route = file("api/a/route.js", `exports.GET = function ( {`)
    const fine = file("api/b/route.js", tsc(`exports.GET = async () => {};`))

    const result = read()

    expect(result.unreadable[route]).toContain("syntax error")
    expect(result.routes[fine]).toEqual({ methods: ["GET"] })
  })

  it("can't read a file written as an ES module", () => {
    const { file, read } = project()
    const route = file("api/a/route.js", `export const GET = async () => {}`)

    expect(read().unreadable[route]).toContain("ES module")
  })

  it("can't read a file that assigns module.exports", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      `module.exports = { GET: async () => {} }`
    )

    expect(read().unreadable[route]).toContain("module.exports")
  })

  it.each([
    ["Object.assign", `Object.assign(exports, { DELETE: async () => {} })`],
    [
      "a computed name",
      `const name = "DELETE";\nexports[name] = async () => {}`,
    ],
    ["a condition", `if (process.env.X) { exports.DELETE = async () => {} }`],
    ["a helper given the object", `register(exports)`],
    ["module.exports", `Object.assign(module.exports, { DELETE() {} })`],
  ])("can't read a file that sets exports through %s", (_, statement) => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`exports.GET = void 0;
const GET = async (req, res) => {};
exports.GET = GET;
${statement};`)
    )

    const result = read()

    expect(result.unreadable[route]).toContain("sets its exports")
    expect(result.routes[route]).toBeUndefined()
  })

  it("reads a file that only reads its exports, or sets them inside functions", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`exports.POST = exports.GET = void 0;
var __helper = function (m, exports) { exports.x = m; };
const GET = async (req, res) => {};
exports.GET = GET;
exports.POST = exports.GET;
console.log(exports.GET.name, module.exports.POST);`)
    )

    const result = read()

    expect(result.unreadable).toEqual({})
    expect(result.routes[route].methods.sort()).toEqual(["GET", "POST"])
  })

  it("can't read AUTHENTICATE when a local variable is reassigned", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`let AUTHENTICATE = false;
if (process.env.NODE_ENV === "production") {
  AUTHENTICATE = true;
}
exports.AUTHENTICATE = AUTHENTICATE;
exports.GET = async () => {};`)
    )

    const result = read()

    expect(result.routes[route]).toBeUndefined()
    expect(result.unreadable[route]).toContain("AUTHENTICATE")
  })

  it.each([
    [
      "a function called at the top level",
      `let AUTHENTICATE = false;
function configure() { AUTHENTICATE = process.env.NODE_ENV === "production"; }
configure();`,
    ],
    [
      "an arrow function",
      `let AUTHENTICATE = false;
const configure = () => { if (process.env.OPEN) { AUTHENTICATE = true; } };
configure();`,
    ],
    [
      "an IIFE",
      `let AUTHENTICATE = false;
(function () { AUTHENTICATE = true; })();`,
    ],
    [
      "a class's static block",
      `let AUTHENTICATE = false;
class Setup { static { AUTHENTICATE = true; } }`,
    ],
    [
      "a function nested in another",
      `let AUTHENTICATE = false;
function outer() { return () => { AUTHENTICATE = true; }; }
outer()();`,
    ],
    [
      "a function declaring the name in another block",
      `let AUTHENTICATE = false;
function configure() { { let AUTHENTICATE = 1; } AUTHENTICATE = true; }
configure();`,
    ],
    [
      "an array destructuring assignment",
      `let AUTHENTICATE = false;
[AUTHENTICATE] = [true];`,
    ],
    [
      "an object destructuring assignment",
      `let AUTHENTICATE = false;
({ enabled: AUTHENTICATE = true } = process.env);`,
    ],
    [
      "a for...of loop",
      `let AUTHENTICATE = false;
for (AUTHENTICATE of [true]) {}`,
    ],
  ])("can't read AUTHENTICATE when it is reassigned in %s", (_, code) => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`${code}
exports.AUTHENTICATE = AUTHENTICATE;
exports.GET = async () => {};`)
    )

    const result = read()

    expect(result.routes[route]).toBeUndefined()
    expect(result.unreadable[route]).toContain("AUTHENTICATE")
  })

  it.each([
    [
      "a parameter",
      `function configure(AUTHENTICATE) { AUTHENTICATE = true; return AUTHENTICATE; }`,
    ],
    [
      "a variable",
      `function configure() { var AUTHENTICATE; AUTHENTICATE = true; return AUTHENTICATE; }`,
    ],
    [
      "a variable declared after its use",
      `function configure() { AUTHENTICATE = true; if (true) { var AUTHENTICATE; } }`,
    ],
    [
      "a block's constant",
      `function configure() { for (let AUTHENTICATE = 0; AUTHENTICATE < 1; AUTHENTICATE++) {} try {} catch (AUTHENTICATE) { AUTHENTICATE = 1; } }`,
    ],
    [
      "a destructured parameter",
      `const configure = ({ AUTHENTICATE }) => { AUTHENTICATE = true; };`,
    ],
  ])(
    "reads AUTHENTICATE when a function assigns its own %s of that name",
    (_, code) => {
      const { file, read } = project()
      const route = file(
        "api/a/route.js",
        tsc(`const AUTHENTICATE = false;
${code}
exports.AUTHENTICATE = AUTHENTICATE;
exports.GET = async () => {};`)
      )

      const result = read()

      expect(result.unreadable).toEqual({})
      expect(result.routes[route].authenticate).toBe(false)
    }
  )

  it("can't read a getter with control flow before its return", () => {
    const { file, read } = project()
    const route = file(
      "api/a/route.js",
      tsc(`Object.defineProperty(exports, "AUTHENTICATE", {
  enumerable: true,
  get: function () {
    if (process.env.NODE_ENV === "production") return true;
    return false;
  },
});
exports.GET = async () => {};`)
    )

    const result = read()

    expect(result.routes[route]).toBeUndefined()
    expect(result.unreadable[route]).toContain("AUTHENTICATE")
  })
})

describe("readResources: workflows", () => {
  const sdk = `const workflows_sdk_1 = require("@medusajs/framework/workflows-sdk");\n`

  it("reads a literal id, a local const, an object with a name and a template", () => {
    const { file, read } = project()
    const a = file(
      "workflows/a.js",
      tsc(`${sdk}exports.a = (0, workflows_sdk_1.createWorkflow)("wf-literal", function () {});
const ID = "wf-const";
exports.b = (0, workflows_sdk_1.createWorkflow)(ID, function () {});
exports.c = (0, workflows_sdk_1.createWorkflow)({ name: "wf-object" }, function () {});
exports.d = (0, workflows_sdk_1.createWorkflow)(\`wf-template\`, function () {});`)
    )

    const result = read()

    expect(result.unreadable).toEqual({})
    expect([...result.workflowFiles]).toEqual([
      ["wf-literal", a],
      ["wf-const", a],
      ["wf-object", a],
      ["wf-template", a],
    ])
    expect(result.scheduledWorkflows.size).toBe(0)
  })

  it("reads the id from a constant in another file", () => {
    const { file, read } = project()
    file("workflows/ids.js", tsc(`exports.WORKFLOW_ID = "wf-imported";`))
    const a = file(
      "workflows/a.js",
      tsc(`${sdk}const ids_1 = require("./ids");
exports.a = (0, workflows_sdk_1.createWorkflow)(ids_1.WORKFLOW_ID, function () {});`)
    )

    expect(read().workflowFiles.get("wf-imported")).toBe(a)
  })

  it("reads two workflows in one file, and the first definition of an id wins", () => {
    const { file, read } = project()
    const a = file(
      "workflows/a.js",
      tsc(`${sdk}exports.one = (0, workflows_sdk_1.createWorkflow)("one", function () {});
exports.two = (0, workflows_sdk_1.createWorkflow)("two", function () {});`)
    )
    file(
      "workflows/b.js",
      tsc(
        `${sdk}exports.one = (0, workflows_sdk_1.createWorkflow)("one", function () {});`
      )
    )

    const result = read()

    expect(result.workflowFiles.get("one")).toBe(a)
    expect(result.workflowFiles.get("two")).toBe(a)
  })

  it("notes scheduled workflows", () => {
    const { file, read } = project()
    file(
      "workflows/a.js",
      tsc(
        `${sdk}(0, workflows_sdk_1.createWorkflow)({ name: "nightly", schedule: "* * * * *" }, function () {});`
      )
    )

    expect(read().scheduledWorkflows).toEqual(new Set(["nightly"]))
  })

  it("can't read an id built with a substitution, and the file is a workflow factory", () => {
    const { file, read } = project()
    const factory = file(
      "workflows/factory.js",
      tsc(`${sdk}const name = process.env.NAME;
exports.make = () => (0, workflows_sdk_1.createWorkflow)(\`wf-\${name}\`, function () {});`)
    )
    const viaParameter = file(
      "workflows/param.js",
      tsc(
        `${sdk}exports.make = (id) => (0, workflows_sdk_1.createWorkflow)(id, function () {});`
      )
    )

    const result = read()

    expect(result.unreadable[factory]).toBe(
      "workflow: can't read the id of a createWorkflow call"
    )
    expect(result.unreadable[viaParameter]).toBeDefined()
    expect(result.workflowFiles.size).toBe(0)
  })

  it("skips test files and folders", () => {
    const { file, read } = project()
    file(
      "workflows/__tests__/a.js",
      tsc(
        `${sdk}(0, workflows_sdk_1.createWorkflow)("in-tests", function () {});`
      )
    )
    file(
      "workflows/a.spec.js",
      tsc(
        `${sdk}(0, workflows_sdk_1.createWorkflow)("in-spec", function () {});`
      )
    )

    expect(read().workflowFiles.size).toBe(0)
  })

  it("notes files with a defineFileConfig call", () => {
    const { file, read } = project()
    const a = file(
      "workflows/a.js",
      tsc(`${sdk}const utils_1 = require("@medusajs/framework/utils");
(0, utils_1.defineFileConfig)({});
exports.a = (0, workflows_sdk_1.createWorkflow)("configured", function () {});`)
    )

    const result = read()

    expect(result.fileConfigured.has(a)).toBe(true)
    expect(result.workflowFiles.get("configured")).toBe(a)
  })

  it("reads swc output", () => {
    const { file, read } = project()
    const a = file(
      "workflows/a.js",
      `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
Object.defineProperty(exports, "myWorkflow", { enumerable: true, get: function() { return myWorkflow; } });
const _workflowssdk = require("@medusajs/framework/workflows-sdk");
const myWorkflow = (0, _workflowssdk.createWorkflow)("swc-workflow", function() {});
`
    )

    expect(read().workflowFiles.get("swc-workflow")).toBe(a)
  })
})

describe("readResources: hooks", () => {
  const sdk = `const workflows_sdk_1 = require("@medusajs/framework/workflows-sdk");\n`
  const workflows = (file: ReturnType<typeof project>["file"]) =>
    file(
      "workflows/create-thing.js",
      tsc(
        `${sdk}exports.createThingWorkflow = (0, workflows_sdk_1.createWorkflow)("create-thing", function () {});`
      )
    )

  it("ties a hook on a workflow imported by its exported name", () => {
    const { file, read } = project()
    workflows(file)
    const hooks = file(
      "workflows/hooks.js",
      tsc(`const flows_1 = require("./create-thing");
flows_1.createThingWorkflow.hooks.thingCreated(async () => {});
flows_1.createThingWorkflow.hooks.thingCreated(async () => {});`)
    )

    const result = read()

    expect(result.unreadable).toEqual({})
    expect(result.hookRegistrations).toEqual([
      { workflowId: "create-thing", file: hooks },
    ])
  })

  it("ties a hook on a renamed import", () => {
    const { file, read } = project()
    workflows(file)
    const hooks = file(
      "workflows/hooks.js",
      tsc(`const { createThingWorkflow: renamed } = require("./create-thing");
renamed.hooks.thingCreated(async () => {});`)
    )

    expect(read().hookRegistrations).toEqual([
      { workflowId: "create-thing", file: hooks },
    ])
  })

  it("ties a hook through a local alias", () => {
    const { file, read } = project()
    workflows(file)
    const hooks = file(
      "workflows/hooks.js",
      tsc(`const flows_1 = require("./create-thing");
const target = flows_1.createThingWorkflow;
target.hooks.thingCreated(async () => {});`)
    )

    expect(read().hookRegistrations).toEqual([
      { workflowId: "create-thing", file: hooks },
    ])
  })

  it("ties a hook in the file that defines the workflow", () => {
    const { file, read } = project()
    const own = file(
      "workflows/own.js",
      tsc(`${sdk}const ownWorkflow = (0, workflows_sdk_1.createWorkflow)("own", function () {});
ownWorkflow.hooks.done(async () => {});`)
    )

    expect(read().hookRegistrations).toEqual([{ workflowId: "own", file: own }])
  })

  it("can't tie a hook on a workflow it doesn't know", () => {
    const { file, read } = project()
    workflows(file)
    const hooks = file(
      "workflows/hooks.js",
      tsc(`const flows_1 = require("./create-thing");
flows_1.createThingWorkflow.hooks.thingCreated(async () => {});
somewhere.unknownWorkflow.hooks.other(async () => {});`)
    )

    const result = read()

    expect(result.unreadable[hooks]).toBe(
      "hook: can't tell which workflow 'unknownWorkflow' is"
    )
    // What the file registers is dropped with it: it loads at boot
    expect(result.hookRegistrations).toEqual([])
  })

  it("can't tie a hook on a name two workflows share", () => {
    const { file, read } = project()
    file(
      "workflows/a.js",
      tsc(
        `${sdk}exports.same = (0, workflows_sdk_1.createWorkflow)("a", function () {});`
      )
    )
    file(
      "workflows/b.js",
      tsc(
        `${sdk}exports.same = (0, workflows_sdk_1.createWorkflow)("b", function () {});`
      )
    )
    const hooks = file(
      "workflows/hooks.js",
      tsc(`const a_1 = require("./a");\na_1.same.hooks.x(async () => {});`)
    )

    expect(read().unreadable[hooks]).toContain("more than one workflow")
  })
})

describe("readResources: workflow factories", () => {
  const factory = (file: ReturnType<typeof project>["file"]) =>
    file(
      "workflows/factory.js",
      tsc(`const workflows_sdk_1 = require("@medusajs/framework/workflows-sdk");
exports.make = (id) => (0, workflows_sdk_1.createWorkflow)(id, function () {});`)
    )

  it("can't read a route or subscriber that imports a workflow factory", () => {
    const { file, read } = project()
    factory(file)
    const route = file(
      "api/a/route.js",
      tsc(`const factory_1 = require("../../workflows/factory");
exports.GET = async () => {};`)
    )
    const subscriber = file(
      "subscribers/a.js",
      tsc(`const factory_1 = require("../workflows/factory");
exports.default = async function handler() {};
exports.config = { event: "a" };`)
    )

    const result = read()

    const reason =
      "imports a file that creates workflows with ids only known at run time"
    expect(result.unreadable[route]).toContain(reason)
    expect(result.unreadable[subscriber]).toContain(reason)
    expect(result.routes[route]).toBeUndefined()
    expect(result.subscribers[subscriber]).toBeUndefined()
  })

  it("follows imports through other files, and cycles", () => {
    const { file, read } = project()
    factory(file)
    file("lib/a.js", tsc(`const b = require("./b");\nexports.a = 1;`))
    file(
      "lib/b.js",
      tsc(
        `const a = require("./a");\nconst f = require("../workflows/factory");`
      )
    )
    const route = file(
      "api/a/route.js",
      tsc(`const a = require("../../lib/a");\nexports.GET = async () => {};`)
    )
    const unrelated = file(
      "api/b/route.js",
      tsc(`exports.GET = async () => {};`)
    )

    const result = read()

    expect(result.unreadable[route]).toBeDefined()
    expect(result.routes[unrelated]).toEqual({ methods: ["GET"] })
  })
})

describe("readResources: subscribers", () => {
  it("reads a literal event, an array of events and a context", () => {
    const { file, read } = project()
    const single = file(
      "subscribers/single.js",
      tsc(`exports.default = default_1;
exports.config = { event: "order.placed" };
async function default_1({ event }) {}`)
    )
    const many = file(
      "subscribers/many.js",
      tsc(`exports.default = onThing;
exports.config = { event: ["a.created", "a.updated"], context: { subscriberId: "many", n: 2, on: true, nothing: null } };
async function onThing() {}`)
    )

    const result = read()

    expect(result.unreadable).toEqual({})
    expect(result.subscribers[single]).toEqual({
      config: { event: "order.placed" },
      handlerName: "default_1",
    })
    expect(result.subscribers[many]).toEqual({
      config: {
        event: ["a.created", "a.updated"],
        context: { subscriberId: "many", n: 2, on: true, nothing: null },
      },
      handlerName: "onThing",
    })
  })

  it("names a handler assigned to a variable after the variable", () => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      tsc(`const myHandler = async () => {};
exports.default = myHandler;
exports.config = { event: "a" };`)
    )

    expect(read().subscribers[subscriber]?.handlerName).toBe("myHandler")
  })

  it("reads an event constant from another file, and one from an object literal", () => {
    const { file, read } = project()
    file(
      "subscribers/_events.js",
      tsc(`exports.ORDER_PLACED = "order.placed";
exports.OrderEvents = { SHIPPED: "order.shipped" };`)
    )
    const constant = file(
      "subscribers/constant.js",
      tsc(`const events_1 = require("./_events");
exports.default = default_1;
exports.config = { event: events_1.ORDER_PLACED };
async function default_1() {}`)
    )
    const nested = file(
      "subscribers/nested.js",
      tsc(`const events_1 = require("./_events");
exports.default = default_1;
exports.config = { event: events_1.OrderEvents.SHIPPED };
async function default_1() {}`)
    )
    const local = file(
      "subscribers/local.js",
      tsc(`const Events = { PLACED: "order.placed" };
exports.default = default_1;
exports.config = { event: Events.PLACED };
async function default_1() {}`)
    )

    const result = read()

    expect(result.unreadable).toEqual({})
    expect(result.subscribers[constant].config).toEqual({
      event: "order.placed",
    })
    expect(result.subscribers[nested].config).toEqual({
      event: "order.shipped",
    })
    expect(result.subscribers[local].config).toEqual({ event: "order.placed" })
  })

  it("can't read a config that isn't written out", () => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      tsc(`const utils_1 = require("@medusajs/framework/utils");
exports.default = default_1;
exports.config = { event: utils_1.SomeEvents.CREATED };
async function default_1() {}`)
    )

    const result = read()

    expect(result.subscribers[subscriber]).toBeUndefined()
    expect(result.unreadable[subscriber]).toContain("config isn't written out")
  })

  it("can't tell the name of a handler assigned to the export directly", () => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      tsc(`exports.default = async function () {};
exports.config = { event: "a" };`)
    )

    expect(read().unreadable[subscriber]).toContain(
      "name of the default export"
    )
  })

  it("can't read a handler wrapped in a call", () => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      tsc(`exports.default = (0, wrap)(async () => {});
exports.config = { event: "a" };`)
    )

    expect(read().unreadable[subscriber]).toContain("default export")
  })

  it("skips index files, files without a config and ones with a non-function default", () => {
    const { file, read } = project()
    file(
      "subscribers/index.js",
      tsc(`exports.default = async () => {};\nexports.config = { event: "a" };`)
    )
    file(
      "subscribers/no-config.js",
      tsc(`exports.default = async function handler() {};`)
    )
    file(
      "subscribers/not-function.js",
      tsc(`exports.default = { a: 1 };\nexports.config = { event: "a" };`)
    )
    const configured = file(
      "subscribers/configured.js",
      tsc(`(0, utils_1.defineFileConfig)({});
exports.default = (0, wrap)(async () => {});
exports.config = { event: "a" };`)
    )

    const result = read()

    expect(result.subscribers).toEqual({})
    expect(result.unreadable).toEqual({})
    expect(result.fileConfigured.has(configured)).toBe(true)
  })

  it("reads swc output", () => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
_export(exports, {
    config: function() { return config; },
    default: function() { return handler; }
});
async function handler() {}
const config = { event: "swc.event" };
`
    )

    expect(read().subscribers[subscriber]).toEqual({
      config: { event: "swc.event" },
      handlerName: "handler",
    })
  })

  it.each([
    ["Object.assign", `Object.assign(config, { event: "b" });`],
    [
      "Object.defineProperty",
      `Object.defineProperty(config, "event", { value: "b" });`,
    ],
    ["a function", `function rename() { config.event = "b"; } rename();`],
    ["a method of its array", `config.event.push("b");`],
  ])("can't read a subscriber config changed through %s", (_, code) => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      tsc(`const config = { event: ["a"] };
${code}
exports.config = config;
exports.default = async function handler() {};`)
    )

    const result = read()

    expect(result.subscribers[subscriber]).toBeUndefined()
    expect(result.unreadable[subscriber]).toContain("config")
  })

  it("can't read a subscriber config whose object is mutated", () => {
    const { file, read } = project()
    const subscriber = file(
      "subscribers/a.js",
      tsc(`const config = { event: "a" };
config.event = "b";
exports.config = config;
exports.default = async function handler() {};`)
    )

    const result = read()

    expect(result.subscribers[subscriber]).toBeUndefined()
    expect(result.unreadable[subscriber]).toContain("config")
  })
})
