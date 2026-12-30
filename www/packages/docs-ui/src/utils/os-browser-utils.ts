export function getBrowser():
  | "Chrome"
  | "Safari"
  | "Firefox"
  | "Internet Explorer"
  | "Edge"
  | "unknown" {
  if (typeof navigator === "undefined") {
    return "unknown"
  }

  const userAgent = navigator.userAgent.toLowerCase()

  if (userAgent.indexOf("chrome") > -1) {
    return "Chrome"
  } else if (userAgent.indexOf("safari") > -1) {
    return "Safari"
  } else if (userAgent.indexOf("firefox") > -1) {
    return "Firefox"
  } else if (
    userAgent.indexOf("msie") > -1 ||
    userAgent.indexOf("trident") > -1
  ) {
    return "Internet Explorer"
  } else if (userAgent.indexOf("edge") > -1) {
    return "Edge"
  } else {
    return "unknown"
  }
}

export function getOsShortcut() {
  // Servers such as Node.js also define `navigator`, so check for the operating
  // systems that use Ctrl rather than for macOS.
  const usesCtrl =
    typeof navigator !== "undefined" &&
    /windows|linux|x11/i.test(navigator.userAgent)

  return usesCtrl ? "Ctrl" : "⌘"
}
