// Which browser this is, for choosing wording only.
//
// One place, because two things now want the answer -- the line offering to install and
// the tutorial that shows how -- and two copies of user-agent sniffing would drift.
// Nothing in the app behaves differently based on this: what a browser can actually do is
// always asked of the browser, by trying for the thing itself. See fileStorageAvailable
// for the question that does decide behavior.
export type Browser = 'chrome' | 'edge' | 'safari' | 'firefox' | 'other'

// Whether this is a Mac, for choosing wording only -- the same rule the browser sniffing
// above follows, and the reason this sits beside it.
//
// Nothing behaves differently for it. Every key handler in the app already takes Ctrl and
// Command alike, and copy, cut and paste arrive as clipboard events rather than as chords,
// so a Mac has always worked. What it got wrong was what the app said: the hint panel over
// a cell promised "Ctrl+C" and named a Del key a Mac keyboard does not have.
//
// userAgentData where the browser offers it, because navigator.platform is deprecated and
// Chrome has been freezing what it reports. The user agent string is the fallback, and
// "Mac" appears in it on every Mac browser including the desktop app's webview.
export function onAMac(): boolean {
  if (typeof navigator === 'undefined') return false
  const hinted = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
  if (typeof hinted?.platform === 'string') return hinted.platform === 'macOS'
  return navigator.userAgent.includes('Mac')
}

export function whichBrowser(): Browser {
  if (typeof navigator === 'undefined') return 'other'
  const ua = navigator.userAgent
  // Edge before Chrome: it says both, and the desktop app's webview says Edge.
  if (ua.includes('Edg/')) return 'edge'
  if (ua.includes('Chrome')) return 'chrome'
  if (ua.includes('Firefox/')) return 'firefox'
  if (ua.includes('Safari') && !ua.includes('Chromium')) return 'safari'
  return 'other'
}
