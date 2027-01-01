# Changelog

## [2.0.1](https://github.com/bentruyman/cli/compare/2.0.0...2.0.1) (2027-01-01)

### Bug Fixes

- show help without failing when a subcommand is missing ([95dbd81](https://github.com/bentruyman/cli/commit/95dbd817be350035c68870815979a2c6db672d1a))

# [2.0.0](https://github.com/bentruyman/cli/compare/1.5.1...2.0.0) (2026-12-31)

### Bug Fixes

- preserve CLI arguments and enforce typed option contracts ([1f3cbad](https://github.com/bentruyman/cli/commit/1f3cbad4611f1c45a16fe07a0b419820e4fdab52))
- publish declarations compatible with NodeNext ([f066ac5](https://github.com/bentruyman/cli/commit/f066ac50da257d52c756d3f2ea450437ac2fee5c))
- resolve shell completions by full command context ([1dd90b0](https://github.com/bentruyman/cli/commit/1dd90b061255eca470d12b86c124ade28dfdd531))

### Documentation

- describe the 2.0.0 upgrade ([ba48687](https://github.com/bentruyman/cli/commit/ba48687bff9463dbde8c069bf31b8df8322f9ea5))

### BREAKING CHANGES

- Unexpected arguments and missing option values are now errors, and usage errors exit with status 1.

### Upgrading from 1.x

- Preserve arguments, repeated options, negation, and `--` through nested commands.
- Enforce missing option values, surplus operands, inherited validation, and multiple-option fallbacks and requirements. Scalar repeats now use the last value.
- Set failing exit statuses for usage errors; resolve help using full command paths.
- Infer typed validators, constrain defaults/choices, and correctly include `undefined` for optional booleans. Publish declarations compatible with NodeNext.
- Reject conflicting names and flags. Preserve positional `completions` values and explicit commands; expose `generateCompletions` for programmatic installation.
- Fix shell completion aliases, inherited options, and nested paths; source zsh scripts after `compinit`.

These corrections change behavior for callers relying on previously ignored input, conflicting definitions, scalar arrays, or always-defined boolean types.

## [1.5.1](https://github.com/bentruyman/cli/compare/1.5.0...1.5.1) (2026-08-21)

### Bug Fixes

- pass option values to subcommands verbatim ([ecb8814](https://github.com/bentruyman/cli/commit/ecb8814ade1bd66478f521f1b777f45edcb1133d))

# [1.5.0](https://github.com/bentruyman/cli/compare/1.4.1...1.5.0) (2026-04-27)

### Features

- add stdin support for positional args ([3b2e27e](https://github.com/bentruyman/cli/commit/3b2e27e69e02ab9fa3da9449c2956d5133c95925))

## [1.4.1](https://github.com/bentruyman/cli/compare/1.4.0...1.4.1) (2026-04-10)

### Bug Fixes

- handle built-in help flags in Command.run ([fef9ff0](https://github.com/bentruyman/cli/commit/fef9ff0e8397bca8f211cca7dd1c821a67497d1f))

# [1.4.0](https://github.com/bentruyman/cli/compare/1.3.0...1.4.0) (2026-02-13)

### Features

- improve unknown subcommand handling in hybrid commands ([ba9dc3c](https://github.com/bentruyman/cli/commit/ba9dc3ce349af9bc904fbfee21f8256916adb448))

# [1.3.0](https://github.com/bentruyman/cli/compare/1.2.0...1.3.0) (2026-02-11)

### Features

- add hybrid commands with both handlers and subcommands ([f5402d6](https://github.com/bentruyman/cli/commit/f5402d6c20946cda73bfe4e9b61200fcc8b536d4))

# [1.2.0](https://github.com/bentruyman/cli/compare/1.1.0...1.2.0) (2026-02-05)

### Features

- add command aliases for convenience shortcuts ([c8dddb2](https://github.com/bentruyman/cli/commit/c8dddb21412e3b7a3364ac0f1aa2b210bedf0325))
- add custom validation for options and arguments ([d5df01b](https://github.com/bentruyman/cli/commit/d5df01b6c7317acaca6e4b26391b1b9dabc4bb53))
- add enum/choices constraint for options and arguments ([85e0607](https://github.com/bentruyman/cli/commit/85e0607a5155e7fe5bff2f41d06f79ce1b9b2933))
- add environment variable fallbacks for options ([de288cb](https://github.com/bentruyman/cli/commit/de288cb35efb773d309a2e376d7aa937ab067057))
- add stable error codes for programmatic error handling ([0ae48fb](https://github.com/bentruyman/cli/commit/0ae48fbbd5c0f1d334739c37ebc72c01a79a6f41))

# [1.1.0](https://github.com/bentruyman/cli/compare/1.0.3...1.1.0) (2026-01-26)

### Bug Fixes

- show correct help when subcommand is missing from nested commands ([9376a44](https://github.com/bentruyman/cli/commit/9376a44ed68afd2400dbf2e2ab38631233e4395c))

### Features

- add automated changelog generation to release process ([eb8ca6c](https://github.com/bentruyman/cli/commit/eb8ca6cbe1c18bd3a7dfea2c2a75e123d8c30cdd))
- add shell completion generation for bash, zsh, and fish ([9b68354](https://github.com/bentruyman/cli/commit/9b68354065ba0498e6e18efb98520979249cb92b))

All notable changes to this project will be documented in this file.

## [1.0.2](https://github.com/bentruyman/cli/compare/1.0.1...1.0.2) (2026-01-06)

### Bug Fixes

- show built-in flags alongside user-defined flags ([4d4cbec](https://github.com/bentruyman/cli/commit/4d4cbec))

## [1.0.1](https://github.com/bentruyman/cli/releases/tag/1.0.1) (2026-01-02)

Initial release.
