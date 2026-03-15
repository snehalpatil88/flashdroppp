import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { adminApi } from '../services/api'
import { useUserStore } from '../store/userStore'
import { useNavigate } from 'react-router-dom'

type Tab = 'overview' | 'integrity' | 'incident' | 'chaos'

export default function AdminPage() {
  const { user } = useUserStore()
  const nav = useNavigate()
  const [data, setData] = useState<any>(null)
  const [history, setHistory] = useState<any[]>([])
  const [tab, setTab] = useState<Tab>('overview')
  const [seedCounts, setSeedCounts] = useState<Record<string,number>>({})
  const [seedLoading, setSeedLoading] = useState<Record<string,boolean>>({})
  const [msg, setMsg] = useState('')
  const [selectedPid, setSelectedPid] = useState('')
  const [incident, setIncident] = useState<any>(null)
  const [integrity, setIntegrity] = useState<any>(null)
  const [chaosCount, setChaosCount] = useState(100)
  const [chaosResult, setChaosResult] = useState<any>(null)
  const [chaosLoading, setChaosLoading] = useState(false)

  const load = async () => {
    try {
      const d = await adminApi.getMetrics()
      setData(d)
      if (!selectedPid && d.products?.length) setSelectedPid(d.products[0].id)
      setHistory(prev => {
        const now = new Date().toLocaleTimeString('en',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'})
        const totalStock = d.products.reduce((s:number,p:any)=>s+p.metrics.stockRemaining,0)
        const totalOrders = d.summary.totalOrders
        const totalQ = d.products.reduce((s:number,p:any)=>s+p.metrics.WAITING,0)
        return [...prev.slice(-29), { time:now, stock:totalStock, orders:totalOrders, queue:totalQ }]
      })
    } catch {}
  }

  const loadIntegrity = async (pid: string) => {
    try { const d = await adminApi.getIntegrity(pid); setIntegrity(d) } catch {}
  }
  const loadIncident = async (pid: string) => {
    try { const d = await adminApi.getIncident(pid); setIncident(d) } catch {}
  }

  useEffect(() => { load(); const t = setInterval(load, 1500); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!selectedPid) return
    if (tab === 'integrity') { loadIntegrity(selectedPid); const t = setInterval(() => loadIntegrity(selectedPid), 1000); return () => clearInterval(t) }
    if (tab === 'incident') { loadIncident(selectedPid); const t = setInterval(() => loadIncident(selectedPid), 2000); return () => clearInterval(t) }
  }, [tab, selectedPid])

  const act = async (fn: ()=>Promise<any>, m: string) => {
    try { await fn(); setMsg(`✓ ${m}`); load() }
    catch (e:any) { setMsg(`✗ ${e.response?.data?.error ?? e.message}`) }
    setTimeout(() => setMsg(''), 4000)
  }

  const runChaos = async () => {
    if (!selectedPid) return
    setChaosLoading(true)
    try {
      await adminApi.seedWaitlist(selectedPid, chaosCount)
      setMsg(`✓ Added ${chaosCount} users to waitlist`)
    } catch (e:any) { setMsg(`✗ ${e.message}`) }
    finally { setChaosLoading(false); setTimeout(()=>setMsg(''),4000) }
  }

  const expireRes = async () => {
    if (!selectedPid) return
    await act(() => adminApi.expireReservations(selectedPid, 5), 'Expired 5 reservations → stock returned')
  }

  const s = data?.summary
  const TABS: { id: Tab; label: string; icon: string }[] = [
    { id:'overview', label:'Overview', icon:'📊' },
    { id:'integrity', label:'Integrity Monitor', icon:'🔐' },
    { id:'incident', label:'Incident Log', icon:'📋' },
    { id:'chaos', label:'Chaos Demo', icon:'⚡' },
  ]

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Admin Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">Real-time drop management & integrity monitoring</p>
        </div>
        <div className="flex items-center gap-3">
          {msg && (
            <motion.div initial={{ opacity:0, y:-8 }} animate={{ opacity:1, y:0 }}
              className={`text-sm font-medium px-4 py-2 rounded-xl ${msg.startsWith('✓')?'bg-green-50 text-green-700 border border-green-200':'bg-red-50 text-red-700 border border-red-200'}`}>
              {msg}
            </motion.div>
          )}
          {/* Product selector */}
          <select value={selectedPid} onChange={e => setSelectedPid(e.target.value)}
            className="input-field py-2 text-sm w-48">
            {data?.products?.map((p:any) => <option key={p.id} value={p.id}>{p.name.slice(0,22)}...</option>)}
          </select>
        </div>
      </div>

      {/* Summary */}
      {s && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-6">
          {[
            {l:'Products',v:s.totalProducts,c:'text-gray-900'},
            {l:'Users',v:s.totalUsers.toLocaleString(),c:'text-gray-900'},
            {l:'Orders',v:s.totalOrders.toLocaleString(),c:'text-green-600'},
            {l:'Revenue',v:`₹${Math.round(s.totalRevenue/1000)}K`,c:'text-brand-500'},
            {l:'Live Drops',v:s.activeDrops,c:s.activeDrops>0?'text-green-600':'text-gray-400'},
            {l:'Connections',v:s.totalConnections,c:'text-blue-600'},
          ].map(m => (
            <div key={m.l} className="card p-3">
              <p className="text-xs text-gray-500 mb-1">{m.l}</p>
              <p className={`font-display text-2xl font-bold ${m.c}`}>{m.v}</p>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-gray-100 rounded-xl p-1 overflow-x-auto">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${tab===t.id?'bg-white text-gray-900 shadow-sm':'text-gray-500 hover:text-gray-700'}`}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Charts */}
          {history.length > 1 && (
            <div className="grid lg:grid-cols-2 gap-4">
              <div className="card p-5">
                <p className="text-sm font-semibold text-gray-700 mb-3">Stock & Orders Over Time</p>
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={history} margin={{top:5,right:5,bottom:0,left:-25}}>
                    <defs>
                      <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25}/><stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/></linearGradient>
                      <linearGradient id="og" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#22c55e" stopOpacity={0.25}/><stop offset="95%" stopColor="#22c55e" stopOpacity={0}/></linearGradient>
                    </defs>
                    <XAxis dataKey="time" tick={{fill:'#9ca3af',fontSize:9}} tickLine={false} axisLine={false} interval="preserveStartEnd"/>
                    <YAxis tick={{fill:'#9ca3af',fontSize:9}} tickLine={false} axisLine={false}/>
                    <Tooltip contentStyle={{background:'#fff',border:'1px solid #e5e7eb',borderRadius:8,fontSize:11}}/>
                    <Area type="monotone" dataKey="stock" stroke="#3b82f6" strokeWidth={1.5} fill="url(#sg)" name="Stock"/>
                    <Area type="monotone" dataKey="orders" stroke="#22c55e" strokeWidth={1.5} fill="url(#og)" name="Orders"/>
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="card p-5">
                <p className="text-sm font-semibold text-gray-700 mb-3">Queue Depth Over Time</p>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={history} margin={{top:5,right:5,bottom:0,left:-25}}>
                    <XAxis dataKey="time" tick={{fill:'#9ca3af',fontSize:9}} tickLine={false} axisLine={false} interval="preserveStartEnd"/>
                    <YAxis tick={{fill:'#9ca3af',fontSize:9}} tickLine={false} axisLine={false}/>
                    <Tooltip contentStyle={{background:'#fff',border:'1px solid #e5e7eb',borderRadius:8,fontSize:11}}/>
                    <Bar dataKey="queue" fill="#f97316" radius={[2,2,0,0]} name="Queue"/>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Product controls */}
          <div>
            <h2 className="font-semibold text-gray-900 mb-3">Product Controls</h2>
            <div className="space-y-3">
              {data?.products?.map((p:any) => {
                const m = p.metrics
                const pie = [
                  {name:'Completed',value:m.COMPLETED,color:'#22c55e'},
                  {name:'Waiting',value:m.WAITING,color:'#3b82f6'},
                  {name:'Checkout',value:m.CHECKOUT,color:'#f59e0b'},
                  {name:'Rejected',value:m.REJECTED,color:'#ef4444'},
                ].filter(d=>d.value>0)
                return (
                  <div key={p.id} className="card p-5">
                    <div className="flex flex-wrap gap-4 items-start">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className={`badge text-xs ${p.status==='LIVE'?'bg-green-50 text-green-700':p.status==='SCHEDULED'?'bg-amber-50 text-amber-700':'bg-gray-100 text-gray-500'}`}>
                            {p.status==='LIVE'&&<span className="w-1.5 h-1.5 rounded-full bg-green-500 live-dot"/>}{p.status}
                          </span>
                          <span className="text-xs text-gray-500">{p.category}</span>
                          <span className="text-xs font-mono text-gray-400">₹{p.price?.toLocaleString('en-IN')}</span>
                        </div>
                        <p className="font-semibold text-sm truncate text-gray-900">{p.name}</p>
                        <div className="flex gap-3 mt-1 text-xs font-mono flex-wrap">
                          <span className="text-gray-500">Stock: {m.stockRemaining}/{m.initialStock}</span>
                          <span className="text-blue-600">{m.WAITING} waiting</span>
                          <span className="text-amber-600">{m.CHECKOUT} checkout</span>
                          <span className="text-green-600">{m.COMPLETED} done</span>
                          <span className="text-red-500">{m.REJECTED} rejected</span>
                          <span className="text-purple-500">{m.waitlistCount} waitlist</span>
                        </div>
                        {m.integrity && (
                          <div className={`mt-1.5 inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${m.integrity.consistent?'bg-green-50 text-green-700':'bg-red-50 text-red-700'}`}>
                            {m.integrity.consistent?'✅':'❌'} Integrity: {m.integrity.consistent?'CONSISTENT':'VIOLATED'}
                            · Checks: {m.integrity.checksRun}
                            · Violations: {m.integrity.violations}
                          </div>
                        )}
                      </div>

                      {pie.length > 0 && (
                        <div className="w-16 h-16 shrink-0">
                          <PieChart width={64} height={64}>
                            <Pie data={pie} cx={32} cy={32} innerRadius={16} outerRadius={30} dataKey="value" paddingAngle={2}>
                              {pie.map((e,i)=><Cell key={i} fill={e.color}/>)}
                            </Pie>
                          </PieChart>
                        </div>
                      )}

                      <div className="flex flex-col gap-2 min-w-[200px]">
                        <div className="flex gap-2 items-center">
                          <select className="flex-1 text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white" value={seedCounts[p.id]??100} onChange={e=>setSeedCounts(prev=>({...prev,[p.id]:Number(e.target.value)}))}>
                            {[50,100,200,500,1000].map(n=><option key={n} value={n}>{n} users</option>)}
                          </select>
                          <button disabled={seedLoading[p.id]} onClick={async()=>{setSeedLoading(prev=>({...prev,[p.id]:true}));await act(()=>adminApi.seedWaitlist(p.id,seedCounts[p.id]??100),`Seeded ${seedCounts[p.id]??100} users`);setSeedLoading(prev=>({...prev,[p.id]:false}))}}
                            className="text-xs bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg font-medium disabled:opacity-50 whitespace-nowrap">
                            {seedLoading[p.id]?'...':'Seed Waitlist'}
                          </button>
                        </div>
                        {p.status==='SCHEDULED'&&<button onClick={()=>act(()=>adminApi.startDrop(p.id),`Started ${p.name}`)} className="text-xs bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded-lg font-medium">🔥 Start Drop Now</button>}
                        <div className="flex gap-1">
                          {[30,60,120].map(sec=>(
                            <button key={sec} onClick={()=>act(()=>adminApi.reset(p.id,sec),`Reset ${p.name}`)} className="flex-1 text-xs bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 px-2 py-1.5 rounded-lg font-medium">↺{sec}s</button>
                          ))}
                        </div>
                        <button onClick={()=>act(()=>adminApi.expireReservations(p.id,5),'Expired 5 reservations')} className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-3 py-1.5 rounded-lg font-medium">⏰ Expire 5 Reservations</button>
                        {user && (
                          <button
                            onClick={async () => {
                              try {
                                await adminApi.demoCheckout(user.id, p.id)
                                setMsg('✓ Demo checkout ready! Go to the product page now.')
                                nav('/product/' + p.id)
                              } catch(e: any) {
                                setMsg('✗ ' + (e.response?.data?.error ?? e.message))
                              }
                            }}
                            className="text-xs bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded-lg font-bold w-full"
                          >
                            🛒 DEMO: Skip Queue → Go to Checkout
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* System health */}
          {data?.systemHealth && (
            <div className="card p-5">
              <h2 className="font-semibold text-gray-900 mb-4">System Health</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  {l:'Avg Latency',v:`${data.systemHealth.avgLatencyMs}ms`,good:data.systemHealth.avgLatencyMs<50},
                  {l:'Error Rate',v:`${(data.systemHealth.errorRate*100).toFixed(3)}%`,good:true},
                  {l:'Uptime',v:`${data.systemHealth.uptime}s`,good:true},
                  {l:'Memory',v:`${data.systemHealth.memoryMB}MB`,good:data.systemHealth.memoryMB<300},
                ].map(m=>(
                  <div key={m.l}><p className="text-xs text-gray-500 mb-1">{m.l}</p><p className={`font-mono text-xl font-semibold ${m.good?'text-green-600':'text-amber-600'}`}>{m.v}</p></div>
                ))}
              </div>
            </div>
          )}

          {/* Recent orders */}
          {data?.recentOrders?.length > 0 && (
            <div className="card p-5">
              <h2 className="font-semibold text-gray-900 mb-4">Recent Orders</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100">
                    <th className="text-left pb-2">Order</th><th className="text-left pb-2">Product</th>
                    <th className="text-left pb-2">User</th><th className="text-left pb-2">City</th>
                    <th className="text-left pb-2">Payment</th><th className="text-right pb-2">Amount</th>
                    <th className="text-right pb-2">Time</th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.recentOrders.map((o:any) => (
                      <tr key={o.id} className="hover:bg-gray-50">
                        <td className="py-2 font-mono text-xs text-gray-400">{o.id.slice(0,8)}...</td>
                        <td className="py-2"><span className="text-xs text-gray-700 font-medium">{o.product?.name?.slice(0,18)}...</span></td>
                        <td className="py-2 text-xs text-gray-500">{o.user?.name??'Unknown'}</td>
                        <td className="py-2 text-xs text-gray-500">{o.city}</td>
                        <td className="py-2 text-xs text-gray-500">{o.paymentMethod?.slice(0,12)}</td>
                        <td className="py-2 text-right font-semibold text-gray-900">₹{o.price?.toLocaleString('en-IN')}</td>
                        <td className="py-2 text-right text-xs font-mono text-gray-400">{new Date(o.createdAt).toLocaleTimeString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Integrity Tab */}
      {tab === 'integrity' && (
        <div className="space-y-4">
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl font-bold text-gray-900">🔐 Live Consistency Monitor</h2>
              <div className="flex items-center gap-2 text-xs font-mono">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"/>
                <span className="text-green-600">Running checks every second</span>
              </div>
            </div>

            {integrity ? (
              <div className="space-y-4">
                <div className={`rounded-2xl p-6 border-2 ${integrity.consistent?'bg-green-50 border-green-200':'bg-red-50 border-red-300'}`}>
                  <div className="text-center mb-4">
                    <div className={`text-5xl mb-2 ${integrity.consistent?'':'animate-pulse'}`}>{integrity.consistent?'✅':'❌'}</div>
                    <h3 className={`font-display text-2xl font-bold ${integrity.consistent?'text-green-800':'text-red-800'}`}>
                      {integrity.consistent ? 'INVENTORY CONSISTENT' : 'VIOLATION DETECTED'}
                    </h3>
                  </div>

                  <div className="bg-white rounded-xl p-4 font-mono text-sm">
                    <div className="space-y-2">
                      {[
                        { l:'Confirmed orders', v:integrity.confirmedOrders, c:'text-green-600' },
                        { l:'Active reservations', v:integrity.activeReservations, c:'text-amber-600' },
                        { l:'Stock remaining', v:integrity.stockRemaining, c:'text-blue-600' },
                        { l:'─────────────────', v:'', c:'' },
                        { l:'Total accounted', v:integrity.total, c: integrity.consistent ? 'text-green-700' : 'text-red-700' },
                        { l:'Initial stock', v:integrity.initialStock, c:'text-gray-700' },
                      ].map((row,i) => (
                        <div key={i} className={`flex justify-between ${row.l.startsWith('─')?'border-t border-gray-200 pt-2':''}`}>
                          <span className="text-gray-500">{row.l}</span>
                          {row.v !== '' && <span className={`font-bold ${row.c}`}>{row.v}</span>}
                        </div>
                      ))}
                    </div>

                    <div className={`mt-4 p-3 rounded-xl text-center font-bold text-lg ${integrity.consistent?'bg-green-100 text-green-800':'bg-red-100 text-red-800'}`}>
                      {integrity.total} = {integrity.initialStock} &nbsp;
                      {integrity.consistent ? '✅ BALANCED' : '❌ IMBALANCED'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="card p-4 text-center">
                    <p className="text-xs text-gray-500 mb-1">Integrity Checks Run</p>
                    <motion.p key={integrity.checksRun} initial={{ scale:1.3, color:'#f97316' }} animate={{ scale:1, color:'#111827' }}
                      className="font-display text-4xl font-bold">{integrity.checksRun.toLocaleString()}</motion.p>
                  </div>
                  <div className="card p-4 text-center">
                    <p className="text-xs text-gray-500 mb-1">Violations Found</p>
                    <p className={`font-display text-4xl font-bold ${integrity.violations===0?'text-green-600':'text-red-600'}`}>{integrity.violations}</p>
                    {integrity.violations === 0 && <p className="text-xs text-green-600 mt-1">ZERO 🎉</p>}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-400">
                <p>Select a product to monitor</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Incident Log Tab */}
      {tab === 'incident' && (
        <div className="space-y-4">
          <div className="card p-6">
            <h2 className="font-display text-xl font-bold text-gray-900 mb-4">📋 Incident Report</h2>
            {incident && incident.events?.length > 0 ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="font-semibold text-gray-900">{incident.productName}</span>
                </div>

                <div className="terminal max-h-64 overflow-y-auto">
                  {incident.events.map((e:any, i:number) => (
                    <p key={i} className={e.type}>
                      <span className="text-gray-500 mr-2">{e.time}</span>{e.msg}
                    </p>
                  ))}
                </div>

                {incident.finalStats && incident.finalStats.soldOutIn > 0 && (
                  <div className="grid sm:grid-cols-3 gap-3">
                    {[
                      {l:'Sold Out In',v:`${incident.finalStats.soldOutIn.toFixed(1)}s`,c:'text-brand-500'},
                      {l:'Orders',v:incident.finalStats.orders,c:'text-green-600'},
                      {l:'Rejected',v:incident.finalStats.rejected,c:'text-gray-600'},
                    ].map(m=>(
                      <div key={m.l} className="bg-gray-50 rounded-xl p-3 text-center">
                        <p className="text-xs text-gray-500 mb-1">{m.l}</p>
                        <p className={`font-display text-2xl font-bold ${m.c}`}>{m.v}</p>
                      </div>
                    ))}
                  </div>
                )}

                {incident.integrityCheck && (
                  <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                    <p className="font-semibold text-green-800 mb-2">Final Integrity Check</p>
                    <div className="font-mono text-xs space-y-1 text-green-700">
                      <p>Orders confirmed: {incident.integrityCheck.orders}</p>
                      <p>Stock decremented: {incident.integrityCheck.decrements}</p>
                      <p>Initial stock: {incident.integrityCheck.initial}</p>
                      <p className="font-bold text-green-800 mt-2">Violations: {incident.integrityCheck.violations} {incident.integrityCheck.violations===0?'✅ ZERO OVERSELL':' ❌ CHECK FAILED'}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-400">
                <p>No incident data yet.</p>
                <p className="text-sm mt-1">Seed a waitlist, start a drop, and the log will appear here.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Chaos Tab */}
      {tab === 'chaos' && (
        <div className="space-y-4">
          <div className="card p-6">
            <h2 className="font-display text-xl font-bold text-gray-900 mb-2">⚡ Chaos Demo Controls</h2>
            <p className="text-gray-600 text-sm mb-5">Simulate real-world attack patterns and edge cases.</p>

            <div className="grid sm:grid-cols-2 gap-4">
              {/* Attack Mode */}
              <div className="bg-gray-50 rounded-2xl p-5">
                <h3 className="font-semibold text-gray-900 mb-3">🚀 Attack Mode</h3>
                <p className="text-xs text-gray-500 mb-3">Add thousands of users to the waitlist simultaneously</p>
                <div className="flex gap-2 mb-3">
                  {[100,500,1000,2000].map(n=>(
                    <button key={n} onClick={()=>setChaosCount(n)} className={`flex-1 py-1.5 rounded-lg text-xs font-medium border ${chaosCount===n?'border-brand-400 bg-brand-50 text-brand-700':'border-gray-200 text-gray-600'}`}>{n}</button>
                  ))}
                </div>
                <button onClick={runChaos} disabled={chaosLoading}
                  className="btn-primary w-full py-3 text-sm disabled:opacity-50">
                  {chaosLoading ? '⟳ Seeding...' : `🤖 Seed ${chaosCount} Users`}
                </button>
              </div>

              {/* Failure scenarios */}
              <div className="bg-gray-50 rounded-2xl p-5">
                <h3 className="font-semibold text-gray-900 mb-3">💥 Failure Scenarios</h3>
                <div className="space-y-2">
                  {[
                    { label:'Simulate abandoned checkouts (5)', desc:'Expires reservations → stock returns → next users advance', fn: expireRes, color:'bg-amber-50 text-amber-700 border-amber-200' },
                    { label:'Force drop now', desc:'Skip countdown → fire drop immediately', fn: () => act(()=>adminApi.startDrop(selectedPid), 'Drop started'), color:'bg-green-50 text-green-700 border-green-200' },
                    { label:'Reset drop (30s)', desc:'Full reset with 30s countdown', fn: () => act(()=>adminApi.reset(selectedPid,30), 'Drop reset'), color:'bg-blue-50 text-blue-700 border-blue-200' },
                  ].map(s=>(
                    <button key={s.label} onClick={s.fn} className={`w-full text-left p-3 rounded-xl border text-xs font-medium transition-all hover:shadow-sm ${s.color}`}>
                      <p className="font-semibold">{s.label}</p>
                      <p className="opacity-70 mt-0.5 font-normal">{s.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Double purchase test */}
              <div className="bg-gray-50 rounded-2xl p-5">
                <h3 className="font-semibold text-gray-900 mb-3">🔁 Idempotency Test</h3>
                <p className="text-xs text-gray-500 mb-3">Our purchase API uses idempotency keys. Send the same request twice — only one order created.</p>
                <div className="terminal text-xs p-3">
                  <p className="text-gray-400">// POST /api/purchase/confirm</p>
                  <p className="text-blue-400">idempotencyKey: "unique-key-123"</p>
                  <p className="mt-1 text-green-400">// First call → 201 Created</p>
                  <p className="text-green-400">// Second call → 200 Idempotent (same order)</p>
                  <p className="text-green-400">// Nth call → 200 Idempotent (no duplicate)</p>
                </div>
              </div>

              {/* What integrity check proves */}
              <div className="bg-gray-50 rounded-2xl p-5">
                <h3 className="font-semibold text-gray-900 mb-3">📐 The Core Invariant</h3>
                <div className="terminal text-xs p-3">
                  <p className="text-purple-400">INVARIANT (checked every second):</p>
                  <p className="text-white mt-1">confirmedOrders</p>
                  <p className="text-white">+ activeReservations</p>
                  <p className="text-white">+ stockRemaining</p>
                  <p className="text-gray-400">━━━━━━━━━━━━━━━━━━━━━</p>
                  <p className="text-green-400">= initialStock (ALWAYS)</p>
                  <p className="mt-2 text-yellow-400">If this ever ≠ initialStock:</p>
                  <p className="text-red-400">→ INTEGRITY_VIOLATION logged</p>
                  <p className="text-green-400 mt-1">In production: 0 violations ✅</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
