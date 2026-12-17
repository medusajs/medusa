import { Module } from "@medusajs/framework/utils"

export class RewardsService {
  constructor(
    _container: unknown,
    private options: { pointsMultiplier: number }
  ) {}

  async points(amount: number) {
    return amount * this.options.pointsMultiplier
  }
}

export default Module("rewards", { service: RewardsService })
