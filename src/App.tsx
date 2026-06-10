import { useState, useEffect } from 'react';
import { GameCanvas } from './components/GameBoard';
import {
  ControlMode,
  Difficulty,
  GameSettings,
  GameState,
} from './types';
import { 
  Sliders, 
  Volume2, 
  VolumeX, 
  Gauge, 
  RotateCcw, 
  HelpCircle, 
  Zap, 
  Coins, 
  AlertTriangle, 
  Droplet 
} from 'lucide-react';
import { sfx } from './utils/audio';

export default function App() {
  // Load settings from localStorage if available
  const [settings, setSettings] = useState<GameSettings>({
    controlMode: ControlMode.STEERING,
    difficulty: Difficulty.MEDIUM,
    sensitivity: 2.0, // standard modifier
    soundEnabled: true,
    musicEnabled: true,
  });

  const [gameState, setGameState] = useState<GameState>({
    score: 0,
    distance: 0,
    timeLeft: 0,
    speedMultiplier: 1,
    gameStarted: false,
    gameOver: false,
    highScore: 0,
    isPaused: false,
    lap: 1,
  });

  const [showInstructions, setShowInstructions] = useState(false);

  // Load high scores and preferences on mount
  useEffect(() => {
    const savedHighScore = localStorage.getItem('wheel_racer_hi_score');
    if (savedHighScore) {
      setGameState((prev) => ({ ...prev, highScore: parseInt(savedHighScore, 10) }));
    }

    const savedSettings = localStorage.getItem('wheel_racer_settings');
    if (savedSettings) {
      try {
        const parsed = JSON.parse(savedSettings);
        setSettings(parsed);
        sfx.setEnabled(parsed.soundEnabled);
      } catch (e) {
        console.error('Failed to parse settings');
      }
    }
  }, []);

  // Update sound enabled states live on sfx instance
  const handleSoundToggle = () => {
    const updated = !settings.soundEnabled;
    const newSettings = { ...settings, soundEnabled: updated };
    setSettings(newSettings);
    sfx.setEnabled(updated);
    localStorage.setItem('wheel_racer_settings', JSON.stringify(newSettings));
  };

  const handleModeChange = (mode: ControlMode) => {
    const newSettings = { ...settings, controlMode: mode };
    setSettings(newSettings);
    localStorage.setItem('wheel_racer_settings', JSON.stringify(newSettings));
  };

  const handleDifficultyChange = (diff: Difficulty) => {
    const newSettings = { ...settings, difficulty: diff };
    setSettings(newSettings);
    localStorage.setItem('wheel_racer_settings', JSON.stringify(newSettings));
  };

  const handleSensitivityChange = (val: number) => {
    const newSettings = { ...settings, sensitivity: val };
    setSettings(newSettings);
    localStorage.setItem('wheel_racer_settings', JSON.stringify(newSettings));
  };

  // Safe callback updates triggered from GameBoard loop
  const updateGameState = (update: Partial<GameState>) => {
    setGameState((prev) => {
      const merged = { ...prev, ...update };
      
      // Update high score instantly on local drive
      if (merged.gameOver && merged.score > prev.highScore) {
        merged.highScore = merged.score;
        localStorage.setItem('wheel_racer_hi_score', merged.score.toString());
      }
      return merged;
    });
  };

  const handleResetToMenu = () => {
    sfx.stopEngine();
    updateGameState({
      gameStarted: false,
      gameOver: false,
      score: 0,
      distance: 0,
      timeLeft: 0,
    });
  };

  return (
    <div className="min-h-screen py-6 px-4 bg-[#090d16] text-slate-100 flex flex-col items-center justify-between font-sans relative antialiased overflow-y-auto selection:bg-blue-500/30 selection:text-blue-100">
      
      {/* BACKGROUND GRAPH GRID EFFECTS */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(59,130,246,0.03)_1.5px,transparent_1.5px),linear-gradient(90deg,rgba(59,130,246,0.03)_1.5px,transparent_1.5px)] bg-[size:32px_32px] pointer-events-none" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-[450px] bg-blue-500/[0.02] filter blur-[120px] pointer-events-none rounded-full" />

      {/* TOP HEADER CONTROLS NAVIGATION */}
      <header className="w-full max-w-3xl flex flex-col sm:flex-row gap-4 justify-between items-center z-10 mb-5 pb-4 border-b border-slate-900">
        
        {/* LOGO GAUGE TEXT */}
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-600/10 border border-blue-500/20 text-blue-400">
            <Gauge className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-blue-400 via-indigo-200 to-white bg-clip-text text-transparent">
              WHEEL RACER
            </h1>
            <p className="text-[10px] text-slate-400 uppercase tracking-widest font-mono">
              Mouse Pointer Racing Game
            </p>
          </div>
        </div>

        {/* HEADER CONTROLS INTERFACES */}
        <div className="flex flex-wrap justify-center items-center gap-3">
          
          {/* SOUND SWITCH */}
          <button
            onClick={handleSoundToggle}
            title={settings.soundEnabled ? "消音" : "ミュート解除"}
            className={`p-2 rounded-lg border transition duration-150 cursor-pointer ${
              settings.soundEnabled 
                ? 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-850' 
                : 'bg-slate-950/40 border-slate-900 text-slate-600'
            }`}
          >
            {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* SENSITIVITY POP */}
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-850 p-1.5 rounded-lg text-xs font-mono">
            <Sliders className="w-3.5 h-3.5 text-blue-400 ml-1" />
            <span className="text-[10px] text-slate-500">感度:</span>
            <input
              type="range"
              min="0.5"
              max="4.5"
              step="0.5"
              value={settings.sensitivity}
              onChange={(e) => handleSensitivityChange(parseFloat(e.target.value))}
              className="w-16 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500 focus:outline-none"
            />
            <span className="text-blue-400 w-6 text-center font-bold">{settings.sensitivity.toFixed(1)}</span>
          </div>

          {/* HELP TRIGGER */}
          <button
            onClick={() => setShowInstructions(!showInstructions)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono transition duration-150 cursor-pointer ${
              showInstructions 
                ? 'bg-blue-600 border-blue-500 text-white' 
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-850'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>ガイド</span>
          </button>

        </div>
      </header>

      {/* CENTER STAGE CONTAINER FRAME */}
      <main className="w-full max-w-3xl flex-grow flex items-center justify-center relative z-10">
        
        {/* GAME CABINET WRAPPING */}
        <div className="w-full h-[545px] sm:h-[575px]">
          <GameCanvas
            settings={settings}
            gameState={gameState}
            updateState={updateGameState}
            onReset={handleResetToMenu}
          />
        </div>

      </main>

      {/* COLLAPSIBLE LEGEND PANEL OR FOOTER INSIGHTS */}
      <footer className="w-full max-w-3xl mt-5 z-10">
        
        {/* CONTROL CONFIGURATION PREFERENCES SECTOR */}
        <div className="p-3.5 mb-4 rounded-xl bg-slate-900/40 border border-slate-900 flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-[10px] uppercase font-mono tracking-widest text-slate-500 block">操作設定</span>
            <div className="h-4 w-[1px] bg-slate-800 hidden sm:block" />
            <p className="text-xs text-slate-400 text-center sm:text-left">
              あなたの体感に合わせてポインターへの追従速度や遊び（操作スタイル）を選択してください。
            </p>
          </div>

          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => handleModeChange(ControlMode.STEERING)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition duration-150 cursor-pointer ${
                settings.controlMode === ControlMode.STEERING
                  ? 'bg-blue-500/10 border-blue-500/40 text-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.12)]'
                  : 'bg-slate-950/40 border-slate-900 text-slate-500 hover:text-slate-300'
              }`}
            >
              ハンドル操舵 (リアル)
            </button>
            <button
              onClick={() => handleModeChange(ControlMode.DIRECT)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition duration-150 cursor-pointer ${
                settings.controlMode === ControlMode.DIRECT
                  ? 'bg-blue-500/10 border-blue-500/40 text-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.12)]'
                  : 'bg-slate-950/40 border-slate-900 text-slate-500 hover:text-slate-300'
              }`}
            >
              左右スライド (かんたん)
            </button>
          </div>
        </div>

        {/* INSTRUCTIONS DISPLAY */}
        {(showInstructions || !gameState.gameStarted) && (
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-850/60 font-mono text-xs text-slate-400 block animate-fade-in mb-2">
            <div className="font-bold text-slate-200 text-sm mb-3 pb-1.5 border-b border-slate-900 flex items-center justify-between">
              <span>🗂️ 道路上のアイテム一覧と効果</span>
              <span className="text-[10px] text-slate-500 italic">ロード上のアイテムに触れると自動獲得されます</span>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              
              {/* Coin */}
              <div className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg flex flex-col items-center text-center">
                <div className="p-1.5 rounded-full bg-amber-500/10 text-amber-500 mb-1">
                  <Coins className="w-4 h-4" />
                </div>
                <div className="font-bold text-slate-300 font-sans mb-0.5 text-[11px]">ゴールド金貨</div>
                <div className="text-[10px] text-yellow-500/90 font-bold">+100 PTS</div>
              </div>

              {/* Fuel */}
              <div className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg flex flex-col items-center text-center">
                <div className="p-1.5 rounded-full bg-emerald-500/10 text-emerald-400 mb-1">
                  <Zap className="w-4 h-4" />
                </div>
                <div className="font-bold text-slate-300 font-sans mb-0.5 text-[11px]">予備バッテリー</div>
                <div className="text-[10px] text-emerald-400 font-bold">+8秒間 延長</div>
              </div>

              {/* Nitro Boost */}
              <div className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg flex flex-col items-center text-center">
                <div className="p-1.5 rounded-full bg-blue-500/10 text-blue-400 mb-1">
                  <Zap className="w-4 h-4 animate-pulse" />
                </div>
                <div className="font-bold text-slate-300 font-sans mb-0.5 text-[11px]">加速ニトロ</div>
                <div className="text-[10px] text-blue-400 font-bold">150% 超加速</div>
              </div>

              {/* Box Obstacle */}
              <div className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg flex flex-col items-center text-center">
                <div className="p-1.5 rounded-full bg-red-500/10 text-red-500 mb-1">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="font-bold text-slate-300 font-sans mb-0.5 text-[11px]">障害物(赤バリケード)</div>
                <div className="text-[10px] text-rose-500 font-bold">-5秒 & 減速ペナルティ</div>
              </div>

              {/* Oil Slick */}
              <div className="bg-slate-900/40 border border-slate-900 p-2.5 rounded-lg flex flex-col items-center text-center col-span-2 md:col-span-1">
                <div className="p-1.5 rounded-full bg-purple-500/10 text-purple-400 mb-1">
                  <Droplet className="w-4 h-4" />
                </div>
                <div className="font-bold text-slate-300 font-sans mb-0.5 text-[11px]">オイルスリック</div>
                <div className="text-[10px] text-purple-400 font-bold">操作不能 スピン</div>
              </div>

            </div>

            {/* Grass Warning Info */}
            <div className="mt-3.5 p-2 bg-rose-500/5 rounded border border-rose-500/15 text-[10px] flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 font-bold">摩擦注意</span>
              <span>道路の外側（緑色地の両サイド芝生）に入り込むと、激しい摩擦により<b>車速が極端に低下し、激しく車体が揺れます</b>。道路を走り抜けてください！</span>
            </div>
            
          </div>
        )}

        {/* TECHNICAL CREDITS/TAGLINE */}
        <div className="text-center text-[10px] text-slate-600 mt-2 font-mono">
          © WHEEL RACER - MOUSE POINTER RUNTIME ENGINE
        </div>

      </footer>

    </div>
  );
}
