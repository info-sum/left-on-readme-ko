/** Random numbers between 0 and 1 that are the same on every build. */
export class FixedRandom {
  private seed: number

  constructor(seed: number) {
    this.seed = seed
  }

  next(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0

    let mixed = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }

  below(limit: number): number {
    return Math.floor(this.next() * limit)
  }

  itemOf<Item>(items: Item[]): Item | undefined {
    return items[this.below(items.length)]
  }

  indexByWeight(weights: number[]): number {
    let left = this.next() * weights.reduce((total, weight) => total + weight)
    return weights.findIndex((weight) => {
      left -= weight
      return left < 0
    })
  }
}
