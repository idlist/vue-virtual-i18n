import type { Messages, SlotHandlerRecord } from '../index.ts'
import { appendNamespace, code, codelines, joinText } from '../utils.ts'
import { defineGenerator } from './define.ts'

import {
  generateDtsMessages,
  generateDtsShared,
  generateJsMessageValue,
  generateJsShared,
} from './shared.ts'

function generateJsMessages(
  messages: Messages,
  slotHandlers: SlotHandlerRecord,
  supportedLocales: Set<string>,
  fallbackLocale: false | string,
) {
  // The shape of the generated JS will be
  // Record<Locale, Record<key: string, VirtualMessage>>.

  const tmplLocalesRecord: Record<string, string[]> = {}

  for (const lang of supportedLocales.values()) {
    tmplLocalesRecord[lang] = []
  }

  for (const [key, langTokensRecord] of messages.entries()) {
    const missingLangs = new Set<string>()
    let tmplFallback: string | null = null

    for (const lang of supportedLocales) {
      const tokens = langTokensRecord[lang]

      if (tokens == null) {
        missingLangs.add(lang)
        continue
      }

      const tmplValues = generateJsMessageValue(slotHandlers, key, tokens)
      const tmplInterp = `\`${joinText(tmplValues)}\``

      tmplLocalesRecord[lang].push(codelines`
${key}: (params) => ${tmplInterp},
  `)
      if (fallbackLocale === lang) {
        tmplFallback = tmplInterp
      }
    }

    for (const lang of missingLangs) {
      tmplLocalesRecord[lang].push(codelines`
${key}: (params) => ${tmplFallback ?? `'${key}'`},
`)
    }
  }

  const tmplLocales: string[] = []

  for (const lang of supportedLocales.values()) {
    tmplLocales.push(codelines`
'${lang}': {
  ${tmplLocalesRecord[lang]}
},
`)
  }

  return tmplLocales
}

export const generatorForStatic = defineGenerator({
  js(context) {
    const {
      instance,
      messages,
      slotHandlers,
      supportedLocales,
    } = context

    const tmplShared = generateJsShared(supportedLocales)
    const tmplMessages = generateJsMessages(
      messages,
      slotHandlers,
      supportedLocales,
      instance.fallbackLocale,
    )

    return code`
${tmplShared}

const messages = {
  ${tmplMessages}
}

export function useI18n(locale) {
  return {
    m: messages[locale],
  }
}
`
  },
  dts(context) {
    const {
      virtualModuleId,
      supportedLocalesPerInstance,
      messagesPerInstance,
      instanceMap,
      slotHandlers,
    } = context
    const dtsModules: string[] = []

    for (const instance of instanceMap.values()) {
      if (instance.type !== 'static') continue

      const id = appendNamespace(virtualModuleId, instance)
      const messages = messagesPerInstance.get(instance.namespace)!
      const supportedLocales = supportedLocalesPerInstance[instance.namespace]
      const dtsShared = generateDtsShared(supportedLocales)
      const dtsMessages = generateDtsMessages(messages, slotHandlers)

      dtsModules.push(code`
declare module '${id}' {
  ${dtsShared}

  interface UseVirtualI18nReturn {
    m: {
      ${dtsMessages}
    }
  }

  export function useI18n(locale: SupportedLocale): UseVirtualI18nReturn
}
`)
    }

    return dtsModules.join('\n')
  },
})
