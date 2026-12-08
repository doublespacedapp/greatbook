import { Toaster as Sonner, type ToasterProps } from 'sonner'

// Toasts sit at the bottom center, where the undo toast in the mockups lives.
// The theme is passed in by the app from its own preferences.
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      className="toaster group"
      position="bottom-center"
      closeButton={false}
      // Twice the library default of four seconds: most toasts here carry Undo, and four
      // seconds is short for reading the sentence and reaching the button.
      duration={8000}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
        } as React.CSSProperties
      }
      {...props}
    />
  )
}
