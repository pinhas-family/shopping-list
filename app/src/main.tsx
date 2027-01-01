import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { registerAppUpdate } from './features/offline-sync/app-update'
import './shared/styles.css'

// Published updates reach the open/resumed app by themselves.
registerAppUpdate()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
