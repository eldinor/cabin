/** Smooth discrete stair corrections without delaying ordinary movement or jumps. */
export class StepCameraSmoothing {
  private offset = 0;
  private stepCorrection = 0;
  constructor(private readonly maxOffset = 0.45, private readonly recoveryRate = 6) {}

  correct(heightDelta: number) {
    this.offset = Math.max(-this.maxOffset, Math.min(this.maxOffset, this.offset - heightDelta));
    this.stepCorrection += heightDelta;
  }

  beginStep() { this.stepCorrection = 0; }

  /** Catch support/depenetration corrections which Havok applies without a
   * stepped event. Subtract both normal vertical travel and handled events. */
  finishStep(heightDelta:number,verticalTravel:number,supported:boolean) {
    const correction=heightDelta-verticalTravel-this.stepCorrection;
    if((supported||(correction>0&&verticalTravel<=0))&&Math.abs(correction)>.005)this.correct(correction);
    this.stepCorrection=0;
  }

  update(deltaSeconds: number): number {
    const dt=Math.max(0,deltaSeconds),recovery=this.offset*(1-Math.exp(-this.recoveryRate*dt));
    // A large rock correction should not cause a large first-frame eye lift.
    this.offset -= Math.max(-dt,Math.min(dt,recovery));
    if (Math.abs(this.offset) < 0.0001) this.offset = 0;
    return this.offset;
  }

  reset() { this.offset = 0; this.stepCorrection=0; }
}
