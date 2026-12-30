import { useSyncExternalStore } from 'react'
import { useFormFields } from '@payloadcms/ui'
import { diagnosticsStoreFor, type DiagnosticsStore, type Diagnostics } from './diagnostics.js'
import type { TranslationContext } from '../translations/index.js'

/** The store of the form this component renders in. */
export const useDiagnosticsStore = (): DiagnosticsStore =>
  useFormFields(([, dispatch]) => diagnosticsStoreFor(dispatch))

export const usePageStatus = (pageId: string | undefined): string => {
  const store = useDiagnosticsStore()
  return useSyncExternalStore(
    store.subscribe,
    () => store.pageStatus(pageId),
    () => 'ok',
  )
}

export const usePageTooltip = (context: TranslationContext, pageId: string | undefined): string => {
  const store = useDiagnosticsStore()
  return useSyncExternalStore(
    store.subscribe,
    () => store.pageTooltip(context, pageId),
    () => '',
  )
}

export const useDiagnostics = (): Diagnostics | undefined => {
  const store = useDiagnosticsStore()
  return useSyncExternalStore(store.subscribe, store.getDiagnostics, () => undefined)
}
