import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import AppLayout from './app/layout/AppLayout'
import { MiniPlayerApp } from './features/player/components/MiniPlayerApp'
import { ensureLocalProviderRegistered } from './providers/local/register-local-provider'
import './index.css'

const isMini = new URLSearchParams(window.location.search).get('mini') === '1'

if (isMini) {
  document.body.classList.add('mini-player')
} else {
  ensureLocalProviderRegistered()
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isMini ? <MiniPlayerApp /> : <AppLayout />}
  </StrictMode>
)
