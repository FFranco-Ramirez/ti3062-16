
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import AdminUsers from './pages/AdminUsers'

const rootElement = document.getElementById('root')

if (!rootElement) {
    throw new Error('No se encontró el elemento root')
}

createRoot(rootElement).render(
    <StrictMode>
        <AdminUsers />
    </StrictMode>,
)
