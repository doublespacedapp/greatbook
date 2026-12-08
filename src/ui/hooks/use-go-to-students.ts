import { usePrefs } from '../app-context'

// What "Go to Setup" does on a tab that has no students to show: opens Setup on its
// Students panel. Setup remembers the panel last used, so switching the view alone lands
// on that one.
export function useGoToStudents(): () => void {
  const setView = usePrefs((p) => p.setView)
  const setSetupPanel = usePrefs((p) => p.setSetupPanel)
  return () => {
    setSetupPanel('students')
    setView('setup')
  }
}
