/**
 * 打地鼠遊戲 - Whack A Mole Game (增強版)
 * 純 HTML/CSS/JavaScript 實作
 * 
 * 新增功能：
 * - 連擊 Combo 系統
 * - 難度模式選擇（簡單/一般/困難）
 * - 最高分本機保存（localStorage）
 * - 震動回饋（Vibration API）
 * 
 * Bug 修正：
 * - ✅ 9:16 容器永遠不變形
 * - ✅ 觸控不造成頁面滑動
 * - ✅ 防止雙地鼠出現
 * - ✅ 計時器完全清理
 * - ✅ 連點不爆分
 */

class WhackAMoleGame {
    constructor() {
        // DOM 元素
        this.difficultyPanel = document.getElementById('difficultyPanel');
        this.gameContainer = document.querySelector('.game-container');
        this.scoreDisplay = document.getElementById('score');
        this.comboDisplay = document.getElementById('combo');
        this.timerDisplay = document.getElementById('timer');
        this.startBtn = document.getElementById('startBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.playAgainBtn = document.getElementById('playAgainBtn');
        this.changeDifficultyBtn = document.getElementById('changeDifficultyBtn');
        this.resultPanel = document.getElementById('resultPanel');
        this.finalScoreDisplay = document.getElementById('finalScore');
        this.finalComboDisplay = document.getElementById('finalCombo');
        this.highScoreInfo = document.getElementById('highScoreInfo');
        this.holes = document.querySelectorAll('.hole');

        // 遊戲狀態
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.timeLeft = 30;
        this.gameActive = false;
        this.currentMole = null;
        this.moleTimeout = null;
        this.gameTimer = null;
        this.difficultyTimer = null;
        this.comboResetTimer = null;

        // 防抖與鎖定狀態
        this.isSpawning = false;
        this.isHitting = false;
        this.pendingTimeouts = [];

        // 難度參數
        this.difficulty = 'normal';
        this.difficultySettings = {
            easy: {
                initialDuration: 1000,
                minDuration: 600,
                difficultyDecrement: 0,
                difficultyInterval: Infinity
            },
            normal: {
                initialDuration: 600,
                minDuration: 220,
                difficultyDecrement: 60,
                difficultyInterval: 5000
            },
            hard: {
                initialDuration: 400,
                minDuration: 150,
                difficultyDecrement: 50,
                difficultyInterval: 3000
            }
        };
        this.currentDuration = 600;

        // 事件綁定
        this.bindEvents();

        // 加載最高分
        this.loadHighScore();

        // 預生成音效
        this.generateHitSound();
    }

    /**
     * 加載最高分
     */
    loadHighScore() {
        try {
            const saved = localStorage.getItem('whackAMoleHighScore');
            this.highScore = saved ? JSON.parse(saved) : {};
        } catch (e) {
            this.highScore = {};
        }
    }

    /**
     * 保存最高分
     */
    saveHighScore() {
        try {
            if (!this.highScore[this.difficulty]) {
                this.highScore[this.difficulty] = this.score;
            } else {
                this.highScore[this.difficulty] = Math.max(this.highScore[this.difficulty], this.score);
            }
            localStorage.setItem('whackAMoleHighScore', JSON.stringify(this.highScore));
        } catch (e) {
            console.log('無法保存最高分');
        }
    }

    /**
     * 包裝 setTimeout，用於追蹤所有待處理的 timeout
     */
    scheduleTimeout(callback, delay) {
        const timeoutId = setTimeout(() => {
            callback();
            this.pendingTimeouts = this.pendingTimeouts.filter(id => id !== timeoutId);
        }, delay);
        this.pendingTimeouts.push(timeoutId);
        return timeoutId;
    }

    /**
     * 清除所有待處理的 timeout
     */
    clearAllTimeouts() {
        this.pendingTimeouts.forEach(timeoutId => {
            clearTimeout(timeoutId);
        });
        this.pendingTimeouts = [];
    }

    /**
     * 綁定事件監聽器
     */
    bindEvents() {
        // 難度選擇
        document.querySelectorAll('.btn-difficulty').forEach(btn => {
            btn.addEventListener('click', (e) => this.selectDifficulty(e.target.closest('.btn-difficulty').dataset.difficulty));
        });

        this.startBtn.addEventListener('click', () => this.startGame());
        this.resetBtn.addEventListener('click', () => this.resetGame());
        this.playAgainBtn.addEventListener('click', () => this.showDifficultyPanel());
        this.changeDifficultyBtn.addEventListener('click', () => this.showDifficultyPanel());

        // 為每個洞洞添加點擊與觸控事件
        this.holes.forEach(hole => {
            hole.addEventListener('click', (e) => this.handleHoleClick(e));
            hole.addEventListener('touchend', (e) => this.handleTouchEnd(e));
        });

        // 全局禁用 touchmove 防止頁面滾動
        document.addEventListener('touchmove', (e) => {
            e.preventDefault();
        }, { passive: false });

        // 防止雙擊縮放
        document.addEventListener('touchstart', (e) => {
            if (e.touches.length > 1) {
                e.preventDefault();
            }
        }, { passive: false });

        // 防止長按菜單
        document.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
    }

    /**
     * 選擇難度
     */
    selectDifficulty(difficulty) {
        this.difficulty = difficulty;
        const settings = this.difficultySettings[difficulty];
        this.currentDuration = settings.initialDuration;
        
        // 隱藏難度面板，顯示遊戲容器
        this.difficultyPanel.style.display = 'none';
        this.gameContainer.style.display = 'flex';
        
        // 重置遊戲狀態
        this.resetGame();
    }

    /**
     * 顯示難度面板
     */
    showDifficultyPanel() {
        this.difficultyPanel.style.display = 'flex';
        this.gameContainer.style.display = 'none';
        this.resultPanel.style.display = 'none';
    }

    /**
     * 處理觸控結束事件（含多指觸控檢測）
     */
    handleTouchEnd(e) {
        if (e.touches.length > 0) {
            return;
        }
        e.preventDefault();
        this.handleHoleClick(e);
    }

    /**
     * 生成簡單的 beep 音效（使用 Web Audio API）
     */
    generateHitSound() {
        try {
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);

            oscillator.frequency.value = 800;
            oscillator.type = 'sine';

            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1);

            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.1);
        } catch (e) {
            // 靜默失敗
        }
    }

    /**
     * 播放命中音效
     */
    playHitSound() {
        try {
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);

            oscillator.frequency.value = 1000;
            oscillator.type = 'sine';

            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.15);

            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.15);
        } catch (e) {
            // 靜默失敗
        }
    }

    /**
     * 觸發震動回饋
     */
    vibrate(pattern = 50) {
        if (navigator.vibrate) {
            navigator.vibrate(pattern);
        }
    }

    /**
     * 開始遊戲
     */
    startGame() {
        // 重置遊戲狀態
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.timeLeft = 30;
        this.gameActive = true;
        this.isSpawning = false;
        this.isHitting = false;

        const settings = this.difficultySettings[this.difficulty];
        this.currentDuration = settings.initialDuration;

        // 清除所有待處理的操作
        this.clearAllTimeouts();
        if (this.gameTimer) clearInterval(this.gameTimer);
        if (this.difficultyTimer) clearInterval(this.difficultyTimer);
        if (this.comboResetTimer) clearInterval(this.comboResetTimer);

        // 更新 UI
        this.updateDisplay();
        this.startBtn.style.display = 'none';
        this.resetBtn.style.display = 'inline-block';
        this.resultPanel.style.display = 'none';

        // 清空所有洞洞
        this.holes.forEach(hole => {
            hole.innerHTML = '';
        });

        // 啟動遊戲計時器
        this.gameTimer = setInterval(() => this.updateTimer(), 1000);

        // 啟動難度遞增計時器
        const settings2 = this.difficultySettings[this.difficulty];
        if (settings2.difficultyInterval !== Infinity) {
            this.difficultyTimer = setInterval(() => this.increaseDifficulty(), settings2.difficultyInterval);
        }

        // 開始生成地鼠
        this.spawnMole();
    }

    /**
     * 更新計時器
     */
    updateTimer() {
        this.timeLeft--;
        this.updateDisplay();

        if (this.timeLeft <= 0) {
            this.endGame();
        }
    }

    /**
     * 增加難度（縮短停留時間）
     */
    increaseDifficulty() {
        if (this.gameActive) {
            const settings = this.difficultySettings[this.difficulty];
            this.currentDuration = Math.max(
                settings.minDuration,
                this.currentDuration - settings.difficultyDecrement
            );
        }
    }

    /**
     * 隨機生成地鼠（防止雙地鼠）
     */
    spawnMole() {
        if (!this.gameActive || this.isSpawning) return;

        this.isSpawning = true;

        if (this.currentMole) {
            this.currentMole.remove();
            this.currentMole = null;
        }

        const randomHole = this.holes[Math.floor(Math.random() * this.holes.length)];

        const mole = document.createElement('div');
        mole.className = 'mole';
        mole.innerHTML = `
            <div class="mole-body">
                <div class="mole-eyes">
                    <div class="mole-eye"></div>
                    <div class="mole-eye"></div>
                </div>
                <div class="mole-nose"></div>
                <div class="mole-mouth"></div>
            </div>
        `;

        mole.addEventListener('click', (e) => this.hitMole(e, mole));
        mole.addEventListener('touchend', (e) => this.handleTouchEnd(e));

        randomHole.appendChild(mole);
        this.currentMole = mole;

        this.isSpawning = false;

        this.moleTimeout = this.scheduleTimeout(() => {
            if (this.currentMole === mole && this.gameActive) {
                mole.classList.add('pop-out');
                this.scheduleTimeout(() => {
                    if (mole.parentNode) {
                        mole.remove();
                    }
                    this.currentMole = null;
                    // 地鼠消失時重置連擊
                    this.resetCombo();
                    if (this.gameActive) {
                        this.spawnMole();
                    }
                }, 200);
            }
        }, this.currentDuration);
    }

    /**
     * 處理洞洞點擊
     */
    handleHoleClick(e) {
        if (!this.gameActive) return;

        if (e.target.closest('.mole')) {
            return;
        }
    }

    /**
     * 重置連擊
     */
    resetCombo() {
        if (this.comboResetTimer) {
            clearTimeout(this.comboResetTimer);
            this.comboResetTimer = null;
        }

        this.comboResetTimer = this.scheduleTimeout(() => {
            this.combo = 0;
            this.updateDisplay();
        }, 1000);
    }

    /**
     * 命中地鼠（防止連點爆分）
     */
    hitMole(e, mole) {
        if (!this.gameActive || this.currentMole !== mole || this.isHitting) return;

        e.stopPropagation();

        this.isHitting = true;

        // 增加分數和連擊
        this.score++;
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.updateDisplay();

        // 播放音效
        this.playHitSound();

        // 震動回饋
        this.vibrate(50);

        // 執行命中動畫
        mole.classList.add('hit');

        if (this.moleTimeout) {
            clearTimeout(this.moleTimeout);
            this.moleTimeout = null;
        }

        this.currentMole = null;

        // 重置連擊計時器
        this.resetCombo();

        this.scheduleTimeout(() => {
            this.isHitting = false;
            if (this.gameActive) {
                this.spawnMole();
            }
        }, 100);
    }

    /**
     * 結束遊戲
     */
    endGame() {
        this.gameActive = false;

        if (this.gameTimer) {
            clearInterval(this.gameTimer);
            this.gameTimer = null;
        }

        if (this.difficultyTimer) {
            clearInterval(this.difficultyTimer);
            this.difficultyTimer = null;
        }

        if (this.comboResetTimer) {
            clearInterval(this.comboResetTimer);
            this.comboResetTimer = null;
        }

        if (this.moleTimeout) {
            clearTimeout(this.moleTimeout);
            this.moleTimeout = null;
        }

        this.clearAllTimeouts();

        this.holes.forEach(hole => {
            hole.innerHTML = '';
        });

        // 保存最高分
        this.saveHighScore();

        // 顯示結果面板
        this.finalScoreDisplay.textContent = this.score;
        this.finalComboDisplay.textContent = this.maxCombo;

        // 顯示最高分信息
        const highScore = this.highScore[this.difficulty] || 0;
        if (this.score > highScore) {
            this.highScoreInfo.textContent = '🎉 新紀錄！';
            this.highScoreInfo.style.color = '#27ae60';
            this.vibrate([100, 50, 100]);
        } else if (highScore > 0) {
            this.highScoreInfo.textContent = `最高分：${highScore}`;
            this.highScoreInfo.style.color = '#3498db';
        } else {
            this.highScoreInfo.textContent = '';
        }

        this.resultPanel.style.display = 'flex';

        this.startBtn.style.display = 'none';
        this.resetBtn.style.display = 'inline-block';
    }

    /**
     * 重置遊戲
     */
    resetGame() {
        if (this.gameTimer) {
            clearInterval(this.gameTimer);
            this.gameTimer = null;
        }

        if (this.difficultyTimer) {
            clearInterval(this.difficultyTimer);
            this.difficultyTimer = null;
        }

        if (this.comboResetTimer) {
            clearInterval(this.comboResetTimer);
            this.comboResetTimer = null;
        }

        if (this.moleTimeout) {
            clearTimeout(this.moleTimeout);
            this.moleTimeout = null;
        }

        this.clearAllTimeouts();

        this.gameActive = false;
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.timeLeft = 30;
        this.currentMole = null;
        this.isSpawning = false;
        this.isHitting = false;

        const settings = this.difficultySettings[this.difficulty];
        this.currentDuration = settings.initialDuration;

        this.holes.forEach(hole => {
            hole.innerHTML = '';
        });

        this.updateDisplay();
        this.startBtn.style.display = 'inline-block';
        this.resetBtn.style.display = 'none';
        this.resultPanel.style.display = 'none';
    }

    /**
     * 更新顯示
     */
    updateDisplay() {
        this.scoreDisplay.textContent = this.score;
        this.comboDisplay.textContent = this.combo;
        this.timerDisplay.textContent = this.timeLeft;
    }
}

// 遊戲初始化
document.addEventListener('DOMContentLoaded', () => {
    const game = new WhackAMoleGame();
});
