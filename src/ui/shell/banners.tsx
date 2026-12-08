import { useDestinations } from '../app-context'
import { BackupReminder } from './backup-reminder'
import { InstallBanner } from './install-banner'
import { KeptOnlyHereBanner } from './kept-only-here'
import { LicenseCheckingBanner } from './license-checking-banner'
import { NotCurrentBanner } from './not-current-banner'
import { TwoCopiesBanner } from './two-copies'
import { UpdateBanner } from './update-banner'
import { useBackupNotice } from './use-backup-notice'
import { useInstallOffer } from './use-install-offer'
import { useKeptOnlyHere } from './use-kept-only-here'
import { useLicenseChecking } from './use-license-checking'
import { useNotCurrent } from './use-not-current'
import { useUpdateNotice } from './use-update-notice'

// Data warnings stay visible while updates have their own dialog.
export function Banners() {
  const disagreement = useDestinations((s) => s.disagreement)
  const notCurrent = useNotCurrent()
  const keptOnlyHere = useKeptOnlyHere()
  const backup = useBackupNotice()
  const licenseChecking = useLicenseChecking()
  const install = useInstallOffer()
  const update = useUpdateNotice()

  const banner = (() => {
    if (disagreement !== undefined) return <TwoCopiesBanner disagreement={disagreement} />
    if (notCurrent !== undefined) return <NotCurrentBanner notice={notCurrent} />
    if (keptOnlyHere !== undefined) return <KeptOnlyHereBanner notice={keptOnlyHere} />
    if (backup !== undefined) return <BackupReminder notice={backup} />
    if (licenseChecking !== undefined) return <LicenseCheckingBanner standing={licenseChecking} />
    if (install !== undefined) return <InstallBanner state={install} />
    return null
  })()
  return (
    <>
      {banner}
      {update !== undefined && <UpdateBanner offer={update} />}
    </>
  )
}
