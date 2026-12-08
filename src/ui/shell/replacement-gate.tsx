import { shell } from '@/copy'
import { useGradebookState } from '../app-context'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'

// A modal blocks every editing surface, including dialogs already open beneath it.
// Store guards also protect callbacks that began before the modal appeared.
export function ReplacementGate() {
  const pending = useGradebookState((state) => state.replacementPending)
  return (
    <Dialog open={pending}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => {
          event.preventDefault()
        }}
        onInteractOutside={(event) => {
          event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{shell.replacement.title}</DialogTitle>
          <DialogDescription>{shell.replacement.body}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  )
}
