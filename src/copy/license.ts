// Buying the premium version, and every way a key can fail.
//
// One sentence per member of LicenseProblem, so a problem added later stops the switch
// in license-section from compiling rather than shipping wordless.
//
// No price and no number of computers anywhere in here. Both are settings in the shop,
// and a number written down here would go stale the first time either changed and could
// only be put right by shipping a new release.
//
// Three words, and they do different jobs.
//
// "The premium version" is the thing a teacher buys. "A premium feature" is one of the
// things it turns on -- so a switched-off control says it is a premium feature, and only
// the panel that sells it names the version. Getting that backwards produces the notice
// this app shipped for a while, where a control claimed to be part of a version rather
// than saying what it was.
//
// "Key" is what unlocks it, and "license" is not used at all: teachers do not buy
// licenses. The word survives in code, where a license is exactly what the shop calls the
// record it keeps, but it never reaches a screen.
export const license = {
  // The heading of the section in Settings.
  title: 'Premium version',

  // The line under the heading, before a key is redeemed: what the premium version does.
  //
  // Grows a clause as the premium version does. Keep it to one sentence.
  whatItIs: 'Keeps a copy of your gradebook in Google Drive, for use on any computer.',
  buy: 'Get the premium version',
  // The line under the buy button: buying produces a key, and the key goes in the field
  // below.
  keyComesByEmail: 'Buying gives you a key. Paste it below.',
  // The heading over the redeeming half of the section, under the buy button.
  alreadyBought: 'Have a key?',

  // Redeeming. The account is asked for first.
  signIn: 'Sign in with Google',
  // The line above the sign-in button, saying what the Google account is used for.
  whyAccount: 'Your key is tied to your Google account, and your copy is kept in its Google Drive.',
  signedInAs: (email: string) => `Signed in as ${email}.`,
  // The label of the field a key is pasted into.
  pasteKey: 'Key',
  pasteKeyHint: 'Paste your key here.',
  unlock: 'Unlock',
  checking: 'Checking your key…',

  // The line in Settings once a key is redeemed with an account. The account is named
  // because a teacher with a personal Google account and a school one needs to see which
  // of them holds the key.
  unlockedFor: (email: string) => `The premium version is on for ${email}.`,
  // The same line for a key redeemed without signing in, which has no account to name.
  unlockedHere: 'The premium version is on for this computer.',
  unlockedOn: (date: string) => `Unlocked ${date}.`,
  // Shown once a key is accepted, while the app reopens itself.
  reopenToFinish: 'Key accepted. Reopening…',
  reopenNow: 'Reopen now',

  // The button that hands this computer's use of the key back. The key is not canceled.
  remove: 'Remove key from this computer',
  // The line under that button.
  removeHint: 'Frees the key for another computer.',
  removed: 'Key removed from this computer.',

  // One entry per problem, shown as an alert above the key field. Each says what happened
  // and what to do.
  problem: {
    // The text pasted does not have the form of a key.
    unreadable: 'That is not a key. Copy the whole line.',
    // The shop has no record of the key.
    unknown: 'Key not recognized. Check for a missing character at either end.',
    // The shop has withdrawn the key.
    withdrawn: 'This key has been withdrawn. Get in touch if this is a mistake.',
    // The key is on as many computers as it allows. The limit is named only when the shop
    // reported it.
    allUsedUp: (limit: number | undefined) =>
      limit === undefined
        ? 'This key is in use on as many computers as it allows. Remove it from one, or get in touch.'
        : `This key is in use on ${String(limit)} computers, its limit. Remove it from one, or get in touch.`,
    // The key needs an account and nobody is signed in.
    notSignedIn: 'Sign in with Google first.',
    // The shop could not be reached to check the key.
    unreachable: 'Could not reach the shop to check your key. This needs the internet once.',
    notOffered: 'This copy of the app has nothing to buy.',
  },

  // The banner, once a license has gone a week without being checked. It counts the days
  // left and says what fixes it.
  needsChecking: {
    title: 'Your key needs checking',
    inDays: (days: number) =>
      days <= 1
        ? 'Connect to the internet today to keep the premium version.'
        : `Connect to the internet within ${String(days)} days to keep the premium version.`,
    // The sentence after the countdown, in the banner and in Settings.
    willReconnect: 'Checked automatically once you are online. Nothing is lost.',
  },

  // The title and body for a key that has gone two weeks without being checked.
  lapsed: {
    title: 'The premium version is off',
    body: 'Your key could not be checked for two weeks. Connect to the internet to turn it back on. No new purchase is needed.',
  },
}
