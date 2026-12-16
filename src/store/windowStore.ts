import { create } from 'zustand'

export type WindowId = 'memorial' | 'court' | 'reforms' | 'military' | 'emperor'

export interface WindowBoxState {
  open: boolean
  x: number
  y: number
  width: number
  zIndex: number
}

interface WindowStore {
  topZ: number
  windows: Record<WindowId, WindowBoxState>
  openWindow: (id: WindowId) => void
  closeWindow: (id: WindowId) => void
  toggleWindow: (id: WindowId) => void
  focusWindow: (id: WindowId) => void
  moveWindow: (id: WindowId, x: number, y: number) => void
  clampAllToViewport: () => void
  closeAllWindows: () => void
  closeTopWindow: () => boolean
  resetLayout: () => void
}

function clampCoords(x: number, y: number, width: number): { x: number; y: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  const minX = vw <= 960 ? 8 : 76
  const maxX = Math.max(minX, vw - Math.min(width, vw - 16) + Math.min(180, Math.round(width * 0.45)))
  const clampedX = Math.max(minX, Math.min(vw - 180, Math.min(maxX, Math.round(x))))
  const clampedY = Math.max(58, Math.min(Math.max(66, vh - 96), Math.round(y)))
  return { x: clampedX, y: clampedY }
}

function getDefaultWindows(): Record<WindowId, WindowBoxState> {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  return {
    memorial: {
      open: true,
      x: Math.max(vw <= 960 ? 10 : 92, Math.min(vw - 680, Math.round(vw * 0.5 - 325))),
      y: 70,
      width: 650,
      zIndex: 25,
    },
    military: {
      open: false,
      x: vw <= 960 ? 10 : 86,
      y: 70,
      width: 430,
      zIndex: 21,
    },
    court: {
      open: false,
      x: Math.max(vw <= 960 ? 10 : 92, Math.min(vw - 650, 120)),
      y: 70,
      width: 620,
      zIndex: 22,
    },
    reforms: {
      open: false,
      x: Math.max(vw <= 960 ? 10 : 92, Math.min(vw - 750, vw - 760)),
      y: 70,
      width: 720,
      zIndex: 23,
    },
    emperor: {
      open: false,
      x: Math.max(vw <= 960 ? 10 : 92, Math.min(vw - 610, Math.round(vw * 0.5 - 295))),
      y: 74,
      width: 590,
      zIndex: 24,
    },
  }
}

export const useWindowStore = create<WindowStore>((set, get) => ({
  topZ: 30,
  windows: getDefaultWindows(),

  openWindow: (id) =>
    set((s) => {
      const nextZ = s.topZ + 1
      const cur = s.windows[id]
      const clamped = clampCoords(cur.x, cur.y, cur.width)
      return {
        topZ: nextZ,
        windows: {
          ...s.windows,
          [id]: {
            ...cur,
            ...clamped,
            open: true,
            zIndex: nextZ,
          },
        },
      }
    }),

  closeWindow: (id) =>
    set((s) => ({
      windows: {
        ...s.windows,
        [id]: {
          ...s.windows[id],
          open: false,
        },
      },
    })),

  toggleWindow: (id) => {
    const cur = get().windows[id]
    if (cur.open) {
      get().closeWindow(id)
    } else {
      get().openWindow(id)
    }
  },

  focusWindow: (id) =>
    set((s) => {
      if (s.windows[id].zIndex === s.topZ) return s
      const nextZ = s.topZ + 1
      return {
        topZ: nextZ,
        windows: {
          ...s.windows,
          [id]: {
            ...s.windows[id],
            zIndex: nextZ,
          },
        },
      }
    }),

  moveWindow: (id, x, y) =>
    set((s) => {
      const cur = s.windows[id]
      const clamped = clampCoords(x, y, cur.width)
      return {
        windows: {
          ...s.windows,
          [id]: {
            ...cur,
            ...clamped,
          },
        },
      }
    }),

  clampAllToViewport: () =>
    set((s) => {
      const next = { ...s.windows }
      let changed = false
      for (const k of Object.keys(next) as WindowId[]) {
        const cur = next[k]
        const clamped = clampCoords(cur.x, cur.y, cur.width)
        if (clamped.x !== cur.x || clamped.y !== cur.y) {
          next[k] = { ...cur, ...clamped }
          changed = true
        }
      }
      return changed ? { windows: next } : s
    }),

  closeAllWindows: () =>
    set((s) => {
      const next = { ...s.windows }
      for (const k of Object.keys(next) as WindowId[]) {
        next[k] = { ...next[k], open: false }
      }
      return { windows: next }
    }),

  closeTopWindow: () => {
    const wins = get().windows
    const openIds = (Object.keys(wins) as WindowId[]).filter((k) => wins[k].open)
    if (openIds.length === 0) return false
    openIds.sort((a, b) => wins[b].zIndex - wins[a].zIndex)
    get().closeWindow(openIds[0])
    return true
  },

  resetLayout: () => set({ topZ: 30, windows: getDefaultWindows() }),
}))
