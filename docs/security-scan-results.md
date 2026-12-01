# CampusHub Security Scan Results (Lab 10)

Scans run on 2026-11-30 from the repo root (`campushub/`) and the React client (`client/`).

Tools:

- `npm audit` for dependency vulnerabilities (root and `client/`)
- `eslint-plugin-security` (recommended config, added to `eslint.config.mjs`) for the backend source in `src/` and `shared/`, run with `npm run lint`

## Result

| Scan | Before | After |
| --- | --- | --- |
| `npm audit` (root) | 29 vulnerabilities: 1 critical, 2 high, 26 moderate | **0 critical, 0 high**, 18 moderate (dev-only, see below) |
| `npm audit` (client) | 10 vulnerabilities: 1 critical, 9 moderate | **0 vulnerabilities** |
| `npm audit --audit-level=high` (root) | fails | **passes (exit code 0)** |
| ESLint security rules (`src/`, `shared/`) | 3 warnings | **0 problems** |

So there are zero high or critical severity vulnerabilities left in dependencies or source.

### High / critical findings that were fixed

| Package | Severity | Advisory | Fix |
| --- | --- | --- | --- |
| cross-spawn 7.0.0 - 7.0.6 (root and client) | critical | Command injection on Windows when spawning batch files (GHSA-ghv9-86vm-4v8m) | `npm audit fix`, now 7.1.2 |
| mongoose 9.0.0 - 9.11.3 | high | Connection-level sanitizeFilter not applied (GHSA-gg4r-jv3p-qx3c), discriminator key / inherited property issues (GHSA-wr5m-5jph-8m96, GHSA-8332-j7wj-wjw4), prototype pollution via Schema.prototype.virtual() (GHSA-6972-9mcm-vhwj) | `npm audit fix`, now 9.13.1 |
| body-parser 2.0.0 - 2.3.0 | high | DoS via trailing bytes after a compressed request body (GHSA-27r3-jxmh-p828) | `npm audit fix`, now 2.4.0 |

### The 18 remaining moderate findings

All 18 are inside Jest's own toolchain (`glob` and `minimatch` pulled in by `jest`, `@jest/core`, `@jest/reporters`, `babel-plugin-istanbul`, `test-exclude`). They are dev dependencies used only when running tests, never shipped with the API or the client. npm's only offered fix is `npm audit fix --force`, which swaps Jest for a different version and is marked as a breaking change, so I left them and will update Jest when a normal fix comes out. None of them is high or critical.

### ESLint security findings and triage

| File | Rule | Triage | What was done |
| --- | --- | --- | --- |
| `src/services/reservation.service.ts:16` | `security/detect-unsafe-regex` | Real (low). The ISO date regex had `(\.\d+)?`, an unbounded repeat inside a repeated group, which is the pattern that can cause ReDoS. | Fraction capped at 9 digits and written as `(\.\d{1,9}\|)`, plus a 35 character length check before the regex runs. |
| `src/services/reservation.service.ts:24` | `security/detect-object-injection` | False positive. `payload[field]` only ever uses hardcoded field names, never request data. | Kept, with a comment and a one-line disable explaining why. Prototype keys are also stripped by the new sanitize middleware. |
| `src/config/env.ts:12` | `security/detect-object-injection` | False positive. `process.env[name]` is only called with constant names. | Kept, with a comment and a one-line disable. |

While fixing these, the new auth code was flagged once (`security/detect-possible-timing-attacks` on `token === ''`). That was a false positive too (comparing against an empty string leaks nothing), but I changed it to `token.length === 0` so the scan is clean without a disable.

## After: scan output

### `npm run lint` (ESLint with security rules)

```
> campushub@1.0.0 lint
> eslint src shared

(no output, exit code 0: 0 errors, 0 warnings)
```

### `npm audit --audit-level=high` (root)

Exit code 0. Full `npm audit` output:

```
# npm audit report

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
    jest-cli  >=30.5.0
    Depends on vulnerable versions of @jest/core
    Depends on vulnerable versions of jest-config
    node_modules/jest-cli
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies
      babel-jest  >=30.5.0
      Depends on vulnerable versions of @jest/transform
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/babel-jest

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch

18 moderate severity vulnerabilities

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```

### `npm audit` (client)

```
found 0 vulnerabilities
```

## Before: scan output

### ESLint with security rules (before fixes)

```

src/config/env.ts
  12:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection

src/services/reservation.service.ts
  16:3   warning  Unsafe Regular Expression                   security/detect-unsafe-regex
  24:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection

✖ 3 problems (0 errors, 3 warnings)

```

<details>
<summary>npm audit (root, before fixes)</summary>

```
# npm audit report

body-parser  2.0.0 - 2.3.0
Severity: high
body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body - https://github.com/advisories/GHSA-27r3-jxmh-p828
fix available via `npm audit fix`
node_modules/body-parser

cross-spawn  7.0.0 - 7.0.6
Severity: critical
cross-spawn: Command injection on Windows when spawning batch files - https://github.com/advisories/GHSA-ghv9-86vm-4v8m
fix available via `npm audit fix`
node_modules/cross-spawn

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
    jest-cli  >=30.5.0
    Depends on vulnerable versions of @jest/core
    Depends on vulnerable versions of jest-config
    node_modules/jest-cli
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies
      babel-jest  >=30.5.0
      Depends on vulnerable versions of @jest/transform
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/babel-jest

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch
  @eslint/config-array  0.23.0 - 0.23.5
  Depends on vulnerable versions of minimatch
  node_modules/@eslint/config-array
  @typescript-eslint/typescript-estree  6.16.0 - 8.72.2
  Depends on vulnerable versions of minimatch
  node_modules/@typescript-eslint/typescript-estree
    @typescript-eslint/parser  6.16.0 - 8.72.2
    Depends on vulnerable versions of @typescript-eslint/typescript-estree
    node_modules/@typescript-eslint/parser
      typescript-eslint  <=8.72.2
      Depends on vulnerable versions of @typescript-eslint/eslint-plugin
      Depends on vulnerable versions of @typescript-eslint/parser
      Depends on vulnerable versions of @typescript-eslint/typescript-estree
      Depends on vulnerable versions of @typescript-eslint/utils
      node_modules/typescript-eslint
    @typescript-eslint/type-utils  6.16.0 - 8.72.2
    Depends on vulnerable versions of @typescript-eslint/typescript-estree
    Depends on vulnerable versions of @typescript-eslint/utils
    node_modules/@typescript-eslint/type-utils
      @typescript-eslint/eslint-plugin  6.16.0 - 8.72.2
      Depends on vulnerable versions of @typescript-eslint/type-utils
      Depends on vulnerable versions of @typescript-eslint/utils
      node_modules/@typescript-eslint/eslint-plugin
    @typescript-eslint/utils  6.16.0 - 8.72.2
    Depends on vulnerable versions of @typescript-eslint/typescript-estree
    node_modules/@typescript-eslint/utils
  eslint  10.0.0-alpha.0 - 10.14.0
  Depends on vulnerable versions of minimatch
  node_modules/eslint

mongoose  9.0.0 - 9.11.3
Severity: high
Mongoose: Connection-level sanitizeFilter not applied - https://github.com/advisories/GHSA-gg4r-jv3p-qx3c
Mongoose: Discriminator key values matching inherited properties (e.g. __t: 'constructor') bypass schema casting and can poison collections - https://github.com/advisories/GHSA-wr5m-5jph-8m96
Mongoose walks into inherited properties when hydrating, setting, and merging, allowing overwrites of built-in functions (denial of service) and shared schema state - https://github.com/advisories/GHSA-8332-j7wj-wjw4
Mongoose: Prototype pollution via Schema.prototype.virtual() - https://github.com/advisories/GHSA-6972-9mcm-vhwj
fix available via `npm audit fix`
node_modules/mongoose

29 vulnerabilities (26 moderate, 2 high, 1 critical)

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```

</details>

<details>
<summary>npm audit (client, before fixes)</summary>

```
# npm audit report

cross-spawn  7.0.0 - 7.0.6
Severity: critical
cross-spawn: Command injection on Windows when spawning batch files - https://github.com/advisories/GHSA-ghv9-86vm-4v8m
fix available via `npm audit fix`
node_modules/cross-spawn

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix`
node_modules/minimatch
  @eslint/config-array  0.23.0 - 0.23.5
  Depends on vulnerable versions of minimatch
  node_modules/@eslint/config-array
  @typescript-eslint/typescript-estree  6.16.0 - 8.72.2
  Depends on vulnerable versions of minimatch
  node_modules/@typescript-eslint/typescript-estree
    @typescript-eslint/parser  6.16.0 - 8.72.2
    Depends on vulnerable versions of @typescript-eslint/typescript-estree
    node_modules/@typescript-eslint/parser
      typescript-eslint  <=8.72.2
      Depends on vulnerable versions of @typescript-eslint/eslint-plugin
      Depends on vulnerable versions of @typescript-eslint/parser
      Depends on vulnerable versions of @typescript-eslint/typescript-estree
      Depends on vulnerable versions of @typescript-eslint/utils
      node_modules/typescript-eslint
    @typescript-eslint/type-utils  6.16.0 - 8.72.2
    Depends on vulnerable versions of @typescript-eslint/typescript-estree
    Depends on vulnerable versions of @typescript-eslint/utils
    node_modules/@typescript-eslint/type-utils
      @typescript-eslint/eslint-plugin  6.16.0 - 8.72.2
      Depends on vulnerable versions of @typescript-eslint/type-utils
      Depends on vulnerable versions of @typescript-eslint/utils
      node_modules/@typescript-eslint/eslint-plugin
    @typescript-eslint/utils  6.16.0 - 8.72.2
    Depends on vulnerable versions of @typescript-eslint/typescript-estree
    node_modules/@typescript-eslint/utils
  eslint  10.0.0-alpha.0 - 10.14.0
  Depends on vulnerable versions of minimatch
  node_modules/eslint

10 vulnerabilities (9 moderate, 1 critical)

To address all issues, run:
  npm audit fix
```

</details>
