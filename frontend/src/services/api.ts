import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export const productsApi = {
  list: () => api.get('/products').then(r => r.data),
  get: (id: string) => api.get(`/products/${id}`).then(r => r.data),
}
export const usersApi = {
  register: (d: any) => api.post('/users/register', d).then(r => r.data),
  get: (id: string) => api.get(`/users/${id}`).then(r => r.data),
}
export const waitlistApi = {
  join: (userId: string, productId: string) => api.post('/waitlist/join', { userId, productId }).then(r => r.data),
}
export const queueApi = {
  getStatus: (userId: string, productId: string) => api.get(`/queue/status?userId=${userId}&productId=${productId}`).then(r => r.data),
}
export const purchaseApi = {
  confirm: (d: any) => api.post('/purchase/confirm', d).then(r => r.data),
}
export const adminApi = {
  getMetrics: () => api.get('/admin/metrics').then(r => r.data),
  startDrop: (productId: string) => api.post('/admin/start-drop', { productId }).then(r => r.data),
  reset: (productId: string, dropInSeconds: number, stock?: number) => api.post('/admin/reset', { productId, dropInSeconds, stock }).then(r => r.data),
  seedWaitlist: (productId: string, count: number) => api.post('/admin/seed-waitlist', { productId, count }).then(r => r.data),
  getIntegrity: (productId: string) => api.get(`/admin/integrity/${productId}`).then(r => r.data),
  getIncident: (productId: string) => api.get(`/admin/incident/${productId}`).then(r => r.data),
  naiveSimulate: (productId: string, userCount: number) => api.post('/admin/naive-simulate', { productId, userCount }).then(r => r.data),
  getPrediction: (productId: string) => api.get(`/admin/prediction/${productId}`).then(r => r.data),
  expireReservations: (productId: string, count: number) => api.post('/admin/expire-reservations', { productId, count }).then(r => r.data),
  demoCheckout: (userId: string, productId: string) => api.post('/admin/demo-checkout', { userId, productId }).then(r => r.data),
}

export function createSSE(url: string, handlers: Record<string, (d: any) => void>): EventSource {
  const es = new EventSource(url)
  Object.entries(handlers).forEach(([ev, fn]) => {
    es.addEventListener(ev, (e: MessageEvent) => { try { fn(JSON.parse(e.data)) } catch {} })
  })
  es.onerror = () => {}
  return es
}

export const sessionApi = {
  start: () => api.post('/session-start').then(r => r.data),
}
