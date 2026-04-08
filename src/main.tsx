import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import AppLayout from './app/layout/AppLayout'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppLayout />
  </StrictMode>
)
