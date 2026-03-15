import { BrowserRouter, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom'
import { useUserStore } from './store/userStore'
import { useEffect } from 'react'
import { sessionApi } from './services/api'
import HomePage from './pages/HomePage'
import ProductPage from './pages/ProductPage'
import CheckoutPage from './pages/CheckoutPage'
import ConfirmationPage from './pages/ConfirmationPage'
import AdminPage from './pages/AdminPage'
import AccountPage from './pages/AccountPage'
import ArchitecturePage from './pages/ArchitecturePage'

function Header() {
  const loc = useLocation()
  const nav = useNavigate()
  const { user, clearUser } = useUserStore()
  const links = [
    { to: '/', label: 'Deals' },
    { to: '/architecture', label: 'How It Works' },
    { to: '/admin', label: 'Admin' },
  ]
  return (
    <header className="sticky top-0 z-50 bg-white border-b border-gray-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-7 h-7 bg-brand-500 rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z"/>
              </svg>
            </div>
            <span className="font-display text-lg font-bold text-gray-900">FlashDrop</span>
            <span className="hidden sm:block text-xs font-mono text-gray-400 ml-1">v2.0</span>
          </Link>
          <nav className="hidden md:flex items-center gap-1">
            {links.map(l => (
              <Link key={l.to} to={l.to} className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${loc.pathname === l.to ? 'bg-brand-50 text-brand-600' : 'text-gray-600 hover:bg-gray-50'}`}>{l.label}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <button onClick={() => nav('/account')} className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors">
                  <div className="w-6 h-6 rounded-full bg-brand-100 flex items-center justify-center">
                    <span className="text-xs font-bold text-brand-600">{user.name[0].toUpperCase()}</span>
                  </div>
                  <span className="text-sm font-medium text-gray-700 hidden sm:block">{user.name.split(' ')[0]}</span>
                </button>
                <button onClick={clearUser} className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1 rounded">Sign out</button>
              </>
            ) : (
              <Link to="/account" className="btn-primary py-2 px-4 text-sm">Sign In</Link>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

export default function App() {
  useEffect(() => {
    sessionApi.start().then(r => {
      console.log('Session started:', r)
    }).catch(e => console.log('Session error:', e))
  }, [])

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/product/:id" element={<ProductPage />} />
            <Route path="/checkout/:productId" element={<CheckoutPage />} />
            <Route path="/confirmation/:orderId" element={<ConfirmationPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/architecture" element={<ArchitecturePage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
