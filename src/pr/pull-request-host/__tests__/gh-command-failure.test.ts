import { describe, expect, it } from 'vitest'
import { GhCommandFailure } from '../gh-command-failure.js'

describe('GhCommandFailure', () => {
  it('reads stdout and stderr from an error that carries them', () => {
    const failure = new GhCommandFailure({ error: Object.assign(new Error('x'), { stdout: 'out', stderr: 'err' }) })
    expect(failure.stdout).toBe('out')
    expect(failure.stderr).toBe('err')
  })

  it('reports nothing and describes a non-object error as its string form', () => {
    const failure = new GhCommandFailure({ error: 'boom' })
    expect(failure.stdout).toBeUndefined()
    expect(failure.stderr).toBeUndefined()
    expect(failure.describe()).toBe('boom')
  })

  it('falls back to the error message when stderr is missing or blank', () => {
    expect(new GhCommandFailure({ error: new Error('plain failure') }).describe()).toBe('plain failure')
    expect(new GhCommandFailure({ error: Object.assign(new Error('blank'), { stderr: '  \n' }) }).describe()).toBe('blank')
  })

  it('describes multi-line stderr by its first line', () => {
    const failure = new GhCommandFailure({ error: Object.assign(new Error('x'), { stderr: 'first line\nsecond line\n' }) })
    expect(failure.describe()).toBe('first line')
  })

  it('ignores non-string stdout and stderr', () => {
    const failure = new GhCommandFailure({ error: { stdout: 1, stderr: null } })
    expect(failure.stdout).toBeUndefined()
    expect(failure.stderr).toBeUndefined()
  })
})
