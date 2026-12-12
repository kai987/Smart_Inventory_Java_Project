import { httpClient } from './httpClient'
import type { DashboardSummary } from './types'
import { productApi } from './productApi'

export const adminApi = {
  summary: async (signal?: AbortSignal): Promise<DashboardSummary> => {
    const { data } = await httpClient.get<DashboardSummary>('/admin/summary', signal === undefined ? {} : { signal })
    if (data.lowStockProducts !== undefined || data.lowStockCount === 0) return data
    // Support older servers during a rolling upgrade without hiding low stock.
    const catalog = await productApi.list({ q: '', inStockOnly: false }, signal)
    return { ...data, lowStockProducts: catalog.items.filter(product => product.stock <= data.lowStockThreshold) }
  },
}
