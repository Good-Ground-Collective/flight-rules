import { describe, it, expect } from 'vitest'
import { TicketStatusClassifier } from '../ticket-status-classifier.js'

describe('TicketStatusClassifier', () => {
  it.each([
    ['closed', 'done'],
    ['Done', 'done'],
    ['RESOLVED', 'done'],
    ['complete', 'done'],
    ['Completed', 'done'],
    ['in-review', 'in-review'],
    ['In Review', 'in-review'],
    ['in-progress', 'in-progress'],
    ['In Progress', 'in-progress'],
    ['open', 'todo'],
    ['To Do', 'todo'],
    ['backlog', 'todo'],
    ['unknown', 'todo'],
    ['', 'todo'],
  ])('classifies %j as %s by default', (status, expected) => {
    expect(new TicketStatusClassifier().classify(status)).toBe(expected)
  })

  it.each([
    ['Code Review', 'in-review'],
    ['  code-review ', 'in-review'],
    ['Doing', 'in-progress'],
    ['Done', 'done'],
    ['In QA', 'todo'],
  ])('uses the configured names for %j', (status, expected) => {
    const classifier = new TicketStatusClassifier({ inReviewStatus: 'Code Review', inProgressStatus: 'Doing' })
    expect(classifier.classify(status)).toBe(expected)
  })

  it('counts verification as done for the build lane while keeping its own stage', () => {
    const classifier = new TicketStatusClassifier({ verificationStatus: 'Ready for QA' })
    expect(classifier.classify('Ready for QA')).toBe('done')
    expect(classifier.stage('Ready for QA')).toBe('verification')
    expect(classifier.stage('Verification')).toBe('verification')
    expect(new TicketStatusClassifier().isOpen('Verification')).toBe(false)
    expect(classifier.stage('In Review')).toBe('in-review')
  })

  it('recognizes known to-do names and configured statuses but not unfamiliar ones', () => {
    const classifier = new TicketStatusClassifier({ inReviewStatus: 'Code Review' })
    expect(['To Do', 'open', 'Backlog', 'Code Review', 'Done', 'Verification'].every((status) => classifier.isRecognized(status))).toBe(true)
    expect(classifier.isRecognized('QA')).toBe(false)
    expect(classifier.isRecognized('Blocked')).toBe(false)
  })

  it('reports open exactly when the status is not done', () => {
    const classifier = new TicketStatusClassifier()
    expect(classifier.isOpen('Done')).toBe(false)
    expect(classifier.isOpen('In Review')).toBe(true)
    expect(classifier.isDone('closed')).toBe(true)
  })
})
