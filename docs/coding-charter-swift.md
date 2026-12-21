---
language: swift
applies-to:
  - "**/*.swift"
---

# Code Standards: Swift

These mandates apply to Swift files, in addition to the core charter. They are mandates, not preferences; violations are reviewable findings.

The baseline is iOS 27, built with Xcode 27 or later in the Swift 6 language mode. Code uses what that baseline offers, with no fallbacks for older releases.

This charter builds on Swift's published guidance rather than restating it. Where it is silent, the [Swift API Design Guidelines](https://www.swift.org/documentation/api-design-guidelines/) govern, then [The Swift Programming Language](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/) and Apple's [SwiftUI documentation](https://developer.apple.com/documentation/swiftui). [Google's Swift Style Guide](https://google.github.io/swift/) settles style questions those leave open. The community resources under [Further reading](#further-reading) explain and illustrate; they never override a mandate.

The mandates target the mistakes code written by habit makes in Swift: patterns from older tutorials, reference types where values would do, silenced concurrency errors, and protocols that exist only for mocks.

## How the core charter applies to Swift

- **M-2.** Doc comments are `///` lines. Tool directives are `// swift-tools-version:`, `// swift-format-ignore: <RuleName>`, `// swiftlint:` and `// MARK:`, which Xcode reads to build its jump bar.
- **M-10.** A nested `if` inside a `case` becomes a `where` clause or a pattern.
- **M-11.** A named error is an `enum` or `struct` conforming to `Error` (S-4), not a class (S-5).
- **M-15.** A target is Swift's only namespace, so files in different folders of one target share it. Folders still follow the domain: group by feature, never by `Views/`, `ViewModels/` and `Models/` at the root of an app.
- **M-16.** A type's protocol conformances, and the small private subviews only it uses, may stay in its file.
- **M-17.** Swift tests live in a test target: `Tests/<Target>Tests/` in a package, the app's test target in an Xcode project. Inside it they mirror the source folders, and `ScheduleBuilder.swift` is tested by `ScheduleBuilderTests.swift`. There is no `__tests__/` folder.
- **M-20.** A suppression names one rule, covers as little as the tool allows, and gives a reason. SwiftLint covers one line: `// swiftlint:disable:next <rule> - <reason>`. `// swift-format-ignore: <RuleName>` covers the following declaration or statement. swift-format reads everything after the colon as rule names, so the reason goes in the doc comment of that declaration, or of the one enclosing the statement. The bare `// swift-format-ignore` is banned. Compiler warnings are silenced with [`@diagnose(<Group>, as: ignored, reason: "...")`](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0522-source-warning-control.md).

## S-1 — Swift 6 mode, formatted and free of warnings

Every target compiles in the Swift 6 language mode with Approachable Concurrency on. App and UI targets set default actor isolation to `MainActor`; packages that hold no UI leave it `nonisolated`. Every file is formatted by `swift-format` with the repository's configuration, and builds produce no warnings.

`#available` checks and `@available` annotations for releases below the baseline are dead code. Delete them.

Source: [Adopting strict concurrency](https://developer.apple.com/documentation/swift/adoptingswift6), [Build settings reference](https://developer.apple.com/documentation/xcode/build-settings-reference#Approachable-Concurrency), [Approachable concurrency vision](https://github.com/swiftlang/swift-evolution/blob/main/visions/approachable-concurrency.md), [swift-format](https://github.com/swiftlang/swift-format).

## S-2 — Names read clearly at the call site

- Methods and argument labels read as a phrase: `queue.insert(job, at: index)`, not `queue.insertJob(job, index)`.
- A method with a side effect is a verb (`sort()`); one that returns a new value is a noun or participle (`sorted()`).
- Booleans read as assertions: `isEmpty`, `hasUnreadMessages`.
- Protocols that describe what something is are nouns (`Collection`); those that describe a capability end in `-able`, `-ible` or `-ing`. No `Protocol` suffix, no `I` prefix, no `Impl`.
- No type information in names (`nameString`), no leading underscores, and no `get` prefix.

Source: [Naming](https://www.swift.org/documentation/api-design-guidelines/#naming), [Omit needless words](https://www.swift.org/documentation/api-design-guidelines/#omit-needless-words), [Argument labels](https://www.swift.org/documentation/api-design-guidelines/#argument-labels).

## S-3 — Optionals are unwrapped, never forced

Force unwrapping (the postfix `value!`), `try!`, `as!` and implicitly unwrapped properties are banned outside tests; `@IBOutlet` is the one exception. Unwrap with `if let value`, `guard let value` or `??`. When absence means a programmer error, say so: `guard let url else { preconditionFailure("Bundled config is missing") }`.

A `??` default must be a correct answer, not a way to hide missing data. Preconditions are checked with `guard` and leave early, so the success path stays unindented.

Source: [Force unwrapping and force casts](https://google.github.io/swift/#force-unwrapping-and-force-casts), [Implicitly unwrapped optionals](https://google.github.io/swift/#implicitly-unwrapped-optionals), [Guards for early exits](https://google.github.io/swift/#guards-for-early-exits).

## S-4 — Failures are thrown and handled once

- A function that can fail `throws`. `Result`, optional errors and completion handlers are not used to report failure in new code.
- Errors callers branch on are cases of a named `Error` type. Errors shown to people conform to `LocalizedError`.
- Plain `throws` is the default. Typed throws (`throws(ParseError)`) is for a closed set of errors that callers handle exhaustively.
- `try?` is only for a failure that cannot matter. An empty `catch` is banned.
- `CancellationError` is not a failure: it is never logged as an error or shown to a person.
- Cleanup goes in `defer`, which may `await`.

Source: [Error handling](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/errorhandling/), [Specifying the error type](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/errorhandling/#Specifying-the-Error-Type).

## S-5 — Value types first, and illegal states can't be built

Data is a `struct` or an `enum` with `let` properties. A class is for identity or shared mutable state; it is `final`, and an `actor` when that state is used from several isolation domains.

States that exclude each other are an enum with associated values, never a set of booleans and optionals:

```swift
enum LoadState {
    case loading
    case loaded([Order])
    case failed(OrderError)
}
```

A `switch` over an enum the project owns lists every case. `default` hides the next case someone adds.

Source: [Choosing between structures and classes](https://developer.apple.com/documentation/swift/choosing-between-structures-and-classes), [Value and reference types](https://www.swift.org/documentation/articles/value-and-reference-types.html).

## S-6 — Protocols earn their place

Start with a concrete type. A protocol exists when there are two real implementations, or generic code needs the constraint. If only the test suite swaps it, there is no protocol: pass a value, a closure or a configured concrete type instead.

Prefer `some Protocol` to `any Protocol`; `any` is for values whose concrete type genuinely varies at run time. Inheritance is for framework classes that require it.

Source: [Opaque and boxed protocol types](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/opaquetypes/#Differences-Between-Opaque-Types-and-Boxed-Protocol-Types).

## S-7 — Data races are fixed, not silenced

- Async work is `async`/`await`. `DispatchQueue`, `DispatchSemaphore`, `OperationQueue` and completion handlers are used only to bridge an API that has no async form, wrapped once in a checked continuation.
- UI state stays on the main actor. Work that is slow enough to drop frames moves off it with `@concurrent`, not `Task.detached`.
- Shared mutable state is an `actor`, or a `Mutex` when access must be synchronous. Actor state is checked again after every `await`, because it may have changed.
- Types that cross isolation are `Sendable` because their contents are.
- `@unchecked Sendable`, `nonisolated(unsafe)`, `assumeIsolated` and `@preconcurrency` are last resorts. Each has a doc comment on its declaration naming what makes it safe; `@preconcurrency import`, which cannot carry one, is allowed only for a module that has not adopted Swift 6.

Source: [Concurrency](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/concurrency/), [Data race safety](https://www.swift.org/migration/documentation/swift-6-concurrency-migration-guide/dataracesafety/), [Common problems](https://www.swift.org/migration/documentation/swift-6-concurrency-migration-guide/commonproblems/), [`Mutex`](https://developer.apple.com/documentation/synchronization/mutex).

## S-8 — Every task has an owner and an end

Prefer structured concurrency: `async let` for a fixed number of children, a task group for a variable number. In SwiftUI, work tied to a view's lifetime goes in `.task` or `.task(id:)`, which cancel it.

`Task { }` is for starting async work from synchronous code, such as a button action. One that outlives that action is stored and cancelled by its owner. A task that can throw handles its errors inside. Long loops check for cancellation.

A closure or task that `self` stores captures `self` weakly when it would otherwise keep it alive.

Source: [Tasks and task groups](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/concurrency/#Tasks-and-Task-Groups), [Task cancellation](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/concurrency/#Task-Cancellation), [Strong reference cycles for closures](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/automaticreferencecounting/#Strong-Reference-Cycles-for-Closures).

## S-9 — One source of truth for SwiftUI state

| The view                              | Uses                                   |
| ------------------------------------- | -------------------------------------- |
| owns the value or `@Observable` model | `@State private var`                   |
| only reads it                         | `let`                                  |
| edits a value its parent owns         | `@Binding`                             |
| edits an `@Observable` model's fields | `@Bindable`                            |
| shares it across a deep hierarchy     | `@Environment`, with `@Entry` for keys |

Shared models are `@Observable` classes. `ObservableObject`, `@Published`, `@StateObject`, `@ObservedObject` and `@EnvironmentObject` are banned in new code. State that can be computed from other state is a computed property, never a second copy kept in step with `onChange`.

Source: [Managing user interface state](https://developer.apple.com/documentation/swiftui/managing-user-interface-state), [Managing model data](https://developer.apple.com/documentation/swiftui/managing-model-data-in-your-app), [Migrating to `@Observable`](https://developer.apple.com/documentation/swiftui/migrating-from-the-observable-object-protocol-to-the-observable-macro).

## S-10 — Views are small and `body` is cheap

`body` describes the interface and does nothing else: no I/O, no sorting or filtering large collections, no creating formatters. Logic worth testing lives in the model, where a test can reach it without a view.

A section with its own state or purpose is its own `View` struct, not a computed property or a `@ViewBuilder` method. `AnyView` is banned. `ForEach` uses stable identity from the data, never an index or a fresh `UUID()`. Every screen has a `#Preview`.

Source: [Declaring a custom view](https://developer.apple.com/documentation/swiftui/declaring-a-custom-view), [Understanding and improving SwiftUI performance](https://developer.apple.com/documentation/xcode/understanding-and-improving-swiftui-performance).

## S-11 — Write for the SDK you build with

Old idioms are banned where a current one exists:

- `NavigationStack` or `NavigationSplitView` with `navigationDestination(for:)`, not `NavigationView`.
- `Tab` inside `TabView`, not `.tabItem`.
- `foregroundStyle`, not `foregroundColor`; `.clipShape(.rect(cornerRadius:))`, not `.cornerRadius`.
- `#Preview`, not `PreviewProvider`.
- `Observations` or `AsyncSequence`, not new Combine pipelines.
- `FormatStyle` (`date.formatted(...)`), not `DateFormatter` or `String(format:)`.
- SwiftData for new persistence, not Core Data.
- `Logger` with explicit privacy for values, not `print` or `NSLog`.
- Swift Package Manager, not CocoaPods or Carthage.

System components come before custom ones, so the app picks up Liquid Glass and later design changes. UIKit is for what SwiftUI cannot do, wrapped in one representable. An API you do not recognise is looked up in Apple's documentation, never guessed.

Source: [SwiftUI updates](https://developer.apple.com/documentation/updates/swiftui), [New navigation types](https://developer.apple.com/documentation/swiftui/migrating-to-new-navigation-types), [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass), [Logging](https://developer.apple.com/documentation/os/logging).

## S-12 — Every screen works for everyone

- Text uses semantic styles (`.body`, `.headline`), so it scales with Dynamic Type. Fixed font sizes are banned.
- Anything tappable is a `Button` or another control, not `onTapGesture`. Icon-only controls have a text label: `Button("Add", systemImage: "plus", action: add)` with `.labelStyle(.iconOnly)`.
- Images carry a label, or are marked `Image(decorative:)`. Colour is never the only signal.
- Text people read is localizable through a String Catalog, and never assembled by joining fragments.

Source: [Accessibility fundamentals](https://developer.apple.com/documentation/swiftui/accessibility-fundamentals), [String Catalogs](https://developer.apple.com/documentation/xcode/localizing-and-varying-text-with-a-string-catalog), [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/).

## S-13 — The smallest access level that works

Declarations are `private` unless something else uses them, and `public` only when another module does. Properties others may read but not write are `private(set)`. Every `public` declaration has a `///` comment that opens with a one-sentence summary. Core M-2's no-dumb-comments bar applies to it.

Dependencies are passed in through initializers or the SwiftUI environment. A mutable `static var shared` is banned.

Source: [Access levels](https://google.github.io/swift/#access-levels), [Documentation comments](https://google.github.io/swift/#documentation-comments), [Unsafe global and static variables](https://www.swift.org/migration/documentation/swift-6-concurrency-migration-guide/commonproblems/#Unsafe-Global-and-Static-Variables).

## S-14 — Tests use Swift Testing

New tests use `@Test`, `#expect` and `try #require`. XCTest is only for UI automation and performance tests. Suites are structs that build fresh state in `init`, so tests pass in any order and in parallel.

Several cases of one behaviour are one parameterized test. Async code is awaited, or observed with `confirmation`; sleeping in a test is banned. Tests exercise models and logic, not a view's internals. Core M-18 applies.

Source: [Swift Testing](https://developer.apple.com/documentation/testing), [Migrating from XCTest](https://developer.apple.com/documentation/testing/migratingfromxctest), [Parameterized tests](https://developer.apple.com/documentation/testing/parameterizedtesting).

## Further reading

Reach for these when a mandate needs more depth. Where one disagrees with this charter or with Apple's documentation, the charter wins, then Apple.

**Tools for agents**

- Apple's `xcode` plugin for Claude Code builds, tests, renders previews and searches Apple's documentation: `claude plugin install xcode@claude-plugins-official`. For other agents, see [Giving external agents access to Xcode](https://developer.apple.com/documentation/xcode/giving-external-agents-access-to-xcode).

**Community skills.** Read a third-party skill before installing it.

- SwiftUI: [SwiftUI Pro](https://github.com/twostraws/SwiftUI-Agent-Skill), by Paul Hudson
- SwiftData: [SwiftData Pro](https://github.com/twostraws/SwiftData-Agent-Skill), by Paul Hudson
- Concurrency: [Swift Concurrency](https://github.com/AvdLee/Swift-Concurrency-Agent-Skill), by Antoine van der Lee
- Testing: [Swift Testing](https://github.com/AvdLee/Swift-Testing-Agent-Skill), by Antoine van der Lee
- Everything else: the [Swift Agent Skills](https://github.com/twostraws/Swift-Agent-Skills) directory

**Community guides**

- Concurrency: [Problematic Swift concurrency patterns](https://www.massicotte.org/problematic-patterns/) by Matt Massicotte, and [Swift Concurrency by Example](https://www.hackingwithswift.com/quick-start/concurrency)
- SwiftUI: [SwiftUI by Example](https://www.hackingwithswift.com/quick-start/swiftui), and [Fatbobman's blog](https://fatbobman.com/en/) for SwiftUI and SwiftData internals
- General: [SwiftLee](https://www.avanderlee.com/), [Swift by Sundell](https://www.swiftbysundell.com/) and [Use Your Loaf](https://useyourloaf.com/)
- Style: [Airbnb's Swift Style Guide](https://github.com/airbnb/swift)

## Review tiers

Rules named here are `swift-format` rules and [SwiftLint](https://realm.github.io/SwiftLint/rule-directory.html) rules. Many are off by default in both tools. Whether a rule enforces its mandate for a given file is what the review method's coverage step measures.

**Tier A — objective**

| Mandate                                            | Enforceable by                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| S-1 formatted                                      | swift-format: `swift format lint --strict`                                                                 |
| S-1 language mode, isolation, dead availability    | _(no rule — always reviewed by reading)_                                                                   |
| S-2 casing and leading underscores                 | swift-format: `AlwaysUseLowerCamelCase`, `TypeNamesShouldBeCapitalized`, `NoLeadingUnderscores`            |
| S-3 no force unwraps, tries or casts               | SwiftLint: `force_unwrapping`, `force_try`, `force_cast`                                                   |
| S-3 no implicitly unwrapped properties             | SwiftLint: `implicitly_unwrapped_optional`                                                                 |
| S-4 no empty `catch`, no `Result` for failure      | _(no rule — always reviewed by reading)_                                                                   |
| S-7 no GCD; unsafe opt-outs are justified          | _(no rule — always reviewed by reading)_                                                                   |
| S-8 tasks handle their errors                      | SwiftLint: `unhandled_throwing_task`                                                                       |
| S-9 `@State` is private                            | SwiftLint: `private_swiftui_state`                                                                         |
| S-9 no `ObservableObject` family                   | _(no rule — always reviewed by reading)_                                                                   |
| S-10 no `AnyView`, stable `ForEach` identity       | _(no rule — always reviewed by reading)_                                                                   |
| S-11 banned old idioms                             | _(no rule — always reviewed by reading)_                                                                   |
| S-12 images labelled, tappable views are controls  | SwiftLint: `accessibility_label_for_image`, `accessibility_trait_for_button`                               |
| S-12 no fixed font sizes, text is localizable      | _(no rule — always reviewed by reading)_                                                                   |
| S-13 public declarations documented                | swift-format: `AllPublicDeclarationsHaveDocumentation`, `BeginDocumentationCommentWithOneLineSummary`      |
| S-13 no mutable shared statics                     | _(no rule — always reviewed by reading)_                                                                   |
| S-14 Swift Testing for new tests, no sleeping      | _(no rule — always reviewed by reading)_                                                                   |
| M-20 no blanket suppressions (Swift)               | SwiftLint: `blanket_disable_command`                                                                       |
| M-20 suppressions carry a reason (Swift)           | _(no rule — always reviewed by reading)_                                                                   |

**Tier B — judgment**

| Mandate                              | The judgment it needs                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| S-2 names read at the call site      | does the call read as a phrase without opening the declaration?                 |
| S-3 honest defaults                  | is this `??` value a correct answer, or is it hiding missing data?              |
| S-5 value types and state modelling  | can this type hold a combination of values that should never occur?             |
| S-6 protocol earns its place         | does anyone other than the test suite swap this?                                |
| S-7 isolation is right               | what protects this state, and is it still true after the `await`?               |
| S-8 task ownership                   | who cancels this task, and what does it keep alive until then?                  |
| S-9 one source of truth              | could two copies of this value disagree?                                        |
| S-10 view size and `body` cost       | does this section have its own state or purpose? what runs on every update?     |
| S-13 access level                    | does anything outside this scope use it?                                        |
| S-14 test shape                      | would a failure alone tell you what broke and for which input?                  |
