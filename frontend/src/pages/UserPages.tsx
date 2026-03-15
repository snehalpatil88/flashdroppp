// CheckoutPage
import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { productsApi, queueApi, purchaseApi, usersApi } from '../services/api'
import { useUserStore } from '../store/userStore'
import { useCountdown } from '../hooks/useCountdown'

function genKey() { return `${Date.now()}-${Math.random().toString(36).slice(2)}` }

export function CheckoutPage() {
  const { productId } = useParams<{ productId: string }>()
  const nav = useNavigate()
  const { user } = useUserStore()
  const [product, setProduct] = useState<any>(null)
  const [reservation, setReservation] = useState<any>(null)
  const [queueInfo, setQueueInfo] = useState<any>(null)
  const [step, setStep] = useState<'details'|'payment'|'processing'>('details')
  const [address, setAddress] = useState('')
  const [pm, setPm] = useState('UPI')
  const [upiId, setUpiId] = useState('')
  const [card, setCard] = useState('4111 1111 1111 1111')
  const [expiry, setExpiry] = useState('12/26')
  const [cvv, setCvv] = useState('123')
  const [err, setErr] = useState('')
  const [iKey] = useState(genKey)
  const [loading, setLoading] = useState(true)

  const { m, s, total } = useCountdown(reservation?.expiresAt ?? null)
  const secs = m * 60 + s
  const urgent = secs > 0 && secs <= 20

  useEffect(() => {
    if (!user) { nav('/account'); return }
    if (!productId) return

    const init = async () => {
      try {
        // Load product
        const p = await productsApi.get(productId)
        setProduct(p)

        // Load queue status
        const q = await queueApi.getStatus(user.id, productId)
        setQueueInfo(q)

        if (q.phase !== 'CHECKOUT') {
          // Not at checkout yet - go back to product page
          nav(`/product/${productId}`)
          return
        }

        if (!q.reservation) {
          nav(`/product/${productId}`)
          return
        }

        setReservation(q.reservation)
        setAddress(user.address ?? '')
      } catch {
        nav('/')
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [productId, user?.id])

  // Redirect when reservation expires
  useEffect(() => {
    if (reservation && total === 0 && !loading) {
      nav(`/product/${productId}`)
    }
  }, [total])

  const handleConfirm = async () => {
    if (!user || !productId || !reservation) return
    if (!address.trim()) { setErr('Please enter your delivery address'); return }
    if (pm === 'UPI' && !upiId.trim()) { setErr('Please enter your UPI ID'); return }

    setStep('processing')
    setErr('')

    try {
      // Simulate 1s payment processing delay
      await new Promise(r => setTimeout(r, 1200))

      const result = await purchaseApi.confirm({
        userId: user.id,
        productId,
        reservationId: reservation.id,
        address,
        paymentMethod: pm === 'UPI' ? `UPI: ${upiId}` : pm === 'Card' ? `Card ending ${card.slice(-4)}` : pm,
        idempotencyKey: iKey,
      })

      // Pass order data via location state
      nav(`/confirmation/${result.orderId}`, { state: { order: result.order } })
    } catch (e: any) {
      setErr(e.response?.data?.message ?? e.response?.data?.error ?? 'Payment failed. Please try again.')
      setStep('payment')
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <div className="w-10 h-10 border-[3px] border-brand-500 border-t-transparent rounded-full animate-spin"/>
        <p className="text-gray-500 text-sm">Loading checkout...</p>
      </div>
    )
  }

  if (!product) return null

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      {/* Header with timer */}
      <div className="flex items-center justify-between mb-6">
        <Link to={`/product/${productId}`} className="text-gray-500 hover:text-gray-800 text-sm flex items-center gap-1.5">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
          Back to Product
        </Link>
        <h1 className="font-display text-xl font-bold text-gray-900">Checkout</h1>
        {reservation && (
          <div className={`flex items-center gap-2 font-mono text-sm font-bold px-3 py-1.5 rounded-lg ${urgent ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-green-100 text-green-700'}`}>
            <div className={`w-2 h-2 rounded-full ${urgent ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`}/>
            {String(m).padStart(2,'0')}:{String(s).padStart(2,'0')}
          </div>
        )}
      </div>

      {/* Step indicators */}
      <div className="flex items-center gap-2 mb-6">
        {['Details','Payment','Processing'].map((label, i) => {
          const stepNames = ['details','payment','processing']
          const currentIdx = stepNames.indexOf(step)
          const isActive = currentIdx === i
          const isDone = currentIdx > i
          return (
            <div key={label} className="flex items-center gap-2 flex-1">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${isActive ? 'bg-brand-500 text-white' : isDone ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-500'}`}>
                {isDone ? '✓' : i + 1}
              </div>
              <span className="text-xs text-gray-500 hidden sm:block">{label}</span>
              {i < 2 && <div className="flex-1 h-px bg-gray-200"/>}
            </div>
          )
        })}
      </div>

      {/* Urgent warning */}
      {urgent && step !== 'processing' && (
        <motion.div initial={{ opacity:0, y:-8 }} animate={{ opacity:1, y:0 }}
          className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4 flex items-center gap-2">
          <span className="text-red-500 text-lg">⚠</span>
          <p className="text-red-600 text-sm font-semibold">Only {secs} seconds left! Complete your payment now or lose your spot.</p>
        </motion.div>
      )}

      {/* Order summary card */}
      <div className="card p-4 mb-5 flex gap-4 items-center">
        <img src={product.imageUrl} alt={product.name}
          className="w-16 h-16 object-cover rounded-xl shrink-0"
          onError={(e:any) => { e.target.src = `https://placehold.co/64x64?text=${product.brand}` }}
        />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-gray-500">{product.brand} · {product.category}</p>
          <p className="font-semibold text-gray-900 text-sm leading-tight truncate">{product.name}</p>
          <p className="font-display text-2xl font-bold text-gray-900 mt-1">₹{product.price?.toLocaleString('en-IN')}</p>
        </div>
        {queueInfo && (
          <div className="text-right shrink-0">
            <p className="text-xs text-gray-400 font-mono">Queue #{queueInfo.originalPosition}</p>
            <p className="text-xs text-green-600 font-semibold mt-1">Reserved ✓</p>
          </div>
        )}
      </div>

      {/* STEP 1: Delivery Details */}
      {step === 'details' && (
        <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} className="space-y-4">
          <div className="card p-5">
            <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <span className="w-6 h-6 bg-brand-100 text-brand-600 rounded-full flex items-center justify-center text-xs font-bold">1</span>
              Delivery Details
            </h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">Delivering to</label>
                <input className="input-field bg-gray-100 cursor-not-allowed" value={user?.name ?? ''} readOnly/>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">Delivery Address *</label>
                <textarea
                  className="input-field resize-none"
                  rows={3}
                  placeholder="House/Flat No, Street, Area, City, PIN Code"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                />
              </div>
            </div>
          </div>
          {err && <p className="text-red-500 text-sm bg-red-50 rounded-xl p-3">{err}</p>}
          <button
            onClick={() => { if (!address.trim()) { setErr('Delivery address is required'); return }; setErr(''); setStep('payment') }}
            className="btn-primary w-full py-4 text-base"
          >
            Continue to Payment →
          </button>
        </motion.div>
      )}

      {/* STEP 2: Payment */}
      {step === 'payment' && (
        <motion.div initial={{ opacity:0, x:10 }} animate={{ opacity:1, x:0 }} className="space-y-4">
          <div className="card p-5">
            <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <span className="w-6 h-6 bg-brand-100 text-brand-600 rounded-full flex items-center justify-center text-xs font-bold">2</span>
              Payment Method
            </h2>

            {/* Payment method tabs */}
            <div className="flex gap-2 mb-5 p-1 bg-gray-100 rounded-xl">
              {['UPI','Card','NetBanking','COD'].map(p => (
                <button key={p} onClick={() => setPm(p)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${pm === p ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                  {p}
                </button>
              ))}
            </div>

            {pm === 'UPI' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">UPI ID</label>
                  <input className="input-field font-mono" placeholder="yourname@paytm or 9876543210@upi" value={upiId} onChange={e => setUpiId(e.target.value)}/>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {['@paytm','@gpay','@phonepe','@okaxis'].map(s => (
                    <button key={s} onClick={() => setUpiId(prev => prev.split('@')[0] + s)}
                      className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-600 px-2 py-1 rounded-lg transition-colors">{s}</button>
                  ))}
                </div>
              </div>
            )}

            {pm === 'Card' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">Card Number</label>
                  <input className="input-field font-mono" value={card} onChange={e => setCard(e.target.value)} maxLength={19} placeholder="1234 5678 9012 3456"/>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">Expiry Date</label>
                    <input className="input-field font-mono" value={expiry} onChange={e => setExpiry(e.target.value)} placeholder="MM/YY"/>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">CVV</label>
                    <input className="input-field font-mono" value={cvv} onChange={e => setCvv(e.target.value)} maxLength={4} placeholder="123"/>
                  </div>
                </div>
                <p className="text-xs text-gray-400">Demo: any values work. Use 4111 1111 1111 1111 for test.</p>
              </div>
            )}

            {pm === 'NetBanking' && (
              <div className="bg-blue-50 rounded-xl p-4">
                <p className="text-sm text-blue-700 font-medium">Net Banking (Demo)</p>
                <p className="text-xs text-blue-600 mt-1">In production, you'd be redirected to your bank. Click Pay to simulate success.</p>
              </div>
            )}

            {pm === 'COD' && (
              <div className="bg-amber-50 rounded-xl p-4">
                <p className="text-sm text-amber-700 font-medium">Cash on Delivery</p>
                <p className="text-xs text-amber-600 mt-1">Pay ₹{product.price?.toLocaleString('en-IN')} when your order arrives.</p>
              </div>
            )}
          </div>

          {err && <p className="text-red-500 text-sm bg-red-50 rounded-xl p-3">{err}</p>}

          <div className="card p-4 bg-gray-50">
            <div className="flex justify-between text-sm font-medium">
              <span className="text-gray-600">Product</span>
              <span>₹{product.price?.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-sm mt-1">
              <span className="text-gray-600">Delivery</span>
              <span className="text-green-600">FREE</span>
            </div>
            <div className="flex justify-between text-base font-bold mt-2 pt-2 border-t border-gray-200">
              <span>Total</span>
              <span>₹{product.price?.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <button onClick={handleConfirm} className="btn-primary w-full py-4 text-base">
            Pay ₹{product.price?.toLocaleString('en-IN')} Securely →
          </button>
          <button onClick={() => setStep('details')} className="w-full text-sm text-gray-500 hover:text-gray-700 py-2 transition-colors">
            ← Back to Details
          </button>
        </motion.div>
      )}

      {/* STEP 3: Processing */}
      {step === 'processing' && (
        <motion.div initial={{ scale:0.95, opacity:0 }} animate={{ scale:1, opacity:1 }} className="card p-12 text-center">
          <div className="relative w-16 h-16 mx-auto mb-6">
            <div className="w-16 h-16 border-[3px] border-brand-500 border-t-transparent rounded-full animate-spin"/>
            <div className="absolute inset-2 w-12 h-12 border-[3px] border-gray-200 border-b-transparent rounded-full animate-spin" style={{ animationDirection:'reverse', animationDuration:'0.6s' }}/>
          </div>
          <h3 className="font-semibold text-gray-900 text-lg mb-1">Processing Payment</h3>
          <p className="text-sm text-gray-500">Securing your order... Please don't close this page.</p>
          <div className="mt-4 flex justify-center gap-1">
            {[0,1,2].map(i => <div key={i} className="w-2 h-2 bg-brand-400 rounded-full animate-bounce" style={{ animationDelay:`${i*0.15}s` }}/>)}
          </div>
        </motion.div>
      )}
    </div>
  )
}

// ConfirmationPage - FIXED to use useLocation properly
export function ConfirmationPage() {
  const { orderId } = useParams()
  const location = useLocation()
  const nav = useNavigate()
  const order = location.state?.order

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <motion.div initial={{ scale:0.9, opacity:0 }} animate={{ scale:1, opacity:1 }} transition={{ type:'spring', stiffness:150 }} className="text-center">

        {/* Success animation */}
        <motion.div initial={{ scale:0 }} animate={{ scale:1 }} transition={{ delay:0.2, type:'spring', stiffness:200 }}
          className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 relative">
          <svg className="w-12 h-12 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7"/>
          </svg>
          <motion.div initial={{ scale:0.5, opacity:1 }} animate={{ scale:2, opacity:0 }} transition={{ delay:0.4, duration:0.8 }}
            className="absolute inset-0 rounded-full border-4 border-green-400"/>
        </motion.div>

        <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }} transition={{ delay:0.3 }}>
          <h1 className="font-display text-3xl font-bold text-gray-900 mb-2">Order Confirmed! 🎉</h1>
          <p className="text-gray-500 text-sm mb-6">Your payment was successful and your order is placed.</p>
        </motion.div>

        {/* Order details card */}
        <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }} transition={{ delay:0.4 }}
          className="card p-5 text-left mb-6">

          {order?.product && (
            <div className="flex gap-4 mb-4 pb-4 border-b border-gray-100">
              <img src={order.product.imageUrl} alt={order.product.name}
                className="w-16 h-16 object-cover rounded-xl shrink-0"
                onError={(e:any) => { e.target.src = 'https://placehold.co/64x64?text=Product' }}
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500 font-medium">{order.product.brand}</p>
                <p className="font-semibold text-gray-900 text-sm leading-tight">{order.product.name}</p>
                <p className="font-display text-xl font-bold text-gray-900 mt-1">
                  ₹{order.price?.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Order ID</span>
              <span className="font-mono text-gray-700 text-xs">{orderId?.slice(0,16)}...</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Status</span>
              <span className="text-green-600 font-semibold flex items-center gap-1">✅ Confirmed</span>
            </div>
            {order?.paymentMethod && (
              <div className="flex justify-between">
                <span className="text-gray-500">Payment</span>
                <span className="text-gray-700">{order.paymentMethod}</span>
              </div>
            )}
            {order?.estimatedDelivery && (
              <div className="flex justify-between">
                <span className="text-gray-500">Delivery by</span>
                <span className="font-semibold text-brand-600">{order.estimatedDelivery}</span>
              </div>
            )}
            {order?.address && (
              <div className="flex justify-between gap-4">
                <span className="text-gray-500 shrink-0">Ship to</span>
                <span className="text-gray-700 text-right text-xs leading-relaxed">{order.address}</span>
              </div>
            )}
          </div>
        </motion.div>

        <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} transition={{ delay:0.5 }} className="space-y-3">
          <Link to="/" className="btn-primary block text-center py-3.5">Browse More Deals →</Link>
          <Link to="/admin" className="btn-secondary block text-center py-3">View Admin Dashboard</Link>
        </motion.div>
      </motion.div>
    </div>
  )
}

// AccountPage
export function AccountPage() {
  const { user, setUser } = useUserStore()
  const nav = useNavigate()
  const [form, setForm] = useState({ name:'', email:'', phone:'', city:'', address:'' })
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')

  const register = async () => {
    if (!form.name || !form.email) { setErr('Name and email are required'); return }
    setLoading(true)
    try { const d = await usersApi.register(form); setUser(d.user); nav('/') }
    catch (e:any) { setErr(e.response?.data?.error ?? 'Registration failed') }
    finally { setLoading(false) }
  }

  if (user) return (
    <div className="max-w-lg mx-auto px-4 py-8">
      <div className="card p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-14 h-14 bg-brand-100 rounded-full flex items-center justify-center">
            <span className="font-display text-2xl font-bold text-brand-600">{user.name[0].toUpperCase()}</span>
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-gray-900">{user.name}</h2>
            <p className="text-sm text-gray-500">{user.email}</p>
            {user.city && <p className="text-xs text-gray-400 mt-0.5">📍 {user.city}</p>}
          </div>
        </div>
        <div className="space-y-2 text-sm border-t border-gray-100 pt-4">
          {user.phone && <div className="flex justify-between"><span className="text-gray-500">Phone</span><span>{user.phone}</span></div>}
          {user.address && <div className="flex justify-between gap-4"><span className="text-gray-500 shrink-0">Address</span><span className="text-right text-xs">{user.address}</span></div>}
          <div className="flex justify-between"><span className="text-gray-500">Orders placed</span><span className="font-semibold text-green-600">{user.purchaseHistory.length}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Member since</span><span>{new Date(user.createdAt).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}</span></div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="max-w-md mx-auto px-4 py-8">
      <div className="card p-6">
        <h1 className="font-display text-2xl font-bold text-gray-900 mb-1">Sign In / Register</h1>
        <p className="text-sm text-gray-500 mb-5">Create an account to join flash sale waitlists and buy products.</p>
        <div className="space-y-3">
          {[
            {k:'name', label:'Full Name *', type:'text', placeholder:'Priya Sharma'},
            {k:'email', label:'Email Address *', type:'email', placeholder:'priya@gmail.com'},
            {k:'phone', label:'Phone Number', type:'tel', placeholder:'9876543210'},
            {k:'city', label:'City', type:'text', placeholder:'Mumbai, Delhi, Bangalore...'},
            {k:'address', label:'Delivery Address', type:'text', placeholder:'Flat 4B, XYZ Street, Mumbai - 400001'},
          ].map(f => (
            <div key={f.k}>
              <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-1">{f.label}</label>
              <input className="input-field" type={f.type} placeholder={f.placeholder}
                value={(form as any)[f.k]} onChange={e => setForm(p => ({...p,[f.k]:e.target.value}))}/>
            </div>
          ))}
          {err && <p className="text-red-500 text-sm bg-red-50 rounded-xl p-2.5">{err}</p>}
          <button onClick={register} disabled={loading} className="btn-primary w-full py-3.5 text-base">
            {loading ? 'Creating account...' : 'Create Account & Start Shopping'}
          </button>
        </div>
        <p className="text-xs text-gray-400 text-center mt-4">
          Already registered? Use the same email to sign back in automatically.
        </p>
      </div>
    </div>
  )
}
