import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'
import './home.css'
import './dialog.css'
import './notebook.css'
import './thoughts.css'
import './markdown.css'
import './files.css'
import './editor.css'
import './coding.css'
import './pictures.css'
import './drops.css'
import './native.css'
import './usage.css'
import './providers.css'
import './responsive.css'
import './theme-dark.css' // last: it re-tints everything above

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
