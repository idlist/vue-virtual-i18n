# @idlist/vue-virtual-i18n

Yet another i18n solution.

## What's this

This is a Vite plugin that uses the same ideology of [Paraglide JS](https://paraglidejs.com/) but inside the virtual module.

- The same: Still codegen.
- The pros: Fully customizable logic in my flavor. No more boilerplates.
- The cons: Bind to Vite (and Vue 3). Not really tested.

This i18n solution is mainly for short sentences. For paragraphs, markdown in Vue (via `unplugin-vue-markdown`) and MDX in Astro (via MDX integration) is supposed to be use respectively. A different file extension (`.vmd`) can be use to avoid MDX importer resolving markdown files that are supposed to be consumed by Vue, while they are still markdown file.

The plugin does not publish to npm and thus does not have a transpiling pipeline. I use it by `git submodule` this module under my other repositories.

## Escape hatch

Consider migrate to Inlang + Paraglide JS if you happen to use this module and it get abandoned by me.

## License

[PolyForm Internal Use](https://polyformproject.org/licenses/internal-use/1.0.0) (c) i'DLisT 2026
