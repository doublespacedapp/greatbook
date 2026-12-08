import { firstRun } from './first-run'

// The dialog that shows a teacher how to install the app from the browser: which browser,
// then the steps for it, then done.
//
// The line that makes the offer is shell.install; these are the words behind it. The menu
// path is written out here rather than there.
export const install = {
  // The title of the dialog.
  title: 'Install Greatbook',
  // The line under the title when the browser was not recognized, above the list of
  // browsers.
  chooseBrowser: 'Choose your browser.',
  // How long this takes, so a teacher can judge before starting. The count is the same
  // for every guide below.
  howLong: (browser: string) => `Three steps in ${browser}.`,
  // Which step of how many, the same sentence the setup wizard says.
  step: firstRun.step,
  // The label at the foot of a guide, before the buttons naming the other browsers.
  usingSomethingElse: 'Another browser',

  // What a teacher would call the browser they are in.
  browser: {
    chrome: 'Chrome',
    edge: 'Edge',
  },

  // The steps themselves, keyed by what the teacher does rather than by their order, so
  // a guide can leave one out without renumbering the words.
  //
  // Each step is read beside its picture. The install icon at the end of the address bar
  // is the instruction and the browser's menu is the fallback, in that order; the menu
  // path differs between Chrome and Edge, so each has its own second step.
  steps: {
    // Step one in both guides: where the install icon is.
    findIcon: 'Find the small screen-shaped icon at the right end of the address bar.',
    // Step two in Chrome: the icon, then the menu path when there is no icon.
    clickInstallChrome:
      'Click it, then Install. If there is no icon, open the three-dot menu at the top right, then Install.',
    // Step two in Edge: the same, with Edge's menu path.
    clickInstallEdge:
      'Click it, then Install. If there is no icon, open the three-dot menu at the top right, then Apps.',
    // The last step in both guides: where the installed app is opened from afterwards.
    ownWindow: 'Greatbook opens in its own window. Open it from its icon from now on.',
  },
}
