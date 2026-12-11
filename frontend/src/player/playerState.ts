/**
 * Mutable player transform shared by the controller, gameplay simulation and
 * minimap/HUD. It deliberately lives outside React so 60fps movement does not
 * trigger component renders.
 */
export interface MutablePlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  grounded: boolean;
  swimming: boolean;
  inVehicle: boolean;
  crouching: boolean;
  aiming: boolean;
  animation: 'idle' | 'walk' | 'run' | 'jump';
  lastDamageAt: number;
}

export const playerState: MutablePlayerState = {
  x: 0,
  y: 2,
  z: 0,
  yaw: 0,
  pitch: 0,
  speed: 0,
  grounded: false,
  swimming: false,
  inVehicle: false,
  crouching: false,
  aiming: false,
  animation: 'idle',
  lastDamageAt: 0,
};
