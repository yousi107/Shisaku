export enum ControlMode {
  STEERING = 'STEERING', // Scroll controls steering wheel rotation (drifts back to center)
  DIRECT = 'DIRECT',     // Scroll directly moves the car horizontally across the road
}

export enum Difficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export interface GameSettings {
  controlMode: ControlMode;
  sensitivity: number; // multiplier for scroll delta
  difficulty: Difficulty;
  soundEnabled: boolean;
  musicEnabled: boolean;
}

export interface PlayerCar {
  x: number;             // X position on the road (-1 to 1 representing left to right edges)
  speed: number;         // current speed in px/s
  maxSpeed: number;      // max speed in px/s
  steerAngle: number;    // steering angle (-45 to +45)
  targetSteerAngle: number;
  width: number;
  height: number;
}

export interface Segment {
  index: number;
  curve: number;         // curve intensity (-1 left to 1 right)
  y: number;             // internal y tracker for drawing scrolling backgrounds
  width: number;         // width of the road
}

export enum ItemType {
  BOOST = 'BOOST',       // green nitro speed boost (temporary acceleration)
  FUEL = 'FUEL',         // blue batteries/fuel (extends time)
  COIN = 'COIN',         // yellow gold tokens (score)
  OBSTACLE = 'OBSTACLE', // red warning barrier (shakes screen, slows down, penalty)
  OIL_SLICK = 'OIL_SLICK', // purple spinout (makes steering slippery/uncontrollable briefly)
}

export interface ActiveItem {
  id: string;
  type: ItemType;
  x: number;             // X offset relative to center of road (-0.8 to 0.8)
  y: number;             // Y distance down the screen
  collected: boolean;
  animationFrame: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  life: number;          // life in ms/frames
  maxLife: number;
}

export interface GameState {
  score: number;
  distance: number;      // total meters driven
  timeLeft: number;      // fuel/time countdown in seconds
  speedMultiplier: number;
  gameStarted: boolean;
  gameOver: boolean;
  highScore: number;
  isPaused: boolean;
  lap: number;
}
