import { createRoot } from 'react-dom/client'
import App from './App'
import { AppProvider } from './state'
import { applyAccentColor, getSavedAccent } from './theme'
import './styles/app.css'

applyAccentColor(getSavedAccent())

createRoot(document.getElementById('root') as HTMLElement).render(
  <AppProvider>
    <App />
  </AppProvider>
)
