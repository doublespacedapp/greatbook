import { toast } from 'sonner'

import { common } from '@/copy'

import { useStores } from '../app-context'

// Destructive actions do not ask first. They happen, and the toast offers Undo.
export function useUndoToast(): (message: string) => void {
  const { gradebook } = useStores()
  return (message) => {
    toast(message, {
      action: {
        label: common.undo,
        onClick: () => {
          gradebook.getState().undo()
        },
      },
    })
  }
}
