import {automaticEmailEnabled} from './automatic-email-preference'

// Read opt-outs independently of unrelated display settings. Legacy users keep v0.6f.6 defaults.
export function oitoChannels(data:unknown){
  const raw=(data as {notifications?:unknown}|null)?.notifications
  const n=raw && typeof raw==='object' && !Array.isArray(raw) ? raw as Record<string,unknown> : {}
  return {bell:n.oitoBell!==false,email:n.oitoEmail!==false && automaticEmailEnabled(data)}
}
