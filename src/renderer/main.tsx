import { createRoot } from 'react-dom/client'
import App from './App'
import { AppProvider } from './state'
import './styles/app.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <AppProvider>
    <App />
  </AppProvider>
)
