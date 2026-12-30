import posthog from "posthog-js"

const DOCS_HOSTNAME = "docs.medusajs.com"
const TRACKED_SESSION_KEY = "ai_referral_session_id"

const AI_REFERRER_DOMAINS: Record<string, string> = {
  "chatgpt.com": "chatgpt",
  "chat.openai.com": "chatgpt",
  "claude.ai": "claude",
  "perplexity.ai": "perplexity",
  "gemini.google.com": "gemini",
  "copilot.microsoft.com": "copilot",
  "chat.mistral.ai": "mistral",
  "grok.com": "grok",
  "chat.deepseek.com": "deepseek",
}

const AI_UTM_SOURCES: Record<string, string> = {
  chatgpt: "chatgpt",
  openai: "chatgpt",
  claude: "claude",
  perplexity: "perplexity",
  gemini: "gemini",
  copilot: "copilot",
  mistral: "mistral",
  grok: "grok",
  deepseek: "deepseek",
}

const getSourceFromHostname = (hostname: string): string | undefined => {
  const domain = Object.keys(AI_REFERRER_DOMAINS).find(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
  )

  return domain ? AI_REFERRER_DOMAINS[domain] : undefined
}

export const getAiReferralSource = (
  referrer: string,
  search: string
): string | undefined => {
  const utmSource = new URLSearchParams(search)
    .get("utm_source")
    ?.trim()
    .toLowerCase()

  if (utmSource) {
    const source = Object.hasOwn(AI_UTM_SOURCES, utmSource)
      ? AI_UTM_SOURCES[utmSource]
      : getSourceFromHostname(utmSource)

    if (source) {
      return source
    }
  }

  try {
    return getSourceFromHostname(new URL(referrer).hostname)
  } catch {
    return undefined
  }
}

export const trackAiReferral = () => {
  if (window.location.hostname !== DOCS_HOSTNAME) {
    return
  }

  const aiSource = getAiReferralSource(
    document.referrer,
    window.location.search
  )
  if (!aiSource) {
    return
  }

  const sessionId = posthog.get_session_id()
  if (!sessionId) {
    return
  }

  try {
    if (localStorage.getItem(TRACKED_SESSION_KEY) === sessionId) {
      return
    }
    localStorage.setItem(TRACKED_SESSION_KEY, sessionId)
  } catch {
    // Without storage, repeat events in a session can't be prevented.
    return
  }

  posthog.capture("ai_referral_landed", {
    ai_source: aiSource,
    landing_path: window.location.pathname,
  })
}
