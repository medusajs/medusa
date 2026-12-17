exports.default = async function seedTheme({ container }) {
  const stores = container.resolve("store")
  await stores.createStores({
    name: "Theme fixture",
    metadata: { color: process.env.THEME_COLOR },
  })
}
