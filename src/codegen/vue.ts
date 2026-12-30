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
  fallbackLocale: false | string,
) {
  const tmplFunctions: string[] = []

  for (const [key, langTokensRecord] of messages.entries()) {
    const tmplBranches: string[] = []
    let tmplFallback: string | null = null

    for (const [lang, tokens] of Object.entries(langTokensRecord)) {
      const tmplValues = generateJsMessageValue(slotHandlers, key, tokens)
      const tmplInterp = `\`${joinText(tmplValues)}\``

      tmplBranches.push(codelines`
case '${lang}': return ${tmplInterp}
`)

      if (lang === fallbackLocale) {
        tmplFallback = tmplInterp
      }
    }

    tmplFunctions.push(codelines`
${key}: (params) => {
  switch (locale.value) {
    ${tmplBranches}
    default: return ${tmplFallback ?? `'${key}'`}
  }
},
`)
  }

  return tmplFunctions
}

export const generatorForVue = defineGenerator({
  js(context) {
    const {
      instance,
      messages,
      slotHandlers,
      supportedLocales,
    } = context

    const tmplShared = generateJsShared(supportedLocales)
    const tmplMessages = generateJsMessages(messages, slotHandlers, instance.fallbackLocale)
    const tmplLocale = instance.defaultLocale!

    return code`
import { ref } from 'vue'

${tmplShared}

export const locale = ref('${tmplLocale}')

export const m = {
  ${tmplMessages}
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
      if (instance.type !== 'vue') continue

      const id = appendNamespace(virtualModuleId, instance)
      const messages = messagesPerInstance.get(instance.namespace)!
      const supportedLocales = supportedLocalesPerInstance[instance.namespace]
      const dtsShared = generateDtsShared(supportedLocales)
      const dtsMessages = generateDtsMessages(messages, slotHandlers)

      dtsModules.push(code`
declare module '${id}' {
  import type { Ref } from 'vue'

  ${dtsShared}

  export const locale: Ref<SupportedLocale>

  export const m: {
    ${dtsMessages}
  }
}
`)
    }

    return dtsModules.join('\n')
  },
})
