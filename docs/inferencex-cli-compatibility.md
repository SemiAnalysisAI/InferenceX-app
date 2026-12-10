# InferenceX CLI 1.x compatibility

## Contract

- Human summary wording and diagnostic message text are not machine-readable contracts.
- Evidence `schema_version` is versioned independently of the npm package. Read the recorded schema and contract versions; never infer them from the package version.
- Linux and macOS on Node 24 and 26 are qualified. Windows is not.
- Completed evidence bundles are immutable. Write reports to sibling paths.

## Upgrading from 0.11 and earlier

- Old helper scripts are not 1.x query interfaces. Run the `inferencex` command each one names; see the [CLI reference](../packages/skills/skills/inferencex-api/references/cli.md).
- Replay a 0.11-era export with that pinned historical package.
- `install --force` upgrades an old installation but keeps unmanaged files, so a leftover helper may remain; it is not part of the package.
- Project and user installations are independent. Check status with the scope you installed with.

## Not yet enforced

- 1.x is additive-only: commands, arguments, required output fields and their meanings, nullability, units, closed enums, CSV column order and exit codes never change or disappear; a breaking change needs a new major version. Tests pin today's CSV column order and exit codes (`packages/skills/test/`), but nothing compares a candidate with the last published version.
