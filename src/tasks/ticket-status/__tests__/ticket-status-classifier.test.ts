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

  it('reports open exactly when the status is not done', () => {
    const classifier = new TicketStatusClassifier()
    expect(classifier.isOpen('Done')).toBe(false)
    expect(classifier.isOpen('In Review')).toBe(true)
    expect(classifier.isDone('closed')).toBe(true)
  })
})
