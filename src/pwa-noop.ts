// Stands in for the service worker registration where there is no service worker.
//
// The desktop app already has its files on the machine, so there is nothing to cache
// against a lost network and nothing for a worker to fetch. Aliasing the registration to
// this keeps that a fact about the build rather than a branch inside the code that calls
// it, which should not have to know which shell it is running in.
//
// The signature has to match the real registerSW rather than only the part that is used,
// because the desktop build type-checks against this file: an option the browser passes
// and this does not declare is an error in a build that has no service worker at all.
// The callbacks are declared and never called, which is the honest description -- in the
// desktop app there is no worker to need refreshing and none to report registering.
type RegisterSWOptions = {
  immediate?: boolean
  onNeedReload?: () => void
  onNeedRefresh?: () => void
  onOfflineReady?: () => void
  onRegisteredSW?: (
    swScriptUrl: string,
    registration: ServiceWorkerRegistration | undefined,
  ) => void
  onRegisterError?: (error: unknown) => void
}

export const registerSW: (options?: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void> =
  () => () =>
    Promise.resolve()
