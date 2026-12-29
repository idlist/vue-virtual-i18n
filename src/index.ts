import fs, { type Dirent } from 'node:fs'
import path from 'node:path'
import { type Logger, normalizePath, type Plugin } from 'vite'
import { generateDts, generateJs } from './codegen/index.ts'
import { numSlot, oneOtherSlot, strSlot, type VirtualI18nSlot } from './slots.ts'
import { type Token, tokenize } from './tokenizer.ts'
import { appendNamespace, joinText } from './utils.ts'

export type LocaleType = 'vue' | 'static'

interface LocaleOptions {
  type?: LocaleType
  folder: string
  defaultLocale?: string
}

interface InstanceOptions extends LocaleOptions {
  namespace: string
}

export interface PluginOptions extends Partial<LocaleOptions> {
  instances?: InstanceOptions[]
  dtsEmitPath?: string
  customSlotHandlers?: VirtualI18nSlot[]
}

export interface LocaleInstance {
  namespace: string
  type: LocaleType
  folder: string
  defaultLocale?: string
}

export type SupportedLocalesPerInstance = Record<string, Set<string>>

type LangTokensRecord = Record<string, Token[]>
export type Messages = Map<string, LangTokensRecord>
export type MessagesPerInstance = Map<string, Messages>

export type InstanceMap = Map<string, LocaleInstance>
export type SlotHandlerRecord = Record<string, VirtualI18nSlot>

export interface MessageContext {
  supportedLocalesPerInstance: SupportedLocalesPerInstance
  messagesPerInstance: MessagesPerInstance
  filesToWatch: string[]
}

const defaultDtsEmitPath = 'virtual-i18n.d.ts'

const validKeyPattern = /^[A-Za-z_$][\w$]*$/

function getInstanceName(instance: LocaleInstance) {
  return instance.namespace === '' ? 'main instance' : `instance "${instance.namespace}"`
}

interface LoadFromEntryResult {
  filePath: string
  relativePath: string
  lang: string
  json: unknown
}

function tryLoadFromEntry(
  logger: Logger,
  instance: LocaleInstance,
  entry: Dirent,
): LoadFromEntryResult | undefined {
  if (!entry.isFile()) return
  if (!entry.name.endsWith('.json')) return

  const fileName = path.parse(entry.name).name
  const lang = fileName.includes('.') ? fileName.split('.').at(-1)! : fileName

  const filePath = path.resolve(entry.parentPath, entry.name)
  const normalizedFilePath = normalizePath(filePath)
  let json: unknown

  try {
    json = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    logger.warn(joinText(
      `In ${getInstanceName(instance)}: `,
      `File ${normalizedFilePath} is not a valid JSON. Skipped.`,
    ))
    return
  }

  return {
    filePath: normalizedFilePath,
    relativePath: entry.name,
    lang,
    json,
  }
}

function validateMessageJson(
  logger: Logger,
  scope: string,
  base: Record<string, string>,
  json: unknown,
): Record<string, string> | undefined {
  let isRecord = true
  if (json == null) isRecord = false
  if (typeof json !== 'object') isRecord = false
  if (Array.isArray(json)) isRecord = false

  if (!isRecord) {
    logger.warn(`${scope}: the file is not a valid i18n JSON. Skipped.`)
    return
  }

  const validated: Record<string, string> = {}

  for (const [key, message] of Object.entries(json as Record<string, unknown>)) {
    // Verify if the key is valid.
    if (!validKeyPattern.test(key)) {
      logger.warn(joinText(
        `${scope}: key "${key}" is not a valid identifier. `,
        'Skipped.',
      ))
      return
    }

    // Verify if the message is a string.
    if (typeof message !== 'string') {
      logger.warn(joinText(
        `${scope}: the content of the key "${key}" is not a string. `,
        'Skipped.',
      ))
      continue
    }

    // Verify if the key already exists.
    if (Object.hasOwn(base, key)) {
      logger.warn(joinText(
        `${scope}: key "${key}" is duplicated across files. `,
        `The message in this file is discarded.`,
      ))
      continue
    }

    validated[key] = message
  }

  return validated
}

function tryTokenizeMessage(
  logger: Logger,
  scope: string,
  slotHandlers: SlotHandlerRecord,
  key: string,
  message: string,
) {
  const tokens = tokenize(message)
  let skipped = false

  // Verify slot tokens.
  for (const token of tokens) {
    if (token.type !== 'slot') continue

    const scopeWithKey = `${scope}, key "${key}": `

    // Verify if the handler exists.
    const handler = slotHandlers[token.slotType]
    if (!handler) {
      logger.warn(joinText(
        scopeWithKey,
        `slot type "${token.slotType}" is not registered. Falling back to "str".`,
      ))
    }

    // Verify if the slot name is a valid key.
    if (!validKeyPattern.test(token.slotName)) {
      logger.warn(joinText(
        scopeWithKey,
        `slot name "${token.slotName}" is not a valid identifier. Skipped.`,
      ))
      skipped = true
    }

    if (!handler.branches) continue

    // Verify if the branches requried by a slot type is fulfilled.
    const branchesMissing = handler.branches.filter(name => !token.branches[name])
    if (branchesMissing.length) {
      logger.warn(joinText(
        scopeWithKey,
        `slot type "${token.slotType}" is missing the branch(es) "`,
        branchesMissing.join('", "'),
        '".',
      ))
    }
  }

  if (skipped) return
  return tokens
}

function loadMessageContext(
  logger: Logger,
  configRoot: string,
  instanceMap: InstanceMap,
  slotHandlers: SlotHandlerRecord,
): MessageContext {
  const supportedLocalesPerInstance: SupportedLocalesPerInstance = {}
  const messagesPerInstance: MessagesPerInstance = new Map()
  const filesToWatch: string[] = []

  for (const instance of instanceMap.values()) {
    const supportedLocales = new Set<string>()
    const rawJsons: Record<string, Record<string, string>> = {}

    supportedLocalesPerInstance[instance.namespace] = supportedLocales
    const messages = messagesPerInstance.getOrInsert(instance.namespace, new Map())

    const root = path.resolve(configRoot, instance.folder)
    if (!fs.existsSync(root)) {
      logger.warn(joinText(
        `In ${getInstanceName(instance)}:`,
        `Folder "${instance.folder}" does not exist. Skipped.`,
      ))
      continue
    }

    const entries = fs.readdirSync(root, { recursive: true, withFileTypes: true })

    for (const entry of entries) {
      const result = tryLoadFromEntry(logger, instance, entry)
      if (result == null) continue

      const scope = `In ${getInstanceName(instance)} (file "${result.relativePath}")`
      rawJsons[result.lang] ??= {}

      const validated = validateMessageJson(
        logger,
        scope,
        rawJsons[result.lang],
        result.json,
      )
      if (validated == null) continue

      Object.assign(rawJsons[result.lang], validated)
      supportedLocales.add(result.lang)
      filesToWatch.push(result.filePath)
    }

    for (const [lang, json] of Object.entries(rawJsons)) {
      for (const [key, message] of Object.entries(json)) {
        const scope = `In ${getInstanceName(instance)} (${lang})`

        const tokens = tryTokenizeMessage(
          logger,
          scope,
          slotHandlers,
          key,
          message,
        )
        if (tokens == null) continue

        const langTokensMap = messages.getOrInsert(key, {})
        langTokensMap[lang] = tokens
      }
    }
  }

  return {
    supportedLocalesPerInstance,
    messagesPerInstance,
    filesToWatch,
  }
}

function resolveInstances(logger: Logger, options: PluginOptions) {
  const instanceMap: InstanceMap = new Map()

  // Setup main namespace if root folder is not null.
  if (options.folder != null) {
    const type = options.type ?? 'vue'

    if (type === 'vue' && options.defaultLocale == null) {
      logger.warn(joinText(
        'In main instance: ',
        '"defaultLocale" is not provided when the type of the instance is "vue". ',
        'Skipped.',
      ))
    } else {
      instanceMap.set('', {
        type,
        folder: options.folder,
        defaultLocale: options.defaultLocale,
        namespace: '',
      })
    }
  }

  // Setup sub-instances.
  if (options.instances != null) {
    for (const instance of options.instances) {
      const type = instance.type ?? 'vue'

      if (type === 'vue' && instance.defaultLocale == null) {
        logger.warn(joinText(
          `In instance "${instance.namespace}": `,
          '"defaultLocale" is not provided when the type of the instance is "vue". ',
          'Skipped.',
        ))
        continue
      }

      if (instanceMap.has(instance.namespace)) {
        logger.warn(joinText(
          'Duplicated namespaces "',
          instance.namespace,
          '" in the plugin configuration. The later one is skipped.',
        ))
        continue
      }

      instanceMap.set(instance.namespace, {
        ...instance,
        type,
      })
    }
  }

  if (instanceMap.size === 0) {
    logger.warn('No instances are configured.')
  }

  return instanceMap
}

function vueVirtualI18n(options: PluginOptions): Plugin {
  const virtualModuleId = 'virtual:i18n'
  const resolvedModuleId = `\0${virtualModuleId}`

  let logger: Logger
  let configRoot = ''
  let dtsFullPath = ''
  let context: MessageContext | null = null
  let instanceMap: InstanceMap = new Map()
  let lastTimestamp = -1

  // Setup slot handlers.
  const slotHandlers: Record<string, VirtualI18nSlot> = {}
  slotHandlers[strSlot.id] = strSlot
  slotHandlers[numSlot.id] = numSlot
  slotHandlers[oneOtherSlot.id] = oneOtherSlot

  if (options.customSlotHandlers != null) {
    for (const handler of options.customSlotHandlers) {
      slotHandlers[handler.id] = handler
    }
  }

  const emitDts = (dts: string) => {
    fs.mkdirSync(path.dirname(dtsFullPath), { recursive: true })
    fs.writeFileSync(dtsFullPath, dts, 'utf8')
  }

  return {
    name: 'vue-virtual-i18n',
    enforce: 'pre',

    configResolved(config) {
      logger = config.logger
      configRoot = config.configFile ? path.dirname(config.configFile) : config.root
      instanceMap = resolveInstances(logger, options)

      const dtsPath = options.dtsEmitPath ?? defaultDtsEmitPath
      dtsFullPath = path.resolve(configRoot, dtsPath)

      context = loadMessageContext(logger, configRoot, instanceMap, slotHandlers)
      const dts = generateDts({ virtualModuleId, instanceMap, slotHandlers, ...context })
      emitDts(dts)
    },

    resolveId(id) {
      if (id === virtualModuleId) {
        if (instanceMap.get('') == null) return

        return resolvedModuleId
      } else {
        if (!id.startsWith(`${virtualModuleId}/`)) return

        const maybeName = id.slice(virtualModuleId.length + 1)
        if (maybeName === '') return
        if (!instanceMap.has(maybeName)) return

        return `${resolvedModuleId}/${maybeName}`
      }
    },

    load(id) {
      if (context == null) return

      if (id === resolvedModuleId) {
        const mainInstance = instanceMap.get('')
        if (mainInstance == null) return

        for (const filePath of context.filesToWatch) {
          this.addWatchFile(filePath)
        }

        return generateJs({
          instance: mainInstance,
          messages: context.messagesPerInstance.get('')!,
          slotHandlers,
          supportedLocales: context.supportedLocalesPerInstance[''],
        })
      } else {
        if (!id.startsWith(`${resolvedModuleId}/`)) return

        const maybeName = id.slice(resolvedModuleId.length + 1)
        if (maybeName === '') return

        const instance = instanceMap.get(maybeName)
        if (instance == null) return

        for (const filePath of context.filesToWatch) {
          this.addWatchFile(filePath)
        }

        return generateJs({
          instance,
          messages: context.messagesPerInstance.get(maybeName)!,
          slotHandlers,
          supportedLocales: context.supportedLocalesPerInstance[maybeName],
        })
      }
    },

    hotUpdate({ file, timestamp }) {
      if (context == null) return

      const fullPath = normalizePath(path.resolve(configRoot, file))
      if (!context.filesToWatch.includes(fullPath)) return

      if (timestamp !== lastTimestamp) {
        lastTimestamp = timestamp
        context = loadMessageContext(logger, configRoot, instanceMap, slotHandlers)
        const dts = generateDts({ virtualModuleId, instanceMap, slotHandlers, ...context })
        emitDts(dts)
      }

      const modulesToInvalidate = []

      // Invalidate all modules.
      for (const instance of instanceMap.values()) {
        const id = appendNamespace(resolvedModuleId, instance)
        const thisModule = this.environment.moduleGraph.getModuleById(id)
        if (thisModule == null) continue

        modulesToInvalidate.push(thisModule)
      }

      return modulesToInvalidate
    },
  }
}

export default vueVirtualI18n
export { defineSlot } from './slots.ts'
