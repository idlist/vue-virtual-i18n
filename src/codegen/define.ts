import type {
  InstanceMap,
  LocaleInstance,
  Messages,
  MessagesPerInstance,
  SlotHandlerRecord,
  SupportedLocalesPerInstance,
} from '../index.ts'

export interface JsGeneratorContext {
  instance: LocaleInstance
  messages: Messages
  slotHandlers: SlotHandlerRecord
  supportedLocales: Set<string>
}

export interface DtsGeneratorContext {
  virtualModuleId: string
  instanceMap: InstanceMap
  slotHandlers: SlotHandlerRecord
  supportedLocalesPerInstance: SupportedLocalesPerInstance
  messagesPerInstance: MessagesPerInstance
}

export interface CodeGenerator {
  js: (context: JsGeneratorContext) => string
  dts: (context: DtsGeneratorContext) => string
}

export function defineGenerator(generator: CodeGenerator) {
  return generator
}
