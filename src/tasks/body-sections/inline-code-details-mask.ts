/** A private-use character no tracker body carries, standing in for `<` inside inline code. */
const placeholder = '\uE000'

/** A backtick run, then the shortest text up to a backtick run of the same length. */
const codeSpan = /(`+)(.+?)(?<!`)\1(?!`)/g

export interface MaskedBody {
  body: string
  unmask(text: string): string
}

/** Hides the `<` of tags inside inline code from a parser, and puts it back in what the parser returns. */
export interface InlineCodeDetailsMask {
  mask(body: string): MaskedBody
}

/**
 * The standards body scanner counts a `<details>` written inside inline code as
 * a real tag, so a Guided Walkthrough that mentions one never closes
 * (Good-Ground-Collective/dash#871). This mask swaps each `<` inside a one-line
 * code span for a private-use character before parsing and swaps it back
 * after, so the section text is unchanged. A body that already carries the
 * character is left as it is. Remove the mask once the package is fixed.
 */
export class PlaceholderInlineCodeDetailsMask implements InlineCodeDetailsMask {
  mask(body: string): MaskedBody {
    if (body.includes(placeholder)) return { body, unmask: (text) => text }

    return {
      body: body
        .split('\n')
        .map((line) => line.replace(codeSpan, (span) => span.replaceAll('<', placeholder)))
        .join('\n'),
      unmask: (text) => text.replaceAll(placeholder, '<'),
    }
  }
}

export const inlineCodeDetailsMask: InlineCodeDetailsMask = new PlaceholderInlineCodeDetailsMask()
