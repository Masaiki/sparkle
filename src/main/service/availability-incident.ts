export class ServiceAvailabilityIncident {
  private active = false
  private generation = 0

  begin(): number | null {
    if (this.active) {
      return null
    }

    this.active = true
    this.generation++
    return this.generation
  }

  clear(): boolean {
    const wasActive = this.active
    this.active = false
    this.generation++
    return wasActive
  }

  isActive(): boolean {
    return this.active
  }

  isCurrent(generation: number): boolean {
    return this.active && this.generation === generation
  }
}
