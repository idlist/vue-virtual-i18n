# @idlist/vue-virtual-i18n

Yet another i18n solution.

## What's this

This is a Vite plugin that uses the same ideology of Inlang + [Paraglide JS](https://paraglidejs.com/) but inside the virtual module.

- The same: Still codegen.
- The pros: Fully customizable logic in my flavor. No more boilerplates.
- The cons: Bind to Vite (and Vue 3). Not really tested.

The plugin supports reactive i18n for Vue and static i18n for SSG or other non-reactive situations. This i18n solution is mainly for UI and short sentences. For paragraphs, consider setting up more module-based solutions.

The plugin is **not** published to npm and thus does not have a transpiling pipeline. I use it by `git submodule` this module under my other repositories. I may consider publishing if there's someone other than me is interested in this plugin, but not now.

## Requirements

Node.js 26, as `Map.getOrInsert()` is used.

## Design choices

### The plugin does not support nested keys.

This is of course doable in technical aspect (and Inlang supports it). The design choice not to support it is that this will bring extra complexity into the codegen, which is already hard to debug with even simple features.

### The file name of locale files does not affect the message keys.

The reason is the same as the one with nested keys. Also, only the second-last suffix of the file determines the language of a file, so that you can organize your locale files in your own way.

### The plugin does not detect missing keys in language files.

If this feature is to be implemented, it should be a CLI command instead of runtime logging. Otherwise you'll be facing lots of warning messages again and again. Though at this time I do not plan to introduce a CLI.

### The plugin does not watch newly-added locale files.

This is an intended design choice, as creating a new file normally with empty content will always throw an warning caused by "empty" not being a valid JSON value.

## Escape hatch

Consider migrate to Inlang + Paraglide JS if you happen to use this module and it get abandoned by me. Nowadays, the migration should be fairly easy with the help of AI, as the only difference is the message format.

## License

[PolyForm Internal Use](https://polyformproject.org/licenses/internal-use/1.0.0) (c) i'DLisT 2026
