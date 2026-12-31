---
language: python
applies-to:
  - "**/*.py"
  - "**/*.pyi"
---

# Code Standards: Python

These mandates apply to Python files, in addition to the core charter. They are mandates, not preferences; violations are reviewable findings.

This charter builds on published guidance rather than restating it. Where it is silent, the [Google Python Style Guide](https://google.github.io/styleguide/pyguide.html) governs, then [PEP 8](https://peps.python.org/pep-0008/). For types, the typing documentation's [best practices](https://typing.python.org/en/latest/reference/best_practices.html) and [modernizing guide](https://typing.python.org/en/latest/guides/modernizing.html) govern. This charter departs from Google in three places: names may be imported directly from a module, line length belongs to the formatter, and the linter is Ruff, not pylint.

The mandates target two kinds of dated Python: code written as if types were optional, where a `dict[str, Any]` travels through five functions, and code written by habit from Java or from Python releases that are years old.

## How the core charter applies to Python

Python's conventions override some core mandates on `.py` and `.pyi` files:

- **M-2.** A doc comment is a docstring (P-14). Tool directives are `# noqa`, `# type: ignore`, `# pyright:`, `# ruff:`, `# fmt:` and `# pragma:` comments, a shebang, and `# /// script` metadata.
- **M-10.** The construct is `match`. A `case` with a guard (`case Refund(amount=a) if a > limit:`) is flat and allowed; `if` statements nested in a `case` body are the smell.
- **M-11.** "Throw" is `raise`. P-7 adds what a Python exception needs.
- **M-15.** Code is grouped into packages by domain. Inside a domain package, modules are named for concepts (`orders/pricing.py`). A role folder (`orders/repositories/`) appears only when that role holds several modules, never one folder per role from the start.
- **M-16.** The unit is the module, not the class. A module holds one topic, including the few small classes and functions that make it up; one class per file is a Java habit. A package's exceptions live in its `errors.py` once more than one module raises them.
- **M-17.** Tests live in a `tests/` directory at the project root that mirrors the package: `src/shop/orders/pricing.py` is covered by `tests/orders/test_pricing.py`. There is no `__tests__/` folder. This is the [layout pytest recommends](https://docs.pytest.org/en/stable/explanation/goodpractices.html#choosing-a-test-layout).
- **M-20.** A suppression names its rule and gives a reason in a second comment: `# type: ignore[arg-type]  # stubs miss the bytes overload`, `# noqa: S603  # arguments are constants`. A bare `# type: ignore`, a bare `# noqa` and a file-wide `# ruff: noqa` are banned.

## P-1 — One toolchain, strict, in CI

`pyproject.toml` declares the project, its `requires-python` and its tool configuration. A lockfile is committed. Ruff formats and lints. A type checker runs in strict mode (`mypy --strict` or Pyright's `strict`), and CI fails on any of the three.

A new project uses [uv](https://docs.astral.sh/uv/concepts/projects/layout/), a `src/` layout and [dependency groups](https://docs.astral.sh/uv/concepts/projects/dependencies/) for development tools. Black, isort, flake8 and pylint are not added to a project; Ruff replaces them. `setup.py`, `setup.cfg` and a hand-maintained `requirements.txt` are not added either.

An older project adopts strict checking with a list of exempt modules that only shrinks. New modules never join the list.

Source: [Ruff configuration](https://docs.astral.sh/ruff/configuration/), [mypy `--strict`](https://mypy.readthedocs.io/en/stable/command_line.html#cmdoption-mypy-strict), [src layout](https://packaging.python.org/en/latest/discussions/src-layout-vs-flat-layout/).

## P-2 — Write the Python of `requires-python`

`requires-python` names a [supported release](https://devguide.python.org/versions/), and a new project starts on 3.14 or later. Code uses what its minimum release offers. An idiom applies only when `requires-python` allows it, and old forms are banned from that release on:

| From | Write                                                                                        | Not                                                  |
| ---- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 3.10 | `list[str]`, `X \| Y`, `X \| None`, `collections.abc.Sequence`                               | `List`, `Union`, `Optional`, `typing.Sequence`       |
| 3.10 | `zip(a, b, strict=True)` when the lengths must match                                         | `zip(a, b)` that silently drops the tail             |
| 3.11 | `StrEnum`, `Self`, `datetime.UTC`, `tomllib`                                                 | `class Color(str, Enum)`, a `TypeVar` bound to the class, `timezone.utc` |
| 3.11 | `asyncio.TaskGroup`, `asyncio.timeout`                                                       | `asyncio.gather` without `return_exceptions=True`    |
| 3.12 | `class Box[T]`, `def first[T](...)`, `type UserId = int`                                     | `TypeVar`, `Generic[T]`, `TypeAlias`                 |
| 3.12 | `@override` on every method that overrides one, `itertools.batched`                          | an unmarked override, a hand-written chunker         |
| 3.13 | `TypeIs`, `ReadOnly`, `@warnings.deprecated`                                                 | `TypeGuard` for plain narrowing, a "deprecated" docstring |
| 3.14 | unquoted forward references                                                                  | `"Order"`, `from __future__ import annotations`      |
| 3.15 | `lazy import` for a slow dependency                                                          | an `import` inside a function                        |

f-strings replace `%` and `.format()` everywhere except log calls (P-15).

Source: [Modernizing superseded typing features](https://typing.python.org/en/latest/guides/modernizing.html), [What's New in Python](https://docs.python.org/3/whatsnew/).

## P-3 — Everything is typed, and `Any` is not a type

- Every function, public or private, annotates its parameters and its return, `-> None` included. Local variables are annotated only when the checker cannot infer them.
- `Any` is banned. A value of unknown type is `object`, which forces a check before use. An untyped library is wrapped once, and its `Any` stops at that wrapper.
- Generics carry their arguments: `dict[str, Order]`, never a bare `dict`.
- Parameters accept the widest type that works (`Iterable[Order]`, `Mapping[str, int]`). Returns are concrete (`list[Order]`).
- `cast` is a suppression: it carries a reason, like any other under M-20. Narrow with `isinstance`, `TypeIs` or a parse instead.
- A function that returns `X | None` has a caller that handles `None`. When absence is a failure, raise.

Source: [Using `Any` and `object`](https://typing.python.org/en/latest/reference/best_practices.html#using-any-and-object), [Arguments and return types](https://typing.python.org/en/latest/reference/best_practices.html#arguments-and-return-types).

## P-4 — Parse at the boundary, then trust the type

Data from outside the process (a request, a queue message, a file, a vendor response, a model's output) is parsed into a named type where it enters. After that, no code re-checks it. `dict[str, Any]`, and any dictionary whose keys are known in advance, never crosses a function boundary.

- Untrusted input is a Pydantic model. Wire names are mapped with field aliases, not in the code that uses the value.
- Values made inside the program are `@dataclass(frozen=True, slots=True, kw_only=True)`. Leave out `frozen` only when the object exists to change.
- `TypedDict` is for a dictionary some other API insists on. `namedtuple` and tuples with more than two unlabelled fields are not used for new types.
- Identifiers that must not be swapped are `NewType`s: `OrderId = NewType("OrderId", str)`.

```python
class OrderPlaced(BaseModel):
    model_config = ConfigDict(frozen=True)

    order_id: OrderId = Field(alias="orderId")
    placed_at: AwareDatetime


def handle(message: bytes) -> None:
    fulfil(OrderPlaced.model_validate_json(message))
```

Source: [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/), [Dataclasses](https://docs.python.org/3/library/dataclasses.html), [`NewType`](https://docs.python.org/3/library/typing.html#newtype).

## P-5 — Closed sets are types, and matches are exhaustive

A value drawn from a fixed set is a `StrEnum` or a `Literal`, never a bare `str` compared with string constants. Alternatives that carry different data are a union of dataclasses, not one class with optional fields and a flag that says which are set.

Code that branches on a closed set ends in `assert_never`, so adding a member fails the type check at every place that must change:

```python
match payment:
    case Card(last_four=digits):
        return f"Card ending {digits}"
    case StoreCredit():
        return "Store credit"
    case _:
        assert_never(payment)
```

Source: [Unreachable code and exhaustiveness checking](https://typing.python.org/en/latest/guides/unreachable.html), [`enum`](https://docs.python.org/3/library/enum.html).

## P-6 — Functions first, classes for state, protocols for seams

- Behaviour with no state is a module-level function. A class whose methods never use `self`, a class of `@staticmethod`s, and a class with only `__init__` and one method are functions in disguise.
- A class exists when several operations share state or an invariant. Collaborators are passed to `__init__` and typed.
- A seam is a `Protocol`, declared in the module that consumes it and holding only the methods that consumer calls. It exists only when there is a second real implementation; a test fake does not count. An `ABC` is for shared implementation, never for a bare interface.
- Reuse is composition. Inheritance is for a true subtype or a framework that requires it. Mixins, metaclasses and `__getattr__` dispatch are banned in application code.

Source: [Protocols](https://typing.python.org/en/latest/reference/protocols.html), [Power features](https://google.github.io/styleguide/pyguide.html#219-power-features).

## P-7 — Exceptions are specific, chained and handled once

- An `except` names the exceptions it can handle. A bare `except:` is banned. `except Exception` is allowed only at a process boundary (a request handler, a worker loop, a CLI's `main`), where it logs the traceback and turns the failure into a response, a retry or an exit code.
- An exception is never swallowed. Ignoring one on purpose is `contextlib.suppress(FileNotFoundError)`, naming it.
- Translating an exception keeps its cause: `raise PaymentDeclinedError(order_id) from error`. Re-raising the same one is a bare `raise`.
- An exception is handled once: logged **or** raised, never both.
- A package's exceptions share one base class, end in `Error`, and carry their data as attributes. `raise Exception(...)` is banned. `ValueError` and `TypeError` are right for a caller's misuse of an argument.
- A `try` body holds only the call that can fail. What follows on success goes in `else` or after the block.
- `assert` is for tests and for facts the type checker cannot see. It never validates input, because `python -O` removes it.

Source: [Exceptions](https://google.github.io/styleguide/pyguide.html#24-exceptions), [Exception chaining](https://docs.python.org/3/tutorial/errors.html#exception-chaining), [PEP 8: programming recommendations](https://peps.python.org/pep-0008/#programming-recommendations).

## P-8 — Resources are scoped, and the ambiguous defaults are spelled out

- Whatever must be closed (a file, a connection, an HTTP client, a lock, a temporary directory) is opened by `with` or `async with`. A pair of setup and teardown steps is a `@contextmanager`, not a comment that says to call `close()`.
- Paths are `pathlib.Path`, not `os.path` and strings.
- Datetimes are timezone-aware: `datetime.now(UTC)`. `datetime.utcnow()` and a naive `datetime.now()` are banned.
- Every network call has a timeout.
- Text is read and written with `encoding="utf-8"` until `requires-python` is 3.15, where it is the default.
- `subprocess.run` receives a list and `check=True`.

Source: [Files, sockets and similar stateful resources](https://google.github.io/styleguide/pyguide.html#311-files-sockets-and-similar-stateful-resources), [Aware and naive objects](https://docs.python.org/3/library/datetime.html#aware-and-naive-objects), [`pathlib`](https://docs.python.org/3/library/pathlib.html).

## P-9 — Async code is structured and never blocks

- Concurrent work runs in an `asyncio.TaskGroup`, which waits for its tasks and cancels the rest when one fails. A bare `asyncio.create_task` whose result nobody holds is banned: the event loop keeps only a weak reference, so the task can vanish mid-run.
- An `async def` never calls blocking I/O, `time.sleep` or long CPU work. Use an async client, or `asyncio.to_thread`.
- `asyncio.CancelledError` is always re-raised after cleanup.
- Fan-out over input of unknown size has a limit, such as a semaphore.
- A function is `async` only when it awaits something.

Source: [Task groups](https://docs.python.org/3/library/asyncio-task.html#task-groups), [Creating tasks](https://docs.python.org/3/library/asyncio-task.html#creating-tasks), [Running blocking code](https://docs.python.org/3/library/asyncio-dev.html#running-blocking-code).

## P-10 — Importing a module does nothing

Importing defines names. It never opens a connection, reads the environment, configures logging or starts work. Clients and services are built in one composition root (`main`, an app factory, a framework's lifespan hook) and passed to what needs them.

- Module-level mutable state and `global` are banned. Constants, compiled patterns, `logger` and a framework's app or router object are allowed.
- The environment is read once, into a Pydantic settings model. `os.environ` and `os.getenv` appear nowhere else.
- Default arguments are immutable: `items: Sequence[str] = ()`, or `None` and a value created in the body. A framework marker goes in `Annotated[Session, Depends(get_session)]`, not in the default.
- A script's work is in `def main() -> None:` behind `if __name__ == "__main__":`.

Source: [Mutable global state](https://google.github.io/styleguide/pyguide.html#25-mutable-global-state), [Default argument values](https://google.github.io/styleguide/pyguide.html#212-default-argument-values), [Main](https://google.github.io/styleguide/pyguide.html#317-main), [Settings management](https://docs.pydantic.dev/latest/concepts/pydantic_settings/).

## P-11 — Imports are absolute, explicit and at the top

Imports are absolute and sit at the top of the file. Relative imports, wildcard imports and edits to `sys.path` are banned. An import inside a function is allowed for an optional dependency, or for a slow one before 3.15.

A circular import is a design error: move the shared type to the module that owns it. `if TYPE_CHECKING:` is not a way to hide the cycle.

Every package directory has an `__init__.py`. It is empty, or it re-exports the package's public API through `__all__`. It holds no logic.

Source: [PEP 8: imports](https://peps.python.org/pep-0008/#imports), [Imports](https://google.github.io/styleguide/pyguide.html#22-imports).

## P-12 — Say it the way Python says it

- Iterate over the thing itself: `for order in orders`, `enumerate(orders)`, `zip(...)`, `for key, value in totals.items()`. `range(len(...))` is banned.
- Building a collection is a comprehension when it fits one `for` and one `if`; otherwise it is a loop. A comprehension run for its side effects is banned. `any`, `all`, `sum`, `min` and `max` take a generator expression.
- An empty collection is falsy: `if not orders`. `None` is tested with `is None`, and never with truthiness when `0`, `""` or an empty collection is a valid value.
- Reach for the standard library before writing a helper: `collections.Counter` and `defaultdict`, `itertools`, `functools.cache`, `operator.attrgetter`, `str.removeprefix`.
- Edge cases return early, and there is no `else` after a `return` or `raise`.
- Attributes are public and plain. `get_x()` and `set_x()` pairs are banned; a computed value that is cheap and has no side effects is a `@property`.
- Boolean and optional parameters are keyword-only: `def export(orders: Iterable[Order], *, include_voided: bool = False)`.

Source: [Comprehensions](https://google.github.io/styleguide/pyguide.html#27-comprehensions--generator-expressions), [Default iterators and operators](https://google.github.io/styleguide/pyguide.html#28-default-iterators-and-operators), [True/False evaluations](https://google.github.io/styleguide/pyguide.html#214-truefalse-evaluations), [Properties](https://google.github.io/styleguide/pyguide.html#213-properties), [PEP 20](https://peps.python.org/pep-0020/).

## P-13 — Python names

`snake_case` for functions, variables and modules, `CapWords` for classes, `UPPER_CASE` for constants. A single leading underscore marks what is private to a module or class, and nothing outside reaches for it. Double-underscore name mangling is banned. Names never shadow a builtin (`id`, `type`, `input`, `list`) and never carry their type (`orders_list`, `config_dict`).

Core M-8 still applies, so `utils.py`, `helpers.py` and `common.py` are banned.

Source: [PEP 8: naming conventions](https://peps.python.org/pep-0008/#naming-conventions), [Naming](https://google.github.io/styleguide/pyguide.html#316-naming).

## P-14 — Docstrings say what the signature cannot

A docstring is a `"""` string whose first line is a one-sentence summary. It covers behaviour the signature does not show: units, ordering, side effects, what the exceptions mean. An `Args:` section that repeats names and types is noise under M-2, and so is a docstring that restates the function's name. When arguments or exceptions do need explaining, use Google's `Args:`, `Returns:` and `Raises:` sections. Types appear only in the signature.

Detail about a Pydantic field goes in `Field(description=...)`, so it reaches generated API documentation.

Source: [PEP 257](https://peps.python.org/pep-0257/), [Docstrings](https://google.github.io/styleguide/pyguide.html#381-docstrings).

## P-15 — Log through a module logger

Each module that logs has `logger = logging.getLogger(__name__)`, or the project's structured equivalent. Messages are constant, with values passed as arguments or as structured fields (`logger.info("order %s shipped", order_id)`), so that logs group by message. f-strings in log calls are banned.

`logger.exception` records a caught failure. `print` is for the output of a command-line program. A library never configures handlers.

Source: [Logging](https://google.github.io/styleguide/pyguide.html#3101-logging), [Configuring logging for a library](https://docs.python.org/3/howto/logging.html#configuring-logging-for-a-library).

## P-16 — Tests are plain pytest

Tests are functions that use bare `assert`, `pytest.raises` with `match` or a specific exception, and fixtures for setup. `unittest.TestCase` is banned in new tests. Several cases of one behaviour are one `@pytest.mark.parametrize` with readable IDs. Test functions are typed like any other code.

Dependencies are real, or small fakes written by hand and passed in. `patch` is for a boundary the code cannot be handed, and it uses `autospec=True`. A test that patches the module it tests, or only asserts that a mock was called, proves nothing (core M-18).

Source: [pytest good practices](https://docs.pytest.org/en/stable/explanation/goodpractices.html), [Autospeccing](https://docs.python.org/3/library/unittest.mock.html#autospeccing).

## P-17 — Strings are never code

SQL takes bound parameters, never an f-string. `eval`, `exec`, `shell=True`, `yaml.load` without a safe loader, and `pickle` on data from outside the process are banned. Tokens and other secrets come from `secrets`, not `random`.

Source: [Security considerations](https://docs.python.org/3/library/security_warnings.html).

## Review tiers

Rules named here are Ruff rule codes unless the row names a type checker. A row that names one mypy flag is also met by Pyright's `strict` mode. Whether a rule enforces its mandate for a given file is what the review method's coverage step measures.

**Tier A — objective**

| Mandate                                                | Enforceable by                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| P-1 formatted                                          | `ruff format --check`                                                          |
| P-1 strict types, one toolchain, new modules not exempt | _(no rule — always reviewed by reading)_                                      |
| P-2 current typing syntax                              | ruff: `UP006`, `UP007`, `UP035`, `UP037`, `UP040`, `UP045`, `UP046`, `UP047`   |
| P-2 other current idioms                               | ruff: `UP017`, `UP031`, `UP032`, `UP042`, `B905`                               |
| P-2 `@override` on overrides                           | mypy: `explicit-override`; Pyright: `reportImplicitOverride`                   |
| P-3 signatures annotated                               | ruff: `ANN001`–`ANN003`, `ANN201`–`ANN206`; mypy: `disallow_untyped_defs`      |
| P-3 no `Any` in signatures                             | ruff: `ANN401`                                                                 |
| P-3 generics carry arguments                           | mypy: `disallow_any_generics`                                                  |
| P-3 `Any` elsewhere, unexplained `cast`                | _(no rule — always reviewed by reading)_                                       |
| P-4 no `dict[str, Any]` across functions               | _(no rule — always reviewed by reading)_                                       |
| P-5 `assert_never` on closed sets                      | mypy: `exhaustive-match`; Pyright: `reportMatchNotExhaustive`                  |
| P-7 specific, never swallowed                          | ruff: `E722`, `BLE001`, `S110`, `S112`                                         |
| P-7 chained and re-raised                              | ruff: `B904`, `TRY201`                                                         |
| P-7 typed, with the `Error` suffix                     | ruff: `TRY002`, `N818`                                                         |
| P-7 no `assert` for validation                         | ruff: `S101`                                                                   |
| P-7 logged or raised, never both                       | _(no rule — always reviewed by reading)_                                       |
| P-8 context managers                                   | ruff: `SIM115`                                                                 |
| P-8 `pathlib`                                          | ruff: `PTH`                                                                    |
| P-8 aware datetimes                                    | ruff: `DTZ`                                                                    |
| P-8 timeouts, `check=`                                 | ruff: `S113`, `PLW1510`                                                        |
| P-8 explicit encoding                                  | ruff: `PLW1514` (preview)                                                      |
| P-9 no orphaned tasks                                  | ruff: `RUF006`                                                                 |
| P-9 no blocking calls in `async def`                   | ruff: `ASYNC210`, `ASYNC220`–`ASYNC222`, `ASYNC230`, `ASYNC251`                |
| P-10 no `global`, no mutable or called defaults        | ruff: `PLW0603`, `B006`, `B008`, `RUF012`                                      |
| P-10 environment read once, no work at import          | _(no rule — always reviewed by reading)_                                       |
| P-11 absolute, explicit, top of file                   | ruff: `TID252` with `ban-relative-imports = "all"`, `F403`, `E402`, `PLC0415`  |
| P-11 `__init__.py` present                             | ruff: `INP001`                                                                 |
| P-12 comprehensions and iteration                      | ruff: `C4`, `PERF401`, `SIM113`, `SIM118`                                      |
| P-12 `None` and boolean comparisons                    | ruff: `E711`, `E712`                                                           |
| P-12 no `else` after `return` or `raise`               | ruff: `RET505`, `RET506`                                                       |
| P-12 boolean parameters keyword-only                   | ruff: `FBT001`, `FBT002`                                                       |
| P-13 casing                                            | ruff: `N801`–`N816`, `N999`                                                    |
| P-13 no shadowed builtins, private stays private       | ruff: `A001`, `A002`, `SLF001`                                                 |
| P-15 module logger, constant messages                  | ruff: `LOG015`, `G001`–`G004`                                                  |
| P-15 no `print`                                        | ruff: `T201`                                                                   |
| P-16 pytest style                                      | ruff: `PT009`, `PT011`, `PT027`                                                |
| P-17 no strings as code                                | ruff: `S102`, `S301`, `S307`, `S311`, `S506`, `S602`, `S604`, `S608`           |
| M-14 no commented-out code (Python files)              | ruff: `ERA001`                                                                 |
| M-20 suppressions name a rule (Python files)           | ruff: `PGH003`, `PGH004`, `RUF100`                                             |
| M-20 suppressions carry a reason (Python files)        | _(no rule — always reviewed by reading)_                                       |

**Tier B — judgment**

| Mandate                              | The judgment it needs                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| P-3 widest parameter, concrete return | does this signature demand more than the body uses?                           |
| P-4 parsed once, at the edge         | does any code past the boundary still doubt this value?                        |
| P-5 states modelled as types         | can this class hold a combination of fields that means nothing?                |
| P-6 function, class or protocol      | what state justifies the class, and what second implementation the protocol?   |
| P-7 handled where it can be handled  | does this `except` do anything its caller could not?                           |
| P-9 structured concurrency           | who waits for this task, and what cancels it?                                  |
| P-12 reads as Python                 | is there a builtin or standard-library call that says this in one line?        |
| P-14 docstring earns its place       | what does it say that the signature does not?                                  |
| P-16 test shape                      | would this test fail if the behaviour broke, and pass if only the code moved?  |
