const { stylesheet } = require("fixture-theme")
const { transform } = require("fixture-css")

exports.GET = async function GET(req, res) {
  const [store] = await req.scope.resolve("store").listStores({
    name: "Theme fixture",
  })
  const css = stylesheet.replace("var(--theme-color)", store.metadata.color)
  const { code } = transform({
    filename: "theme.css",
    code: Buffer.from(css),
    minify: true,
  })
  res.type("css").send(code.toString())
}
