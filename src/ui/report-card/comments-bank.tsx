import { useState } from 'react'

import { common, reportCard } from '@/copy'
import { actions } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { useUndoToast } from '../hooks/use-undo-toast'
import { Button } from '../components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'

type Props = {
  // The comment currently in the box, offered for saving to the bank.
  current: string
  onInsert: (text: string) => void
}

// Reusable comments. Insert one into the box, or save the current one for next time.
export function CommentsBank({ current, onInsert }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const [open, setOpen] = useState(false)
  const templates = Object.values(gb.commentTemplates)
  const trimmed = current.trim()
  const alreadySaved = templates.some((t) => t.text === trimmed)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="xs">
          {reportCard.comments.title}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-2" align="start">
        {templates.length === 0 ? (
          <p className="text-muted-foreground px-2 py-3 text-sm">{reportCard.comments.none}</p>
        ) : (
          <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
            {templates.map((t) => (
              <li key={t.id} className="group hover:bg-muted flex items-start gap-1 rounded-lg">
                <button
                  type="button"
                  className="flex-1 px-2 py-1.5 text-left text-sm"
                  onClick={() => {
                    onInsert(t.text)
                    setOpen(false)
                  }}
                >
                  {t.text}
                </button>
                <button
                  type="button"
                  aria-label={reportCard.comments.removeFromBank}
                  className="text-muted-foreground hover:bg-background mt-1 mr-1 rounded-lg px-1.5 text-xs"
                  onClick={() => {
                    commit((d, at) => {
                      actions.removeCommentTemplate(d, t.id, at)
                    })
                    undoToast(reportCard.comments.removedFromBank)
                  }}
                >
                  {common.remove}
                </button>
              </li>
            ))}
          </ul>
        )}
        {trimmed !== '' && !alreadySaved && (
          <div className="mt-2 border-t pt-2">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                commit((d, at) => {
                  actions.upsertCommentTemplate(d, { text: trimmed, tags: [] }, at)
                })
              }}
            >
              {reportCard.comments.save}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
