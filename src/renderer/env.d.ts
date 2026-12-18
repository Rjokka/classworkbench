/// <reference types="vite/client" />

interface Window {
  classworkbench?: {
    mode: 'electron'
    invoke: (method: string, ...args: unknown[]) => Promise<unknown>
  }
}
