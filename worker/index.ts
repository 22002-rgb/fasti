import { Store } from './store'

export { Store }
export interface Env {
  STORE: DurableObjectNamespace<Store>
  ASSETS: Fetcher
  /** Set only by the tests, whose stand-in push service runs on this machine. */
  TEST_PUSH?: string
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    // One person, one store: everything lives in a single private database.
    return env.STORE.get(env.STORE.idFromName('fasti')).fetch(request)
  },
} satisfies ExportedHandler<Env>
