// Stands in for a middlewares file whose import fails on first use, e.g.
// because a package it requires isn't part of the bundle
throw new Error("middlewares file failed to load")
