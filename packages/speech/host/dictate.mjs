/**
 * Writes down what somebody says while they say it. The model hears whole sounds
 * only, so the stretch that is being said is heard again and again from its
 * beginning; what two hearings in a row agree on is unlikely to change. A pause
 * ends the stretch: it is heard once more, and its sound is let go.
 *
 * Nothing of it is ever written to a file.
 */
import { hearPiece, quietEnd } from './pieces.mjs'
import { PER_MS, RATE } from './sound.mjs'

/** A hearing is worth it when this much is new. */
const STEP = 0.4 * RATE
/** ... and this many times what the last one took, so that a slow computer has time to breathe. */
const REST = 1.5
/** So long nobody speaks at the end of a stretch. */
const PAUSE = 0.6 * RATE
/** Kept around what is said: words begin and end more softly than the detector hears. */
const EDGE = 0.3 * RATE
/** Hearing the same again and again costs more the longer it is, and more of it changes. */
const LONGEST = 12 * RATE
/** The last seconds of it in which a quiet place is looked for. */
const LOOK = 4

/** @typedef {import('./pieces.mjs').Transcribe} Transcribe */
/** @typedef {import('./pieces.mjs').Span} Span */
/** @typedef {import('../src/messages').Saying} Saying */
/** @typedef {import('../src/messages').Said} Said */

/** The model ends every sound like a sentence, also one that is in the middle of being said. */
const END = /[.。]+$/u

const LETTER = /[\p{L}\p{N}]/u

/**
 * How much of `now` was heard the same way before, by its letters and digits:
 * a space or a comma more is no other word.
 * @param {string} before
 * @param {string} now
 */
export function settledEnd(before, now) {
  const old = [...before].filter((sign) => LETTER.test(sign))
  let same = 0
  let at = 0
  let end = 0
  for (const sign of now) {
    at += sign.length
    if (!LETTER.test(sign)) continue
    if (old[same]?.toLowerCase() !== sign.toLowerCase()) break
    same++
    end = at
  }
  return end
}

export class Dictation {
  /** What came and is not done with. @type {Float32Array[]} */
  parts = []
  /** Samples in `parts`. */
  size = 0
  isOver = false
  wake = () => {}

  /** Sound as the page sends it: 16 kHz, one channel. @param {Int16Array} samples */
  add(samples) {
    if (this.isOver || samples.length === 0) return
    this.parts.push(Float32Array.from(samples, (x) => x / 32768))
    this.size += samples.length
    this.wake()
  }

  /** No more is to come. */
  finish() {
    this.isOver = true
    this.wake()
  }

  /** @param {number} size */
  async waitFor(size) {
    while (this.size < size && !this.isOver) {
      await new Promise((/** @type {(value?: unknown) => void} */ done) => (this.wake = done))
    }
  }

  /** All there is, in one. */
  sound() {
    if (this.parts.length > 1) {
      const all = new Float32Array(this.size)
      let at = 0
      for (const part of this.parts) {
        all.set(part, at)
        at += part.length
      }
      this.parts = [all]
    }
    return this.parts[0] ?? new Float32Array(0)
  }

  /** Lets go of the sound before `at`. @param {number} at */
  drop(at) {
    // a copy, so that the rest does not hold the whole
    const rest = this.sound().slice(at)
    this.parts = rest.length > 0 ? [rest] : []
    this.size = rest.length
  }

  /**
   * @param {object} how
   * @param {Transcribe} how.transcribe
   * @param {(pcm: Float32Array) => Promise<Span[]>} how.findSpeech
   * @param {(message: Saying | Said) => void} how.tell
   * @param {() => number} [how.now] in milliseconds
   */
  async run({ transcribe, findSpeech, tell, now = () => performance.now() }) {
    let before = ''
    let next = STEP
    /** @param {Float32Array} pcm */
    const say = async (pcm) => {
      const { text } = await hearPiece(pcm, transcribe)
      tell({ kind: 'said', text })
      before = ''
      next = STEP
    }
    for (;;) {
      await this.waitFor(next)
      const over = this.isOver
      const pcm = this.sound()
      const spans = await findSpeech(pcm)
      const first = spans[0]
      if (!first) {
        if (over) return
        // the beginning of a word may be in it already
        this.drop(Math.max(0, pcm.length - EDGE))
        next = this.size + STEP
        // what was heard before was no speech after all
        if (before !== '') tell({ kind: 'saying', settled: '', loose: '' })
        before = ''
        continue
      }
      const from = Math.max(0, first.from - EDGE)
      const pause = spans.findIndex(
        ({ to }, i) => (spans[i + 1]?.from ?? (over ? Infinity : pcm.length)) - to >= PAUSE,
      )
      const end = pause < 0 ? pcm.length : Math.min(pcm.length, spans[pause].to + EDGE)
      if (pause >= 0 || pcm.length - from >= LONGEST) {
        const stretch = pcm.subarray(from, Math.min(end, from + LONGEST))
        // Longer than it may be: it ends where it is quietest, and the rest is another one.
        const length = end - from > LONGEST ? quietEnd(stretch, { look: LOOK }) : stretch.length
        await say(stretch.subarray(0, length))
        this.drop(from + length)
        continue
      }
      const began = now()
      const heard = await hearPiece(pcm.subarray(from), transcribe)
      const text = heard.text.replace(END, '')
      const at = settledEnd(before, text)
      tell({ kind: 'saying', settled: text.slice(0, at), loose: text.slice(at) })
      before = text
      next = pcm.length + Math.max(STEP, REST * (now() - began) * PER_MS)
    }
  }
}
