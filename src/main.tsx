import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from '@/ui/app'
import { registerServiceWorker } from '@/update'

import './index.css'

// Registered here and asked to look for a new build elsewhere, on a timer. What it
// finds is offered rather than applied: see src/update/browser.ts.
registerServiceWorker()

const container = document.getElementById('root')
if (container === null) {
  throw new Error('Root element #root not found')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
