import React, { useEffect, useRef, useState } from 'react';
import { sfx } from '../utils/audio';
import {
  ControlMode,
  GameSettings,
  PlayerCar,
  ItemType,
  ActiveItem,
  Particle,
  GameState,
} from '../types';

interface GameCanvasProps {
  settings: GameSettings;
  gameState: GameState;
  updateState: (update: Partial<GameState>) => void;
  onReset: () => void;
}

// Global math helper for road curvature
const getRoadOffsetAt = (y: number): number => {
  const curve1 = Math.sin(y * 0.00015) * 260; // long curves
  const curve2 = Math.cos(y * 0.0004) * 110;  // sharper turns
  const curve3 = Math.sin(y * 0.0012) * 35;   // minor wiggles
  return curve1 + curve2 + curve3;
};

export const GameCanvas: React.FC<GameCanvasProps> = ({
  settings,
  gameState,
  updateState,
  onReset,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Keep references to values needed in the animation loop to avoid dependency restarts
  const settingsRef = useRef(settings);
  const gameStateRef = useRef(gameState);
  
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Handle active game refs
  const carRef = useRef<PlayerCar>({
    x: 0,
    speed: 0,
    maxSpeed: 600, // base max speed pixel equivalents
    steerAngle: 0,
    targetSteerAngle: 0,
    width: 65,
    height: 110,
  });

  const playerYRef = useRef<number>(0);
  const itemsRef = useRef<ActiveItem[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const lastTimeRef = useRef<number>(0);
  const lastItemSpawnYRef = useRef<number>(0);
  const spinTimerRef = useRef<number>(0); // spin out timer
  const boostTimerRef = useRef<number>(0); // nitro boost timer
  const crashDurationRef = useRef<number>(0); // lock inputs after crash
  const textAlertsRef = useRef<{ id: string; text: string; color: string; x: number; y: number; age: number }[]>([]);
  const screenShakeRef = useRef<number>(0);
  const backgroundSkewRef = useRef<number>(0);
  const targetXRef = useRef<number>(0);

  // Local interactive controls for initial gameplay start
  const [countdown, setCountdown] = useState<number | null>(null);

  // Track key inputs for desktop testers (even though wheel is main, let's keep scroll wheel premium focus)
  const isWheelActive = useRef<boolean>(true);

  // Resize canvas according to parent size and respect rules
  useEffect(() => {
    const handleResize = () => {
      if (!canvasRef.current || !containerRef.current) return;
      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;
      canvasRef.current.width = width;
      canvasRef.current.height = height;
    };

    handleResize();
    const observer = new ResizeObserver(handleResize);
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => observer.disconnect();
  }, []);

  // Set up mouse/pointer position tracker to follow user cursor locations
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      // Direct block interactions when game state isn't running
      if (!gameStateRef.current.gameStarted || gameStateRef.current.isPaused || gameStateRef.current.gameOver) {
        return;
      }

      // Ensure Web Audio context is primed when player sweeps their pointer
      sfx.init();

      if (crashDurationRef.current > 0 || spinTimerRef.current > 0) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const pointerX = e.clientX - rect.left; // X within the canvas viewport

      // Convert local pixel X to normalized road offset (-1.15 to 1.15)
      // canvas.width / 2 is the center of the screen
      // The road visual width extends using width * 0.24 scale factor in the bottom foreground
      const normalizedX = (pointerX - canvas.width / 2) / (canvas.width * 0.24);
      
      // Target alignment with optional sensitivity scaling
      const sensFactor = settingsRef.current.sensitivity / 2.0;

      targetXRef.current = Math.max(-1.15, Math.min(1.15, normalizedX * sensFactor));
    };

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.addEventListener('pointermove', handlePointerMove);
    }
    return () => {
      if (canvas) {
        canvas.removeEventListener('pointermove', handlePointerMove);
      }
    };
  }, []);

  const spawnFloatingText = (text: string, color: string) => {
    const carScreenX = canvasRef.current 
      ? (canvasRef.current.width / 2 + carRef.current.x * 120) 
      : 200;
    textAlertsRef.current.push({
      id: Math.random().toString(),
      text,
      color,
      x: carScreenX + (Math.random() * 40 - 20),
      y: (canvasRef.current?.height || 500) - 180,
      age: 0,
    });
  };

  const spawnParticles = (x: number, y: number, color: string, count: number, speedMult: number = 1) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (Math.random() * 4 + 1) * speedMult;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: Math.random() * 4 + 2,
        alpha: 1,
        life: 0,
        maxLife: Math.random() * 30 + 15,
      });
    }
  };

  // Sound triggering functions wrapped safely
  const triggerCoinPickup = () => {
    if (settingsRef.current.soundEnabled) sfx.playCoin();
    const currentG = gameStateRef.current;
    updateState({ score: currentG.score + 100 });
    spawnFloatingText('+100 PTS', '#fbbf24');
  };

  const triggerFuelPickup = () => {
    if (settingsRef.current.soundEnabled) sfx.playFuel();
    const currentG = gameStateRef.current;
    updateState({ timeLeft: Math.min(99, currentG.timeLeft + 8) });
    spawnFloatingText('+8s FUEL', '#10b981');
  };

  const triggerBoostPickup = () => {
    if (settingsRef.current.soundEnabled) sfx.playBoost();
    boostTimerRef.current = 130;  // frames active
    spawnFloatingText('BOOST NITRO!', '#22c55e');
  };

  const triggerObstacleCrash = () => {
    if (settingsRef.current.soundEnabled) sfx.playCrash();
    crashDurationRef.current = 45; // lock controls
    carRef.current.speed = 100; // instant speed reduction
    screenShakeRef.current = 22; // massive screen shake
    
    const currentG = gameStateRef.current;
    updateState({ 
      timeLeft: Math.max(0, currentG.timeLeft - 5),
      score: Math.max(0, currentG.score - 200)
    });
    spawnFloatingText('-5s FUEL CRASH!', '#ef4444');
    
    // Smoke sparks at car location
    if (canvasRef.current) {
      const carX = canvasRef.current.width / 2 + carRef.current.x * 125;
      const carY = canvasRef.current.height - 140;
      spawnParticles(carX, carY, '#ef4444', 25, 2.5);
      spawnParticles(carX, carY, '#f97316', 15, 2);
    }
  };

  const triggerOilSpin = () => {
    if (settingsRef.current.soundEnabled) sfx.playSpinOut();
    spinTimerRef.current = 50; // frames spinning
    carRef.current.speed *= 0.5; // lose some speed
    screenShakeRef.current = 8;
    spawnFloatingText('OIL SPIN!', '#a855f7');

    if (canvasRef.current) {
      const carX = canvasRef.current.width / 2 + carRef.current.x * 125;
      const carY = canvasRef.current.height - 140;
      spawnParticles(carX, carY, '#a855f7', 15, 1);
    }
  };

  // Start countdown trigger
  const triggerCountdown = () => {
    sfx.init();
    updateState({ gameStarted: false, gameOver: false, isPaused: false });
    
    let current = 3;
    setCountdown(current);
    if (settingsRef.current.soundEnabled) sfx.playCountdownBeep(false);

    const interval = setInterval(() => {
      current--;
      if (current === 0) {
        clearInterval(interval);
        setCountdown(null);
        
        // Reset local game mechanics
        playerYRef.current = 0;
        carRef.current.x = 0;
        carRef.current.speed = 250;
        carRef.current.steerAngle = 0;
        carRef.current.targetSteerAngle = 0;
        lastItemSpawnYRef.current = 0;
        itemsRef.current = [];
        particlesRef.current = [];
        textAlertsRef.current = [];
        spinTimerRef.current = 0;
        boostTimerRef.current = 0;
        crashDurationRef.current = 0;

        updateState({
          gameStarted: true,
          gameOver: false,
          isPaused: false,
          score: 0,
          distance: 0,
          timeLeft: 40, // standard baseline time
        });

        if (settingsRef.current.soundEnabled) {
          sfx.playCountdownBeep(true);
          sfx.startEngine();
        }
      } else {
        setCountdown(current);
        if (settingsRef.current.soundEnabled) sfx.playCountdownBeep(false);
      }
    }, 1000);
  };

  // Expose trigger globally or on initial render
  useEffect(() => {
    if (!gameState.gameStarted && !gameState.gameOver && countdown === null) {
      // Ready to play screen
    }
  }, [gameState.gameStarted]);

  // Primary animation framework
  useEffect(() => {
    let animationId: number;

    const gameLoop = (timestamp: number) => {
      if (!lastTimeRef.current) lastTimeRef.current = timestamp;
      const elapsed = timestamp - lastTimeRef.current;
      lastTimeRef.current = timestamp;

      // Limit frame deltas to keep physics extremely stable even during rendering lag
      const dt = Math.min(elapsed / 1000, 0.1); 

      // Retrieve state cleanly
      const currentG = gameStateRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');

      if (!canvas || !ctx) {
        animationId = requestAnimationFrame(gameLoop);
        return;
      }

      // 1. UPDATE LOGIC (only if game actively running)
      if (currentG.gameStarted && !currentG.isPaused && !currentG.gameOver) {
        // Decrease fuel/time
        const currentFuel = currentG.timeLeft - dt;
        if (currentFuel <= 0) {
          sfx.stopEngine();
          updateState({ timeLeft: 0, gameOver: true });
          animationId = requestAnimationFrame(gameLoop);
          return;
        } else {
          // Increment distance based on speed
          const actualSpeed = carRef.current.speed;
          const deltaDistance = (actualSpeed * dt) / 50; // virtual meter ratio
          updateState({ 
            timeLeft: currentFuel,
            distance: currentG.distance + deltaDistance,
            score: currentG.score + Math.floor(deltaDistance * 0.4)
          });
        }

        // Steer angle auto-centering and speed physics
        const car = carRef.current;
        const currentSettings = settingsRef.current;

        // Decrease debuffs timers
        if (crashDurationRef.current > 0) crashDurationRef.current--;
        if (spinTimerRef.current > 0) spinTimerRef.current--;
        if (boostTimerRef.current > 0) boostTimerRef.current--;

        // Compute speed caps
        let currentMaxSpeed = car.maxSpeed;
        if (boostTimerRef.current > 0) {
          currentMaxSpeed *= 1.5;
          car.speed += (currentMaxSpeed - car.speed) * 0.12;
        } else if (Math.abs(car.x) > 0.8) {
          // off-road friction
          currentMaxSpeed *= 0.35;
          car.speed += (currentMaxSpeed - car.speed) * 0.15;
        } else {
          // normal acceleration
          car.speed += (currentMaxSpeed - car.speed) * 0.05;
        }

        // Steer calculation based on pointer locations (buttery smooth lag)
        if (crashDurationRef.current <= 0 && spinTimerRef.current <= 0) {
          // Adjust follow speed based on current mode & sensitivity settings
          // Mode: Steering (slightly more delayed steering glide), Direct (snappy follow)
          const baseSpeedVal = currentSettings.controlMode === ControlMode.STEERING ? 3.0 : 6.0;
          const responsiveness = baseSpeedVal * currentSettings.sensitivity;
          const followFactor = responsiveness * dt;

          const prevX = car.x;
          // Smooth follow towards targeted pointer position
          car.x += (targetXRef.current - car.x) * Math.min(1, followFactor);

          // Tilt the car based on lateral movement speed for extreme racing fidelity
          const lateralDelta = car.x - prevX;
          const computedAngle = (lateralDelta / dt) * 12; // smooth rotation scaling
          car.targetSteerAngle = Math.max(-45, Math.min(45, computedAngle));
          car.steerAngle += (car.targetSteerAngle - car.steerAngle) * 0.22;
        } else {
          // Keep wheels aligned naturally or random spinouts
          car.targetSteerAngle *= 0.9;
          car.steerAngle += (car.targetSteerAngle - car.steerAngle) * 0.22;
        }

        // Curve centripetal force drifting: pulls car when track turns!
        // Sampling curves just in front of car
        const currentSegmentCurve = getRoadOffsetAt(playerYRef.current + 100) - getRoadOffsetAt(playerYRef.current);
        // Track bending exerts draft pull
        if (currentSegmentCurve !== 0) {
          const curvePull = (currentSegmentCurve * 0.0016) * (car.speed / car.maxSpeed) * dt;
          car.x -= curvePull;
        }

        // Enforce horizontal bounds
        car.x = Math.max(-1.1, Math.min(1.1, car.x));

        // Advance progress forward on procedural road
        playerYRef.current += car.speed * dt;

        // Set engine hum sound frequency in real-time
        sfx.updateEngine(car.speed / car.maxSpeed);

        // Update DOM elements directly for buttery smooth 60fps dashboard updates
        const wheelEl = document.getElementById('dash-wheel');
        if (wheelEl) {
          wheelEl.style.transform = `rotate(${car.steerAngle * 2.2}deg)`;
        }
        const speedNumEl = document.getElementById('dash-speed-num');
        if (speedNumEl) {
          speedNumEl.textContent = Math.floor(car.speed * 0.45).toString();
        }
        const distNumEl = document.getElementById('dash-dist-num');
        if (distNumEl) {
          distNumEl.textContent = Math.floor(gameStateRef.current.distance).toString();
        }
        const scoreNumEl = document.getElementById('dash-score-num');
        if (scoreNumEl) {
          scoreNumEl.textContent = Math.floor(gameStateRef.current.score).toString();
        }
        const batteryFillEl = document.getElementById('dash-battery-fill');
        if (batteryFillEl) {
          const pct = Math.max(0, Math.min(100, (gameStateRef.current.timeLeft / 40) * 100));
          batteryFillEl.style.width = `${pct}%`;
          if (pct < 25) {
            batteryFillEl.style.backgroundColor = '#f43f5e'; // rose-500
          } else if (pct < 50) {
            batteryFillEl.style.backgroundColor = '#f59e0b'; // amber-500
          } else {
            batteryFillEl.style.backgroundColor = '#10b981'; // emerald-500
          }
        }
        const batterySecEl = document.getElementById('dash-battery-sec');
        if (batterySecEl) {
          batterySecEl.textContent = `${Math.ceil(gameStateRef.current.timeLeft)}s`;
        }

        // Sparks generation on grass
        if (Math.abs(car.x) > 0.8 && car.speed > 50) {
          const carScreenX = canvas.width / 2 + car.x * (canvas.width * 0.24);
          const carScreenY = canvas.height - 130;
          const sparkColor = Math.random() > 0.5 ? '#fbbf24' : '#f97316';
          spawnParticles(carScreenX, carScreenY, sparkColor, 2, 0.8);
          if (screenShakeRef.current < 2) screenShakeRef.current = 2.5;
        }

        // Obstacles & boosts procedural spawner
        const spawnInterval = 300; // pixels along track
        if (playerYRef.current > lastItemSpawnYRef.current + spawnInterval) {
          lastItemSpawnYRef.current = playerYRef.current;
          
          // Determine spawn layout base
          const types = [ItemType.COIN, ItemType.COIN, ItemType.FUEL, ItemType.OBSTACLE, ItemType.OIL_SLICK, ItemType.BOOST];
          // Filter items based on difficulty
          const activeWeightedTypes = [...types];
          if (currentSettings.difficulty === 'HARD') {
            activeWeightedTypes.push(ItemType.OBSTACLE, ItemType.OBSTACLE);
          } else if (currentSettings.difficulty === 'EASY') {
            activeWeightedTypes.push(ItemType.COIN, ItemType.FUEL);
          }

          const chosenType = activeWeightedTypes[Math.floor(Math.random() * activeWeightedTypes.length)];
          const lateralPosition = (Math.random() * 1.3 - 0.65); // fit comfortably inside road

          itemsRef.current.push({
            id: Math.random().toString(),
            type: chosenType,
            x: lateralPosition,
            y: playerYRef.current + canvas.height + 300, // spawn ahead of screen
            collected: false,
            animationFrame: 0,
          });
        }

        // Process collisions between player and active items
        const carWorldY = playerYRef.current;
        itemsRef.current.forEach((item) => {
          if (item.collected) return;

          // Check if item is inside the active zone relative to car
          // Since car is centered at screen bottom (approx 120px from bottom)
          const distanceToCar = item.y - (carWorldY + 120);
          
          // When item is extremely close to car vertically (e.g. within 25 pixels)
          if (Math.abs(distanceToCar) < 40) {
            // Check horizontal crash overlap
            const lateralDistance = Math.abs(item.x - car.x);
            if (lateralDistance < 0.22) {
              item.collected = true;
              
              // Handle item action
              if (item.type === ItemType.COIN) triggerCoinPickup();
              else if (item.type === ItemType.FUEL) triggerFuelPickup();
              else if (item.type === ItemType.BOOST) triggerBoostPickup();
              else if (item.type === ItemType.OBSTACLE) triggerObstacleCrash();
              else if (item.type === ItemType.OIL_SLICK) triggerOilSpin();

              // Spawn tiny impact bubbles
              const itemScreenX = canvas.width / 2 + item.x * (canvas.width * 0.24);
              const itemScreenY = canvas.height - 120;
              const col = item.type === ItemType.COIN ? '#fbbf24' : item.type === ItemType.FUEL ? '#3b82f6' : '#ef4444';
              spawnParticles(itemScreenX, itemScreenY, col, 10, 1.2);
            }
          }
        });

        // Clean up out of boundary items
        itemsRef.current = itemsRef.current.filter((item) => item.y > carWorldY - 200 && !item.collected);
      }

      // --- RENDERING CANVAS ---
      // Clear Screen
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Handle custom screen shaking effects
      let shakeOffsetX = 0;
      let shakeOffsetY = 0;
      if (screenShakeRef.current > 0.05) {
        shakeOffsetX = (Math.random() * 2 - 1) * screenShakeRef.current;
        shakeOffsetY = (Math.random() * 2 - 1) * screenShakeRef.current;
        screenShakeRef.current *= 0.88; // decay
      }
      
      ctx.save();
      ctx.translate(shakeOffsetX, shakeOffsetY);

      // A. Starry Space/Sky Backdrop
      const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height * 0.42);
      skyGrad.addColorStop(0, '#020617'); // dark space slate
      skyGrad.addColorStop(0.7, '#0f172a'); // mid night sky
      skyGrad.addColorStop(1, '#1e1b4b'); // deep indigo sunset purple
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Parallax Grid Mountains in Background
      ctx.save();
      // compute scroll angle based on track curvy bendings
      const roadAheadOffset = getRoadOffsetAt(playerYRef.current + 350) - getRoadOffsetAt(playerYRef.current);
      backgroundSkewRef.current += (roadAheadOffset * 0.007 * (carRef.current.speed / 500) - backgroundSkewRef.current) * 0.1;
      
      ctx.translate(-backgroundSkewRef.current * 1.5, 0);

      // Draw wireframe vector retro neon mountains
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.28)'; // neon violet
      
      const drawMountainRange = (hScale: number, peakRatio: number, colorGrad: string) => {
        ctx.beginPath();
        ctx.fillStyle = colorGrad;
        ctx.moveTo(-100, canvas.height * 0.42);
        
        const mRange = 12;
        const widthCell = (canvas.width + 1200) / mRange;
        for (let i = 0; i <= mRange; i++) {
          const mx = -600 + i * widthCell;
          const my = canvas.height * 0.42 - (((i % 2 === 0 ? 55 : 95) * peakRatio) + Math.sin(i) * 20);
          ctx.lineTo(mx, my);
        }
        ctx.lineTo(canvas.width + 600, canvas.height * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };
      
      const mountGradBack = ctx.createLinearGradient(0, 150, 0, canvas.height * 0.42);
      mountGradBack.addColorStop(0, 'rgba(88, 28, 135, 0.4)');
      mountGradBack.addColorStop(1, 'rgba(15, 23, 42, 0.8)');
      drawMountainRange(1.8, 0.7, mountGradBack);

      const mountGradFront = ctx.createLinearGradient(0, 180, 0, canvas.height * 0.42);
      mountGradFront.addColorStop(0, 'rgba(147, 51, 234, 0.55)');
      mountGradFront.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
      drawMountainRange(1.0, 1.2, mountGradFront);

      ctx.restore();

      // B. Horizon Glow Line
      ctx.beginPath();
      ctx.moveTo(0, canvas.height * 0.42);
      ctx.lineTo(canvas.width, canvas.height * 0.42);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 15;
      ctx.stroke();
      ctx.shadowBlur = 0; // reset glow

      // C. DRAW SERPENTINE ROAD SEGMENTS
      const horizonY = canvas.height * 0.42;
      const roadRenderHeight = canvas.height - horizonY;
      const stepSize = 4; // draw slices for fluid curves

      for (let sy = Math.floor(horizonY); sy < canvas.height; sy += stepSize) {
        const ratio = (sy - horizonY) / roadRenderHeight; // depth scale (0 horizon, 1 foreground)
        const densityPow = Math.pow(ratio, 2.2); // exponential perspective scaling

        // Sample exact segment distance in front of player
        const trackSegY = playerYRef.current + (1 - ratio) * 1100;
        
        // Horizontal road centerline calculations
        const curveOffset = (getRoadOffsetAt(trackSegY) - getRoadOffsetAt(playerYRef.current)) * ratio;
        const roadCenterX = canvas.width / 2 + curveOffset;

        // Custom perspective road width
        const roadWidth = 25 + (canvas.width * 0.45 - 25) * Math.pow(ratio, 1.6);
        const rumbleWidth = 5 + 18 * Math.pow(ratio, 1.5);

        // Grid-line alternating strip colors for massive speed rush illusion
        const segmentPeriod = 110;
        const colorAlt = Math.floor(trackSegY / segmentPeriod) % 2 === 0;

        // Draw left-right background terrain panels
        const terrainColorLeft = colorAlt ? '#064e3b' : '#047857'; // emerald forest bands
        const terrainColorRight = colorAlt ? '#134e5e' : '#115e59'; // slate cyber bands
        
        // We draw strips outwards from road edge
        // Left grass
        ctx.fillStyle = terrainColorLeft;
        ctx.fillRect(0, sy, Math.max(0, roadCenterX - roadWidth / 2), stepSize);
        // Right grass
        ctx.fillStyle = terrainColorRight;
        ctx.fillRect(Math.min(canvas.width, roadCenterX + roadWidth / 2), sy, canvas.width, stepSize);

        // Draw Red/White outer rumble strips
        ctx.fillStyle = colorAlt ? '#ef4444' : '#f8fafc';
        // Left rumble strip
        ctx.fillRect(roadCenterX - roadWidth / 2 - rumbleWidth, sy, rumbleWidth, stepSize);
        // Right rumble strip
        ctx.fillRect(roadCenterX + roadWidth / 2, sy, rumbleWidth, stepSize);

        // Draw Asphalt Main Road Pavement
        ctx.fillStyle = colorAlt ? '#1e293b' : '#1e293b'; // solid sleek charcoal
        ctx.fillRect(roadCenterX - roadWidth / 2, sy, roadWidth, stepSize);

        // Centered lane separator dashed lines
        if (colorAlt) {
          ctx.fillStyle = '#fef08a'; // hyper glow yellow
          const dashWidth = Math.max(2, 6 * ratio);
          ctx.fillRect(roadCenterX - dashWidth / 2, sy, dashWidth, stepSize);
        }
      }

      // D. DRAW ITEMS ON ROAD
      itemsRef.current.forEach((item) => {
        // Find projection metrics relative to camera
        const relativeY = item.y - playerYRef.current;
        if (relativeY <= 0 || relativeY > 1100) return; // behind or out of sight

        // Project calculations onto screen
        const depthRatio = 1 - (relativeY / 1100); // 0 far, 1 close
        if (depthRatio < 0) return;

        const pScale = Math.pow(depthRatio, 1.6);
        const roadCenterAtItem = canvas.width / 2 + (getRoadOffsetAt(item.y) - getRoadOffsetAt(playerYRef.current)) * pScale;
        const roadWidthAtItem = 25 + (canvas.width * 0.45 - 25) * Math.pow(pScale, 1.6);

        const screenX = roadCenterAtItem + item.x * (roadWidthAtItem / 2);
        const screenY = horizonY + depthRatio * roadRenderHeight;

        // Size scaling according to depth
        const size = Math.max(8, 55 * pScale);

        // Draw glowing item symbols
        ctx.save();
        ctx.translate(screenX, screenY);
        ctx.scale(pScale, pScale);

        // Floating hover animation offset
        const hoverOffset = Math.sin(timestamp * 0.005 + item.x * 20) * 12;
        ctx.translate(0, hoverOffset);

        if (item.type === ItemType.COIN) {
          // Yellow Golden Cyber Coin
          ctx.beginPath();
          ctx.arc(0, 0, 18, 0, Math.PI * 2);
          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 3;
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          // Inner logo "C"
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 20px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', 0, 0);
        } else if (item.type === ItemType.FUEL) {
          // Blue battery chemical fuel cell
          ctx.fillStyle = '#1e3a8a';
          ctx.fillRect(-12, -20, 24, 32);
          ctx.fillStyle = '#3b82f6';
          ctx.fillRect(-8, -16, 16, 24);
          
          // Terminal cap
          ctx.fillStyle = '#93c5fd';
          ctx.fillRect(-5, -24, 10, 4);

          // Glowing lightning symbol
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(-6, 2);
          ctx.lineTo(2, 2);
          ctx.lineTo(-2, 10);
          ctx.lineTo(6, -2);
          ctx.lineTo(-2, -2);
          ctx.closePath();
          ctx.fillStyle = '#fff';
          ctx.fill();
        } else if (item.type === ItemType.BOOST) {
          // Green Nitrous speed arrows
          ctx.shadowColor = '#22c55e';
          ctx.shadowBlur = 12;
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.moveTo(-18, 12);
          ctx.lineTo(0, -18);
          ctx.lineTo(18, 12);
          ctx.lineTo(8, 12);
          ctx.lineTo(0, -4);
          ctx.lineTo(-8, 12);
          ctx.closePath();
          ctx.fill();
          ctx.shadowBlur = 0;
        } else if (item.type === ItemType.OBSTACLE) {
          // Red and white hazard road block
          ctx.rotate(0.04 * Math.sin(timestamp * 0.003));
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(-22, -15, 44, 12);
          // Legs
          ctx.fillStyle = '#334155';
          ctx.fillRect(-18, -3, 6, 15);
          ctx.fillRect(12, -3, 6, 15);
          // Warning pattern stripes
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.moveTo(-15, -15);
          ctx.lineTo(-5, -15);
          ctx.lineTo(-12, -3);
          ctx.lineTo(-22, -3);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(2, -15);
          ctx.lineTo(12, -15);
          ctx.lineTo(5, -3);
          ctx.lineTo(-5, -3);
          ctx.closePath();
          ctx.fill();
        } else if (item.type === ItemType.OIL_SLICK) {
          // Dark slippery oil puddle
          ctx.fillStyle = '#581c87';
          ctx.beginPath();
          ctx.ellipse(0, 0, 24, 12, 0, 0, Math.PI * 2);
          ctx.fill();
          // Inner gloss highlight
          ctx.fillStyle = '#c084fc';
          ctx.beginPath();
          ctx.ellipse(-6, -2, 10, 4, -0.2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      });

      // E. PARTICLES LOOP
      particlesRef.current.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.life++;
        p.alpha = 1 - p.life / p.maxLife;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      // Purge dead ones
      particlesRef.current = particlesRef.current.filter((p) => p.life < p.maxLife);

      // F. RENDER PLAYER'S RACING VEHICLE
      ctx.save();
      const carScreenX = canvas.width / 2 + carRef.current.x * (canvas.width * 0.24);
      const carScreenY = canvas.height - 120; // fixed foreground location

      ctx.translate(carScreenX, carScreenY);

      // Apply spinning translation if hit oil slick
      if (spinTimerRef.current > 0) {
        const spinPercentage = 1 - spinTimerRef.current / 50;
        ctx.rotate(spinPercentage * Math.PI * 4); // spin fully twice
      } else {
        // tilt based on steering angle
        ctx.rotate((carRef.current.steerAngle * Math.PI) / 180 * 0.35);
      }

      // Draw custom beautiful racing hypercar
      // Wheels
      ctx.fillStyle = '#0f172a'; // tires dark gray
      ctx.fillRect(-28, -42, 10, 22); // Front-Left
      ctx.fillRect(18, -42, 10, 22);  // Front-Right
      ctx.fillRect(-30, 15, 12, 26);  // Rear-Left
      ctx.fillRect(18, 15, 12, 26);   // Rear-Right

      // Glowing Cyan Alloy Rims inside wheels
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(-26, -33, 2, 6);
      ctx.fillRect(24, -33, 2, 6);
      ctx.fillRect(-28, 25, 2, 8);
      ctx.fillRect(26, 25, 2, 8);

      // Chassis Body (Aerodynamic racing design)
      const carBaseColor = boostTimerRef.current > 0 ? '#10b981' : '#3b82f6'; // green when boosting, vibrant blue normally
      ctx.fillStyle = carBaseColor;
      
      // Draw smooth streamlined body
      ctx.beginPath();
      ctx.moveTo(-18, -48);
      ctx.lineTo(18, -48);
      ctx.quadraticCurveTo(24, -20, 22, 12);
      ctx.lineTo(24, 38);
      ctx.lineTo(-24, 38);
      ctx.lineTo(-22, 12);
      ctx.quadraticCurveTo(-24, -20, -18, -48);
      ctx.closePath();
      ctx.fill();

      // Carbon Fiber side mirrors/panels
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-27, -26, 6, 8);
      ctx.fillRect(21, -26, 6, 8);

      // Cockpit glowing glass windshield
      const windGrad = ctx.createLinearGradient(0, -25, 0, 5);
      windGrad.addColorStop(0, '#67e8f9');
      windGrad.addColorStop(1, '#0e7490');
      ctx.fillStyle = windGrad;
      ctx.beginPath();
      ctx.moveTo(-12, -22);
      ctx.lineTo(12, -22);
      ctx.lineTo(16, 2);
      ctx.lineTo(-16, 2);
      ctx.closePath();
      ctx.fill();

      // Gloss streak highlight on windshield
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.moveTo(-8, -20);
      ctx.lineTo(-4, -20);
      ctx.lineTo(-10, 0);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.fill();

      // Dynamic glowing taillights
      const taillingGlow = (crashDurationRef.current > 0) ? '#f43f5e' : 'rgba(239, 68, 68, 0.9)'; // glows intense red when crashed/braking
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = (crashDurationRef.current > 0) ? 14 : 6;
      ctx.fillStyle = taillingGlow;
      ctx.fillRect(-22, 35, 12, 4); // Left brake light
      ctx.fillRect(10, 35, 12, 4);  // Right brake light
      ctx.shadowBlur = 0;

      // Premium Rear spoiler wing
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-28, 38, 56, 8);
      ctx.fillStyle = '#ef4444'; // Endplates red
      ctx.fillRect(-30, 34, 4, 14);
      ctx.fillRect(26, 34, 4, 14);

      // Tail exhaust Fire during Nitrous Boosting!
      if (boostTimerRef.current > 0) {
        ctx.shadowColor = '#22c55e';
        ctx.shadowBlur = 15;
        ctx.fillStyle = '#4ade80';

        // dynamic triangle flame
        const flameLength = 15 + Math.random() * 25;
        ctx.beginPath();
        ctx.moveTo(-10, 46);
        ctx.lineTo(-4, 46 + flameLength);
        ctx.lineTo(2, 46);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(8, 46);
        ctx.lineTo(2, 46 + flameLength);
        ctx.lineTo(-4, 46);
        ctx.closePath();
        ctx.fill();

        ctx.shadowBlur = 0;
      }

      ctx.restore();

      // G. DRAW FLOATING COMBAT/ITEM ACHIEVEMENTS TEXTS
      textAlertsRef.current.forEach((alert) => {
        alert.y -= 1.2; // flows upward
        alert.age += dt;

        ctx.save();
        ctx.font = 'bold 15px sans-serif';
        ctx.fillStyle = alert.color;
        ctx.textAlign = 'center';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 4;
        ctx.globalAlpha = 1 - alert.age / 1.5; // fades over 1.5 seconds
        ctx.fillText(alert.text, alert.x, alert.y);
        ctx.restore();
      });
      textAlertsRef.current = textAlertsRef.current.filter((a) => a.age < 1.5);

      ctx.restore(); // restore translated coordinates (shake effects)

      // Keep looping if standard
      animationId = requestAnimationFrame(gameLoop);
    };

    animationId = requestAnimationFrame(gameLoop);
    return () => cancelAnimationFrame(animationId);
  }, []);

  return (
    <div className="w-full h-full flex flex-col select-none overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
      
      {/* SECTION 1: 3D RACING STAGE VIEWPORT */}
      <div ref={containerRef} className="relative grow h-0 w-full overflow-hidden bg-slate-900">
        {/* 3D Main interactive view */}
        <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full cursor-pointer" />

        {/* Screen tint panels depending on powerups */}
        {boostTimerRef.current > 0 && (
          <div className="pointer-events-none absolute inset-0 animate-pulse bg-emerald-500/5 mix-blend-color-dodge ring-4 ring-emerald-500/30 ring-inset" />
        )}
        {crashDurationRef.current > 0 && (
          <div className="pointer-events-none absolute inset-0 bg-red-600/15 mix-blend-multiply" />
        )}
        {spinTimerRef.current > 0 && (
          <div className="pointer-events-none absolute inset-0 bg-purple-600/10" />
        )}

        {/* Speed sparks lining overlays */}
        {gameState.gameStarted && !gameState.gameOver && !gameState.isPaused && (
          <div className="pointer-events-none absolute left-0 right-0 top-0 bottom-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:100%_4px] opacity-25" />
        )}

        {/* Launch/Countdown screen */}
        {countdown !== null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 backdrop-blur-sm z-30">
            <div className="text-slate-500 font-mono text-sm tracking-wider uppercase mb-1">レーススタートまで</div>
            <div className="text-7xl font-black text-rose-500 animate-ping font-sans">
              {countdown}
            </div>
          </div>
        )}

        {/* Over-lay: Start Panel */}
        {!gameState.gameStarted && !gameState.gameOver && countdown === null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-md z-20 px-8 text-center">
            <div className="p-4 rounded-3xl bg-blue-500/10 border border-blue-500/20 mb-4 animate-bounce">
              <svg className="w-12 h-12 text-blue-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12.75 15l3-3m0 0l-3-3m3 3h-7.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h1 id="game-title" className="text-3xl font-black tracking-tight text-white mb-2">
              WHEEL RACER
            </h1>
            <p className="text-slate-400 max-w-md text-xs mb-6 leading-relaxed">
              ゲーム画面内で<strong className="text-blue-400 font-semibold">マウスポインター（指先）を動かす</strong>だけで車をコントロール！<br />
              ポインターが指し示す方向へ車体が吸い寄せられる直感的な走りで、障害物を避けながらエネルギー（電池）や金貨を回収してハイスコアを目指しましょう！
            </p>

            <button
              id="start-game-btn"
              onClick={triggerCountdown}
              className="px-8 py-3 bg-blue-600 hover:bg-blue-500 active:transform active:scale-95 text-white font-bold tracking-wide rounded-xl shadow-lg shadow-blue-500/25 transition duration-150 text-sm cursor-pointer"
            >
              ドライブを開始する
            </button>

            <div className="mt-6 flex gap-4 text-[10px] font-mono text-slate-500 border-t border-slate-900 pt-4">
              <span>操作：ポインター移動 🖱️ / タッチ操作 📱</span>
              <span>・</span>
              <span>感度と操作モードは右上でいつでも変更可能</span>
            </div>
          </div>
        )}

        {/* Over-lay: Game Over Panel */}
        {gameState.gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md z-20 px-8 text-center animate-fade-in">
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 mb-3 block">
              <svg className="w-12 h-12 text-rose-500 animate-pulse mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>
            <h2 id="game-over-title" className="text-2xl font-black text-rose-500 tracking-tight mb-2">
              BATTERY EMPTY
            </h2>
            <p className="text-slate-400 text-xs mb-4 max-w-sm">
              バッテリー残量がゼロになりました！今回のドライブ結果：
            </p>

            <div className="grid grid-cols-2 gap-4 max-w-sm w-full bg-slate-900/60 border border-slate-800 rounded-xl p-3 mb-5 font-mono">
              <div className="text-left border-r border-slate-800 pr-2">
                <span className="text-[10px] text-slate-500 block">走行距離</span>
                <span className="text-lg font-bold text-slate-200" id="gameover-dist-text">{Math.floor(gameState.distance)} m</span>
              </div>
              <div className="text-left pl-2">
                <span className="text-[10px] text-slate-500 block">獲得スコア</span>
                <span className="text-lg font-bold text-yellow-400" id="gameover-score-text">{gameState.score} pts</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                id="restart-game-btn"
                onClick={triggerCountdown}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold tracking-wide rounded-lg shadow-md transition duration-150 cursor-pointer"
              >
                再挑戦する
              </button>
              <button
                id="return-menu-btn"
                onClick={onReset}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold tracking-wide rounded-lg transition duration-150 cursor-pointer"
              >
                トップへ戻る
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2: PHYSICAL ARCADE STEERING DASHBOARD CABINET */}
      <div className="h-[135px] shrink-0 w-full bg-slate-950 border-t border-slate-800 p-3 grid grid-cols-3 gap-2 items-center select-none font-mono">
        
        {/* TELEMETRY READINGS */}
        <div className="bg-slate-900/40 border border-slate-850/60 rounded-xl p-2.5 h-full flex flex-col justify-center">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] text-slate-500 tracking-wider">SCORE</span>
            <span className="text-[10px] text-amber-500/80 font-bold">HI: {gameState.highScore}</span>
          </div>
          <div className="text-xl font-bold font-mono tracking-tight text-yellow-400 mb-2">
            <span id="dash-score-num">0</span> <span className="text-[10px] text-slate-500 ml-0.5">PTS</span>
          </div>
          
          <div className="flex justify-between items-center text-[10px] text-slate-500">
            <span>DISTANCE</span>
          </div>
          <div className="text-base font-bold text-slate-300">
            <span id="dash-dist-num">0</span> <span className="text-[10px] text-slate-500">Meters</span>
          </div>
        </div>

        {/* VIRTUAL STEERING SPOKES WHEEL */}
        <div className="flex flex-col items-center justify-center h-full relative">
          <div className="absolute inset-0 flex justify-center items-center pointer-events-none opacity-5">
            <span className="text-xs text-slate-400 tracking-widest uppercase">STEERING CONTROL</span>
          </div>
          {/* Sports Leather Steering Wheel SVG */}
          <div 
            id="dash-wheel" 
            className="w-[72px] h-[72px] origin-center shadow-xl transition-all"
            style={{ transform: 'rotate(0deg)', transition: 'transform 0.05s ease-out' }}
          >
            <svg viewBox="0 0 100 100" className="w-full h-full text-slate-700 drop-shadow-[0_0_8px_rgba(59,130,246,0.3)]">
              {/* Outer Carbon Grips rim */}
              <circle cx="50" cy="50" r="44" fill="none" stroke="#1e293b" strokeWidth="10" />
              {/* Inner highlight rim */}
              <circle cx="50" cy="50" r="44" fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeDasharray="3 4" />
              
              {/* Steering Spoke bars */}
              {/* Left Spoke */}
              <path d="M12 50 L40 50 L43 55 L15 55 Z" fill="#475569" />
              {/* Right Spoke */}
              <path d="M88 50 L60 50 L57 55 L85 55 Z" fill="#475569" />
              {/* Bottom center column */}
              <path d="M47 50 L45 88 L55 88 L53 50 Z" fill="#475569" stroke="#334155" strokeWidth="1" />

              {/* Center leather horn hub casing */}
              <circle cx="50" cy="50" r="16" fill="#0f172a" stroke="#475569" strokeWidth="2" />
              
              {/* Center racing badge symbol */}
              <polygon points="50,42 56,53 44,53" fill="#fbbf24" />
              <polygon points="50,56 45,46 55,46" fill="#22d3ee" className="opacity-70" />

              {/* Angle top indicator marker */}
              <rect x="48" y="2" width="4" height="10" fill="#ef4444" rx="1" />
            </svg>
          </div>
          <div className="text-[9px] text-slate-500 mt-1 uppercase tracking-wider block">
            {settings.controlMode === ControlMode.STEERING ? 'マイルド操舵(STEERING)追従' : 'クイック(DIRECT)追従'}
          </div>
        </div>

        {/* ENGINE SPEED AND ENERGY METER */}
        <div className="bg-slate-900/40 border border-slate-850/60 rounded-xl p-2.5 h-full flex flex-col justify-center">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] text-slate-500 tracking-wider">SPEED</span>
            <span className="text-[10px] text-blue-400 font-bold">KM/H</span>
          </div>
          <div className="text-xl font-bold tracking-tight text-blue-400 mb-2">
            <span id="dash-speed-num">0</span> <span className="text-[10px] text-slate-600">KM/H</span>
          </div>

          <div className="flex justify-between items-center text-[10px] text-slate-500 mb-1">
            <span>ENERGY RESERVES</span>
            <span className="font-bold text-slate-300" id="dash-battery-sec">40s</span>
          </div>
          {/* Energy bar wrapper */}
          <div className="w-full bg-slate-800/80 rounded-full h-3 overflow-hidden p-[2px] border border-slate-700">
            <div 
              id="dash-battery-fill"
              className="h-full rounded-full transition-all duration-300 shadow-[0_0_8px_#10b981]"
              style={{ width: '100%', backgroundColor: '#10b981' }}
            />
          </div>
        </div>

      </div>

    </div>
  );
};
