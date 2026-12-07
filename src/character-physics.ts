/** Shared application tuning. Preserve v²/(2g) from the previous 8.5 m/s,
 * 22 m/s² jump while using Earth gravity for the character and world props. */
export const CHARACTER_PHYSICS={gravity:9.81,jumpSpeed:8.5*Math.sqrt(9.81/22)} as const;
